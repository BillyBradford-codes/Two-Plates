#!/usr/bin/env node
// Backend recipe check: loads each recipe's original page and confirms it still exists and still
// matches the database (title + ingredient overlap, via the same JSON-LD reader the app uses).
// Results go to app/src/main/assets/www/data/verification.json and docs/VERIFICATION.md.
//
// Usage: node pipeline/verify-sources.mjs [--count 300] [--ids a123,e456] [--delay 2500]
//        [--rewrite-origin http://127.0.0.1:8000]   (testing: send every request to a local server)
// Polite by design: obeys robots.txt, one request at a time per site, a pause between requests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RecipeDB } from '../app/src/main/assets/www/js/core/db.js';
import { scrapeHtml, verifyPage } from '../app/src/main/assets/www/js/core/jsonld.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'app/src/main/assets/www/data');
const OUT = path.join(DATA, 'verification.json');
const args = process.argv.slice(2);
const arg = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const COUNT = +arg('--count', 300);
const DELAY = +arg('--delay', 2500);
const IDS = arg('--ids', '') ? arg('--ids', '').split(',') : null;
const REWRITE = arg('--rewrite-origin', '');
const UA = 'Mozilla/5.0 (compatible; TwoPlatesRecipeCheck/1.0; personal meal planner; checks that saved recipe links still work)';
const CODES = { verified: 1, 'verified-title': 2, mismatch: 3, gone: 4, 'no-recipe': 5, unreachable: 6, robots: 7 };
const NAMES = Object.fromEntries(Object.entries(CODES).map(([k, v]) => [v, k]));

const db = new RecipeDB(JSON.parse(fs.readFileSync(path.join(DATA, 'recipes.json'), 'utf8')), {
  detailsLoader: async (h) => JSON.parse(fs.readFileSync(path.join(DATA, 'details', `${h}.json`), 'utf8')),
});
const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { v: 1, results: {} };
const results = prev.results || {};

// ---- choose the batch: never-checked first, then the oldest checks
let batch;
if (IDS) batch = IDS.map((id) => db.get(id)).filter(Boolean);
else {
  batch = db.list.filter((r) => r.source !== 2).map((r) => ({ r, ts: results[r.id]?.[1] || 0 }))
    .sort((a, b) => a.ts - b.ts || (a.r.id < b.r.id ? -1 : 1)).slice(0, COUNT).map((x) => x.r);
}

const target = (url) => (REWRITE ? url.replace(/^https:\/\/www\.(allrecipes|epicurious)\.com/, REWRITE) : url);

// ---- robots.txt (rules for "*" and for our agent token)
const robotsCache = new Map();
async function allowed(url) {
  const u = new URL(target(url));
  if (!robotsCache.has(u.origin)) {
    let rules = [];
    try {
      const res = await fetch(`${u.origin}/robots.txt`, { headers: { 'User-Agent': UA } });
      if (res.ok) rules = parseRobots(await res.text());
    } catch { rules = []; }
    robotsCache.set(u.origin, rules);
  }
  const rules = robotsCache.get(u.origin);
  let best = null;
  for (const r of rules) if (u.pathname.startsWith(r.path) && (!best || r.path.length > best.path.length)) best = r;
  return !best || best.allow;
}
function parseRobots(text) {
  const groups = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); }
    else if (cur && (k === 'disallow' || k === 'allow') && v) cur.rules.push({ path: v.replace(/\*.*$/, ''), allow: k === 'allow' });
  }
  const mine = groups.filter((g) => g.agents.some((a) => a.includes('twoplates')));
  return (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
}

async function check(r) {
  if (!(await allowed(r.url))) return { status: 'robots' };
  let page;
  try {
    const res = await fetch(target(r.url), { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(25000) });
    const html = await res.text();
    page = { status: res.status, ...scrapeHtml(html) };
  } catch (e) {
    page = { error: e.name === 'TimeoutError' ? 'timeout' : e.message };
  }
  const det = await db.details(r.id);
  return verifyPage(r, det?.ing || [], page);
}

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
async function runHost(list) {
  for (const r of list) {
    const v = await check(r);
    results[r.id] = [CODES[v.status] || 6, Date.now(), Math.round((v.titleScore || 0) * 100), Math.round((v.ingScore || 0) * 100)];
    process.stdout.write(`${v.status.padEnd(14)} ${r.id} ${r.title.slice(0, 60)}\n`);
    await sleep(DELAY);
  }
}
const byHost = new Map();
for (const r of batch) { const h = new URL(r.url).host; if (!byHost.has(h)) byHost.set(h, []); byHost.get(h).push(r); }
console.log(`Checking ${batch.length} recipes on ${byHost.size} site(s)…`);
await Promise.all([...byHost.values()].map(runHost));

fs.writeFileSync(OUT, JSON.stringify({ v: 1, updatedAt: new Date().toISOString(), codes: NAMES, results }));

// ---- report
const counts = {};
for (const [id, [code]] of Object.entries(results)) {
  const r = db.get(id);
  if (!r) continue;
  const k = `${r.sourceName}|${NAMES[code]}`;
  counts[k] = (counts[k] || 0) + 1;
}
const lines = ['# Recipe source checks', '', `Last run ${new Date().toISOString()}. ${Object.keys(results).length.toLocaleString()} of ${db.list.length.toLocaleString()} recipes checked so far; each run checks the ones never checked or checked longest ago.`, '',
  'What the statuses mean: **verified**, the page exists and its title and ingredients match ours; **verified-title**, the page exists with this title but has no structured recipe data to compare; **mismatch**, the page now shows a different recipe; **gone**, the page returns 404 or 410; **unreachable**, the site refused or timed out (often bot protection; the phone app re-checks these itself); **robots**, the site asks automated checkers not to load that path, so it was skipped.', '',
  '| Source | Status | Recipes |', '|---|---|---|'];
for (const [k, n] of Object.entries(counts).sort()) { const [s, st] = k.split('|'); lines.push(`| ${s} | ${st} | ${n.toLocaleString()} |`); }
const bad = Object.entries(results).filter(([, [code]]) => code === 3 || code === 4).slice(0, 200);
if (bad.length) {
  lines.push('', '## Removed from planning', '', 'These pages are gone or show a different recipe now, so the app no longer plans them:', '');
  for (const [id, [code]] of bad) { const r = db.get(id); if (r) lines.push(`- ${NAMES[code]}: [${r.title}](${r.url})`); }
}
fs.writeFileSync(path.join(ROOT, 'docs', 'VERIFICATION.md'), lines.join('\n') + '\n');
console.log(lines.slice(0, 14).join('\n'));
