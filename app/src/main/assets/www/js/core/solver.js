// Portion + booster solver.
// For one person and one day: choose how many servings of each planned dish to eat (x) and
// how much of each optional "booster" food to add (y) so the day's calories/protein/carbs/fat
// land as close as possible to that person's targets. Box-constrained quadratic program,
// solved by exact coordinate descent (tiny problem: <30 variables).

export const MACROS = ['kcal', 'p', 'c', 'f'];

export const DEFAULT_WEIGHTS = { kcal: 1.2, p: 1.2, c: 1.0, f: 1.0 };
export const PROTEIN_FIRST_WEIGHTS = { kcal: 1.2, p: 2.0, c: 0.7, f: 0.7 };

/**
 * @param {object} args
 *  - target: {kcal,p,c,f}
 *  - dishes: [{ m:{kcal,p,c,f} per serving, lo, hi, x0 }]  (servings bounds and preferred servings)
 *  - boosters: [{ m:{kcal,p,c,f} per serving, max, cost }]
 *  - weights: {kcal,p,c,f}
 *  - lambdaPortion: regularisation toward x0 (relative)
 *  - fixedY: optional array of fixed booster amounts (skip optimising y)
 */
export function solveDay({ target, dishes, boosters = [], weights = DEFAULT_WEIGHTS, lambdaPortion = 0.03, fixedY = null, iters = 200 }) {
  const n = dishes.length + boosters.length;
  const t = MACROS.map((k) => Math.max(target[k] || 0, 1));
  const w = MACROS.map((k) => weights[k] ?? 1);
  // g[k][j] = A_kj / t_k
  const cols = [...dishes.map((d) => d.m), ...boosters.map((b) => b.m)];
  const g = MACROS.map((k, ki) => cols.map((m) => (m[k] || 0) / t[ki]));
  const lo = [...dishes.map((d) => d.lo), ...boosters.map(() => 0)];
  const hi = [...dishes.map((d) => d.hi), ...boosters.map((b) => b.max)];
  const z = [...dishes.map((d) => clamp(d.x0 ?? 1, d.lo, d.hi)), ...boosters.map((_, i) => (fixedY ? fixedY[i] : 0))];
  // residuals u_k = (sum_j A_kj z_j - t_k) / t_k
  const u = MACROS.map((_, ki) => z.reduce((s, zj, j) => s + g[ki][j] * zj, 0) - 1);
  for (let it = 0; it < iters; it++) {
    let maxDelta = 0;
    for (let j = 0; j < n; j++) {
      const isDish = j < dishes.length;
      if (!isDish && fixedY) continue;
      let a = 0, b = 0;
      for (let ki = 0; ki < 4; ki++) {
        const gk = g[ki][j];
        if (gk === 0) continue;
        const uMinus = u[ki] - gk * z[j];
        a += w[ki] * gk * gk;
        b += 2 * w[ki] * gk * uMinus;
      }
      if (isDish) {
        const x0 = Math.max(dishes[j].x0 ?? 1, 1e-3);
        a += lambdaPortion / (x0 * x0);
        b += -2 * lambdaPortion / x0;
      } else {
        b += boosters[j - dishes.length].cost ?? 0.0015;
      }
      if (a <= 0) continue;
      const nz = clamp(-b / (2 * a), lo[j], hi[j]);
      const d = nz - z[j];
      if (d !== 0) {
        for (let ki = 0; ki < 4; ki++) u[ki] += g[ki][j] * d;
        z[j] = nz;
        if (Math.abs(d) > maxDelta) maxDelta = Math.abs(d);
      }
    }
    if (maxDelta < 1e-5) break;
  }
  return { x: z.slice(0, dishes.length), y: z.slice(dishes.length), totals: totalsOf(dishes, boosters, z) };
}

export function totalsOf(dishes, boosters, z) {
  const tot = { kcal: 0, p: 0, c: 0, f: 0 };
  const cols = [...dishes.map((d) => d.m), ...boosters.map((b) => b.m)];
  cols.forEach((m, j) => { for (const k of MACROS) tot[k] += (m[k] || 0) * (z[j] || 0); });
  return tot;
}

export function objective(totals, target, weights = DEFAULT_WEIGHTS) {
  let s = 0;
  for (const k of MACROS) {
    const t = Math.max(target[k] || 0, 1);
    s += (weights[k] ?? 1) * ((totals[k] - t) / t) ** 2;
  }
  return s;
}

/** relative error per macro, e.g. {kcal: 0.03, p: -0.05, ...} */
export function relErrors(totals, target) {
  const e = {};
  for (const k of MACROS) e[k] = target[k] ? (totals[k] - target[k]) / target[k] : 0;
  return e;
}

/**
 * Full per-person day solve with practical rounding:
 *  1. continuous solve with all allowed boosters
 *  2. keep at most `maxBoosters` boosters with meaningful amounts, round them to their step
 *  3. re-solve dish portions with boosters fixed, round portions to 0.05 servings
 */
export function solvePerson({ target, dishes, boosters, weights, maxBoosters = 2, tolerance = 0.05, lambdaPortion, boosterAt = 0.6, needBoost = null }) {
  // first: without boosters
  const base = solveDay({ target, dishes, boosters: [], weights, lambdaPortion });
  const baseErr = relErrors(base.totals, target);
  const baseWorst = Math.max(...Object.values(baseErr).map(Math.abs));
  let best = { x: base.x, y: [], used: [], totals: base.totals, err: baseErr, worst: baseWorst, obj: objective(base.totals, target, weights) };
  // add-ons only when the meals alone miss: by the caller's own test, or by more than boosterAt × tolerance
  if (boosters.length && (needBoost ? needBoost(baseErr) : baseWorst > tolerance * boosterAt)) {
    const full = solveDay({ target, dishes, boosters, weights, lambdaPortion });
    // rank boosters by amount*kcal contribution
    const ranked = full.y.map((y, i) => ({ i, y, kc: y * boosters[i].m.kcal })).filter((b) => b.y > 0.15).sort((a, b) => b.kc - a.kc).slice(0, maxBoosters);
    if (ranked.length) {
      const chosen = ranked.map((r) => boosters[r.i]);
      // round each booster to its step (default 0.5 serving), at least one step
      const yRounded = ranked.map((r) => Math.max(boosters[r.i].step || 0.5, roundTo(r.y, boosters[r.i].step || 0.5)));
      const re = solveDay({ target, dishes, boosters: chosen, weights, lambdaPortion, fixedY: yRounded });
      const x = re.x.map((v, j) => clamp(roundTo(v, 0.05), dishes[j].lo, dishes[j].hi));
      const totals = totalsOf(dishes, chosen, [...x, ...yRounded]);
      const err = relErrors(totals, target);
      const worst = Math.max(...Object.values(err).map(Math.abs));
      const obj = objective(totals, target, weights) + chosen.reduce((s, b, i) => s + (b.cost ?? 0.0015) * yRounded[i], 0);
      if (obj < best.obj - 1e-4) best = { x, y: yRounded, used: chosen, totals, err, worst, obj };
    }
  }
  if (!best.used.length) {
    const x = best.x.map((v, j) => clamp(roundTo(v, 0.05), dishes[j].lo, dishes[j].hi));
    const totals = totalsOf(dishes, [], x);
    best = { ...best, x, totals, err: relErrors(totals, target), obj: objective(totals, target, weights) };
    best.worst = Math.max(...Object.values(best.err).map(Math.abs));
  }
  return best;
}

export function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
export function roundTo(v, step) { return Math.round(v / step) * step; }
