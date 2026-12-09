// Small shared helpers: seeded RNG, dates, ids.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function pad(n) { return String(n).padStart(2, '0'); }
export function isoDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); }
export function weekStartOf(date = new Date(), startsOn = 1) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = (d.getDay() - startsOn + 7) % 7;
  d.setDate(d.getDate() - diff);
  return isoDate(d);
}
export function weeksBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / (7 * 864e5)); }
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function dayName(s) { return DAY_NAMES[parseDate(s).getDay()]; }
export function isWeekend(s) { const g = parseDate(s).getDay(); return g === 0 || g === 6; }
export function uid(prefix = 'id') { return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`; }

export function weightedSample(items, weights, k, rand) {
  // without replacement (Efraimidis–Spirakis)
  const keyed = items.map((it, i) => ({ it, key: Math.pow(rand(), 1 / Math.max(weights[i], 1e-9)) }));
  keyed.sort((a, b) => b.key - a.key);
  return keyed.slice(0, k).map((x) => x.it);
}
