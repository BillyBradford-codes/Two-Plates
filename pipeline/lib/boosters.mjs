// "Boosters": simple single-ingredient add-ons (USDA SR28 values) the planner can add to one
// person's day to close the gap between shared meals and that person's macro targets.
import { loadFoodDB } from './nutrition.mjs';

// id, display name, serving label, grams, USDA description (exact), kind, diet tags
const B = [
  ['greek-yogurt', 'Greek yogurt, plain nonfat', '1 cup (227 g)', 227, 'Yogurt, Greek, plain, nonfat', 'protein', ['vegetarian']],
  ['cottage-cheese', 'Cottage cheese, 1%', '½ cup (113 g)', 113, 'Cheese, cottage, lowfat, 1% milkfat', 'protein', ['vegetarian']],
  ['whey', 'Whey protein powder', '1 scoop (30 g)', 30, 'Beverages, Protein powder whey based', 'protein', ['vegetarian']],
  ['egg-whites', 'Egg whites', '½ cup (122 g)', 122, 'Egg, white, raw, fresh', 'protein', ['vegetarian']],
  ['boiled-eggs', 'Hard-boiled eggs', '2 large (100 g)', 100, 'Egg, whole, cooked, hard-boiled', 'protein', ['vegetarian']],
  ['chicken-breast', 'Grilled chicken breast', '4 oz cooked (113 g)', 113, 'Chicken, broiler or fryers, breast, skinless, boneless, meat only, cooked, grilled', 'protein', []],
  ['tuna', 'Tuna, canned in water', '1 can drained (142 g)', 142, 'Fish, tuna, light, canned in water, drained solids', 'protein', ['pescatarian']],
  ['turkey-slices', 'Roast turkey breast', '3 oz (85 g)', 85, 'Turkey, breast, from whole bird, meat only, roasted', 'protein', []],
  ['jerky', 'Beef jerky', '1 oz (28 g)', 28, 'Snacks, beef jerky, chopped and formed', 'protein', []],
  ['string-cheese', 'String cheese (part-skim mozzarella)', '2 sticks (56 g)', 56, 'Cheese, mozzarella, part skim milk', 'protein', ['vegetarian']],
  ['edamame', 'Edamame, shelled', '1 cup (155 g)', 155, 'Edamame, frozen, prepared', 'protein', ['vegetarian', 'vegan']],
  ['tofu', 'Extra-firm tofu', '½ block (200 g)', 200, 'Tofu, extra firm, prepared with nigari', 'protein', ['vegetarian', 'vegan']],
  ['skim-milk', 'Skim milk', '1 cup (245 g)', 245, 'Milk, nonfat, fluid, with added vitamin A and vitamin D (fat free or skim)', 'mixed', ['vegetarian']],
  ['oats', 'Rolled oats (dry)', '½ cup (40 g)', 40, 'Cereals, oats, regular and quick, not fortified, dry', 'carb', ['vegetarian', 'vegan']],
  ['white-rice', 'White rice, cooked', '1 cup (158 g)', 158, 'Rice, white, long-grain, regular, cooked, enriched, with salt', 'carb', ['vegetarian', 'vegan', 'glutenFree']],
  ['brown-rice', 'Brown rice, cooked', '1 cup (195 g)', 195, 'Rice, brown, long-grain, cooked', 'carb', ['vegetarian', 'vegan', 'glutenFree']],
  ['quinoa', 'Quinoa, cooked', '1 cup (185 g)', 185, 'Quinoa, cooked', 'carb', ['vegetarian', 'vegan', 'glutenFree']],
  ['wholewheat-bread', 'Whole-wheat toast', '2 slices (64 g)', 64, 'Bread, whole-wheat, commercially prepared', 'carb', ['vegetarian', 'vegan']],
  ['sweet-potato', 'Baked sweet potato', '1 medium (114 g)', 114, 'Sweet potato, cooked, baked in skin, flesh, without salt', 'carb', ['vegetarian', 'vegan', 'glutenFree']],
  ['banana', 'Banana', '1 medium (118 g)', 118, 'Bananas, raw', 'carb', ['vegetarian', 'vegan', 'glutenFree']],
  ['apple', 'Apple', '1 medium (182 g)', 182, 'Apples, raw, with skin', 'carb', ['vegetarian', 'vegan', 'glutenFree']],
  ['blueberries', 'Blueberries', '1 cup (148 g)', 148, 'Blueberries, raw', 'carb', ['vegetarian', 'vegan', 'glutenFree']],
  ['black-beans', 'Black beans, canned', '½ cup (120 g)', 120, 'Beans, black, mature seeds, canned, low sodium', 'mixed', ['vegetarian', 'vegan', 'glutenFree']],
  ['hummus', 'Hummus', '¼ cup (62 g)', 62, 'Hummus, commercial', 'mixed', ['vegetarian', 'vegan', 'glutenFree']],
  ['almonds', 'Almonds', '1 oz (28 g)', 28, 'Nuts, almonds', 'fat', ['vegetarian', 'vegan', 'glutenFree']],
  ['peanut-butter', 'Peanut butter', '2 Tbsp (32 g)', 32, 'Peanut butter, smooth style, without salt', 'fat', ['vegetarian', 'vegan', 'glutenFree']],
  ['avocado', 'Avocado', '½ fruit (75 g)', 75, 'Avocados, raw, all commercial varieties', 'fat', ['vegetarian', 'vegan', 'glutenFree']],
  ['olive-oil', 'Olive oil (drizzle)', '1 Tbsp (13.5 g)', 13.5, 'Oil, olive, salad or cooking', 'fat', ['vegetarian', 'vegan', 'glutenFree']],
  ['cheddar', 'Cheddar cheese', '1 oz (28 g)', 28, 'Cheese, cheddar', 'fat', ['vegetarian']],
  // snack-only foods: used for the planned snack, not offered as add-ons
  ['baby-carrots', 'Baby carrots', '1 cup (128 g)', 128, 'Carrots, baby, raw', 'snack', ['vegetarian', 'vegan']],
  ['cucumber', 'Cucumber slices', '1 cup (104 g)', 104, 'Cucumber, with peel, raw', 'snack', ['vegetarian', 'vegan']],
  ['celery', 'Celery sticks', '1 cup (101 g)', 101, 'Celery, raw', 'snack', ['vegetarian', 'vegan']],
  ['grapes', 'Grapes', '1 cup (151 g)', 151, 'Grapes, red or green (European type, such as Thompson seedless), raw', 'snack', ['vegetarian', 'vegan']],
  ['strawberries', 'Strawberries', '1 cup (152 g)', 152, 'Strawberries, raw', 'snack', ['vegetarian', 'vegan']],
  ['orange', 'Orange', '1 medium (140 g)', 140, 'Oranges, raw, navels', 'snack', ['vegetarian', 'vegan']],
  ['pear', 'Pear', '1 medium (178 g)', 178, 'Pears, raw', 'snack', ['vegetarian', 'vegan']],
  ['popcorn', 'Air-popped popcorn', '3 cups (24 g)', 24, 'Snacks, popcorn, air-popped', 'snack', ['vegetarian', 'vegan']],
  ['rice-cakes', 'Brown rice cakes', '2 cakes (18 g)', 18, 'Snacks, rice cakes, brown rice, plain, unsalted', 'snack', ['vegetarian', 'vegan']],
  ['wheat-crackers', 'Whole-wheat crackers', '1 oz (28 g)', 28, 'Crackers, whole-wheat', 'snack', ['vegetarian', 'vegan']],
];
const SNACK_ONLY = new Set(['baby-carrots', 'cucumber', 'celery', 'grapes', 'strawberries', 'orange', 'pear', 'popcorn', 'rice-cakes', 'wheat-crackers']);

// allergen tags (keys from classify.mjs)
const ALLERGENS = {
  'greek-yogurt': ['dairy'], 'cottage-cheese': ['dairy'], whey: ['dairy'], 'egg-whites': ['eggs'], 'boiled-eggs': ['eggs'], tuna: ['fish'],
  'string-cheese': ['dairy'], edamame: ['soy'], tofu: ['soy'], 'skim-milk': ['dairy'], 'wholewheat-bread': ['gluten'], oats: [],
  almonds: ['treenuts'], 'peanut-butter': ['peanuts'], cheddar: ['dairy'], jerky: ['soy'], hummus: ['sesame'], 'wheat-crackers': ['gluten'],
};
// default on/off: start with whole foods most people already eat; user can change in Settings
const DEFAULT_ON = new Set(['greek-yogurt', 'cottage-cheese', 'boiled-eggs', 'chicken-breast', 'tuna', 'edamame', 'tofu', 'oats', 'white-rice', 'wholewheat-bread', 'banana', 'apple', 'almonds', 'peanut-butter', 'avocado', 'skim-milk', 'string-cheese', 'blueberries', 'hummus']);

export function buildBoosters() {
  const db = loadFoodDB();
  const byDesc = new Map(db.foods.map((f) => [f.desc.toLowerCase(), f]));
  const out = [];
  for (const [id, name, label, g, desc, kind, tags] of B) {
    const f = byDesc.get(desc.toLowerCase());
    if (!f) { console.warn(`[boosters] USDA food not found: ${desc}`); continue; }
    const k = g / 100;
    const diet = new Set(tags);
    if (diet.has('vegetarian')) diet.add('pescatarian');
    if (tags.includes('pescatarian')) diet.add('pescatarian');
    const allergens = ALLERGENS[id] || [];
    out.push({
      id, name, serving: label, grams: g, kind,
      kcal: Math.round(f.kcal * k), p: Math.round(f.p * k * 10) / 10, c: Math.round(f.c * k * 10) / 10, f: Math.round(f.f * k * 10) / 10,
      usda: { ndb: f.ndb, desc: f.desc },
      vegetarian: diet.has('vegetarian'), vegan: diet.has('vegan'), pescatarian: diet.has('pescatarian') || diet.has('vegetarian'),
      glutenFree: !allergens.includes('gluten'), dairyFree: !allergens.includes('dairy'),
      allergens, defaultOn: DEFAULT_ON.has(id), ...(SNACK_ONLY.has(id) ? { snackOnly: true } : {}),
    });
  }
  return out;
}
