#!/usr/bin/env node
// Builds the app's recipe database from the pinned source datasets.
// Output: app/src/main/assets/www/data/{recipes.json, details/*.json, meta.json, boosters.json}
// and docs/DATA_REPORT.md, plus docs/STORE_SIZES.md from the fresh-groceries catalog.
// Usage: node pipeline/build-data.mjs            (everything)
//        node pipeline/build-data.mjs --sizes-only (just docs/STORE_SIZES.md)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SOURCES, sourcePath, readCSVObjects, parsePyList } from './lib/sources.mjs';
import { splitJoinedIngredients, parseIngredient, shoppingKey } from '../app/src/main/assets/www/js/core/ingredients.js';
import { estimateRecipe, loadFoodDB } from './lib/nutrition.mjs';
import { mealTypes, detectCuisine, dietAndAllergens, mainProteins } from './lib/classify.mjs';
import { buildBoosters } from './lib/boosters.mjs';
import { perishableUsage, PERISHABLES, STORES, TIER_WEIGHT } from '../app/src/main/assets/www/js/core/perishables.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'app/src/main/assets/www/data');
const SHARD_SIZE = 1000;

// ------------------------------------------------------------------ docs/STORE_SIZES.md
const SIZE_SOURCES = [
  ['Stop & Shop', 'https://stopandshop.com', "product listings on the store's own site"],
  ['Market Basket', 'https://www.instacart.com/store/market-basket/storefront', 'Market Basket has no online store of its own; sizes are from its Instacart storefront'],
  ["BJ's", 'https://www.bjs.com', "product listings on the club's own site"],
  ['USDA FoodKeeper', 'https://www.foodsafety.gov/keep-food-safe/foodkeeper-app', 'refrigerator and freezer times (data read from the public-domain export at https://github.com/jelera/food-shelflife-db)'],
  ['FoodSafety.gov cold storage chart', 'https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts', 'cross-check for meat, fish, dairy and eggs'],
  ['USDA SR28 household measures', 'https://www.ars.usda.gov/northeast-area/beltsville-md-bhnrc/beltsville-human-nutrition-research-center/methods-and-application-of-food-composition-laboratory/mafcl-site-pages/sr11-sr28/', 'grams per cup and per item, to turn "2 cups spinach" into ounces'],
];
function writeStoreSizes() {
  const keeps = (it) => [`${it.life} days`, it.open && it.open !== it.life ? `${it.open} once opened` : '', it.frz ? 'freezes' : ''].filter(Boolean).join(', ');
  const sizes = (it, st) => {
    const l = it[st];
    if (!l || !l.length) return '—';
    return l.map(([, label, , typical]) => `${label}${typical ? '*' : ''}`).join('; ');
  };
  const out = ['# Store package sizes and storage times', '',
    'The planner buys fresh food the way stores sell it: whole packages. For every perishable it tracks, this lists the package sizes it can choose from at each store and how long the food keeps in the fridge. Generated from `app/src/main/assets/www/js/core/perishables.js` by `node pipeline/build-data.mjs --sizes-only`; change the catalog, not this file.', '',
    '- Sizes marked * are the standard size at that kind of store, but we could not confirm them on the store’s own listing.',
    '- "Keeps" is the refrigerator time for a sealed package, then the time once it is opened. Items that freeze can go in the freezer instead of the trash when the freezer setting is on.',
    `- Staples (${PERISHABLES.filter((it) => !TIER_WEIGHT[it.tier]).map((it) => it.name.toLowerCase()).join(', ')}) show up on the grocery list as packages but the planner does not pick recipes to finish them, since they get used up anyway.`,
    '- When a store doesn’t carry an item, its sizes come from the next store (Stop & Shop, then Market Basket, then BJ’s).', ''];
  const aisles = [...new Set(PERISHABLES.map((it) => it.aisle))];
  for (const a of aisles) {
    out.push(`## ${a}`, '', `| Item | Keeps | ${STORES.map((st) => st.name).join(' | ')} |`, `|---|---|${STORES.map(() => '---').join('|')}|`);
    for (const it of PERISHABLES.filter((x) => x.aisle === a)) out.push(`| ${it.name} | ${keeps(it)} | ${STORES.map((st) => sizes(it, st.id)).join(' | ')} |`);
    out.push('');
  }
  out.push('## Sources', '', '| Source | Used for |', '|---|---|');
  for (const [name, url, what] of SIZE_SOURCES) out.push(`| [${name}](${url}) | ${what} |`);
  out.push('', `Sizes were collected in December 2026. Stores change their packaging, so if your store's spinach comes in a different clamshell, edit the item's list in the catalog and rebuild.`);
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'STORE_SIZES.md'), out.join('\n') + '\n');
  console.log(`docs/STORE_SIZES.md: ${PERISHABLES.length} items`);
}
writeStoreSizes();
if (process.argv.includes('--sizes-only')) process.exit(0);

loadFoodDB();
const num = (x) => (x === '' || x === 'NA' || x == null || isNaN(+x) ? null : +x);
const r1 = (x) => Math.round(x * 10) / 10;
const stats = { allrecipes: { rows: 0, dup: 0, noNutrition: 0, inconsistent: 0, notMeal: {}, kept: 0, flagged: 0 }, epicurious: { rows: 0, dup: 0, noSlug: 0, lowCoverage: 0, notMeal: {}, kept: 0 } };

export const MEAL_BITS = { breakfast: 1, lunch: 2, dinner: 4, snack: 8, side: 16 };
export const DIET_BITS = { vegetarian: 1, vegan: 2, pescatarian: 4, glutenFree: 8, dairyFree: 16 };
export const ALLERGEN_BITS = { peanuts: 1, treenuts: 2, shellfish: 4, fish: 8, eggs: 16, dairy: 32, soy: 64, sesame: 128, gluten: 256 };
const PROTEINS = ['chicken', 'turkey', 'beef', 'pork', 'lamb', 'salmon', 'fish', 'shrimp', 'shellfish', 'tofu', 'legumes', 'eggs', 'cheese'];
const CUISINE_LIST = [];
const cuisineIdx = (c) => { let i = CUISINE_LIST.indexOf(c); if (i < 0) { CUISINE_LIST.push(c); i = CUISINE_LIST.length - 1; } return i; };
const KI_LIST = []; const KI_MAP = new Map();
const kiIdx = (k) => { if (!KI_MAP.has(k)) { KI_MAP.set(k, KI_LIST.length); KI_LIST.push(k); } return KI_MAP.get(k); };

const STAPLE_KEYS = new Set(['salt', 'black pepper', 'pepper', 'water', 'olive oil', 'vegetable oil', 'canola oil', 'oil', 'butter', 'unsalted butter', 'garlic', 'garlic clove', 'onion', 'sugar', 'white sugar', 'all-purpose flour', 'flour', 'cooking spray', 'egg', 'baking powder', 'baking soda', 'vanilla extract', 'milk', 'cornstarch', 'garlic powder', 'onion powder', 'ground black pepper', 'salt ground black pepper', 'salt black pepper', 'salt pepper', 'kosher salt', 'ice']);
function keyIngredientsOf(lines, est) {
  const grams = new Map();
  est.lines.forEach((l) => {
    const p = parseIngredient(l.raw);
    const k = shoppingKey(p.name);
    if (!k || STAPLE_KEYS.has(k) || k.length > 28) return;
    grams.set(k, (grams.get(k) || 0) + (l.g || 5));
  });
  return [...grams.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
}

const recipes = [];
const details = new Map();
const PIDS = PERISHABLES.map((p) => p.id);
// fresh ingredients each recipe makes you buy, flattened: [catalogIndex, amount, ...] (amounts for the whole recipe)
const encodePU = (lines) => perishableUsage(lines).flatMap(([id, a]) => [PIDS.indexOf(id), a]);

// ------------------------------------------------------------------ Allrecipes
{
  const byUrl = new Map();
  for (const r of readCSVObjects(sourcePath('allrecipes'))) { stats.allrecipes.rows++; if (byUrl.has(r.url)) { stats.allrecipes.dup++; continue; } byUrl.set(r.url, { ...r, country: '' }); }
  for (const r of readCSVObjects(sourcePath('cuisines'))) {
    stats.allrecipes.rows++;
    if (byUrl.has(r.url)) { byUrl.get(r.url).country = r.country; stats.allrecipes.dup++; continue; }
    byUrl.set(r.url, r);
  }
  for (const r of byUrl.values()) {
    const kcal = num(r.calories), p = num(r.protein), c = num(r.carbs), f = num(r.fat), sv = num(r.servings);
    if ([kcal, p, c, f, sv].some((x) => x == null) || kcal <= 0 || sv <= 0) { stats.allrecipes.noNutrition++; continue; }
    const atw = 4 * p + 4 * c + 9 * f;
    if (Math.abs(atw - kcal) > Math.max(0.25 * kcal, 40)) { stats.allrecipes.inconsistent++; continue; }
    const lines = splitJoinedIngredients(r.ingredients);
    const tt = num(r.total_time) || 0;
    const mt = mealTypes(r.name, lines, { kcal, p, c, f }, tt);
    if (!mt.ok) { stats.allrecipes.notMeal[mt.reason] = (stats.allrecipes.notMeal[mt.reason] || 0) + 1; continue; }
    const est = estimateRecipe(lines);
    const estKcal = est.kcal / sv;
    const xc = est.coverage >= 0.85 && est.lineCoverage >= 0.8 ? (estKcal - kcal) / kcal : null;
    const idm = /\/recipe\/(\d+)\//.exec(r.url) || /-(\d+)\/?$/.exec(r.url);
    if (!idm) continue;
    const id = `a${idm[1]}`;
    const diet = dietAndAllergens(lines);
    let flags = 0;
    if (xc != null && Math.abs(xc) > 0.5) { flags |= 1; stats.allrecipes.flagged++; }
    if (tt > 120) flags |= 2;
    const ratingCount = Math.max(num(r.total_ratings) || 0, num(r.reviews) || 0);
    recipes.push({
      i: id, t: r.name.trim(), s: 0, u: r.url.replace('https://www.allrecipes.com/', ''), sv, se: 0,
      k: r1(kcal), p: r1(p), c: r1(c), f: r1(f), n: 0, q: Math.round(est.coverage * 100), x: xc == null ? null : Math.round(xc * 100),
      tt, pt: num(r.prep_time) || 0, ct: num(r.cook_time) || 0, r: num(r.avg_rating), rc: ratingCount,
      m: mt.types.reduce((b, x) => b | MEAL_BITS[x], 0),
      cu: cuisineIdx(detectCuisine(r.name, lines.join(' | ').toLowerCase(), r.country)),
      pr: mainProteins(r.name, lines, est.lines).map((x) => PROTEINS.indexOf(x)).filter((x) => x >= 0),
      d: Object.entries(DIET_BITS).reduce((b, [k, v]) => (diet[k] ? b | v : b), 0),
      a: diet.allergens.reduce((b, x) => b | ALLERGEN_BITS[x], 0),
      ki: keyIngredientsOf(lines, est).map(kiIdx), ni: lines.length, fl: flags, pu: encodePU(lines),
    });
    details.set(id, { ing: lines, au: r.author || '', dt: r.date_published || '' });
    stats.allrecipes.kept++;
  }
}

// ------------------------------------------------------------------ Epicurious
{
  const seenTitle = new Set();
  const TARGET_KCAL = { breakfast: 450, lunch: 550, dinner: 600, snack: 220, side: 250 };
  for (const r of readCSVObjects(sourcePath('epicurious'))) {
    stats.epicurious.rows++;
    const title = (r.Title || '').trim();
    if (!title) continue;
    const slug = (r.Image_Name || '').trim();
    if (!slug || slug === '#NAME?' || !/^[a-z0-9-]+$/.test(slug)) { stats.epicurious.noSlug++; continue; }
    if (seenTitle.has(title.toLowerCase())) { stats.epicurious.dup++; continue; }
    seenTitle.add(title.toLowerCase());
    const lines = parsePyList(r.Ingredients).map((x) => x.trim()).filter(Boolean);
    const steps = String(r.Instructions || '').split(/\n+/).map((x) => x.trim()).filter((x) => x.length > 2);
    if (lines.length < 3 || steps.length < 1) { stats.epicurious.notMeal['incomplete'] = (stats.epicurious.notMeal['incomplete'] || 0) + 1; continue; }
    const est = estimateRecipe(lines);
    if (est.coverage < 0.85 || est.lineCoverage < 0.8 || est.kcal < 150) { stats.epicurious.lowCoverage++; continue; }
    // classify on whole-recipe macros scaled to a nominal serving first
    const nominal = Math.max(1, Math.round(est.kcal / 600));
    const mt0 = mealTypes(title, lines, { kcal: est.kcal / nominal, p: est.p / nominal, c: est.c / nominal, f: est.f / nominal }, 0);
    if (!mt0.ok) { stats.epicurious.notMeal[mt0.reason] = (stats.epicurious.notMeal[mt0.reason] || 0) + 1; continue; }
    const main = mt0.types.includes('dinner') ? 'dinner' : mt0.types.includes('breakfast') ? 'breakfast' : mt0.types.includes('lunch') ? 'lunch' : mt0.types.includes('snack') ? 'snack' : 'side';
    const sv = Math.min(16, Math.max(1, Math.round(est.kcal / TARGET_KCAL[main])));
    const per = { kcal: est.kcal / sv, p: est.p / sv, c: est.c / sv, f: est.f / sv };
    const mt = mealTypes(title, lines, per, 0);
    if (!mt.ok) { stats.epicurious.notMeal[mt.reason] = (stats.epicurious.notMeal[mt.reason] || 0) + 1; continue; }
    const id = `e${crypto.createHash('sha1').update(slug).digest('hex').slice(0, 9)}`;
    const diet = dietAndAllergens(lines);
    recipes.push({
      i: id, t: title, s: 1, u: slug, sv, se: 1,
      k: r1(per.kcal), p: r1(per.p), c: r1(per.c), f: r1(per.f), n: 1, q: Math.round(est.coverage * 100), x: null,
      tt: 0, pt: 0, ct: 0, r: null, rc: 0,
      m: mt.types.reduce((b, x) => b | MEAL_BITS[x], 0),
      cu: cuisineIdx(detectCuisine(title, lines.join(' | ').toLowerCase(), '')),
      pr: mainProteins(title, lines, est.lines).map((x) => PROTEINS.indexOf(x)).filter((x) => x >= 0),
      d: Object.entries(DIET_BITS).reduce((b, [k, v]) => (diet[k] ? b | v : b), 0),
      a: diet.allergens.reduce((b, x) => b | ALLERGEN_BITS[x], 0),
      ki: keyIngredientsOf(lines, est).map(kiIdx), ni: lines.length, fl: 0,
      fb: r1(est.fib / sv), sg: r1(est.sug / sv), na: Math.round(est.na / sv), pu: encodePU(lines),
    });
    details.set(id, { ing: lines, ins: steps });
    stats.epicurious.kept++;
  }
}

// ------------------------------------------------------------------ write
recipes.sort((a, b) => (a.i < b.i ? -1 : 1));
recipes.forEach((r, idx) => { r.h = Math.floor(idx / SHARD_SIZE); });
fs.rmSync(path.join(OUT, 'details'), { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'details'), { recursive: true });
const shards = new Map();
for (const r of recipes) { if (!shards.has(r.h)) shards.set(r.h, {}); shards.get(r.h)[r.i] = details.get(r.i); }
for (const [h, obj] of shards) fs.writeFileSync(path.join(OUT, 'details', `${h}.json`), JSON.stringify(obj));

const FIELDS = ['i', 't', 's', 'u', 'sv', 'se', 'k', 'p', 'c', 'f', 'n', 'q', 'x', 'tt', 'pt', 'ct', 'r', 'rc', 'm', 'cu', 'pr', 'd', 'a', 'ki', 'ni', 'fl', 'h', 'fb', 'sg', 'na', 'pu'];
const index = { v: 1, fields: FIELDS, cuisines: CUISINE_LIST, proteins: PROTEINS, keyIngredients: KI_LIST, perishables: PIDS, rows: recipes.map((r) => FIELDS.map((f) => (r[f] === undefined ? null : r[f]))) };
fs.writeFileSync(path.join(OUT, 'recipes.json'), JSON.stringify(index));
fs.writeFileSync(path.join(OUT, 'boosters.json'), JSON.stringify(buildBoosters(), null, 1));

const count = (pred) => recipes.filter(pred).length;
const meta = {
  builtAt: new Date().toISOString(),
  total: recipes.length,
  bySource: { allrecipes: count((r) => r.s === 0), epicurious: count((r) => r.s === 1) },
  byMeal: Object.fromEntries(Object.entries(MEAL_BITS).map(([k, b]) => [k, count((r) => r.m & b)])),
  sources: Object.fromEntries(Object.entries(SOURCES).map(([k, s]) => [k, { url: s.url, sha256: s.sha256, about: s.about }])),
  stats,
};
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 1));

// ------------------------------------------------------------------ report
const cuisineCounts = CUISINE_LIST.map((c, i) => [c, count((r) => r.cu === i)]).sort((a, b) => b[1] - a[1]);
const protCounts = PROTEINS.map((p, i) => [p, count((r) => r.pr[0] === i)]).sort((a, b) => b[1] - a[1]);
const rep = [];
rep.push('# Recipe database report', '', `Built ${meta.builtAt}. **${meta.total.toLocaleString()} meal recipes** (${meta.bySource.allrecipes.toLocaleString()} from Allrecipes with publisher nutrition, ${meta.bySource.epicurious.toLocaleString()} from Epicurious with USDA-estimated nutrition).`, '');
rep.push('Every recipe links to the page it was published on. Nothing in this database was written by an AI: titles, ingredient lines and instructions are copied verbatim from the source datasets below, each pinned by SHA-256.', '');
rep.push('## Sources', '', '| Dataset | SHA-256 | Notes |', '|---|---|---|');
for (const [k, s] of Object.entries(SOURCES)) rep.push(`| [${s.file}](${s.url.split('#')[0]}) | \`${s.sha256.slice(0, 16)}…\` | ${s.about} |`);
rep.push('', '## What was kept and why', '');
rep.push(`- Allrecipes rows read: ${stats.allrecipes.rows} (duplicates across files: ${stats.allrecipes.dup}).`);
rep.push(`- Dropped for missing nutrition: ${stats.allrecipes.noNutrition}; for internally inconsistent nutrition (calories ≠ 4·protein + 4·carbs + 9·fat by >25%): ${stats.allrecipes.inconsistent}.`);
rep.push(`- Not meals (desserts, drinks, sauces, breads…): ${JSON.stringify(stats.allrecipes.notMeal)}.`);
rep.push(`- Kept: ${stats.allrecipes.kept}. Flagged (publisher calories differ from a USDA ingredient-based estimate by >50%; not auto-planned): ${stats.allrecipes.flagged}.`);
rep.push(`- Epicurious rows read: ${stats.epicurious.rows}; duplicates ${stats.epicurious.dup}; no page slug ${stats.epicurious.noSlug}; nutrition could not be estimated confidently (<85% of ingredient weight matched to USDA): ${stats.epicurious.lowCoverage}; not meals: ${JSON.stringify(stats.epicurious.notMeal)}; kept ${stats.epicurious.kept}.`);
rep.push('', '## Coverage', '', '| Meal type | Recipes |', '|---|---|');
for (const [k, v] of Object.entries(meta.byMeal)) rep.push(`| ${k} | ${v.toLocaleString()} |`);
rep.push('', '| Cuisine | Recipes |', '|---|---|');
for (const [c, n] of cuisineCounts) rep.push(`| ${c} | ${n.toLocaleString()} |`);
rep.push('', '| Main protein | Recipes |', '|---|---|');
for (const [c, n] of protCounts) rep.push(`| ${c} | ${n.toLocaleString()} |`);
rep.push('', '| Diet | Recipes |', '|---|---|');
for (const [k, b] of Object.entries(DIET_BITS)) rep.push(`| ${k} | ${count((r) => r.d & b).toLocaleString()} |`);
const puIds = (r) => (r.pu || []).filter((_, i) => i % 2 === 0);
const tracked = (r) => puIds(r).filter((i) => TIER_WEIGHT[PERISHABLES[i].tier] > 0);
const perCount = PERISHABLES.map((it, i) => [it, count((r) => puIds(r).includes(i))]).sort((a, b) => b[1] - a[1]);
rep.push('', '## Fresh ingredients', '');
rep.push(`Each recipe's ingredient lines are matched to ${PERISHABLES.length} perishables (package sizes and storage times in [STORE_SIZES.md](STORE_SIZES.md)), so the planner knows how much of each package a meal uses. ${count((r) => tracked(r).length > 0).toLocaleString()} recipes (${Math.round((count((r) => tracked(r).length > 0) / recipes.length) * 100)}%) use at least one perishable the planner tries to finish; on average a recipe uses ${(recipes.reduce((x, r) => x + tracked(r).length, 0) / recipes.length).toFixed(1)}.`, '');
rep.push('| Perishable | Recipes using it |', '|---|---|');
for (const [it, n] of perCount.slice(0, 25)) rep.push(`| ${it.name} | ${n.toLocaleString()} |`);
fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs', 'DATA_REPORT.md'), rep.join('\n') + '\n');
console.log(rep.join('\n'));
const sz = (p) => fs.statSync(p).size;
console.log(`\nrecipes.json ${(sz(path.join(OUT, 'recipes.json')) / 1e6).toFixed(2)} MB; details shards ${shards.size}, total ${([...shards.keys()].reduce((s, h) => s + sz(path.join(OUT, 'details', `${h}.json`)), 0) / 1e6).toFixed(2)} MB`);
