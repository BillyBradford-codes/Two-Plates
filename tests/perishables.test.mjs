// Fresh groceries: matching recipe lines to perishables, picking store packages, simulating the
// week (spoilage, freezer, extra trips, leftovers carried into next week), and the planner using
// all of that to waste less without missing macro targets.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  lineUsage, perishableUsage, storePackages, choosePackages, simulateGroceries, carryOver, groceryCost,
  summarizeGroceries, availableOn, fmtAmount, reuseByMeal, reuseText, freshNotes, PERISHABLE_BY_ID, PERISHABLES, STORES,
} from '../app/src/main/assets/www/js/core/perishables.js';
import { RecipeDB } from '../app/src/main/assets/www/js/core/db.js';
import { defaultSettings, generateWeek, simulatePlanGroceries, swapItem } from '../app/src/main/assets/www/js/core/planner.js';

const OZ = 28.349523125;
const W = new URL('../app/src/main/assets/www/data/', import.meta.url);
const db = new RecipeDB(JSON.parse(fs.readFileSync(new URL('recipes.json', W))), { detailsLoader: async (h) => JSON.parse(fs.readFileSync(new URL(`details/${h}.json`, W))) });
const boosters = JSON.parse(fs.readFileSync(new URL('boosters.json', W)));

const idOf = (line) => lineUsage(line)?.it.id ?? null;
const amtOf = (line) => lineUsage(line)?.amt;
const near = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} got ${a}, expected ${b} ± ${tol}`);
const P = (id) => PERISHABLE_BY_ID.get(id);
const sim1 = (pid, uses, opts = {}) => simulateGroceries({ uses: uses.map(([day, amt, key = `k${day}`]) => ({ pid, day, amt, key, recipeId: key })), trips: [0], store: 'ss', ...opts }).get(pid);

function household(tweak = (s) => s) {
  const settings = defaultSettings();
  settings.people[0] = { id: 'p1', name: 'A', targets: { kcal: 2300, p: 170, c: 230, f: 75 } };
  settings.people[1] = { id: 'p2', name: 'B', targets: { kcal: 1800, p: 125, c: 185, f: 60 } };
  return { settings: tweak(settings), feedback: {}, history: [], boosters };
}

test('catalog: every item has a shelf life and package sizes for each store', () => {
  assert.ok(PERISHABLES.length >= 70);
  for (const it of PERISHABLES) {
    assert.ok(it.life > 0, `${it.id} life`);
    for (const s of STORES) {
      const pk = storePackages(it, s.id);
      assert.ok(pk.list.length > 0 && pk.list.every((p) => p.total > 0), `${it.id} at ${s.id}`);
    }
  }
});

test('matcher: fresh items match; frozen, canned, dried and look-alikes do not', () => {
  const cases = {
    '2 cups baby spinach': 'spinach',
    '1 (10 ounce) package frozen chopped spinach, thawed and squeezed dry': null,
    '4 cups chicken broth': null,
    '1/2 teaspoon red pepper flakes': null,
    '1 red bell pepper, diced': 'bell-pepper',
    '1 teaspoon dried thyme': null,
    '1/2 teaspoon thyme': null,
    '4 sprigs fresh thyme': 'thyme',
    '2 tablespoons tomato paste': null,
    '1 (28 ounce) can crushed tomatoes': null,
    '2 large tomatoes, diced': 'tomato',
    '1 1/2 pounds boneless skinless chicken breasts': 'chicken-breast',
    '3/4 teaspoon basil': null,
    '1/4 cup chopped fresh basil': 'basil',
    'juice of 1/2 lime': 'lime',
    '1 cup heavy cream': 'heavy-cream',
  };
  for (const [line, want] of Object.entries(cases)) assert.equal(idOf(line), want, line);
});

test('amounts: units, package sizes and citrus juice become grams, ml or counts', () => {
  near(amtOf('2 cups baby spinach'), 2 * P('spinach').cup, 0.5, 'spinach cups');
  near(amtOf('6 ounces baby spinach'), 6 * OZ, 0.5, 'spinach oz');
  near(amtOf('1 1/2 pounds boneless skinless chicken breasts'), 680.4, 1, 'chicken lb');
  near(amtOf('juice of 1/2 lime'), 0.5, 0.01, 'lime juice');
  near(amtOf('2 tablespoons fresh lemon juice'), (2 * 14.787) / 45, 0.05, 'lemon juice');
  near(amtOf('1 cup heavy cream'), 236.6, 1, 'cream');
  near(amtOf('3 large eggs'), 3, 0.01, 'eggs');
  // "about" before the amount is a hedge, not part of the name
  near(amtOf('About 2 pounds chicken thighs'), 907.2, 1, 'about 2 lb');
  // one entry per perishable for a whole recipe
  const pu = perishableUsage(['1 cup baby spinach', '2 cups baby spinach', '1 tablespoon olive oil']);
  assert.equal(pu.length, 1);
  assert.equal(pu[0][0], 'spinach');
  near(pu[0][1], 3 * P('spinach').cup, 0.5);
});

test('packages: cover the need with the least left over', () => {
  const ss = storePackages(P('spinach'), 'ss').list;
  assert.deepEqual(choosePackages(ss, 0), []);
  let c = choosePackages(ss, 5 * OZ - 1);
  assert.equal(c.length, 1);
  assert.equal(c[0].pkg.label, '5 oz clamshell');
  c = choosePackages(ss, 300);
  assert.equal(c.reduce((s, x) => s + x.count, 0), 1, 'one package rather than two');
  assert.ok(c[0].pkg.total >= 300 && c[0].pkg.total < 12 * OZ);
  // BJ's only sells big spinach: even 2 oz means a whole 1 lb container
  const bj = choosePackages(storePackages(P('spinach'), 'bj').list, 2 * OZ);
  assert.ok(bj[0].pkg.total >= 16 * OZ - 1);
});

test('simulation: two recipes split one 5 oz clamshell with nothing wasted', () => {
  const r = sim1('spinach', [[0, 2 * OZ], [2, 3 * OZ]]);
  assert.equal(r.buys.length, 1);
  near(r.bought, 5 * OZ, 0.5);
  assert.equal(r.waste.length, 0);
  assert.equal(r.carry.length, 0);
  assert.equal(r.topUps, 0);
  // the second meal is noted as using what the first one opened
  assert.equal(r.events[1].from[0].opener, 'k0');
});

test('simulation: spinach needed after it would spoil is bought fresh that day, or on a second trip', () => {
  const r = sim1('spinach', [[0, 2 * OZ], [6, 5 * OZ]]);
  assert.equal(r.topUps, 1);
  assert.equal(r.buys[1].day, 6);
  near(r.waste.reduce((s, w) => s + w.amt, 0), 3 * OZ, 0.5, 'Monday leftovers spoil');
  const two = sim1('spinach', [[0, 2 * OZ], [6, 5 * OZ]], { trips: [0, 3] });
  assert.equal(two.topUps, 0, 'a Thursday trip covers Sunday');
  assert.equal(two.buys[1].day, 3);
});

test('simulation: raw chicken goes in the freezer instead of the trash', () => {
  const frz = sim1('chicken-breast', [[0, 300], [5, 300]]);
  assert.equal(frz.buys.length, 1, 'one pack covers both meals');
  assert.equal(frz.freezeAhead.length, 1, 'freeze Saturday\'s share before it spoils');
  assert.equal(frz.waste.length, 0);
  assert.equal(frz.topUps, 0);
  const no = sim1('chicken-breast', [[0, 300], [5, 300]], { freezer: false });
  assert.equal(no.topUps, 1);
  assert.equal(no.waste.length, 1);
  assert.ok(groceryCost(new Map([['chicken-breast', frz]])) < groceryCost(new Map([['chicken-breast', no]])));
});

test('leftovers carry into next week and get used first', () => {
  const r = sim1('heavy-cream', [[5, 118.3]]);
  assert.equal(r.waste.length, 0);
  const lots = carryOver(new Map([['heavy-cream', r]]));
  assert.equal(lots.length, 1);
  near(lots[0].amt, 473.2 - 118.3, 1);
  assert.ok(lots[0].opened && lots[0].exp >= 0, 'opened Saturday, still good next week');
  const next = sim1('heavy-cream', [[1, 236.6]], { inventory: lots });
  assert.equal(next.buys.length, 0, 'no new pint needed');
  assert.ok(next.events[0].from[0].carried);
  // what is still open and usable mid-week shows up for the planner
  const avail = availableOn(new Map([['spinach', sim1('spinach', [[0, 2 * OZ]])]]), 2);
  assert.equal(avail[0]?.pid, 'spinach');
  near(avail[0].amt, 3 * OZ, 0.5);
});

test('plan notes: which meal uses up what another opened, in plain words', () => {
  const plan = { weekStart: '2026-12-07', days: [
    { date: '2026-12-07', items: [{ key: 'mon', meal: 'dinner', recipeId: 'A' }] },
    { date: '2026-12-08', items: [] },
    { date: '2026-12-09', items: [{ key: 'wed', meal: 'dinner', recipeId: 'B' }] },
  ] };
  const sim = simulateGroceries({ uses: [
    { pid: 'spinach', day: 0, amt: 2 * OZ, key: 'mon', recipeId: 'A' },
    { pid: 'spinach', day: 2, amt: 3 * OZ, key: 'wed', recipeId: 'B' },
  ], trips: [0], store: 'ss' });
  const reuse = reuseByMeal(plan, sim);
  assert.equal(reuse.has('mon'), false);
  assert.equal(reuseText(reuse.get('wed')), 'Uses the spinach left from Monday');
  const title = (id) => ({ A: 'Spinach Pasta', B: 'Lentil Curry' })[id];
  const mon = freshNotes(plan, sim, 'mon', title)[0].notes.map((n) => n.t);
  assert.ok(mon.includes('Opens: 5 oz clamshell.'), mon.join(' | '));
  assert.ok(mon.includes("The rest goes to Wednesday's Lentil Curry."), mon.join(' | '));
  const wed = freshNotes(plan, sim, 'wed', title)[0].notes.map((n) => n.t);
  assert.ok(wed.includes("Uses what's left after Monday's Spinach Pasta."), wed.join(' | '));
  assert.ok(wed.includes('This finishes it.'), wed.join(' | '));
  assert.equal(fmtAmount(P('jalapeno'), P('jalapeno').each / 4), '¼ jalapeño');
  assert.equal(fmtAmount(P('tortilla-corn'), 15.5), '16 tortillas');
});

test('the planner wastes far less when it plans around packages, and still hits macros', () => {
  const cost = { off: 0, strict: 0 };
  for (const seed of [1, 2]) {
    for (const mode of ['off', 'strict']) {
      const state = household((s) => { s.groceries = { ...s.groceries, strictness: mode }; return s; });
      const plan = generateWeek(db, state, '2026-12-07', { seedSalt: seed });
      cost[mode] += groceryCost(simulatePlanGroceries(db, state, plan));
      for (const pid of ['p1', 'p2']) {
        assert.ok(plan.stats[pid].daysOk >= 5, `${mode} ${pid} daysOk=${plan.stats[pid].daysOk}`);
        assert.ok(plan.stats[pid].meanAbsErr.kcal < 0.04, `${mode} ${pid} kcal err ${plan.stats[pid].meanAbsErr.kcal}`);
        assert.ok(plan.stats[pid].meanAbsErr.p < 0.04, `${mode} ${pid} protein err ${plan.stats[pid].meanAbsErr.p}`);
      }
      if (mode === 'strict') {
        assert.ok(plan.grocery && plan.grocery.items > 0, 'plan carries a grocery summary');
        assert.ok(summarizeGroceries(simulatePlanGroceries(db, state, plan)).spoiling <= 3);
      }
    }
  }
  assert.ok(cost.strict < cost.off * 0.5, `strict ${cost.strict.toFixed(2)} vs off ${cost.off.toFixed(2)}`);
});

test('a swap keeps the week as tidy as it can', () => {
  const state = household((s) => { s.groceries = { ...s.groceries, strictness: 'strict' }; return s; });
  const plan = generateWeek(db, state, '2026-12-07', { seedSalt: 4 });
  const before = groceryCost(simulatePlanGroceries(db, state, plan));
  const dinner = plan.days[3].items.find((i) => i.meal === 'dinner');
  const old = dinner.recipeId;
  swapItem(db, state, plan, dinner.key);
  assert.notEqual(dinner.recipeId, old);
  const after = groceryCost(simulatePlanGroceries(db, state, plan));
  // one meal changes, so the grocery picture may shift a little, but not blow up
  assert.ok(after <= before + 1.5, `before ${before.toFixed(2)} after ${after.toFixed(2)}`);
  assert.ok(plan.grocery && typeof plan.grocery.spoiling === 'number');
});
