import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scrapeHtml, extractRecipe, verifyPage, parseISODuration, cleanText } from '../app/src/main/assets/www/js/core/jsonld.js';
import { RecipeDB } from '../app/src/main/assets/www/js/core/db.js';
import { defaultSettings, generateWeek } from '../app/src/main/assets/www/js/core/planner.js';
import { buildShoppingList, aisleOf, shoppingListText } from '../app/src/main/assets/www/js/core/shopping.js';

// Synthetic page in the schema.org format recipe sites use (test fixture only; not a real recipe).
const FIXTURE = `<!doctype html><html><head><title>Test Skillet Chicken | Example Kitchen</title>
<link rel="canonical" href="https://example.com/recipe/123/test-skillet-chicken/">
<meta property="og:image" content="https://example.com/img.jpg">
<script type="application/ld+json">[{"@context":"http://schema.org","@type":["Recipe","NewsArticle"],
"name":"Test Skillet Chicken &amp; Rice","recipeYield":["4","4 servings"],"totalTime":"PT1H5M","prepTime":"PT15M",
"recipeIngredient":["1 pound skinless, boneless chicken breast","1 cup uncooked white rice","2 cups chicken broth","1 tablespoon olive oil","salt to taste"],
"recipeInstructions":[{"@type":"HowToSection","name":"Rice","itemListElement":[{"@type":"HowToStep","text":"Rinse the rice."}]},{"@type":"HowToStep","text":"Brown the chicken in oil.<br>Add broth and rice; simmer 20 minutes."}],
"nutrition":{"@type":"NutritionInformation","calories":"412 kcal","proteinContent":"31 g","carbohydrateContent":"40 g","fatContent":"12 g","sodiumContent":"600 mg"},
"image":{"@type":"ImageObject","url":"https://example.com/img.jpg"},"aggregateRating":{"ratingValue":"4.7","ratingCount":"120"}}]</script>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"x"}]}</script></head><body></body></html>`;

test('ISO durations', () => {
  assert.equal(parseISODuration('PT1H5M'), 65);
  assert.equal(parseISODuration('P1DT2H'), 1560);
  assert.equal(parseISODuration('PT45M'), 45);
});

test('extract recipe from JSON-LD', () => {
  const page = scrapeHtml(FIXTURE);
  assert.equal(page.jsonld.length, 2);
  assert.equal(page.canonical, 'https://example.com/recipe/123/test-skillet-chicken/');
  const r = extractRecipe(page.jsonld);
  assert.equal(r.name, 'Test Skillet Chicken & Rice');
  assert.equal(r.yield, 4);
  assert.equal(r.ingredients.length, 5);
  assert.deepEqual(r.instructions, ['## Rice', 'Rinse the rice.', 'Brown the chicken in oil.', 'Add broth and rice; simmer 20 minutes.']);
  assert.deepEqual([r.nutrition.kcal, r.nutrition.p, r.nutrition.c, r.nutrition.f], [412, 31, 40, 12]);
  assert.equal(r.totalTime, 65);
  assert.equal(r.image, 'https://example.com/img.jpg');
  assert.equal(cleanText('Salt &amp; pepper&nbsp;to taste'), 'Salt & pepper to taste');
});

test('verification: match, mismatch, gone', () => {
  const page = { status: 200, ...scrapeHtml(FIXTURE) };
  const ours = { title: 'Test Skillet Chicken and Rice' };
  const lines = ['1 pound chicken breast', '1 cup white rice', '2 cups chicken broth', '1 tablespoon olive oil'];
  assert.equal(verifyPage(ours, lines, page).status, 'verified');
  assert.equal(verifyPage({ title: 'Chocolate Lava Cake' }, ['1 cup flour', '4 oz chocolate', '3 eggs'], page).status, 'mismatch');
  assert.equal(verifyPage(ours, lines, { status: 404, jsonld: [] }).status, 'gone');
  assert.equal(verifyPage(ours, lines, { error: 'timeout' }).status, 'unreachable');
});

test('aisles', () => {
  assert.equal(aisleOf('red bell pepper'), 'Produce');
  assert.equal(aisleOf('black pepper'), 'Pantry & spices');
  assert.equal(aisleOf('chicken breast'), 'Meat & seafood');
  assert.equal(aisleOf('ground beef'), 'Meat & seafood');
  assert.equal(aisleOf('cheddar cheese'), 'Dairy & eggs');
  assert.equal(aisleOf('ground cumin'), 'Pantry & spices');
  // processed foods go to their own aisle, not to produce or meat
  const cases = {
    'chicken broth': 'Canned & jarred', 'tomato paste': 'Canned & jarred', 'cream of mushroom soup': 'Canned & jarred', 'coconut milk': 'Canned & jarred',
    'apple cider vinegar': 'Sauces & condiments', 'fish sauce': 'Sauces & condiments', 'peanut butter': 'Sauces & condiments',
    'apple juice': 'Juice & drinks', 'lemon juice': 'Produce', 'pepper jack cheese': 'Dairy & eggs', 'egg noodle': 'Pasta, rice & grains',
    'strawberries': 'Produce', 'tomatoes': 'Produce', 'green bean': 'Produce', 'black bean': 'Canned & jarred', 'frozen spinach': 'Frozen',
    'dried cranberry': 'Nuts, seeds & dried fruit', 'dried dill': 'Pantry & spices', 'sesame oil': 'Pantry & spices', 'bread crumb': 'Pasta, rice & grains',
    'rice wine': 'Wine, beer & spirits', 'butternut squash': 'Produce', 'salt pork': 'Meat & seafood',
  };
  for (const [k, v] of Object.entries(cases)) assert.equal(aisleOf(k), v, k);
});

test('shopping list scales and merges a real plan', async () => {
  const W = new URL('../app/src/main/assets/www/data/', import.meta.url);
  const db = new RecipeDB(JSON.parse(fs.readFileSync(new URL('recipes.json', W))), { detailsLoader: async (h) => JSON.parse(fs.readFileSync(new URL(`details/${h}.json`, W))) });
  const boosters = JSON.parse(fs.readFileSync(new URL('boosters.json', W)));
  const settings = defaultSettings();
  const plan = generateWeek(db, { settings, feedback: {}, history: [], boosters }, '2026-12-07');
  const lines = new Map();
  for (const d of plan.days) for (const it of d.items) if (it.recipeId && !lines.has(it.recipeId)) lines.set(it.recipeId, (await db.details(it.recipeId)).ing);
  const sections = buildShoppingList(db, plan, (id) => lines.get(id), boosters, settings.people);
  assert.ok(sections.length >= 4);
  const all = sections.flatMap((s) => s.items);
  assert.ok(all.length > 20);
  for (const i of all) assert.ok(i.amount !== undefined);
  const txt = shoppingListText(sections);
  assert.match(txt, /☐/);
});
