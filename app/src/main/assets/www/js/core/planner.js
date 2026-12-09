// Weekly meal planner: picks real recipes for every meal slot, sizes each person's portion so
// their day hits their macro targets, keeps week-to-week variety, resurfaces favourites, and
// swaps any declined meal for the best macro-preserving alternative.
import { MEAL_BITS, DIET_BITS, ALLERGEN_BITS, bayesRating, macroSplit } from './db.js';
import { solvePerson, solveDay, objective, relErrors, DEFAULT_WEIGHTS, PROTEIN_FIRST_WEIGHTS, MACROS } from './solver.js';
import { formatQty } from './ingredients.js';
import { mulberry32, hashString, addDays, isWeekend, weeksBetween, weightedSample } from './util.js';
import { simulateGroceries, groceryCost, availableOn, costBreakdown, summarizeGroceries, refSize, PERISHABLE_BY_ID } from './perishables.js';

export const MEAL_ORDER = ['breakfast', 'lunch', 'dinner', 'snack'];
export const DEFAULT_SHARES = { breakfast: 0.25, lunch: 0.3, dinner: 0.35, snack: 0.1 };

export function defaultSettings() {
  return {
    people: [
      { id: 'p1', name: 'Me', targets: { kcal: 2300, p: 170, c: 230, f: 75 } },
      { id: 'p2', name: 'Partner', targets: { kcal: 1800, p: 130, c: 180, f: 60 } },
    ],
    meals: {
      breakfast: { on: true, shared: true, share: 0.25 },
      lunch: { on: true, shared: true, leftovers: true, share: 0.3 },
      dinner: { on: true, shared: true, share: 0.35 },
      snack: { on: true, shared: false, share: 0.1 }, // simple foods (yogurt, fruit, nuts...), not recipes
    },
    planDays: 7,
    weekStartsOn: 1,
    diet: 'any',
    glutenFree: false,
    dairyFree: false,
    allergies: [],
    avoid: [],
    maxTime: { weeknight: 50, weekend: 120 },
    publisherOnly: true, // only recipes whose publisher lists nutrition; estimates can be far off
    favoritesPerWeek: 2,
    cooldownWeeks: 4,
    favoriteCooldownWeeks: 2,
    maxSameCuisine: 2,
    maxSameProtein: 3,
    repeatBreakfast: false,
    priority: 'balanced',
    tolerance: 0.05,
    minRating: 4.0,
    boosters: { enabled: true, maxPerDay: 2, allowed: null }, // with snacks on, used only on days that would miss their targets
    likedCuisines: [],
    avoidCuisines: [],
    unplanned: 0, // fraction of each person's day intentionally left for food outside the plan
    // groceries: plan around real package sizes so what you buy gets used before it spoils
    groceries: { store: 'ss', trips: 1, midweekDay: 3, strictness: 'balanced', freezer: true },
    v: 3,
  };
}

// ------------------------------------------------------------------ filtering
export function makeFilter(settings, feedback = {}) {
  const avoidRx = (settings.avoid || []).map((w) => w.trim().toLowerCase()).filter(Boolean);
  let allergyMask = 0;
  for (const a of settings.allergies || []) allergyMask |= ALLERGEN_BITS[a] || 0;
  if (settings.glutenFree) allergyMask |= ALLERGEN_BITS.gluten;
  if (settings.dairyFree) allergyMask |= ALLERGEN_BITS.dairy;
  const dietBit = settings.diet && settings.diet !== 'any' ? DIET_BITS[settings.diet] : 0;
  const avoidCuisines = new Set(settings.avoidCuisines || []);
  return (r) => {
    if (r.flags & 1) return false; // nutrition failed cross-check
    if (dietBit && !(r.diet & dietBit)) return false;
    if (allergyMask && (r.allergens & allergyMask)) return false;
    if (settings.publisherOnly && r.nutritionEstimated) return false;
    if (avoidCuisines.has(r.cuisine)) return false;
    if (r.rating != null && r.ratingCount >= 5 && r.rating < (settings.minRating ?? 0)) return false;
    const fb = feedback[r.id];
    if (fb && (fb.never || fb.sourceIssue)) return false;
    if (avoidRx.length) {
      const hay = `${r.title} ${r.keyIngredients.join(' ')}`.toLowerCase();
      if (avoidRx.some((w) => hay.includes(w))) return false;
    }
    return true;
  };
}

/** Ingredient-level avoid check (needs details); used when a candidate is about to be chosen. */
export function violatesAvoid(lines, avoid) {
  const words = (avoid || []).map((w) => w.trim().toLowerCase()).filter(Boolean);
  if (!words.length || !lines) return false;
  const text = lines.join(' | ').toLowerCase();
  return words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text));
}

// ------------------------------------------------------------------ preferences
export function learnFromFeedback(state) {
  // rebuild affinities from feedback history (deterministic, so edits/undo stay consistent)
  const aff = { cuisine: {}, protein: {}, ing: {} };
  const bump = (obj, k, v) => { if (!k) return; obj[k] = Math.max(-2.5, Math.min(2.5, (obj[k] || 0) + v)); };
  for (const [id, fb] of Object.entries(state.feedback || {})) {
    const r = fb.snapshot;
    if (!r) continue;
    let v = 0;
    if (fb.liked) v += 1;
    if (fb.rating) v += (fb.rating - 3) * 0.5;
    if (fb.never) v -= 1.2;
    if (fb.notNowCount) v -= 0.15 * Math.min(fb.notNowCount, 3);
    if (fb.cookedCount) v += 0.1 * Math.min(fb.cookedCount, 5);
    if (!v) continue;
    bump(aff.cuisine, r.cuisine, v * 0.5);
    for (const p of (r.proteins || []).slice(0, 1)) bump(aff.protein, p, v * 0.4);
    for (const k of (r.keyIngredients || []).slice(0, 4)) bump(aff.ing, k, v * 0.25);
  }
  return aff;
}

export function priorScore(r, ctx) {
  let s = 0.8 * (bayesRating(r) - 4.2);
  const a = ctx.affinity;
  if (a) {
    s += 0.3 * (a.cuisine[r.cuisine] || 0);
    if (r.proteins[0]) s += 0.25 * (a.protein[r.proteins[0]] || 0);
    let ki = 0;
    for (const k of r.keyIngredients.slice(0, 4)) ki += a.ing[k] || 0;
    s += 0.12 * ki;
  }
  if (ctx.settings.likedCuisines?.includes(r.cuisine)) s += 0.35;
  const fb = ctx.feedback[r.id];
  if (fb?.liked) s += 0.6;
  if (fb?.rating) s += 0.2 * (fb.rating - 3);
  if (!ctx.everPlanned.has(r.id)) s += 0.15; // novelty
  if (r.nutritionEstimated) s -= 0.15;
  if (ctx.targetSplit) {
    const sp = macroSplit(r);
    const d = Math.abs(sp.p - ctx.targetSplit.p) + Math.abs(sp.c - ctx.targetSplit.c) + Math.abs(sp.f - ctx.targetSplit.f);
    s -= 2.2 * d;
  }
  return s;
}

function weightsFor(settings) { return settings.priority === 'protein' ? PROTEIN_FIRST_WEIGHTS : DEFAULT_WEIGHTS; }

function targetSplitOf(people) {
  let p = 0, c = 0, f = 0;
  for (const pe of people) {
    const t = pe.targets; const kc = Math.max(4 * t.p + 4 * t.c + 9 * t.f, 1);
    p += (4 * t.p) / kc; c += (4 * t.c) / kc; f += (9 * t.f) / kc;
  }
  const n = people.length || 1;
  return { p: p / n, c: c / n, f: f / n };
}

/** Share of the day each planned meal should roughly carry (normalised over enabled meals). */
export function mealShare(settings, meal) {
  let sum = 0;
  for (const m of MEAL_ORDER) if (settings.meals[m]?.on) sum += settings.meals[m].share ?? DEFAULT_SHARES[m];
  return (settings.meals[meal]?.share ?? DEFAULT_SHARES[meal]) / (sum || 1);
}
/** Planned-meal targets for a person: daily targets minus any room left for unplanned food. */
export function plannedTargets(settings, person) {
  const k = 1 - Math.min(0.6, Math.max(0, settings.unplanned || 0));
  const t = person.targets;
  return { kcal: t.kcal * k, p: t.p * k, c: t.c * k, f: t.f * k };
}

// ------------------------------------------------------------------ context
export function makeContext(db, state, weekStart, seedSalt = 0) {
  const settings = state.settings;
  const feedback = state.feedback || {};
  const filter = makeFilter(settings, feedback);
  const everPlanned = new Set();
  const recent = new Map(); // id -> weeks ago
  for (const h of state.history || []) {
    const ago = weeksBetween(h.weekStart, weekStart);
    if (ago <= 0) continue; // only past weeks
    for (const id of h.recipeIds) { everPlanned.add(id); if (!recent.has(id) || recent.get(id) > ago) recent.set(id, ago); }
  }
  const affinity = learnFromFeedback(state);
  const seed = hashString(`${weekStart}:${seedSalt}:${state.planSeedCounter || 0}`);
  const rand = mulberry32(seed);
  const pools = {};
  const boosterList = (state.boosters || []).filter((b) => boosterAllowed(b, settings));
  const snackOptions = settings.meals.snack?.on ? snackOptionsFor(state.boosters || [], settings) : [];
  return { db, state, settings, feedback, filter, everPlanned, recent, affinity, rand, seed, pools, weekStart, boosterList, snackOptions, realSnacks: false, weights: weightsFor(settings), targetSplit: targetSplitOf(settings.people), groc: groceryContext(state, weekStart) };
}

export function boosterAllowed(b, settings) {
  if (b.snackOnly) return false;
  if (!settings.boosters?.enabled) return false;
  const allowed = settings.boosters.allowed;
  if (allowed ? !allowed[b.id] : !b.defaultOn) return false;
  if (settings.diet === 'vegetarian' && !b.vegetarian) return false;
  if (settings.diet === 'vegan' && !b.vegan) return false;
  if (settings.diet === 'pescatarian' && !b.pescatarian) return false;
  if (settings.glutenFree && !b.glutenFree) return false;
  if (settings.dairyFree && !b.dairyFree) return false;
  for (const a of settings.allergies || []) if (b.allergens?.includes(a)) return false;
  for (const w of settings.avoid || []) if (w && b.name.toLowerCase().includes(w.toLowerCase())) return false;
  return true;
}

function poolFor(ctx, meal, weekend) {
  const key = `${meal}:${weekend ? 'we' : 'wd'}`;
  if (ctx.pools[key]) return ctx.pools[key];
  const s = ctx.settings;
  const maxT = weekend ? s.maxTime.weekend : s.maxTime.weeknight;
  const bit = MEAL_BITS[meal];
  const list = [];
  for (const r0 of ctx.db.list) {
    if (!(r0.meals & bit)) continue;
    const r = ctx.db.get(r0.id);
    if (!ctx.filter(r)) continue;
    if (maxT && r.totalTime && r.totalTime > maxT) continue;
    const ago = ctx.recent.get(r.id);
    const fav = ctx.feedback[r.id]?.liked;
    const cooldown = fav ? s.favoriteCooldownWeeks : s.cooldownWeeks;
    if (ago != null && ago <= cooldown && !(meal === 'breakfast' && s.repeatBreakfast)) continue;
    if (ctx.feedback[r.id]?.notNowUntil && ctx.feedback[r.id].notNowUntil > ctx.weekStart) continue;
    list.push(r);
  }
  const scores = list.map((r) => priorScore(r, { ...ctx, targetSplit: ctx.targetSplit }));
  ctx.pools[key] = { list, scores, weights: scores.map((x) => Math.exp(x / 0.6)) };
  return ctx.pools[key];
}

// ------------------------------------------------------------------ plan skeleton
export function skeleton(settings, weekStart) {
  const days = [];
  const people = settings.people.map((p) => p.id);
  for (let d = 0; d < settings.planDays; d++) {
    const date = addDays(weekStart, d);
    const items = [];
    for (const meal of MEAL_ORDER) {
      const ms = settings.meals[meal];
      if (!ms?.on) continue;
      if (meal === 'snack') continue; // snacks are simple foods picked per person (day.snacks), not recipes
      if (ms.shared) items.push({ key: `d${d}-${meal}`, meal, eaters: [...people], recipeId: null, portions: {} });
      else for (const pid of people) items.push({ key: `d${d}-${meal}-${pid}`, meal, eaters: [pid], recipeId: null, portions: {} });
    }
    days.push({ date, items, boosters: {}, totals: {}, errors: {} });
  }
  // leftovers: lunch on day d+1 = dinner from day d (shared lunch & dinner only)
  if (settings.meals.lunch?.on && settings.meals.lunch.leftovers && settings.meals.lunch.shared && settings.meals.dinner?.on && settings.meals.dinner.shared) {
    for (let d = 1; d < days.length; d++) {
      const lunch = days[d].items.find((it) => it.meal === 'lunch');
      const dinner = days[d - 1].items.find((it) => it.meal === 'dinner');
      if (lunch && dinner) { lunch.leftoverFrom = dinner.key; dinner.leftoverFor = lunch.key; }
    }
  }
  return { weekStart, days, createdAt: Date.now(), version: 1 };
}

export function findItem(plan, key) {
  for (let d = 0; d < plan.days.length; d++) {
    const it = plan.days[d].items.find((x) => x.key === key);
    if (it) return { day: d, item: it };
  }
  return null;
}

// ------------------------------------------------------------------ day evaluation
// Portions: each meal should stay near its share of the day (breakfast 25%, lunch 30%, dinner 35%,
// snack 10%). The day is solved with tight portions first; only if that misses the targets do portions
// get more room, and only then an add-on. Without this, the numbers get hit with a 200-kcal lunch and
// an 850-kcal dinner.
const TIGHT = { lo: 0.7, hi: 1.4, lambda: 0.6 };
const LOOSE = { lo: 0.55, hi: 1.7, lambda: 0.12 };
const PORTION_BALANCE = TIGHT.lambda;
const BALANCE_W = 0.08; // planning score: prefer recipes whose normal portions fit the meal
function dishFor(ctx, recipe, person, meal, items, band = TIGHT) {
  const t = plannedTargets(ctx.settings, person);
  const share = mealShare(ctx.settings, meal);
  const kcal = Math.max(recipe.kcal, 1);
  const x0 = (t.kcal * share) / kcal;
  const lo = Math.max(0.25, x0 * band.lo);
  const hi = Math.min(5, Math.max(lo + 0.1, x0 * band.hi));
  return { m: { kcal: recipe.kcal, p: recipe.p, c: recipe.c, f: recipe.f }, lo, hi, x0: Math.min(Math.max(x0, lo), hi) };
}

/** Solves portions + boosters (and each person's snack) for one day. Mutates and returns the day. */
export function solveDayPlan(ctx, plan, dayIdx) {
  const day = plan.days[dayIdx];
  const s = ctx.settings;
  let obj = 0;
  day.boosters = {}; day.totals = {}; day.errors = {};
  // plans made before snacks became simple foods may still have a snack recipe: keep those as they are
  const snackFoods = !!s.meals.snack?.on && ctx.snackOptions.length > 0 && !day.items.some((it) => it.meal === 'snack' && it.recipeId);
  if (snackFoods && ctx.realSnacks) day.snacks = {};
  if (!snackFoods) delete day.snacks;
  for (const person of s.people) {
    const items = day.items.filter((it) => it.eaters.includes(person.id) && it.recipeId);
    const recipes = items.map((it) => ctx.db.get(it.recipeId));
    const dishes = items.map((it, i) => dishFor(ctx, recipes[i], person, it.meal, items, TIGHT));
    const target = plannedTargets(s, person);
    let snack = null;
    if (snackFoods) {
      const fixed = ctx.fixedSnacks?.get(`${dayIdx}:${person.id}`);
      const fo = fixed && ctx.snackOptions.find((o) => o.id === fixed.id);
      if (ctx.realSnacks && fo) snack = { id: fo.id, size: Math.min(fixed.size || 0, fo.sizes.length - 1), m: fo.sizes[Math.min(fixed.size || 0, fo.sizes.length - 1)] };
      else if (ctx.realSnacks) snack = chooseSnack(ctx, plan, dayIdx, person, dishes, target);
      else snack = { m: virtualSnack(s, target) }; // while recipes are being picked: a snack-sized share of each macro
    }
    const t2 = snack ? minusMacros(target, snack.m) : target;
    const boosters = (s.boosters?.enabled ? ctx.boosterList : []).map((b) => ({ id: b.id, m: { kcal: b.kcal, p: b.p, c: b.c, f: b.f }, max: b.kind === 'fat' ? 1.5 : 2, step: 0.5, cost: 0.0012 }));
    // tight portions first; more room only if that misses; an add-on (one at most with a snack) only after that
    const tol = s.tolerance || 0.05;
    const misses = (e) => {
      const full = snack ? relErrors(plusMacros(solvedTotals(e, t2), snack.m), target) : e;
      return Math.abs(full.kcal) > tol || Math.abs(full.p) > Math.max(tol, 8 / Math.max(person.targets.p, 1)) || Math.abs(full.c) > tol * 2 || Math.abs(full.f) > tol * 2;
    };
    let res = solvePerson({ target: t2, dishes, boosters: [], weights: ctx.weights, tolerance: tol, lambdaPortion: TIGHT.lambda });
    if (misses(res.err)) {
      const loose = items.map((it, i) => dishFor(ctx, recipes[i], person, it.meal, items, LOOSE));
      res = solvePerson({ target: t2, dishes: loose, boosters, weights: ctx.weights, maxBoosters: snack ? 1 : (s.boosters?.maxPerDay ?? 2), tolerance: tol, needBoost: misses, lambdaPortion: LOOSE.lambda });
    }
    items.forEach((it, i) => { it.portions[person.id] = res.x[i]; });
    day.boosters[person.id] = res.used.map((b, i) => ({ id: b.id, servings: res.y[i] }));
    const totals = snack ? plusMacros(res.totals, snack.m) : res.totals;
    day.totals[person.id] = totals;
    day.errors[person.id] = relErrors(totals, target);
    if (snack && ctx.realSnacks) day.snacks[person.id] = { id: snack.id, size: snack.size, kcal: Math.round(snack.m.kcal), p: round1(snack.m.p), c: round1(snack.m.c), f: round1(snack.m.f) };
    const boosterCost = res.used.reduce((a, b, i) => a + (b.cost ?? 0.0015) * res.y[i], 0);
    const balance = dishes.reduce((a, d, i) => a + ((res.x[i] - d.x0) / Math.max(d.x0, 0.05)) ** 2, 0);
    obj += objective(totals, target, ctx.weights) + boosterCost + BALANCE_W * balance;
  }
  day.obj = obj;
  return day;
}

// ------------------------------------------------------------------ snacks: simple foods, no cooking
// Each option is a familiar snack in two or three sizes; amounts are in servings of the foods in
// data/boosters.json (USDA values), so "1 apple + 1 Tbsp peanut butter" has real numbers behind it.
export const SNACKS = [
  { id: 'yogurt-berries', name: 'Greek yogurt with blueberries', sizes: [[['greek-yogurt', 0.75], ['blueberries', 0.5]], [['greek-yogurt', 1], ['blueberries', 0.5]], [['greek-yogurt', 1.5], ['blueberries', 0.75]]] },
  { id: 'yogurt-strawberries', name: 'Greek yogurt with strawberries', sizes: [[['greek-yogurt', 0.75], ['strawberries', 0.5]], [['greek-yogurt', 1], ['strawberries', 0.75]], [['greek-yogurt', 1.5], ['strawberries', 1]]] },
  { id: 'apple-pb', name: 'Apple with peanut butter', sizes: [[['apple', 1], ['peanut-butter', 0.5]], [['apple', 1], ['peanut-butter', 1]]] },
  { id: 'banana-pb', name: 'Banana with peanut butter', sizes: [[['banana', 1], ['peanut-butter', 0.5]], [['banana', 1], ['peanut-butter', 1]]] },
  { id: 'hummus-carrots', name: 'Hummus with baby carrots', sizes: [[['hummus', 1], ['baby-carrots', 1]], [['hummus', 1.333], ['baby-carrots', 1]], [['hummus', 2], ['baby-carrots', 1.5]]] },
  { id: 'hummus-cucumber', name: 'Hummus with cucumber slices', sizes: [[['hummus', 1], ['cucumber', 1]], [['hummus', 2], ['cucumber', 1]]] },
  { id: 'cottage-berries', name: 'Cottage cheese with blueberries', sizes: [[['cottage-cheese', 1], ['blueberries', 0.5]], [['cottage-cheese', 2], ['blueberries', 0.5]]] },
  { id: 'eggs', name: 'Hard-boiled eggs', sizes: [[['boiled-eggs', 1]], [['boiled-eggs', 1.5]]] },
  { id: 'cheese-apple', name: 'String cheese and an apple', sizes: [[['string-cheese', 0.5], ['apple', 1]], [['string-cheese', 1], ['apple', 1]]] },
  { id: 'almonds', name: 'Almonds', sizes: [[['almonds', 0.75]], [['almonds', 1]], [['almonds', 1.5]]] },
  { id: 'orange-almonds', name: 'An orange and almonds', sizes: [[['orange', 1], ['almonds', 0.5]], [['orange', 1], ['almonds', 1]]] },
  { id: 'jerky', name: 'Beef jerky', sizes: [[['jerky', 1]], [['jerky', 1.5]]] },
  { id: 'edamame', name: 'Edamame', sizes: [[['edamame', 0.75]], [['edamame', 1]]] },
  { id: 'turkey-cheese', name: 'Turkey and cheddar roll-ups', sizes: [[['turkey-slices', 0.67], ['cheddar', 0.5]], [['turkey-slices', 1], ['cheddar', 0.5]]] },
  { id: 'crackers-cheese', name: 'Whole-wheat crackers and cheddar', sizes: [[['wheat-crackers', 0.5], ['cheddar', 0.75]], [['wheat-crackers', 1], ['cheddar', 1]]] },
  { id: 'popcorn', name: 'Air-popped popcorn', sizes: [[['popcorn', 1]], [['popcorn', 1.5]], [['popcorn', 2]]] },
  { id: 'rice-cakes-pb', name: 'Rice cakes with peanut butter', sizes: [[['rice-cakes', 1], ['peanut-butter', 0.5]], [['rice-cakes', 1], ['peanut-butter', 1]]] },
  { id: 'grapes-cheese', name: 'Grapes and string cheese', sizes: [[['grapes', 1], ['string-cheese', 0.5]], [['grapes', 1], ['string-cheese', 1]]] },
  { id: 'pear-cheese', name: 'A pear and cheddar', sizes: [[['pear', 1], ['cheddar', 0.5]], [['pear', 1], ['cheddar', 1]]] },
  { id: 'celery-pb', name: 'Celery sticks with peanut butter', sizes: [[['celery', 1], ['peanut-butter', 0.5]], [['celery', 1], ['peanut-butter', 1]]] },
];
export const SNACK_BY_ID = new Map(SNACKS.map((x) => [x.id, x]));

// how to say an amount of each food: [amount per serving in the unit below, unit, plural unit, what it is]
const FOOD_SAY = {
  'greek-yogurt': [1, 'cup', 'cups', 'plain Greek yogurt'], blueberries: [1, 'cup', 'cups', 'blueberries'], strawberries: [1, 'cup', 'cups', 'strawberries'],
  apple: [1, 'apple', 'apples', ''], banana: [1, 'banana', 'bananas', ''], orange: [1, 'orange', 'oranges', ''], pear: [1, 'pear', 'pears', ''],
  'peanut-butter': [2, 'Tbsp', 'Tbsp', 'peanut butter'], hummus: [0.25, 'cup', 'cups', 'hummus'], 'baby-carrots': [1, 'cup', 'cups', 'baby carrots'],
  cucumber: [1, 'cup', 'cups', 'cucumber slices'], celery: [1, 'cup', 'cups', 'celery sticks'], 'cottage-cheese': [0.5, 'cup', 'cups', 'cottage cheese'],
  'boiled-eggs': [2, 'hard-boiled egg', 'hard-boiled eggs', ''], 'string-cheese': [2, 'string cheese', 'string cheeses', ''], almonds: [1, 'oz', 'oz', 'almonds'],
  jerky: [1, 'oz', 'oz', 'beef jerky'], edamame: [1, 'cup', 'cups', 'shelled edamame'], 'turkey-slices': [3, 'oz', 'oz', 'sliced turkey breast'],
  cheddar: [1, 'oz', 'oz', 'cheddar'], 'wheat-crackers': [1, 'oz', 'oz', 'whole-wheat crackers'], popcorn: [3, 'cups', 'cups', 'air-popped popcorn'],
  'rice-cakes': [2, 'rice cake', 'rice cakes', ''], grapes: [1, 'cup', 'cups', 'grapes'],
};
/** "1 Tbsp peanut butter", "2 hard-boiled eggs", "¾ cup plain Greek yogurt" */
export function sayFood(foodId, servings, fallbackName = '') {
  const f = FOOD_SAY[foodId];
  if (!f) return `${formatQty(servings)} × ${fallbackName}`;
  const q = servings * f[0];
  const unit = q > 1 && f[2] ? f[2] : f[1];
  return `${formatQty(q)} ${unit}${f[3] ? ` ${f[3]}` : ''}`;
}
/** Just the amount: "1 ½ cups", "4 apples", "4 Tbsp" (for the grocery list) */
export function sayQty(foodId, servings) {
  const f = FOOD_SAY[foodId];
  if (!f) return `${formatQty(servings)} serving${servings > 1 ? 's' : ''}`;
  const q = servings * f[0];
  return `${formatQty(q)} ${q > 1 && f[2] ? f[2] : f[1]}`;
}
/** The parts of a planned snack: [{ food, servings, text }] */
export function snackParts(sn) {
  const o = sn && SNACK_BY_ID.get(sn.id);
  if (!o) return [];
  return (o.sizes[sn.size] || o.sizes[0]).map(([food, servings]) => ({ food, servings, text: sayFood(food, servings) }));
}

function foodOk(b, settings) {
  if (!b) return false;
  if (settings.diet === 'vegetarian' && !b.vegetarian) return false;
  if (settings.diet === 'vegan' && !b.vegan) return false;
  if (settings.diet === 'pescatarian' && !b.pescatarian) return false;
  if (settings.glutenFree && !b.glutenFree) return false;
  if (settings.dairyFree && !b.dairyFree) return false;
  for (const a of settings.allergies || []) if (b.allergens?.includes(a)) return false;
  for (const w of settings.avoid || []) if (w && w.trim() && b.name.toLowerCase().includes(w.trim().toLowerCase())) return false;
  return true;
}
function snackOptionsFor(foods, settings) {
  const byId = new Map(foods.map((b) => [b.id, b]));
  const out = [];
  for (const o of SNACKS) {
    const used = new Set(o.sizes.flat().map(([id]) => id));
    if (![...used].every((id) => foodOk(byId.get(id), settings))) continue;
    const sizes = o.sizes.map((parts) => {
      const m = { kcal: 0, p: 0, c: 0, f: 0 };
      for (const [id, sv] of parts) { const b = byId.get(id); for (const k of MACROS) m[k] += b[k] * sv; }
      return m;
    });
    out.push({ id: o.id, sizes });
  }
  return out;
}
function virtualSnack(settings, target) {
  const k = mealShare(settings, 'snack');
  return { kcal: target.kcal * k, p: target.p * k, c: target.c * k, f: target.f * k };
}
function solvedTotals(err, t) { return { kcal: t.kcal * (1 + err.kcal), p: t.p * (1 + err.p), c: t.c * (1 + err.c), f: t.f * (1 + err.f) }; }
function minusMacros(t, m) { return { kcal: Math.max(1, t.kcal - m.kcal), p: Math.max(1, t.p - m.p), c: Math.max(1, t.c - m.c), f: Math.max(1, t.f - m.f) }; }
function plusMacros(t, m) { return { kcal: t.kcal + m.kcal, p: t.p + m.p, c: t.c + m.c, f: t.f + m.f }; }
const round1 = (x) => Math.round(x * 10) / 10;

/** Picks the snack (option and size) that fits this person's day best, with some variety across the week. */
function chooseSnack(ctx, plan, dayIdx, person, dishes, target) {
  const goal = target.kcal * mealShare(ctx.settings, 'snack');
  const counts = new Map();
  let yesterday = null;
  plan.days.forEach((d, i) => {
    const sn = d.snacks?.[person.id];
    if (i === dayIdx || !sn) return;
    counts.set(sn.id, (counts.get(sn.id) || 0) + 1);
    if (i === dayIdx - 1) yesterday = sn.id;
  });
  const exclude = ctx.snackExclude?.get(`${dayIdx}:${person.id}`);
  let best = null;
  const consider = (o, si, m, strict) => {
    if (strict && (m.kcal < goal * 0.55 || m.kcal > goal * 1.7)) return;
    const r = solveDay({ target: minusMacros(target, m), dishes, weights: ctx.weights, lambdaPortion: PORTION_BALANCE });
    let sc = objective(plusMacros(r.totals, m), target, ctx.weights);
    sc += 0.002 * ((m.kcal - goal) / Math.max(goal, 1)) ** 2; // a snack should look like a snack
    sc += 0.003 * (counts.get(o.id) || 0) + (yesterday === o.id ? 0.004 : 0); // not the same thing every day
    if (!best || sc < best.sc) best = { id: o.id, size: si, m, sc };
  };
  for (const strict of [true, false]) {
    for (const o of ctx.snackOptions) {
      if (exclude?.has(o.id)) continue;
      o.sizes.forEach((m, si) => consider(o, si, m, strict));
    }
    if (best) break;
  }
  return best;
}

/** Picks a different snack for one person on one day; everyone else keeps theirs. Re-balances the day. */
export function swapSnack(db, state, plan, dayIdx, personId) {
  const ctx = makeContext(db, state, plan.weekStart, 0);
  ctx.realSnacks = true;
  const day = plan.days[dayIdx];
  const key = `${dayIdx}:${personId}`;
  const seen = new Set(plan.snackSeen?.[key] || []);
  const cur = day?.snacks?.[personId];
  if (cur) seen.add(cur.id);
  if (seen.size >= ctx.snackOptions.length) seen.clear();
  ctx.snackExclude = new Map([[key, seen]]);
  ctx.fixedSnacks = new Map(Object.entries(day?.snacks || {}).filter(([pid, sn]) => pid !== personId && sn).map(([pid, sn]) => [`${dayIdx}:${pid}`, sn]));
  solveDayPlan(ctx, plan, dayIdx);
  const now = plan.days[dayIdx].snacks?.[personId] || null;
  plan.snackSeen = { ...(plan.snackSeen || {}), [key]: [...seen, now?.id].filter(Boolean) };
  plan.stats = planStats(plan, ctx.settings);
  return now;
}

// ------------------------------------------------------------------ variety
function varietyPenalty(ctx, plan, dayIdx, cand, item) {
  let pen = 0;
  const s = ctx.settings;
  const isMain = item.meal === 'dinner' || (item.meal === 'lunch' && !item.leftoverFrom);
  let sameCuisine = 0, sameProtein = 0;
  plan.days.forEach((day, d) => day.items.forEach((it) => {
    if (it === item || !it.recipeId || it.leftoverFrom) return;
    if (it.recipeId === cand.id && !(item.meal === 'breakfast' && s.repeatBreakfast)) pen += 50;
    const r = ctx.db.get(it.recipeId);
    if (!r) return;
    const itMain = it.meal === 'dinner' || it.meal === 'lunch';
    if (isMain && itMain) {
      if (r.cuisine === cand.cuisine && cand.cuisine !== 'American') sameCuisine++;
      if (r.cuisine === cand.cuisine && cand.cuisine === 'American') sameCuisine += 0.5;
      if (r.proteins[0] && r.proteins[0] === cand.proteins[0]) {
        sameProtein++;
        if (Math.abs(d - dayIdx) === 1) pen += 0.6; // same protein on consecutive days
      }
      // titles that are near-duplicates ("Chicken Tikka Masala" vs "Easy Chicken Tikka Masala")
      if (tokenOverlap(r.title, cand.title) > 0.6) pen += 2.5;
    }
  }));
  // same day: lunch and dinner shouldn't share protein + cuisine
  for (const it of plan.days[dayIdx].items) {
    if (it === item || !it.recipeId || it.recipeId === cand.id) continue;
    const r = ctx.db.get(it.recipeId);
    if (!r) continue;
    if (r.proteins[0] && r.proteins[0] === cand.proteins[0]) pen += 1.0;
    if (r.cuisine === cand.cuisine && cand.cuisine !== 'American') pen += 0.8;
  }
  // breakfasts/snacks: avoid four kinds of pancakes in one week
  if (!isMain) {
    plan.days.forEach((day) => day.items.forEach((it) => {
      if (it === item || !it.recipeId || it.meal !== item.meal || it.recipeId === cand.id) return;
      const r = ctx.db.get(it.recipeId);
      if (r && tokenOverlap(r.title, cand.title) >= 0.5) pen += 1.5;
      if (r && breakfastKind(r.title) && breakfastKind(r.title) === breakfastKind(cand.title)) pen += 1.2;
    }));
  }
  if (isMain) {
    if (sameCuisine >= s.maxSameCuisine) pen += 3 * (sameCuisine - s.maxSameCuisine + 1);
    if (sameProtein >= s.maxSameProtein) pen += 3 * (sameProtein - s.maxSameProtein + 1);
  }
  return pen;
}

const BREAKFAST_KINDS = ['pancake', 'waffle', 'french toast', 'oat', 'porridge', 'granola', 'omelet', 'omelette', 'frittata', 'quiche', 'scrambl', 'burrito', 'hash', 'muffin', 'crepe', 'smoothie', 'parfait', 'shakshuka', 'strata', 'casserole', 'grits', 'toast', 'sandwich', 'egg'];
function breakfastKind(title) { const t = title.toLowerCase(); return BREAKFAST_KINDS.find((k) => t.includes(k)) || null; }

function tokenOverlap(a, b) {
  const ta = new Set(a.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['easy', 'best', 'with', 'and', 'the', 'quick', 'simple', 'homemade', 'recipe'].includes(w)));
  const tb = new Set(b.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['easy', 'best', 'with', 'and', 'the', 'quick', 'simple', 'homemade', 'recipe'].includes(w)));
  if (!ta.size || !tb.size) return 0;
  let inter = 0; for (const w of ta) if (tb.has(w)) inter++;
  return inter / Math.min(ta.size, tb.size);
}

const MACRO_SCALE = 100; // squared relative error -> score units
const PREF_SCALE = 0.35;

function itemScore(ctx, plan, dayIdx, item, cand) {
  return varietyPenalty(ctx, plan, dayIdx, cand, item) - PREF_SCALE * priorScore(cand, { ...ctx, targetSplit: null });
}

/** Evaluate the day with `cand` placed in `item` (and in its leftover twin). Returns total score. */
function evalWith(ctx, plan, dayIdx, item, cand) {
  const prev = item.recipeId;
  const twin = item.leftoverFor ? findItem(plan, item.leftoverFor) : null;
  const snaps = [snapDay(plan.days[dayIdx]), twin ? snapDay(plan.days[twin.day]) : null];
  item.recipeId = cand.id;
  const twinPrev = twin ? twin.item.recipeId : null;
  if (twin) twin.item.recipeId = cand.id;
  solveDayPlan(ctx, plan, dayIdx);
  let macro = plan.days[dayIdx].obj;
  if (twin) { solveDayPlan(ctx, plan, twin.day); macro += plan.days[twin.day].obj; }
  const score = MACRO_SCALE * macro + itemScore(ctx, plan, dayIdx, item, cand) + groceryTerm(ctx, plan);
  item.recipeId = prev;
  if (twin) twin.item.recipeId = twinPrev;
  restoreDay(plan.days[dayIdx], snaps[0]);
  if (twin) restoreDay(plan.days[twin.day], snaps[1]);
  return score;
}

function snapDay(day) {
  return { p: day.items.map((it) => ({ ...it.portions })), b: day.boosters, t: day.totals, e: day.errors, o: day.obj };
}
function restoreDay(day, sn) {
  day.items.forEach((it, i) => { it.portions = sn.p[i]; });
  day.boosters = sn.b; day.totals = sn.t; day.errors = sn.e; day.obj = sn.o;
}

function candidatesFor(ctx, plan, dayIdx, item, k) {
  const weekend = isWeekend(plan.days[dayIdx].date);
  const meal = item.meal;
  const pool = poolFor(ctx, meal, weekend);
  if (!pool.list.length) return [];
  const used = new Set();
  plan.days.forEach((day) => day.items.forEach((it) => { if (it.recipeId && it !== item) used.add(it.recipeId); }));
  const idx = pool.list.map((_, i) => i).filter((i) => !used.has(pool.list[i].id) || (meal === 'breakfast' && ctx.settings.repeatBreakfast));
  const picks = weightedSample(idx, idx.map((i) => pool.weights[i]), k, ctx.rand);
  return picks.map((i) => pool.list[i]);
}

// ------------------------------------------------------------------ week generation
export function generateWeek(db, state, weekStart, { seedSalt = 0, keepLocked = null } = {}) {
  const ctx = makeContext(db, state, weekStart, seedSalt);
  const s = ctx.settings;
  const plan = skeleton(s, weekStart);
  plan.seed = ctx.seed;
  // carry over locked items from a previous version of this week's plan
  if (keepLocked) {
    for (const old of keepLocked.days.flatMap((d) => d.items)) {
      if (!old.locked) continue;
      const f = findItem(plan, old.key);
      if (f) { f.item.recipeId = old.recipeId; f.item.locked = true; }
    }
  }
  // 1) favourites: place up to N liked recipes on dinner slots
  const favN = s.favoritesPerWeek || 0;
  if (favN > 0 && s.meals.dinner?.on) {
    const dinners = plan.days.map((d, i) => ({ i, item: d.items.find((it) => it.meal === 'dinner') })).filter((x) => x.item && !x.item.recipeId);
    const favPool = [];
    for (const [id, fb] of Object.entries(ctx.feedback)) {
      if (!fb.liked || fb.never) continue;
      const r = db.get(id);
      if (!r || !(r.meals & MEAL_BITS.dinner) || !ctx.filter(r)) continue;
      const ago = ctx.recent.get(id);
      if (ago != null && ago <= s.favoriteCooldownWeeks) continue;
      favPool.push({ r, w: Math.exp(((fb.rating || 4) - 3) * 0.5) * (ago == null ? 1.5 : Math.min(ago, 8) / 4) });
    }
    const chosen = weightedSample(favPool, favPool.map((x) => x.w), Math.min(favN, dinners.length), ctx.rand);
    const slots = weightedSample(dinners, dinners.map(() => 1), chosen.length, ctx.rand);
    chosen.forEach((fav, i) => {
      const slot = slots[i];
      slot.item.recipeId = fav.r.id;
      slot.item.fav = true;
      if (slot.item.leftoverFor) { const tw = findItem(plan, slot.item.leftoverFor); if (tw) tw.item.recipeId = fav.r.id; }
    });
  }
  // 2) fill remaining slots day by day with local search
  for (let d = 0; d < plan.days.length; d++) {
    const day = plan.days[d];
    const free = day.items.filter((it) => !it.recipeId && !it.leftoverFrom);
    const cands = new Map(free.map((it) => [it, candidatesFor(ctx, plan, d, it, 36)]));
    // what's already open in the fridge on this day (from earlier days' recipes)
    const avail = ctx.groc.scale ? availableOn(simulateFor(ctx, plan), d) : [];
    // initial greedy assignment (dinner first, it drives leftovers)
    const order = [...free].sort((a, b) => MEAL_ORDER.indexOf(b.meal) - MEAL_ORDER.indexOf(a.meal) || (a.meal === 'dinner' ? -1 : 1));
    for (const it of order) {
      const cs = cands.get(it);
      if (!cs.length) continue;
      const extra = leftoverCandidates(ctx, plan, d, it, avail, 6).filter((c) => !cs.slice(0, 10).includes(c));
      let best = null, bestScore = Infinity;
      for (const c of [...extra, ...cs.slice(0, 10)]) {
        const sc = evalWith(ctx, plan, d, it, c);
        if (sc < bestScore) { bestScore = sc; best = c; }
      }
      if (best) { setRecipe(plan, it, best.id); solveSlot(ctx, plan, it); }
    }
    // a few improvement passes
    for (let pass = 0; pass < 2; pass++) {
      for (const it of order) {
        const cs = cands.get(it);
        let best = it.recipeId ? db.get(it.recipeId) : null;
        let bestScore = best ? evalWith(ctx, plan, d, it, best) : Infinity;
        for (const c of cs.slice(10 + pass * 13, 23 + pass * 13)) {
          const sc = evalWith(ctx, plan, d, it, c);
          if (sc < bestScore - 1e-6) { bestScore = sc; best = c; }
        }
        if (best && best.id !== it.recipeId) { setRecipe(plan, it, best.id); solveSlot(ctx, plan, it); }
      }
    }
    solveDayPlan(ctx, plan, d);
    if (d + 1 < plan.days.length) solveDayPlan(ctx, plan, d + 1);
  }
  for (let d = 0; d < plan.days.length; d++) solveDayPlan(ctx, plan, d);
  // 3) finish what we buy: swap recipes so packages get used up before they spoil
  improveGroceries(ctx, plan);
  // 4) final portions, now with each person's actual snack
  ctx.realSnacks = true;
  for (let d = 0; d < plan.days.length; d++) solveDayPlan(ctx, plan, d);
  plan.stats = planStats(plan, s);
  plan.grocery = summarizeGroceries(simulateFor(ctx, plan));
  return plan;
}

function solveSlot(ctx, plan, item) {
  const f = findItem(plan, item.key);
  if (f) solveDayPlan(ctx, plan, f.day);
  if (item.leftoverFor) { const tw = findItem(plan, item.leftoverFor); if (tw) solveDayPlan(ctx, plan, tw.day); }
}

function setRecipe(plan, item, id) {
  item.recipeId = id;
  if (item.leftoverFor) { const tw = findItem(plan, item.leftoverFor); if (tw) tw.item.recipeId = id; }
}

// ------------------------------------------------------------------ swapping
/**
 * Declines the recipe in `itemKey` and replaces it with the best macro-preserving alternative.
 * Returns { plan, alternatives:[{id, score, totals}] }. The plan object is updated in place.
 */
export function swapItem(db, state, plan, itemKey, { exclude = [], k = 70, keepTop = 6, seedSalt = 1 } = {}) {
  const ctx = makeContext(db, state, plan.weekStart, seedSalt + (state.swapCounter || 0));
  const found = findItem(plan, itemKey);
  if (!found) throw new Error(`no item ${itemKey}`);
  let { day: d, item } = found;
  // swapping a leftover lunch means swapping the dinner it came from
  if (item.leftoverFrom) { const src = findItem(plan, item.leftoverFrom); if (src) { d = src.day; item = src.item; } }
  const excluded = new Set([item.recipeId, ...exclude]);
  let cands = candidatesFor(ctx, plan, d, item, k).filter((c) => !excluded.has(c.id));
  if (ctx.groc.scale) {
    // recipes that would use up what this meal's ingredients leave open (or what's already open)
    const was = item.recipeId;
    const twin = item.leftoverFor ? findItem(plan, item.leftoverFor) : null;
    item.recipeId = null; if (twin) twin.item.recipeId = null;
    const avail = availableOn(simulateFor(ctx, plan), d);
    item.recipeId = was; if (twin) twin.item.recipeId = was;
    for (const c of leftoverCandidates(ctx, plan, d, item, avail, 8, excluded)) if (!cands.includes(c)) cands.push(c);
  }
  // also consider the best macro-fit recipes for this slot regardless of sampling
  const pool = poolFor(ctx, item.meal, isWeekend(plan.days[d].date));
  const fitTop = pool.list.map((r, i) => ({ r, s: pool.scores[i] })).sort((a, b) => b.s - a.s).slice(0, 40).map((x) => x.r).filter((r) => !excluded.has(r.id) && !cands.includes(r));
  cands = [...cands, ...fitTop.slice(0, 20)];
  const scored = [];
  for (const c of cands) scored.push({ c, score: evalWith(ctx, plan, d, item, c) });
  scored.sort((a, b) => a.score - b.score);
  const top = scored.slice(0, keepTop);
  if (!top.length) return { plan, alternatives: [] };
  setRecipe(plan, item, top[0].c.id);
  item.fav = !!ctx.feedback[top[0].c.id]?.liked;
  item.locked = false;
  keepSnacks(ctx, plan, d, item);
  solveDayPlan(ctx, plan, d);
  if (item.leftoverFor) { const tw = findItem(plan, item.leftoverFor); if (tw) solveDayPlan(ctx, plan, tw.day); }
  plan.stats = planStats(plan, ctx.settings);
  plan.grocery = summarizeGroceries(simulateFor(ctx, plan));
  return { plan, alternatives: top.map((x) => ({ id: x.c.id, score: x.score })), itemKey: item.key };
}

/** Final solves after a swap: people keep the snacks they had that day (the meal portions adjust). */
function keepSnacks(ctx, plan, d, item) {
  ctx.realSnacks = true;
  const days = [d];
  if (item?.leftoverFor) { const tw = findItem(plan, item.leftoverFor); if (tw) days.push(tw.day); }
  ctx.fixedSnacks = new Map();
  for (const i of days) for (const [pid, x] of Object.entries(plan.days[i]?.snacks || {})) if (x) ctx.fixedSnacks.set(`${i}:${pid}`, x);
}

/** Put a specific recipe into a slot (from alternatives, search, or favourites) and re-balance. */
export function placeRecipe(db, state, plan, itemKey, recipeId) {
  const ctx = makeContext(db, state, plan.weekStart, 0);
  const found = findItem(plan, itemKey);
  if (!found) return plan;
  let { day: d, item } = found;
  if (item.leftoverFrom) { const src = findItem(plan, item.leftoverFrom); if (src) { d = src.day; item = src.item; } }
  setRecipe(plan, item, recipeId);
  item.fav = !!ctx.feedback[recipeId]?.liked;
  keepSnacks(ctx, plan, d, item);
  solveDayPlan(ctx, plan, d);
  if (item.leftoverFor) { const tw = findItem(plan, item.leftoverFor); if (tw) solveDayPlan(ctx, plan, tw.day); }
  plan.stats = planStats(plan, ctx.settings);
  plan.grocery = summarizeGroceries(simulateFor(ctx, plan));
  return plan;
}

/** Re-solve all portions (after settings/targets change) without changing recipes. */
export function rebalance(db, state, plan) {
  const ctx = makeContext(db, state, plan.weekStart, 0);
  ctx.realSnacks = true;
  for (let d = 0; d < plan.days.length; d++) solveDayPlan(ctx, plan, d);
  plan.stats = planStats(plan, ctx.settings);
  plan.grocery = summarizeGroceries(simulateFor(ctx, plan));
  return plan;
}

// ------------------------------------------------------------------ groceries: package sizes & spoilage
const GROCERY_SCALE = { off: 0, balanced: 1.2, strict: 3 };

export function groceryContext(state, weekStart) {
  const g = { ...defaultSettings().groceries, ...(state.settings?.groceries || {}) };
  const scale = GROCERY_SCALE[g.strictness] ?? GROCERY_SCALE.balanced;
  const trips = g.trips === 2 ? [0, Math.min(6, Math.max(1, g.midweekDay ?? 3))] : [0];
  const inventory = state.carryIn && state.carryIn.weekStart === weekStart ? state.carryIn.lots || [] : [];
  return { scale, store: g.store || 'ss', trips, freezer: g.freezer !== false, inventory };
}

/** Cook servings for an item; estimated from calorie targets while its day isn't solved yet. */
function servingsFor(ctx, plan, item) {
  const s = cookServings(plan, item);
  if (s > 0) return s;
  const r = ctx.db.get(item.recipeId);
  return r ? estServingsFor(ctx, item, r) : 0;
}
function estServingsFor(ctx, item, r) {
  let est = 0;
  for (const pid of item.eaters) {
    const person = ctx.settings.people.find((p) => p.id === pid);
    if (person) est += (plannedTargets(ctx.settings, person).kcal * mealShare(ctx.settings, item.meal)) / Math.max(r.kcal, 1);
  }
  return item.leftoverFor ? est * 2 : est;
}

/** Every perishable each cooked meal uses: [{pid, day, amt, key, recipeId, order}]. */
export function planUses(db, plan, ctx = null) {
  const uses = [];
  plan.days.forEach((day, d) => day.items.forEach((it) => {
    if (!it.recipeId || it.leftoverFrom) return;
    const r = db.get(it.recipeId);
    if (!r || !r.pu || !r.pu.length) return;
    const serv = ctx ? servingsFor(ctx, plan, it) : cookServings(plan, it);
    if (!(serv > 0)) return;
    const k = serv / Math.max(r.servings || 1, 0.1);
    for (const [pid, amt] of r.pu) uses.push({ pid, day: d, amt: amt * k, key: it.key, recipeId: r.id, order: MEAL_ORDER.indexOf(it.meal) });
  }));
  return uses;
}

/** The week's grocery simulation for a finished plan (used by the groceries and plan screens). */
export function simulatePlanGroceries(db, state, plan, { dayFilter = null } = {}) {
  const g = groceryContext(state, plan.weekStart);
  let uses = planUses(db, plan);
  if (dayFilter) uses = uses.filter((u) => dayFilter.has(u.day));
  return simulateGroceries({ uses, horizon: 7, trips: g.trips, store: g.store, freezer: g.freezer, inventory: g.inventory });
}

function simulateFor(ctx, plan) {
  return simulateGroceries({ uses: planUses(ctx.db, plan, ctx), horizon: 7, trips: ctx.groc.trips, store: ctx.groc.store, freezer: ctx.groc.freezer, inventory: ctx.groc.inventory });
}
function openDaysOf(plan) {
  let set = null;
  plan.days.forEach((day, d) => { for (const it of day.items) if (!it.recipeId && !it.leftoverFrom) { if (!set) set = new Set(); set.add(d); break; } });
  return set;
}
function groceryTerm(ctx, plan) {
  if (!ctx.groc.scale) return 0;
  return ctx.groc.scale * groceryCost(simulateFor(ctx, plan), { openDays: openDaysOf(plan) });
}

function pidIndex(pool) {
  if (pool.byPid) return pool.byPid;
  const m = new Map();
  pool.list.forEach((r, i) => { for (const [pid] of r.pu || []) { if (!m.has(pid)) m.set(pid, []); m.get(pid).push(i); } });
  pool.byPid = m;
  return m;
}
const puAmt = (r, pid) => { for (const [p, a] of r.pu || []) if (p === pid) return a; return 0; };

/** Recipes for this slot that would use up what is already open: best "fills the gap" first. */
function leftoverCandidates(ctx, plan, dayIdx, item, avail, k = 6, exclude = null) {
  if (!ctx.groc.scale || !avail || !avail.length) return [];
  const pool = poolFor(ctx, item.meal, isWeekend(plan.days[dayIdx].date));
  if (!pool.list.length) return [];
  const idx = pidIndex(pool);
  const used = new Set();
  plan.days.forEach((dd) => dd.items.forEach((it) => { if (it.recipeId && it !== item && it.key !== item.leftoverFor) used.add(it.recipeId); }));
  const best = new Map();
  for (const a of avail.slice(0, 4)) {
    const ref = refSize(a.it);
    for (const i of idx.get(a.pid) || []) {
      const r = pool.list[i];
      if (used.has(r.id) || (exclude && exclude.has(r.id)) || r.id === item.recipeId) continue;
      const use = (puAmt(r, a.pid) * estServingsFor(ctx, item, r)) / Math.max(r.servings || 1, 0.1);
      const ratio = use / a.amt;
      const fit = ratio <= 1.05 ? ratio : Math.max(0, 1 - (ratio - 1.05));
      const sc = fit * Math.min(2, a.amt / ref) + 0.25 * pool.scores[i];
      if (!best.has(r.id) || best.get(r.id).sc < sc) best.set(r.id, { r, sc });
    }
  }
  return [...best.values()].sort((x, y) => y.sc - x.sc).slice(0, k).map((x) => x.r);
}

/** Score change from swapping the recipes of two same-meal slots on different days (with their leftover lunches). */
function evalSwapDays(ctx, plan, A, B) {
  const days = new Set([A.day, B.day]);
  const twinA = A.item.leftoverFor ? findItem(plan, A.item.leftoverFor) : null;
  const twinB = B.item.leftoverFor ? findItem(plan, B.item.leftoverFor) : null;
  if (twinA) days.add(twinA.day);
  if (twinB) days.add(twinB.day);
  const snaps = new Map([...days].map((d) => [d, snapDay(plan.days[d])]));
  const macroBefore = [...days].reduce((s, d) => s + (plan.days[d].obj || 0), 0);
  const ra = A.item.recipeId, rb = B.item.recipeId;
  const before = MACRO_SCALE * macroBefore + itemScore(ctx, plan, A.day, A.item, ctx.db.get(ra)) + itemScore(ctx, plan, B.day, B.item, ctx.db.get(rb)) + groceryTerm(ctx, plan);
  setRecipe(plan, A.item, rb); setRecipe(plan, B.item, ra);
  for (const d of days) solveDayPlan(ctx, plan, d);
  const macroAfter = [...days].reduce((s, d) => s + (plan.days[d].obj || 0), 0);
  const after = MACRO_SCALE * macroAfter + itemScore(ctx, plan, A.day, A.item, ctx.db.get(rb)) + itemScore(ctx, plan, B.day, B.item, ctx.db.get(ra)) + groceryTerm(ctx, plan);
  setRecipe(plan, A.item, ra); setRecipe(plan, B.item, rb);
  for (const d of days) restoreDay(plan.days[d], snaps.get(d));
  return after - before;
}

/**
 * Local search on the finished plan that targets the costliest perishables: fill a later slot with
 * a recipe that uses the leftover, drop the recipe that opened a package it barely uses, or move a
 * meal to an earlier day so delicate produce is cooked before it spoils.
 */
function improveGroceries(ctx, plan, { budgetMs = 2500, maxIter = 20 } = {}) {
  if (!ctx.groc.scale) return 0;
  const t0 = Date.now();
  let applied = 0;
  const movable = (it) => it.recipeId && !it.locked && !it.fav && !it.leftoverFrom;
  for (let iter = 0; iter < maxIter && Date.now() - t0 < budgetMs; iter++) {
    const sim = simulateFor(ctx, plan);
    const bd = costBreakdown(sim);
    if (!bd.length || bd[0].cost * ctx.groc.scale < 0.05) break;
    let best = null; // { delta, apply }
    const base = new Map(); // item key -> current local score
    const baseOf = (d, it) => { if (!base.has(it.key)) base.set(it.key, evalWith(ctx, plan, d, it, ctx.db.get(it.recipeId))); return base.get(it.key); };
    const tryReplace = (d, it, c) => {
      if (!c || c.id === it.recipeId || Date.now() - t0 > budgetMs) return;
      const delta = evalWith(ctx, plan, d, it, c) - baseOf(d, it);
      if (delta < -0.02 && (!best || delta < best.delta)) best = { delta, apply: () => { setRecipe(plan, it, c.id); it.fav = !!ctx.feedback[c.id]?.liked; solveSlot(ctx, plan, it); } };
    };
    for (const { pid, r } of bd.slice(0, 3)) {
      const it0 = r.it;
      const userDays = new Set(r.events.map((e) => e.day));
      // A) leftovers: a slot between purchase and spoilage that could finish them
      const left = [...r.waste.map((w) => ({ amt: w.amt, from: w.from, to: w.day - 1 })), ...r.carry.filter((k) => !k.frozen).map((k) => ({ amt: k.amt, from: 0, to: 6 }))];
      for (const L of left.slice(0, 2)) {
        const avail = [{ pid, amt: L.amt, it: it0 }];
        let tried = 0;
        for (let d = Math.max(0, L.from); d <= Math.min(plan.days.length - 1, L.to) && tried < 5; d++) {
          for (const it of plan.days[d].items) {
            if (!movable(it) || tried >= 5) continue;
            if (it.recipeId && puAmt(ctx.db.get(it.recipeId), pid) > 0) continue;
            tried++;
            for (const c of leftoverCandidates(ctx, plan, d, it, avail, 4)) tryReplace(d, it, c);
          }
        }
      }
      // B) the meals that buy it: try recipes without it (or with a better-fitting amount)
      const users = plan.days.flatMap((day, d) => day.items.filter((it) => movable(it) && puAmt(ctx.db.get(it.recipeId), pid) > 0).map((it) => ({ d, it })));
      for (const { d, it } of users.slice(0, 3)) {
        const cs = candidatesFor(ctx, plan, d, it, 10).filter((c) => puAmt(c, pid) === 0).slice(0, 6);
        for (const c of cs) tryReplace(d, it, c);
      }
      // C) produce that spoils before its meal: move that meal to an earlier day
      if (r.topUps > 0 || r.freezeAhead.length > 0 || r.waste.length) {
        const late = r.buys.filter((b) => b.topUp).map((b) => b.day);
        const lateDays = late.length ? late : [...userDays].sort((a, b) => b - a).slice(0, 1);
        for (const ld of lateDays) {
          for (const it of plan.days[ld]?.items || []) {
            if (!movable(it) || puAmt(ctx.db.get(it.recipeId), pid) === 0) continue;
            for (let d2 = 0; d2 < plan.days.length; d2++) {
              if (d2 === ld) continue;
              const other = plan.days[d2].items.find((x) => x.meal === it.meal && movable(x) && x.eaters.length === it.eaters.length && !!x.leftoverFor === !!it.leftoverFor);
              if (!other) continue;
              const delta = evalSwapDays(ctx, plan, { day: ld, item: it }, { day: d2, item: other });
              if (delta < -0.02 && (!best || delta < best.delta)) {
                const A = it, B = other, ra = A.recipeId, rb = B.recipeId;
                best = { delta, apply: () => { setRecipe(plan, A, rb); setRecipe(plan, B, ra); const fa = A.fav; A.fav = B.fav; B.fav = fa; solveSlot(ctx, plan, A); solveSlot(ctx, plan, B); } };
              }
            }
          }
        }
      }
    }
    if (!best) break;
    best.apply();
    applied++;
  }
  return applied;
}

// ------------------------------------------------------------------ stats & cooking amounts
export function planStats(plan, settings) {
  const tol = settings.tolerance || 0.05;
  const per = {};
  for (const p of settings.people) {
    let daysOk = 0, n = 0;
    const absErr = { kcal: 0, p: 0, c: 0, f: 0 };
    for (const day of plan.days) {
      const e = day.errors?.[p.id];
      if (!e) continue;
      n++;
      const ok = Math.abs(e.kcal) <= tol && Math.abs(e.p) <= Math.max(tol, 8 / Math.max(p.targets.p, 1)) && Math.abs(e.c) <= tol * 2 && Math.abs(e.f) <= tol * 2;
      if (ok) daysOk++;
      for (const k of MACROS) absErr[k] += Math.abs(e[k]);
    }
    for (const k of MACROS) absErr[k] = n ? absErr[k] / n : 0;
    per[p.id] = { daysOk, days: n, meanAbsErr: absErr };
  }
  return per;
}

/** Servings to cook for an item (all eaters, plus leftovers if this dinner feeds tomorrow's lunch). */
export function cookServings(plan, item) {
  let s = Object.values(item.portions || {}).reduce((a, b) => a + b, 0);
  if (item.leftoverFor) {
    const tw = findItem(plan, item.leftoverFor);
    if (tw) s += Object.values(tw.item.portions || {}).reduce((a, b) => a + b, 0);
  }
  return s;
}

export function planRecipeIds(plan) {
  const ids = new Set();
  plan.days.forEach((d) => d.items.forEach((it) => { if (it.recipeId) ids.add(it.recipeId); }));
  return [...ids];
}
