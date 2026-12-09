// Recipe database: decodes the compact index built by pipeline/build-data.mjs and loads
// per-recipe details (ingredients, instructions) from sharded files on demand.

export const MEAL_BITS = { breakfast: 1, lunch: 2, dinner: 4, snack: 8, side: 16 };
export const DIET_BITS = { vegetarian: 1, vegan: 2, pescatarian: 4, glutenFree: 8, dairyFree: 16 };
export const ALLERGEN_BITS = { peanuts: 1, treenuts: 2, shellfish: 4, fish: 8, eggs: 16, dairy: 32, soy: 64, sesame: 128, gluten: 256 };
export const ALLERGEN_LABELS = { peanuts: 'Peanuts', treenuts: 'Tree nuts', shellfish: 'Shellfish', fish: 'Fish', eggs: 'Eggs', dairy: 'Dairy', soy: 'Soy', sesame: 'Sesame', gluten: 'Gluten' };
export const SOURCES = [
  { key: 'allrecipes', name: 'Allrecipes', base: 'https://www.allrecipes.com/' },
  { key: 'epicurious', name: 'Epicurious', base: 'https://www.epicurious.com/recipes/food/views/' },
  { key: 'imported', name: 'Imported', base: '' },
];
export const PROTEIN_EMOJI = { chicken: '🍗', turkey: '🦃', beef: '🥩', pork: '🥓', lamb: '🍖', salmon: '🐟', fish: '🐟', shrimp: '🦐', shellfish: '🦀', tofu: '🌱', legumes: '🫘', eggs: '🥚', cheese: '🧀' };

export class RecipeDB {
  constructor(index, { detailsLoader } = {}) {
    this.cuisines = index.cuisines;
    this.proteins = index.proteins;
    this.keyIngredients = index.keyIngredients;
    const F = index.fields;
    const col = Object.fromEntries(F.map((f, i) => [f, i]));
    const pids = index.perishables || [];
    const decodePU = (a) => { const out = []; if (a) for (let i = 0; i + 1 < a.length; i += 2) if (pids[a[i]]) out.push([pids[a[i]], a[i + 1]]); return out; };
    this.list = index.rows.map((r) => {
      const g = (f) => r[col[f]];
      const src = g('s');
      const rec = {
        id: g('i'), title: g('t'), source: src, sourceName: SOURCES[src]?.name || 'Source',
        url: src === 0 ? SOURCES[0].base + g('u') : src === 1 ? SOURCES[1].base + g('u') : g('u'),
        servings: g('sv'), servingsEstimated: !!g('se'),
        kcal: g('k'), p: g('p'), c: g('c'), f: g('f'),
        nutritionEstimated: g('n') === 1, coverage: g('q'), crossCheck: g('x'),
        totalTime: g('tt') || 0, prepTime: g('pt') || 0, cookTime: g('ct') || 0,
        rating: g('r'), ratingCount: g('rc') || 0,
        meals: g('m'), cuisine: this.cuisines[g('cu')] || 'Other', proteins: (g('pr') || []).map((i) => this.proteins[i]),
        diet: g('d'), allergens: g('a'), keyIngredients: (g('ki') || []).map((i) => this.keyIngredients[i]),
        nIngredients: g('ni'), flags: g('fl') || 0, shard: g('h'),
        fiber: g('fb'), sugar: g('sg'), sodium: g('na'), pu: decodePU(g('pu')),
      };
      return rec;
    });
    this.byId = new Map(this.list.map((r) => [r.id, r]));
    this.detailsLoader = detailsLoader;
    this.shardCache = new Map();
    this.overrides = new Map(); // id -> {kcal,p,c,f,servings,...} from verified source pages
  }

  get(id) {
    const r = this.byId.get(id);
    if (!r) return null;
    const o = this.overrides.get(id);
    return o ? { ...r, ...o } : r;
  }

  addImported(rec) {
    this.byId.set(rec.id, rec);
    this.list.push(rec);
  }

  setOverride(id, o) { if (o) this.overrides.set(id, o); else this.overrides.delete(id); }

  async details(id) {
    const r = this.byId.get(id);
    if (!r) return null;
    if (r.source === 2) return { ing: r.ingredients || [], ins: r.instructions || [] };
    if (!this.shardCache.has(r.shard)) this.shardCache.set(r.shard, this.detailsLoader(r.shard));
    const shard = await this.shardCache.get(r.shard);
    return shard[id] || null;
  }

  search(q, filters = {}, limit = 60) {
    const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const out = [];
    for (const r0 of this.list) {
      const r = this.get(r0.id);
      if (filters.meal && !(r.meals & MEAL_BITS[filters.meal])) continue;
      if (filters.cuisine && r.cuisine !== filters.cuisine) continue;
      if (filters.protein && r.proteins[0] !== filters.protein) continue;
      if (filters.maxTime && r.totalTime && r.totalTime > filters.maxTime) continue;
      if (filters.minProteinShare && (4 * r.p) / Math.max(r.kcal, 1) < filters.minProteinShare) continue;
      if (filters.diet && !(r.diet & DIET_BITS[filters.diet])) continue;
      if (filters.publisherOnly && r.nutritionEstimated) continue;
      if (filters.exclude && filters.exclude(r)) continue;
      if (terms.length) {
        const hay = `${r.title} ${r.cuisine} ${r.proteins.join(' ')} ${r.keyIngredients.join(' ')}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) continue;
      }
      out.push(r);
      if (out.length >= limit * 4) break;
    }
    // rank: title matches first, then rating
    const score = (r) => (terms.length && terms.every((t) => r.title.toLowerCase().includes(t)) ? 2 : 0) + bayesRating(r) / 5;
    return out.sort((a, b) => score(b) - score(a)).slice(0, limit);
  }
}

export function bayesRating(r) {
  if (r.rating == null) return 4.2; // unrated (Epicurious dataset has no ratings)
  const C = 15, m = 4.3;
  return (C * m + (r.rating || 0) * (r.ratingCount || 0)) / (C + (r.ratingCount || 0));
}

export function macroSplit(r) {
  const kc = Math.max(4 * r.p + 4 * r.c + 9 * r.f, 1);
  return { p: (4 * r.p) / kc, c: (4 * r.c) / kc, f: (9 * r.f) / kc };
}
