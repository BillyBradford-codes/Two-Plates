// Robustness sweep: many random household configurations; reports accuracy and any failures.
// GROCERIES=off|balanced|strict forces the package-planning setting for every household.
import fs from 'node:fs';
import { RecipeDB } from '../app/src/main/assets/www/js/core/db.js';
import { defaultSettings, generateWeek, swapItem, simulatePlanGroceries } from '../app/src/main/assets/www/js/core/planner.js';
import { groceryCost, summarizeGroceries } from '../app/src/main/assets/www/js/core/perishables.js';
import { mulberry32 } from '../app/src/main/assets/www/js/core/util.js';
const W = new URL('../app/src/main/assets/www/data/', import.meta.url);
const db = new RecipeDB(JSON.parse(fs.readFileSync(new URL('recipes.json', W))), { detailsLoader: async () => ({}) });
const boosters = JSON.parse(fs.readFileSync(new URL('boosters.json', W)));
const rand = mulberry32(12345);
const pick = (a) => a[Math.floor(rand() * a.length)];
let fails = 0, empty = 0, n = 0; const okFrac = []; const errs = []; const gc = []; const spoil = []; const ms = [];
for (let i = 0; i < 40; i++) {
  const s = defaultSettings();
  const mk = () => { const kcal = 1400 + Math.round(rand() * 2000); const pS = 0.2 + rand() * 0.2, fS = 0.2 + rand() * 0.15; const p = Math.round(kcal * pS / 4), f = Math.round(kcal * fS / 9), c = Math.round((kcal - 4 * p - 9 * f) / 4); return { kcal, p, c, f }; };
  s.people[0].targets = mk(); s.people[1].targets = mk();
  s.diet = pick(['any', 'any', 'any', 'pescatarian', 'vegetarian', 'vegan']);
  s.glutenFree = rand() < 0.2; s.dairyFree = rand() < 0.15;
  s.allergies = rand() < 0.3 ? [pick(['peanuts', 'treenuts', 'shellfish', 'eggs', 'soy'])] : [];
  s.meals.breakfast.shared = rand() < 0.6; s.meals.snack.on = rand() < 0.3; s.meals.lunch.leftovers = rand() < 0.7;
  s.meals.breakfast.on = rand() < 0.85; s.planDays = pick([5, 7, 7]); s.publisherOnly = rand() < 0.2;
  s.priority = pick(['balanced', 'protein']); s.boosters.enabled = rand() < 0.85;
  s.groceries = { ...s.groceries, store: pick(['ss', 'mb', 'bj']), strictness: pick(['balanced', 'balanced', 'strict', 'off']), trips: pick([1, 1, 2]), freezer: rand() < 0.85 };
  if (process.env.GROCERIES) s.groceries.strictness = process.env.GROCERIES; // e.g. GROCERIES=off to compare
  const label = `${s.groceries.store}/${s.groceries.strictness}${s.groceries.trips === 2 ? '/2 trips' : ''} ${s.diet}${s.glutenFree ? '+GF' : ''}${s.dairyFree ? '+DF' : ''}${s.allergies.length ? '+no ' + s.allergies[0] : ''}${s.publisherOnly ? '+pub' : ''}${s.boosters.enabled ? '' : ' no-addons'}`;
  try {
    const state = { settings: s, feedback: {}, history: [], boosters };
    const t0 = performance.now();
    const plan = generateWeek(db, state, '2026-12-07', { seedSalt: i });
    ms.push(performance.now() - t0);
    const items = plan.days.flatMap((d) => d.items);
    const e = items.filter((it) => !it.recipeId).length; empty += e;
    const dk = plan.days[1].items.find((x) => x.meal === 'dinner');
    if (dk) swapItem(db, state, plan, dk.key);
    for (const pid of ['p1', 'p2']) { okFrac.push(plan.stats[pid].daysOk / plan.stats[pid].days); errs.push(plan.stats[pid].meanAbsErr.kcal); }
    const sim = simulatePlanGroceries(db, state, plan);
    gc.push(groceryCost(sim)); spoil.push(summarizeGroceries(sim).spoiling);
    n++;
    if (e || plan.stats.p1.daysOk < plan.days.length - 2 || plan.stats.p2.daysOk < plan.days.length - 2) console.log(`  note: ${label} empty=${e} ok=${plan.stats.p1.daysOk}/${plan.stats.p2.daysOk} of ${plan.days.length} kcalErr=${(plan.stats.p1.meanAbsErr.kcal * 100).toFixed(1)}%/${(plan.stats.p2.meanAbsErr.kcal * 100).toFixed(1)}%`);
  } catch (e) { fails++; console.log('FAIL', label, e.stack); }
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`configs ${n}, crashes ${fails}, empty slots ${empty}, person-days on target ${(mean(okFrac) * 100).toFixed(1)}%, mean |kcal error| ${(mean(errs) * 100).toFixed(2)}%`);
console.log(`fresh groceries: mean waste score ${mean(gc).toFixed(2)} (packages' worth), items that need a look per week ${mean(spoil).toFixed(2)}, mean plan time ${mean(ms).toFixed(0)} ms, slowest ${Math.max(...ms).toFixed(0)} ms`);
