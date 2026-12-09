// Reads schema.org/Recipe data that recipe sites embed in their pages (JSON-LD), and checks
// that a page really is the recipe we have in the database ("verification").
import { shoppingKey, parseIngredient } from './ingredients.js';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', eacute: 'é', egrave: 'è', ntilde: 'ñ', uuml: 'ü', ouml: 'ö', auml: 'ä', ccedil: 'ç', reg: '®', trade: '™', copy: '©', times: '×' };
export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
    if (e[0] === '#') { const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(code) ? String.fromCodePoint(code) : m; }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
export function cleanText(s) {
  return decodeEntities(String(s ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

function* walk(node) {
  if (!node) return;
  if (Array.isArray(node)) { for (const x of node) yield* walk(x); return; }
  if (typeof node !== 'object') return;
  yield node;
  if (node['@graph']) yield* walk(node['@graph']);
  if (node.mainEntity) yield* walk(node.mainEntity);
}
const isRecipe = (n) => { const t = n['@type']; return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe')); };

export function parseISODuration(s) {
  if (!s || typeof s !== 'string') return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(s.trim());
  if (!m) return null;
  return (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) + Math.round((+m[4] || 0) / 60);
}
function firstNumber(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (Array.isArray(v)) { for (const x of v) { const n = firstNumber(x); if (n != null) return n; } return null; }
  const m = /(\d+(?:\.\d+)?)/.exec(String(v).replace(/,/g, ''));
  return m ? parseFloat(m[1]) : null;
}
function instructionsOf(v) {
  const out = [];
  const visit = (x) => {
    if (!x) return;
    if (typeof x === 'string') { cleanText(x).split(/\n+/).forEach((s) => s.trim() && out.push(s.trim())); return; }
    if (Array.isArray(x)) { x.forEach(visit); return; }
    if (typeof x === 'object') {
      if (x.itemListElement) { if (x.name && (x['@type'] === 'HowToSection')) out.push(`## ${cleanText(x.name)}`); visit(x.itemListElement); return; }
      if (x.text) { visit(x.text); return; }
      if (x.name) visit(x.name);
    }
  };
  visit(v);
  return out.filter((s) => s.length > 1);
}
function imageOf(v) {
  if (!v) return null;
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return imageOf(v[0]);
  return v.url || v.contentUrl || null;
}

/** @param {string[]} blocks raw JSON-LD <script> contents */
export function extractRecipe(blocks) {
  for (const raw of blocks || []) {
    let data;
    try { data = JSON.parse(String(raw).trim().replace(/^<!--|-->$/g, '')); } catch { try { data = JSON.parse(String(raw).replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; } }
    for (const n of walk(data)) {
      if (!isRecipe(n)) continue;
      const nut = n.nutrition || {};
      const nutrition = {
        kcal: firstNumber(nut.calories), p: firstNumber(nut.proteinContent), c: firstNumber(nut.carbohydrateContent), f: firstNumber(nut.fatContent),
        fiber: firstNumber(nut.fiberContent), sugar: firstNumber(nut.sugarContent), sodium: firstNumber(nut.sodiumContent),
      };
      const hasNutrition = nutrition.kcal != null && nutrition.p != null && nutrition.c != null && nutrition.f != null;
      return {
        name: cleanText(n.name || n.headline || ''),
        yield: firstNumber(n.recipeYield),
        yieldText: Array.isArray(n.recipeYield) ? n.recipeYield.map(String).join(' / ') : n.recipeYield != null ? String(n.recipeYield) : '',
        ingredients: (n.recipeIngredient || n.ingredients || []).map(cleanText).filter(Boolean),
        instructions: instructionsOf(n.recipeInstructions),
        nutrition: hasNutrition ? nutrition : null,
        image: imageOf(n.image),
        totalTime: parseISODuration(n.totalTime), prepTime: parseISODuration(n.prepTime), cookTime: parseISODuration(n.cookTime),
        rating: n.aggregateRating ? firstNumber(n.aggregateRating.ratingValue) : null,
        ratingCount: n.aggregateRating ? firstNumber(n.aggregateRating.ratingCount ?? n.aggregateRating.reviewCount) : null,
        author: typeof n.author === 'string' ? n.author : Array.isArray(n.author) ? n.author.map((a) => a?.name).filter(Boolean).join(', ') : n.author?.name || '',
      };
    }
  }
  return null;
}

const STOP = new Set(['the', 'and', 'with', 'a', 'an', 'of', 'in', 'on', 'for', 'easy', 'best', 'quick', 'simple', 'recipe', 'homemade', 'my', 'chef', "john's", 'johns', 'i', 'ii', 'iii']);
const toks = (s) => new Set(String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)));

export function titleSimilarity(a, b) {
  const A = toks(a), B = toks(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}

export function ingredientOverlap(ourLines, pageLines) {
  const keys = (ls) => new Set(ls.map((l) => shoppingKey(parseIngredient(l).name)).filter((k) => k && k.length > 2));
  const A = keys(ourLines), B = keys(pageLines);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const a of A) { if (B.has(a)) { inter++; continue; } for (const b of B) if (a.includes(b) || b.includes(a)) { inter++; break; } }
  return inter / A.size;
}

/**
 * Compare our database record with what the publisher's page says today.
 * @returns {{status:'verified'|'mismatch'|'no-recipe'|'gone'|'unreachable', titleScore:number, ingScore:number, reason:string}}
 */
export function verifyPage(recipe, ourLines, page) {
  if (!page || page.error) return { status: 'unreachable', titleScore: 0, ingScore: 0, reason: page?.error || 'no response' };
  if (page.status === 404 || page.status === 410) return { status: 'gone', titleScore: 0, ingScore: 0, reason: `HTTP ${page.status}` };
  if (page.status && page.status >= 400) return { status: 'unreachable', titleScore: 0, ingScore: 0, reason: `HTTP ${page.status}` };
  const pr = extractRecipe(page.jsonld || []);
  if (!pr) {
    const ts = titleSimilarity(recipe.title, page.title || '');
    return { status: ts >= 0.6 ? 'verified-title' : 'no-recipe', titleScore: ts, ingScore: 0, reason: 'page has no structured recipe data' };
  }
  const titleScore = titleSimilarity(recipe.title, pr.name || page.title || '');
  const ingScore = ingredientOverlap(ourLines || [], pr.ingredients);
  const ok = (titleScore >= 0.6 && ingScore >= 0.5) || ingScore >= 0.8 || (titleScore >= 0.9 && !pr.ingredients.length);
  return { status: ok ? 'verified' : 'mismatch', titleScore, ingScore, reason: ok ? '' : `title ${Math.round(titleScore * 100)}% / ingredients ${Math.round(ingScore * 100)}% match`, page: pr };
}

/** Pull JSON-LD blocks, <title>, canonical and og:image out of raw HTML (used outside Android). */
export function scrapeHtml(html) {
  const jsonld = [];
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) jsonld.push(m[1]);
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '';
  const canonical = (/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)/i.exec(html) || [])[1] || '';
  const ogImage = (/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)/i.exec(html) || [])[1] || '';
  return { jsonld, title: cleanText(title), canonical, ogImage };
}
