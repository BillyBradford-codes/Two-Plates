// Prints a generated week for a two-person household (developer tool).
import fs from 'node:fs';
import { RecipeDB } from '../app/src/main/assets/www/js/core/db.js';
import { defaultSettings, generateWeek, swapItem, cookServings } from '../app/src/main/assets/www/js/core/planner.js';
const W = new URL('../app/src/main/assets/www/data/', import.meta.url);
const db = new RecipeDB(JSON.parse(fs.readFileSync(new URL('recipes.json', W))), { detailsLoader: async (h) => JSON.parse(fs.readFileSync(new URL(`details/${h}.json`, W))) });
const boosters = JSON.parse(fs.readFileSync(new URL('boosters.json', W)));
const settings = defaultSettings();
settings.people[0] = { id: 'p1', name: 'Alex', targets: { kcal: 2600, p: 190, c: 270, f: 80 } };
settings.people[1] = { id: 'p2', name: 'Sam', targets: { kcal: 1700, p: 125, c: 160, f: 60 } };
const state = { settings, feedback: {}, history: [], boosters };
const t0 = performance.now();
const plan = generateWeek(db, state, '2026-12-07');
const t1 = performance.now();
const B = Object.fromEntries(boosters.map((b) => [b.id, b]));
const fmt = (t) => `${Math.round(t.kcal)}kcal P${Math.round(t.p)} C${Math.round(t.c)} F${Math.round(t.f)}`;
const pe = (e) => Object.entries(e).map(([k, v]) => `${k}${v >= 0 ? '+' : ''}${(v * 100).toFixed(0)}%`).join(' ');
for (const day of plan.days) {
  console.log(`\n=== ${day.date}`);
  for (const it of day.items) {
    const r = db.get(it.recipeId);
    const por = Object.entries(it.portions).map(([p, x]) => `${p}:${x.toFixed(2)}`).join(' ');
    console.log(`  ${it.meal.padEnd(9)} ${it.leftoverFrom ? '(leftovers) ' : ''}${it.fav ? '★ ' : ''}${r ? r.title.slice(0, 55) : '—'} [${r?.sourceName}${r?.nutritionEstimated ? ' est' : ''}, ${r?.cuisine}, ${r?.proteins[0] || ''}] ${por}${it.leftoverFor ? ` cook=${cookServings(plan, it).toFixed(2)} of ${r.servings}` : ''}`);
  }
  for (const p of settings.people) console.log(`  ${p.name.padEnd(5)} ${fmt(day.totals[p.id])}  err ${pe(day.errors[p.id])}  boosters: ${(day.boosters[p.id] || []).map((b) => `${b.servings}× ${B[b.id].name}`).join(', ') || '—'}`);
}
console.log('\nstats', JSON.stringify(plan.stats));
console.log(`generated in ${(t1 - t0).toFixed(0)} ms`);
// decline Tuesday dinner
const key = plan.days[1].items.find((i) => i.meal === 'dinner').key;
const before = db.get(plan.days[1].items.find((i) => i.meal === 'dinner').recipeId).title;
const t2 = performance.now();
const res = swapItem(db, state, plan, key);
const t3 = performance.now();
console.log(`\nSWAP ${key}: "${before}" -> "${db.get(plan.days[1].items.find((i) => i.meal === 'dinner').recipeId).title}" in ${(t3 - t2).toFixed(0)} ms`);
for (const p of settings.people) console.log(`  ${p.name} ${fmt(plan.days[1].totals[p.id])} err ${pe(plan.days[1].errors[p.id])}`);
console.log('  alternatives:', res.alternatives.map((a) => db.get(a.id).title).join(' | '));
