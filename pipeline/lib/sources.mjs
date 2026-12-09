// Source datasets: where they come from, how to fetch them, and how to read them.
// Every file is pinned by SHA-256 so the build is reproducible and tamper-evident.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CACHE = path.resolve(HERE, '..', '.cache');

export const SOURCES = {
  allrecipes: {
    file: 'allrecipes.csv',
    url: 'https://raw.githubusercontent.com/owlzyseyes/tastyR/main/data-raw/allrecipes.csv',
    sha256: 'c70060dbd0ef57b476f3456a10365352563f84171f119820e1e474eafb030855',
    about: 'tastyR (CRAN, Brian Mubia, 2025): 14,426 recipes scraped from allrecipes.com with per-serving nutrition, ratings, times and the recipe URL.',
  },
  cuisines: {
    file: 'cuisines.csv',
    url: 'https://raw.githubusercontent.com/owlzyseyes/tastyR/main/data-raw/cuisines.csv',
    sha256: 'fdd756a0c44bcda430db837d2b49401c92167e12bc7594090bf430558c7d2ef7',
    about: 'tastyR cuisines: 2,218 allrecipes.com recipes labelled with country/region of origin.',
  },
  epicurious: {
    file: 'epicurious-13k.csv',
    url: 'https://raw.githubusercontent.com/josephrmartinez/recipe-dataset/main/13k-recipes.csv',
    sha256: 'd0e3977da7c1dc287ed75d6770f4064a7caeaa20ef6f64708b730e02f4d5f17a',
    about: '"Food Ingredients and Recipe Dataset" (Kaggle) scraped from epicurious.com: title, ingredients, instructions and the page slug.',
  },
  sr28abbrev: {
    file: 'SR28_ABBREV.txt',
    url: 'https://registry.npmjs.org/fda-nutrient-database/-/fda-nutrient-database-1.0.2.tgz#package/data/ABBREV.txt',
    sha256: '4c42235a001efd5e94ce38001682138056aa1b755427b8a8d315c2b02cd2b85b',
    about: 'USDA National Nutrient Database for Standard Reference, Release 28 (public domain), abbreviated file.',
  },
  sr28des: {
    file: 'SR28_FOOD_DES.txt',
    url: 'https://registry.npmjs.org/fda-nutrient-database/-/fda-nutrient-database-1.0.2.tgz#package/data/FOOD_DES.txt',
    sha256: 'bb2047218cdad1d830da69e760386409fde3b7afabceae604c5479f280d4fa2e',
    about: 'USDA SR28 food descriptions (public domain).',
  },
};

export function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

export function sourcePath(key) {
  const s = SOURCES[key];
  const p = path.join(CACHE, s.file);
  if (!fs.existsSync(p)) throw new Error(`Missing ${p}. Run: node pipeline/fetch-sources.mjs`);
  const h = sha256File(p);
  if (h !== s.sha256) throw new Error(`SHA-256 mismatch for ${s.file}: got ${h}, expected ${s.sha256}`);
  return p;
}

/** RFC 4180 CSV parser (handles quotes, escaped quotes, newlines in fields). */
export function parseCSV(text) {
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

export function readCSVObjects(p) {
  const rows = parseCSV(fs.readFileSync(p, 'utf8').replace(/^﻿/, ''));
  const head = rows[0];
  return rows.slice(1).filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** Parses Python-style list literals as used in the Epicurious CSV: ['a', "b's"] */
export function parsePyList(s) {
  const out = [];
  if (!s) return out;
  let i = s.indexOf('[') + 1;
  while (i < s.length) {
    while (i < s.length && /[\s,]/.test(s[i])) i++;
    if (s[i] === ']' || i >= s.length) break;
    const quote = s[i];
    if (quote !== "'" && quote !== '"') { i++; continue; }
    i++;
    let cur = '';
    while (i < s.length && s[i] !== quote) {
      if (s[i] === '\\' && i + 1 < s.length) { const n = s[i + 1]; cur += n === 'n' ? '\n' : n === 't' ? '\t' : n; i += 2; continue; }
      cur += s[i++];
    }
    i++;
    out.push(cur);
  }
  return out;
}

/** SR28 '^'-separated, '~'-quoted text files. */
export function readSR(p) {
  return fs.readFileSync(p, 'latin1').split(/\r?\n/).filter(Boolean).map((l) => l.split('^').map((x) => x.replace(/^~|~$/g, '')));
}
