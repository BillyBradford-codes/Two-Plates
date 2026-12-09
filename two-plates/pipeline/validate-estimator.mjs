#!/usr/bin/env node
// Validates the USDA-based nutrition estimator against Allrecipes' published per-serving nutrition.
// Writes docs/ESTIMATOR_VALIDATION.md. Usage: node pipeline/validate-estimator.mjs [--worst N]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourcePath, readCSVObjects } from './lib/sources.mjs';
import { splitJoinedIngredients } from '../app/src/main/assets/www/js/core/ingredients.js';
import { estimateRecipe, loadFoodDB } from './lib/nutrition.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const worstN = args.includes('--worst') ? +args[args.indexOf('--worst') + 1] : 0;
const onlyMeals = !args.includes('--all');

loadFoodDB();
const rows = [...readCSVObjects(sourcePath('allrecipes')), ...readCSVObjects(sourcePath('cuisines'))];
const seen = new Set();
const res = [];
const num = (x) => (x === '' || x === 'NA' || x == null ? null : +x);
const DESSERT = /\b(cake|cookie|brownie|pie|fudge|candy|frosting|icing|cupcake|muffin|bread|rolls?|biscuits?|scones?|cocktail|smoothie|punch|lemonade|eggnog|martini|margarita|sangria|jam|jelly|sauce|dressing|marinade|rub|seasoning|dip|spread|pudding|cheesecake|tart|cobbler|crisp|ice cream|sorbet|truffles?|bars?|doughnuts?|donuts?|syrup|glaze|tea|coffee|latte|shake|liqueur)\b/i;
for (const r of rows) {
  if (seen.has(r.url)) continue;
  seen.add(r.url);
  const kcal = num(r.calories), p = num(r.protein), c = num(r.carbs), f = num(r.fat), sv = num(r.servings);
  if ([kcal, p, c, f, sv].some((x) => x == null) || kcal <= 0 || sv <= 0) continue;
  if (Math.abs(4 * p + 4 * c + 9 * f - kcal) / kcal > 0.25) continue;
  if (onlyMeals && (DESSERT.test(r.name) || kcal < 150 || p < 8)) continue; // meal-like recipes only
  const est = estimateRecipe(splitJoinedIngredients(r.ingredients));
  res.push({ name: r.name, url: r.url, sv, stated: { kcal, p, c, f }, est: { kcal: est.kcal / sv, p: est.p / sv, c: est.c / sv, f: est.f / sv }, coverage: est.coverage, lineCoverage: est.lineCoverage, lines: est.lines });
}

function stats(sel, key) {
  const errs = sel.map((x) => Math.abs(x.est[key] - x.stated[key]) / Math.max(x.stated[key], key === 'kcal' ? 50 : 5)).sort((a, b) => a - b);
  const q = (pp) => errs[Math.floor(errs.length * pp)] ?? NaN;
  const within = (t) => errs.filter((e) => e <= t).length / errs.length;
  const bias = sel.reduce((s, x) => s + (x.est[key] - x.stated[key]) / Math.max(x.stated[key], 5), 0) / sel.length;
  return { n: errs.length, median: q(0.5), p75: q(0.75), p90: q(0.9), within10: within(0.10), within20: within(0.20), bias };
}
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const report = [];
report.push('# Nutrition estimator validation\n');
report.push(`Compared USDA-based estimates with Allrecipes' published per-serving nutrition for ${res.length} meal-type recipes.`);
report.push('Error = |estimate − stated| / stated (per serving).\n');
for (const [label, sel] of [['All recipes', res], ['High-confidence (≥90% of ingredient weight matched and ≥85% of lines)', res.filter((x) => x.coverage >= 0.9 && x.lineCoverage >= 0.85)]]) {
  report.push(`## ${label} — n=${sel.length}\n`);
  report.push('| Nutrient | median error | 75th pct | 90th pct | within ±10% | within ±20% | mean bias |');
  report.push('|---|---|---|---|---|---|---|');
  for (const k of ['kcal', 'p', 'c', 'f']) {
    const s = stats(sel, k);
    report.push(`| ${({ kcal: 'Calories', p: 'Protein', c: 'Carbs', f: 'Fat' })[k]} | ${pct(s.median)} | ${pct(s.p75)} | ${pct(s.p90)} | ${pct(s.within10)} | ${pct(s.within20)} | ${s.bias >= 0 ? '+' : ''}${pct(s.bias)} |`);
  }
  report.push('');
}
fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs', 'ESTIMATOR_VALIDATION.md'), report.join('\n'));
console.log(report.join('\n'));

if (worstN) {
  const worst = res.filter((x) => x.coverage >= 0.9).map((x) => ({ ...x, e: Math.abs(x.est.kcal - x.stated.kcal) / x.stated.kcal })).sort((a, b) => b.e - a.e).slice(0, worstN);
  for (const w of worst) {
    console.log(`\n### ${w.name} (sv ${w.sv}) stated ${JSON.stringify(w.stated)} est ${JSON.stringify(Object.fromEntries(Object.entries(w.est).map(([k, v]) => [k, Math.round(v)])))}`);
    for (const l of w.lines) if (l.kcal > 40 * w.sv * 0 + 30 || l.food == null) console.log(`   ${String(l.kcal ?? '').padStart(5)} kcal  ${String(l.g ?? '?').padStart(5)}g  ${l.how ?? ''}  ${l.raw}  => ${l.food}`);
  }
  // biggest unmatched ingredient names
}
if (args.includes('--unmatched')) {
  const cnt = new Map();
  for (const x of res) for (const l of x.lines) if (l.food === null) { const k = l.raw.toLowerCase().replace(/^[\d\s½⅓⅔¼¾⅛.\/()-]+/, '').slice(0, 50); cnt.set(k, (cnt.get(k) || 0) + 1); }
  console.log([...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 80).map(([k, n]) => `${n} ${k}`).join('\n'));
}
