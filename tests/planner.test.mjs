import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RecipeDB, DIET_BITS, ALLERGEN_BITS } from '../app/src/main/assets/www/js/core/db.js';
import { defaultSettings, generateWeek, swapItem, placeRecipe, cookServings, planRecipeIds, findItem, swapSnack, SNACK_BY_ID, snackParts, mealShare } from '../app/src/main/assets/www/js/core/planner.js';
import { MEAL_BITS } from '../app/src/main/assets/www/js/core/db.js';
import { solveDay, solvePerson } from '../app/src/main/assets/www/js/core/solver.js';

const W = new URL('../app/src/main/assets/www/data/', import.meta.url);
const db = new RecipeDB(JSON.parse(fs.readFileSync(new URL('recipes.json', W))), { detailsLoader: async (h) => JSON.parse(fs.readFileSync(new URL(`details/${h}.json`, W))) });
const boosters = JSON.parse(fs.readFileSync(new URL('boosters.json', W)));

function household(t1, t2, tweak = (s) => s) {
  const settings = defaultSettings();
  settings.people[0] = { id: 'p1', name: 'A', targets: t1 };
  settings.people[1] = { id: 'p2', name: 'B', targets: t2 };
  return { settings: tweak(settings), feedback: {}, history: [], boosters };
}

test('solver hits an exactly reachable target', () => {
  const dishes = [
    { m: { kcal: 500, p: 40, c: 50, f: 15 }, lo: 0.2, hi: 3, x0: 1 },
    { m: { kcal: 400, p: 10, c: 60, f: 12 }, lo: 0.2, hi: 3, x0: 1 },
  ];
  const target = { kcal: 500 * 1.5 + 400 * 0.8, p: 40 * 1.5 + 10 * 0.8, c: 50 * 1.5 + 60 * 0.8, f: 15 * 1.5 + 12 * 0.8 };
  const r = solveDay({ target, dishes, lambdaPortion: 0 });
  assert.ok(Math.abs(r.x[0] - 1.5) < 0.02, `x0=${r.x[0]}`);
  assert.ok(Math.abs(r.x[1] - 0.8) < 0.02, `x1=${r.x[1]}`);
});

test('solver respects bounds and uses a booster when dishes cannot reach protein', () => {
  const dishes = [{ m: { kcal: 600, p: 15, c: 80, f: 22 }, lo: 0.5, hi: 1.5, x0: 1 }];
  const target = { kcal: 900, p: 60, c: 100, f: 30 };
  const b = [{ id: 'whey', m: { kcal: 120, p: 24, c: 3, f: 1.5 }, max: 2, step: 0.5, cost: 0.0012 }];
  const r = solvePerson({ target, dishes, boosters: b, maxBoosters: 1 });
  assert.ok(r.x[0] >= 0.5 && r.x[0] <= 1.5);
  assert.equal(r.used.length, 1);
  assert.ok(r.totals.p > 40, `protein ${r.totals.p}`);
});

const configs = [
  ['cut + maintain', { kcal: 2000, p: 180, c: 170, f: 60 }, { kcal: 1700, p: 120, c: 180, f: 55 }],
  ['bulk + recomp', { kcal: 3000, p: 200, c: 350, f: 85 }, { kcal: 1900, p: 150, c: 170, f: 65 }],
  ['low carb pair', { kcal: 2200, p: 160, c: 90, f: 130 }, { kcal: 1600, p: 110, c: 70, f: 95 }],
];
for (const [name, a, b] of configs) {
  test(`week plan hits targets: ${name}`, () => {
    const state = household(a, b);
    const plan = generateWeek(db, state, '2026-12-07');
    assert.equal(plan.days.length, 7);
    for (const day of plan.days) for (const it of day.items) assert.ok(it.recipeId, `empty slot ${it.key}`);
    const st = plan.stats;
    // at least 5 of 7 days inside tolerance per person, mean calorie/protein error under 4%
    for (const pid of ['p1', 'p2']) {
      assert.ok(st[pid].daysOk >= 5, `${name} ${pid} daysOk=${st[pid].daysOk}`);
      assert.ok(st[pid].meanAbsErr.kcal < 0.04, `${name} ${pid} kcal err ${st[pid].meanAbsErr.kcal}`);
      assert.ok(st[pid].meanAbsErr.p < 0.04, `${name} ${pid} protein err ${st[pid].meanAbsErr.p}`);
    }
    // no recipe repeated except leftovers
    const seen = new Map();
    plan.days.forEach((d) => d.items.forEach((it) => { if (!it.leftoverFrom) seen.set(it.recipeId, (seen.get(it.recipeId) || 0) + 1); }));
    for (const [id, n] of seen) assert.equal(n, 1, `repeated ${db.get(id).title}`);
  });
}

test('diet, allergies and avoid-list are respected', () => {
  const state = household({ kcal: 2200, p: 140, c: 250, f: 70 }, { kcal: 1800, p: 110, c: 200, f: 60 }, (s) => { s.diet = 'vegetarian'; s.allergies = ['peanuts', 'treenuts']; s.avoid = ['mushroom']; return s; });
  const plan = generateWeek(db, state, '2026-12-07');
  for (const id of planRecipeIds(plan)) {
    const r = db.get(id);
    assert.ok(r.diet & DIET_BITS.vegetarian, `${r.title} not vegetarian`);
    assert.ok(!(r.allergens & (ALLERGEN_BITS.peanuts | ALLERGEN_BITS.treenuts)), `${r.title} has nuts`);
    assert.ok(!/mushroom/i.test(r.title + r.keyIngredients.join(' ')), `${r.title} has mushroom`);
  }
  for (const d of plan.days) for (const pid of ['p1', 'p2']) for (const b of d.boosters[pid]) {
    const bo = boosters.find((x) => x.id === b.id);
    assert.ok(bo.vegetarian && !bo.allergens.includes('peanuts') && !bo.allergens.includes('treenuts'), `booster ${b.id}`);
  }
});

test('a shellfish allergy keeps every crab, shrimp and lobster line out of the plan', async () => {
  const state = household({ kcal: 2400, p: 175, c: 250, f: 75 }, { kcal: 1750, p: 125, c: 175, f: 60 }, (s) => { s.allergies = ['shellfish']; s.diet = 'pescatarian'; return s; });
  const SHELLFISH = /\b(crab\w*|shrimps?|prawns?|lobsters?|scallops?|clams?|mussels?|squids?|calamari|octop\w*|crawfish|crayfish|langoustines?|scampi)\b|\boysters?\b(?! (mushroom|cracker))/i;
  for (const seed of [1, 2, 3]) {
    const plan = generateWeek(db, state, '2026-12-07', { seedSalt: seed });
    for (const id of planRecipeIds(plan)) {
      const lines = (await db.details(id))?.ing || [];
      assert.ok(lines.length > 0, `no ingredients for ${id}`);
      const bad = lines.find((l) => SHELLFISH.test(l));
      assert.ok(!bad, `${db.get(id).title}: ${bad}`);
    }
  }
});

test('declining a dinner swaps it immediately and keeps macros on target', () => {
  const state = household({ kcal: 2400, p: 175, c: 250, f: 75 }, { kcal: 1750, p: 125, c: 175, f: 60 });
  const plan = generateWeek(db, state, '2026-12-07');
  const dinner = plan.days[2].items.find((i) => i.meal === 'dinner');
  const old = dinner.recipeId;
  const res = swapItem(db, state, plan, dinner.key);
  assert.notEqual(dinner.recipeId, old);
  assert.ok(res.alternatives.length >= 3);
  for (const pid of ['p1', 'p2']) {
    const e = plan.days[2].errors[pid];
    assert.ok(Math.abs(e.kcal) < 0.06 && Math.abs(e.p) < 0.08, `${pid} ${JSON.stringify(e)}`);
  }
  // leftovers follow the dinner
  if (dinner.leftoverFor) assert.equal(findItem(plan, dinner.leftoverFor).item.recipeId, dinner.recipeId);
  // placing an alternative works too
  placeRecipe(db, state, plan, dinner.key, res.alternatives[2].id);
  assert.equal(dinner.recipeId, res.alternatives[2].id);
});

test('favourites come back, "never" disappears, recent recipes rest', () => {
  const state = household({ kcal: 2300, p: 160, c: 240, f: 75 }, { kcal: 1800, p: 120, c: 190, f: 60 });
  const w1 = generateWeek(db, state, '2026-12-07');
  const dinners = w1.days.map((d) => d.items.find((i) => i.meal === 'dinner').recipeId);
  // like two dinners, ban one
  for (const id of dinners.slice(0, 2)) state.feedback[id] = { liked: true, rating: 5, snapshot: db.get(id) };
  state.feedback[dinners[2]] = { never: true, snapshot: db.get(dinners[2]) };
  state.history.push({ weekStart: '2026-12-07', recipeIds: planRecipeIds(w1) });
  // three weeks later favourites are off cooldown (2 weeks) and should be planned
  const w4 = generateWeek(db, state, '2026-12-28');
  const ids4 = planRecipeIds(w4);
  const favHits = dinners.slice(0, 2).filter((id) => ids4.includes(id)).length;
  assert.ok(favHits >= 1, 'a favourite should resurface');
  assert.ok(!ids4.includes(dinners[2]), 'banned recipe must not return');
  const others = planRecipeIds(w1).filter((id) => !dinners.slice(0, 2).includes(id));
  assert.equal(others.filter((id) => ids4.includes(id)).length, 0, 'non-favourites stay on cooldown');
  // the following week favourites rest again (cooldown)
  const w2 = generateWeek(db, { ...state, history: [...state.history, { weekStart: '2026-12-28', recipeIds: ids4 }] }, '2027-01-04');
  for (const id of dinners.slice(0, 2)) if (ids4.includes(id)) assert.ok(!planRecipeIds(w2).includes(id), 'favourite cooldown');
});

test('cook amount includes leftovers', () => {
  const state = household({ kcal: 2300, p: 160, c: 240, f: 75 }, { kcal: 1800, p: 120, c: 190, f: 60 });
  const plan = generateWeek(db, state, '2026-12-07');
  const dinner = plan.days[0].items.find((i) => i.meal === 'dinner');
  const lunch = findItem(plan, dinner.leftoverFor).item;
  const expect = Object.values(dinner.portions).reduce((a, b) => a + b, 0) + Object.values(lunch.portions).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(cookServings(plan, dinner) - expect) < 1e-9);
});

test('every planned recipe has a verifiable source URL and ingredients', async () => {
  const state = household({ kcal: 2300, p: 160, c: 240, f: 75 }, { kcal: 1800, p: 120, c: 190, f: 60 });
  const plan = generateWeek(db, state, '2026-12-07');
  for (const id of planRecipeIds(plan)) {
    const r = db.get(id);
    assert.match(r.url, /^https:\/\/www\.(allrecipes\.com\/|epicurious\.com\/recipes\/food\/views\/)[a-z0-9\-\/]+$/);
    const det = await db.details(id);
    assert.ok(det.ing.length >= 3);
  }
});

test('meal types make sense: real breakfasts, no recipe snacks, no powders or desserts', () => {
  const titled = (t) => db.list.find((r) => r.title.startsWith(t));
  assert.equal(db.list.filter((r) => r.meals & MEAL_BITS.snack).length, 0, 'snacks are simple foods, not recipes');
  assert.ok(!titled('Homemade Protein Powder'), 'protein powder is not a meal');
  assert.ok(!titled('Homemade Pancake Mix'), 'pancake mix is not a meal');
  assert.ok(!titled('Waffle Cones'), 'waffle cones are dessert');
  const lamb = titled('Lamb Chops with Everything-Bagel Yogurt');
  if (lamb) assert.ok(!(lamb.meals & MEAL_BITS.breakfast), 'lamb chops are not breakfast');
  const breakfasts = db.list.filter((r) => r.meals & MEAL_BITS.breakfast);
  const odd = breakfasts.filter((r) => /\b(lamb|steaks?|chops?|ribs|pies?|cookies?|cakes?(?! pancakes)|scones?|muffins?(?<!egg muffins?)|soup|salad)$/i.test(r.title.replace(/\([^)]*\)/g, '').trim()));
  assert.ok(odd.length <= 3, `breakfasts that look like something else: ${odd.map((r) => r.title).join(', ')}`);
});

test('snacks are simple foods sized to each person, and can be swapped', () => {
  const state = household({ kcal: 1500, p: 113, c: 150, f: 50 }, { kcal: 1500, p: 113, c: 150, f: 50 });
  assert.equal(state.settings.meals.snack.on, true);
  const plan = generateWeek(db, state, '2026-12-07');
  for (const day of plan.days) {
    assert.ok(!day.items.some((it) => it.meal === 'snack'), 'no recipe in the snack slot');
    for (const pid of ['p1', 'p2']) {
      const sn = day.snacks?.[pid];
      assert.ok(sn && SNACK_BY_ID.has(sn.id), `${day.date} ${pid} has a snack`);
      const goal = 1500 * mealShare(state.settings, 'snack');
      assert.ok(sn.kcal >= goal * 0.5 && sn.kcal <= goal * 2, `${sn.id} is ${sn.kcal} kcal for a ${Math.round(goal)} kcal snack`);
      assert.ok(snackParts(sn).every((x) => /[\d½¼¾⅓⅔⅛⅜⅝⅞]/.test(x.text)), 'snack amounts are spelled out');
      assert.ok(Math.abs(day.errors[pid].kcal) < 0.05, `${day.date} ${pid} calories within 5% (${day.errors[pid].kcal})`);
    }
  }
  // a week shouldn't be the same snack every day
  const ids = plan.days.map((d) => d.snacks.p1.id);
  assert.ok(new Set(ids).size >= 4, `snack variety: ${ids.join(', ')}`);
  // swapping one person's snack changes it and keeps the other's
  const before = { ...plan.days[2].snacks };
  const now = swapSnack(db, state, plan, 2, 'p1');
  assert.ok(now && now.id !== before.p1.id);
  assert.equal(plan.days[2].snacks.p2.id, before.p2.id);
  assert.ok(Math.abs(plan.days[2].errors.p1.kcal) < 0.06);
});
