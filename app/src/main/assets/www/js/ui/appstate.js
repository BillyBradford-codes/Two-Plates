// App state: loads the recipe database, keeps the household's settings/plans/feedback,
// persists them, and exposes the actions the screens call.
import { RecipeDB, MEAL_BITS, DIET_BITS, ALLERGEN_BITS } from '../core/db.js';
import { dietAndAllergens } from '../core/ingredients.js';
import { defaultSettings, generateWeek, swapItem, placeRecipe, rebalance, planRecipeIds, findItem, makeFilter, simulatePlanGroceries, swapSnack } from '../core/planner.js';
import { perishableUsage, carryOver } from '../core/perishables.js';
import { kvGet, kvSet, kvKeys, kvDel, scheduleNativeBackup, readNativeBackup } from '../core/store.js';
import { verifyPage, extractRecipe } from '../core/jsonld.js';
import { weekStartOf, addDays, uid } from '../core/util.js';
import * as bridge from './bridge.js';

export const app = {
  db: null,
  boosters: [],
  meta: null,
  state: null,
  verify: new Map(),
  backend: new Map(), // results of the weekly GitHub source check: id -> {status, ts}
  verifying: new Set(),
  lastSwap: null,
  ready: false,
  error: null,
};

const listeners = new Set();
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let notifyQueued = false;
export function notify() {
  if (notifyQueued) return;
  notifyQueued = true;
  Promise.resolve().then(() => { notifyQueued = false; for (const fn of listeners) fn(); });
}

function freshState() {
  return {
    v: 1, setupDone: false, settings: defaultSettings(), feedback: {}, history: [], plans: {}, checked: {}, cooked: {}, pantryGone: {},
    imported: [], planSeedCounter: 0, swapCounter: 0, autoVerify: true, units: 'us',
  };
}

let saveTimer = null;
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await kvSet('state', app.state);
    scheduleNativeBackup(() => ({ state: app.state }));
  }, 250);
}

async function fetchJSON(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

export async function boot() {
  try {
    const [index, boosters, meta] = await Promise.all([fetchJSON('data/recipes.json'), fetchJSON('data/boosters.json'), fetchJSON('data/meta.json')]);
    app.db = new RecipeDB(index, { detailsLoader: (h) => fetchJSON(`data/details/${h}.json`) });
    app.boosters = boosters;
    app.meta = meta;
    let st = await kvGet('state');
    if (!st) {
      const nb = readNativeBackup();
      if (nb && nb.state) st = nb.state;
    }
    app.state = migrate(st || freshState());
    // weekly backend source check (data/verification.json, written by pipeline/verify-sources.mjs)
    try {
      const bv = await fetchJSON('data/verification.json');
      const names = bv.codes || {};
      for (const [id, [code, ts]] of Object.entries(bv.results || {})) {
        const status = names[code];
        app.backend.set(id, { status, ts });
        const local = app.state.feedback[id];
        if ((status === 'gone' || status === 'mismatch') && !(local && local.verifiedOnPhoneAt > ts)) {
          app.state.feedback[id] = { ...(local || { snapshot: null }), sourceIssue: status };
        }
      }
    } catch { /* no backend results yet */ }
    for (const r of app.state.imported || []) {
      if (!r.pu) r.pu = perishableUsage(r.ingredients || []);
      Object.assign(r, dietBitsOf(r.ingredients)); // imports saved by older versions had no diet or allergen tags
      app.db.addImported(r);
    }
    // verification cache
    for (const k of await kvKeys('v:')) {
      const rec = await kvGet(k);
      if (rec) { app.verify.set(k.slice(2), rec); applyOverride(k.slice(2), rec); }
    }
    app.ready = true;
  } catch (e) {
    app.error = e.message || String(e);
  }
  notify();
}

function migrate(st) {
  const base = freshState();
  const out = { ...base, ...st };
  out.settings = { ...base.settings, ...(st.settings || {}) };
  out.settings.meals = { ...base.settings.meals, ...(st.settings?.meals || {}) };
  out.settings.boosters = { ...base.settings.boosters, ...(st.settings?.boosters || {}) };
  out.settings.maxTime = { ...base.settings.maxTime, ...(st.settings?.maxTime || {}) };
  out.settings.groceries = { ...base.settings.groceries, ...(st.settings?.groceries || {}) };
  out.pantryGone = out.pantryGone || {};
  if (!(st.settings?.v >= 3) && st.settings) {
    // version 3: snacks are simple foods and plans use only recipes with published nutrition.
    // Plans made by the previous version get a note asking to re-plan.
    out.settings.publisherOnly = true;
    const nowWs = weekStartOf(new Date(), out.settings.weekStartsOn ?? 1);
    for (const ws of Object.keys(out.plans || {})) if (ws >= nowWs) out.plans[ws].stale = 'update';
    out.settings.v = 3;
  }
  return out;
}

export function plannerState(weekStart = null) {
  const st = { ...app.state, boosters: app.boosters };
  if (weekStart) st.carryIn = { weekStart, lots: carryInFor(weekStart) };
  return st;
}

/**
 * Fresh food left over from last week's plan that is still good (or in the freezer) when this
 * week starts. Follows plans back two weeks; items you said you don't have are dropped.
 */
export function carryInFor(weekStart, depth = 2) {
  const prevWs = addDays(weekStart, -7);
  const prev = app.state.plans[prevWs];
  if (!prev || depth <= 0) return [];
  try {
    const st = { ...app.state, carryIn: { weekStart: prevWs, lots: carryInFor(prevWs, depth - 1) } };
    const sim = simulatePlanGroceries(app.db, st, prev);
    const gone = app.state.pantryGone?.[weekStart] || {};
    return carryOver(sim).filter((l) => !gone[l.pid] && (l.frozen || l.exp >= 0));
  } catch { return []; }
}

/** The grocery simulation behind the groceries screen and the "uses up" hints. */
export function groceriesFor(weekStart, dayFilter = null) {
  const plan = app.state.plans[weekStart];
  if (!plan) return null;
  return simulatePlanGroceries(app.db, plannerState(weekStart), plan, { dayFilter });
}

/** A different snack for one person on one day; the day's meal portions re-balance around it. */
export function changeSnack(weekStart, dayIdx, personId) {
  const plan = app.state.plans[weekStart];
  if (!plan) return null;
  const sn = swapSnack(app.db, plannerState(weekStart), plan, dayIdx, personId);
  save(); notify();
  return sn;
}

export function setPantryGone(weekStart, pid, gone = true) {
  app.state.pantryGone[weekStart] = { ...(app.state.pantryGone[weekStart] || {}), [pid]: gone };
  save(); notify();
}

export const thisWeek = () => weekStartOf(new Date(), app.state?.settings.weekStartsOn ?? 1);

// ------------------------------------------------------------------ planning
export function planFor(weekStart) { return app.state.plans[weekStart] || null; }

export async function generate(weekStart) {
  const old = app.state.plans[weekStart];
  app.state.planSeedCounter = (app.state.planSeedCounter || 0) + 1;
  const plan = generateWeek(app.db, plannerState(weekStart), weekStart, { seedSalt: app.state.planSeedCounter, keepLocked: old });
  app.state.plans[weekStart] = plan;
  recordHistory(plan);
  pruneOldPlans();
  save();
  notify();
  if (app.state.autoVerify) verifyMany(planRecipeIds(plan), weekStart);
  return plan;
}

function recordHistory(plan) {
  app.state.history = (app.state.history || []).filter((h) => h.weekStart !== plan.weekStart);
  app.state.history.push({ weekStart: plan.weekStart, recipeIds: planRecipeIds(plan) });
  app.state.history.sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
  if (app.state.history.length > 26) app.state.history = app.state.history.slice(-26);
}

function pruneOldPlans() {
  const keep = new Set(Object.keys(app.state.plans).sort().slice(-8));
  for (const k of Object.keys(app.state.plans)) if (!keep.has(k)) delete app.state.plans[k];
}

function snapshot(id) {
  const r = app.db.get(id);
  return r ? { title: r.title, cuisine: r.cuisine, proteins: r.proteins, keyIngredients: r.keyIngredients } : null;
}
function fb(id) {
  if (!app.state.feedback[id]) app.state.feedback[id] = { snapshot: snapshot(id) };
  if (!app.state.feedback[id].snapshot) app.state.feedback[id].snapshot = snapshot(id);
  return app.state.feedback[id];
}

/**
 * Decline a planned meal. mode: 'notNow' | 'never' | 'browse'
 * Replaces it right away with the alternative that keeps everyone's macros closest to target.
 */
export function decline(weekStart, itemKey, mode) {
  const plan = app.state.plans[weekStart];
  const f = findItem(plan, itemKey);
  if (!f) return null;
  const src = f.item.leftoverFrom ? findItem(plan, f.item.leftoverFrom) : f;
  const oldId = src.item.recipeId;
  const before = JSON.parse(JSON.stringify(plan));
  if (mode === 'never') fb(oldId).never = true;
  if (mode === 'notNow') { const x = fb(oldId); x.notNowUntil = addDays(weekStart, 28); x.notNowCount = (x.notNowCount || 0) + 1; }
  app.state.swapCounter = (app.state.swapCounter || 0) + 1;
  const res = swapItem(app.db, plannerState(weekStart), plan, src.item.key, { seedSalt: app.state.swapCounter });
  recordHistory(plan);
  app.lastSwap = { weekStart, itemKey: res.itemKey || src.item.key, oldId, newId: src.item.recipeId, mode, alternatives: res.alternatives.map((a) => a.id), before };
  save();
  notify();
  if (app.state.autoVerify) verifyMany([src.item.recipeId], weekStart);
  return app.lastSwap;
}

export function undoSwap() {
  const s = app.lastSwap;
  if (!s) return;
  app.state.plans[s.weekStart] = s.before;
  const x = app.state.feedback[s.oldId];
  if (x) { if (s.mode === 'never') delete x.never; if (s.mode === 'notNow') { delete x.notNowUntil; x.notNowCount = Math.max(0, (x.notNowCount || 1) - 1); } }
  recordHistory(s.before);
  app.lastSwap = null;
  save();
  notify();
}

export function choose(weekStart, itemKey, recipeId) {
  const plan = app.state.plans[weekStart];
  placeRecipe(app.db, plannerState(weekStart), plan, itemKey, recipeId);
  recordHistory(plan);
  if (app.lastSwap && app.lastSwap.itemKey === itemKey) app.lastSwap.newId = recipeId;
  save();
  notify();
  if (app.state.autoVerify) verifyMany([recipeId], weekStart);
}

export function toggleLock(weekStart, itemKey) {
  const f = findItem(app.state.plans[weekStart], itemKey);
  if (!f) return;
  f.item.locked = !f.item.locked;
  save(); notify();
}

export function rebalanceAll() {
  for (const ws of Object.keys(app.state.plans)) {
    if (ws < thisWeek()) continue;
    try { rebalance(app.db, plannerState(ws), app.state.plans[ws]); } catch { /* plan shape changed; user re-plans */ }
  }
}

// ------------------------------------------------------------------ feedback
export function toggleLike(id) {
  const x = fb(id);
  x.liked = !x.liked;
  if (x.liked) delete x.never;
  save(); notify();
  return x.liked;
}
export function rate(id, stars) { const x = fb(id); x.rating = stars; if (stars >= 4) x.liked = true; save(); notify(); }
export function setNever(id, on) { const x = fb(id); x.never = !!on; if (on) x.liked = false; save(); notify(); }
export function markCooked(weekStart, itemKey, on) {
  const plan = app.state.plans[weekStart];
  const f = findItem(plan, itemKey);
  if (!f) return;
  app.state.cooked[weekStart] = app.state.cooked[weekStart] || {};
  const was = !!app.state.cooked[weekStart][itemKey];
  app.state.cooked[weekStart][itemKey] = !!on;
  if (on && !was && !f.item.leftoverFrom) { const x = fb(f.item.recipeId); x.cookedCount = (x.cookedCount || 0) + 1; x.lastCooked = Date.now(); }
  save(); notify();
}
export function isCooked(weekStart, itemKey) { return !!app.state.cooked[weekStart]?.[itemKey]; }

// ------------------------------------------------------------------ settings
export function updateSettings(mutator, { rebalancePlans = true } = {}) {
  const before = JSON.stringify(skeletonKey(app.state.settings));
  mutator(app.state.settings);
  const after = JSON.stringify(skeletonKey(app.state.settings));
  if (before !== after) {
    // meal structure changed: future plans no longer fit; keep them until the user re-plans
    for (const ws of Object.keys(app.state.plans)) if (ws >= thisWeek()) app.state.plans[ws].stale = true;
  } else if (rebalancePlans) rebalanceAll();
  save(); notify();
}
function skeletonKey(s) {
  return { meals: Object.fromEntries(Object.entries(s.meals).map(([k, v]) => [k, [v.on, v.shared, !!v.leftovers]])), people: s.people.map((p) => p.id), days: s.planDays };
}

// ------------------------------------------------------------------ source verification
const VERIFY_MAX_AGE = 30 * 864e5;

export function verification(id) { return app.verify.get(id) || null; }

function applyOverride(id, v) {
  const r = app.db.byId.get(id);
  if (!r || r.source === 2) return false;
  const prev = app.db.overrides.get(id);
  const o = {};
  if (v && (v.status === 'verified')) {
    if (v.image) o.image = v.image;
    if (v.totalTime && !r.totalTime) o.totalTime = v.totalTime;
    const y = v.yield;
    const n = v.nutrition;
    const plausibleYield = y && y >= 1 && y <= 48;
    const atwater = n ? 4 * n.p + 4 * n.c + 9 * n.f : 0;
    const plausibleN = n && n.kcal > 40 && n.kcal < 3000 && Math.abs(atwater - n.kcal) <= Math.max(0.3 * n.kcal, 50);
    if (v.ingredients?.length) {
      o.pu = perishableUsage(v.ingredients);
      // the publisher's current list can only add allergens (or remove a diet tag), never clear one
      const t = dietBitsOf(v.ingredients);
      if ((r.allergens | t.allergens) !== r.allergens) o.allergens = r.allergens | t.allergens;
      if ((r.diet & t.diet) !== r.diet) o.diet = r.diet & t.diet;
    }
    if (plausibleN && plausibleYield) {
      o.kcal = n.kcal; o.p = n.p; o.c = n.c; o.f = n.f; o.servings = y; o.servingsEstimated = false; o.nutritionEstimated = false; o.nutritionFromPage = true;
    } else if (plausibleYield && r.servingsEstimated) {
      const k = r.servings / y;
      o.kcal = r.kcal * k; o.p = r.p * k; o.c = r.c * k; o.f = r.f * k; o.servings = y; o.servingsEstimated = false;
    }
  }
  app.db.setOverride(id, Object.keys(o).length ? o : null);
  const changed = JSON.stringify([prev?.kcal, prev?.p, prev?.servings]) !== JSON.stringify([o.kcal, o.p, o.servings]);
  return changed && (o.kcal != null || prev?.kcal != null);
}

export async function verifyRecipe(id, { force = false } = {}) {
  const r = app.db.byId.get(id);
  if (!r || r.source === 2) return null;
  const cur = app.verify.get(id);
  if (!force && cur && cur.status === 'verified' && Date.now() - cur.checkedAt < VERIFY_MAX_AGE) return cur;
  if (!bridge.hasNative()) return cur || { status: 'unavailable', reason: 'Source checks run inside the Android app.' };
  if (app.verifying.has(id)) return cur;
  app.verifying.add(id);
  notify();
  try {
    const page = await bridge.fetchPage(r.url);
    const det = await app.db.details(id);
    const res = verifyPage(r, det?.ing || [], page);
    const pr = res.page || (page.jsonld ? extractRecipe(page.jsonld) : null);
    const rec = {
      status: res.status, reason: res.reason, titleScore: res.titleScore, ingScore: res.ingScore, checkedAt: Date.now(),
      url: page.finalUrl || r.url, httpStatus: page.status || null,
      title: pr?.name || page.title || '', yield: pr?.yield || null, yieldText: pr?.yieldText || '',
      ingredients: pr?.ingredients || [], instructions: pr?.instructions || [], nutrition: pr?.nutrition || null,
      image: pr?.image || page.ogImage || null, totalTime: pr?.totalTime || null, author: pr?.author || '',
    };
    if (rec.status === 'unreachable' && cur && cur.status === 'verified') { app.verifying.delete(id); notify(); return cur; } // keep last good check when offline
    app.verify.set(id, rec);
    await kvSet(`v:${id}`, rec);
    // pages that disappeared or no longer match are kept out of future plans
    if (rec.status === 'gone' || rec.status === 'mismatch') fb(id).sourceIssue = rec.status;
    else if (rec.status === 'verified' && app.state.feedback[id]) { delete app.state.feedback[id].sourceIssue; app.state.feedback[id].verifiedOnPhoneAt = rec.checkedAt; }
    const changed = applyOverride(id, rec);
    if (changed) rebalanceAll();
    save();
    return rec;
  } finally {
    app.verifying.delete(id);
    notify();
  }
}

let queue = Promise.resolve();
export function verifyMany(ids) {
  if (!bridge.hasNative()) return;
  for (const id of ids) {
    queue = queue.then(() => verifyRecipe(id).catch(() => null)).then(() => new Promise((r) => setTimeout(r, 900)));
  }
}

/** Ingredient lines to show/shop: the publisher's current list once verified, else the dataset's. */
export async function ingredientLines(id) {
  const v = app.verify.get(id);
  if (v && v.status === 'verified' && v.ingredients?.length) return v.ingredients;
  const d = await app.db.details(id);
  return d?.ing || [];
}
export async function instructionLines(id) {
  const d = await app.db.details(id);
  if (d?.ins?.length) return { steps: d.ins, from: 'dataset' };
  const v = app.verify.get(id);
  if (v && v.status === 'verified' && v.instructions?.length) return { steps: v.instructions, from: 'page' };
  return { steps: [], from: null };
}

// ------------------------------------------------------------------ import from a link
export async function fetchForImport(url) {
  if (!/^https?:\/\//i.test(url)) return { error: 'Paste a full link that starts with https://' };
  const page = await bridge.fetchPage(url);
  if (page.unsupported) return { error: 'Importing from a link works inside the Android app.' };
  if (page.error) return { error: `Couldn't load that page: ${page.error}` };
  if (page.status >= 400) return { error: `That page returned an error (HTTP ${page.status}).` };
  const r = extractRecipe(page.jsonld || []);
  if (!r) return { error: "That page doesn't include recipe data this app can read." };
  return { recipe: r, url: page.finalUrl || url };
}

export function saveImported(pr, url, { meals, cuisine, macros }) {
  const n = macros || pr.nutrition;
  const id = `u${uid('')}`;
  const rec = {
    id, title: pr.name || 'Imported recipe', source: 2, sourceName: hostOf(url), url,
    servings: pr.yield || 4, servingsEstimated: !pr.yield, kcal: +n.kcal, p: +n.p, c: +n.c, f: +n.f,
    nutritionEstimated: !pr.nutrition, coverage: 100, crossCheck: null, totalTime: pr.totalTime || 0, prepTime: pr.prepTime || 0, cookTime: pr.cookTime || 0,
    rating: pr.rating, ratingCount: pr.ratingCount || 0, meals: meals.reduce((b, m) => b | MEAL_BITS[m], 0), cuisine: cuisine || 'Other',
    proteins: [], ...dietBitsOf(pr.ingredients), keyIngredients: [], nIngredients: pr.ingredients.length, flags: 0, shard: -1,
    ingredients: pr.ingredients, instructions: pr.instructions, image: pr.image, imported: true, pu: perishableUsage(pr.ingredients),
  };
  app.state.imported.push(rec);
  app.db.addImported(rec);
  fb(id).liked = true;
  save(); notify();
  return rec;
}
/** Diet and allergen bits for an imported recipe, tagged by the same rules as the built-in library. */
function dietBitsOf(lines) {
  const d = dietAndAllergens(lines || []);
  return {
    diet: Object.entries(DIET_BITS).reduce((b, [k, v]) => (d[k] ? b | v : b), 0),
    allergens: d.allergens.reduce((b, x) => b | (ALLERGEN_BITS[x] || 0), 0),
  };
}
export function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'web'; } }
export function deleteImported(id) {
  app.state.imported = app.state.imported.filter((r) => r.id !== id);
  app.db.byId.delete(id);
  app.db.list = app.db.list.filter((r) => r.id !== id);
  delete app.state.feedback[id];
  save(); notify();
}

// ------------------------------------------------------------------ backup
export function backupJSON() {
  return JSON.stringify({ app: 'two-plates', exportedAt: new Date().toISOString(), state: app.state }, null, 0);
}
export async function restoreBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('That backup is not valid JSON.'); }
  if (!data || !data.state || !data.state.settings) throw new Error("That file isn't a Two Plates backup.");
  app.state = migrate(data.state);
  for (const r of app.state.imported || []) if (!app.db.byId.has(r.id)) app.db.addImported(r);
  await kvSet('state', app.state);
  scheduleNativeBackup(() => ({ state: app.state }));
  notify();
}
export async function resetEverything() {
  for (const k of await kvKeys('')) await kvDel(k);
  app.verify.clear();
  app.db.overrides.clear();
  app.state = freshState();
  await kvSet('state', app.state);
  scheduleNativeBackup(() => ({ state: app.state }));
  notify();
}

export function availableCount() {
  const f = makeFilter(app.state.settings, app.state.feedback);
  let n = 0;
  for (const r of app.db.list) if (f(app.db.get(r.id))) n++;
  return n;
}
