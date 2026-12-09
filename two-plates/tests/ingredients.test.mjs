import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIngredient, splitJoinedIngredients, shoppingKey, nutritionKey, formatQty, scaledText, readQuantity, dietAndAllergens } from '../app/src/main/assets/www/js/core/ingredients.js';

const close = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('quantities', () => {
  close(readQuantity('2 ¾ cups').qty, 2.75);
  close(readQuantity('1 1/2 tsp').qty, 1.5);
  close(readQuantity('½ onion').qty, 0.5);
  close(readQuantity('.25 ounce').qty, 0.25);
  const r = readQuantity('1 to 2 tablespoons');
  close(r.qty, 1); close(r.qtyMax, 2);
  const r2 = readQuantity('2-3 cloves');
  close(r2.qty, 2); close(r2.qtyMax, 3);
});

test('basic lines', () => {
  let p = parseIngredient('⅓ cup margarine, softened');
  close(p.qty, 1 / 3); assert.equal(p.unit, 'cup'); assert.equal(p.name, 'margarine'); assert.equal(p.note, 'softened');
  p = parseIngredient('2  eggs');
  close(p.qty, 2); assert.equal(p.unit, null); assert.equal(p.name, 'eggs');
  p = parseIngredient('1 (15 ounce) can pumpkin puree');
  close(p.qty, 1); assert.equal(p.unit, 'can'); close(p.size.qty, 15); assert.equal(p.size.unit, 'oz'); assert.equal(p.name, 'pumpkin puree');
  p = parseIngredient('2 ¾ cups all-purpose flour, or more as needed');
  close(p.qty, 2.75); assert.equal(p.unit, 'cup'); assert.equal(p.name, 'all-purpose flour');
  p = parseIngredient('½  onion, finely chopped');
  close(p.qty, 0.5); assert.equal(p.name, 'onion'); assert.equal(p.note, 'finely chopped');
  p = parseIngredient('salt and ground black pepper to taste');
  assert.equal(p.qty, null); assert.equal(p.toTaste, true); assert.equal(p.name, 'salt and ground black pepper');
  p = parseIngredient('1 pinch salt');
  close(p.qty, 1); assert.equal(p.unit, 'pinch'); assert.equal(p.name, 'salt');
});

test('epicurious style', () => {
  let p = parseIngredient('1 (3½–4-lb.) whole chicken');
  close(p.qty, 1); close(p.size.qty, 3.75); assert.equal(p.size.unit, 'lb'); assert.equal(p.name, 'whole chicken');
  p = parseIngredient('2¾ tsp. kosher salt, divided, plus more');
  close(p.qty, 2.75); assert.equal(p.unit, 'tsp'); assert.equal(p.name, 'kosher salt');
  p = parseIngredient('6 Tbsp. unsalted butter, melted, plus 3 Tbsp. room temperature');
  close(p.qty, 6); assert.equal(p.unit, 'tbsp'); assert.equal(p.name, 'unsalted butter');
  p = parseIngredient('Pinch of crushed red pepper flakes');
  close(p.qty, 1); assert.equal(p.unit, 'pinch'); assert.equal(p.name, 'crushed red pepper flakes');
  p = parseIngredient('2 medium apples (such as Gala or Pink Lady; about 14 oz. total), cored, cut into 1" pieces');
  close(p.qty, 2); assert.equal(p.sizeWord, 'medium'); assert.equal(p.name, 'apples');
  p = parseIngredient('1½ oz. reposado tequila');
  close(p.qty, 1.5); assert.equal(p.unit, 'oz'); assert.equal(p.name, 'reposado tequila');
  p = parseIngredient('1 lb. ground beef');
  assert.equal(p.unit, 'lb'); assert.equal(p.name, 'ground beef');
  p = parseIngredient('2 T olive oil');
  assert.equal(p.unit, 'tbsp');
  p = parseIngredient('1 t salt');
  assert.equal(p.unit, 'tsp');
  p = parseIngredient('4 (6 ounce) skinless, boneless chicken breast halves');
  close(p.size.qty, 6); assert.equal(p.name, 'skinless boneless chicken breast halves');
  p = parseIngredient('1 apple - peeled, cored and chopped');
  assert.equal(p.name, 'apple'); assert.equal(p.note, 'peeled, cored and chopped');
  p = parseIngredient('4 skinless, boneless chicken breast halves - pounded thin');
  assert.equal(p.name, 'skinless boneless chicken breast halves'); assert.equal(p.note, 'pounded thin');
  p = parseIngredient('1 (1 inch) piece fresh ginger, minced');
  assert.equal(p.unit, 'piece'); assert.equal(p.name, 'fresh ginger');
  p = parseIngredient('1 c. milk');
  assert.equal(p.unit, 'cup'); assert.equal(p.name, 'milk');
  p = parseIngredient('2 fl oz lime juice');
  assert.equal(p.unit, 'floz'); assert.equal(p.name, 'lime juice');
  p = parseIngredient('3 large eggs');
  assert.equal(p.sizeWord, 'large'); assert.equal(p.name, 'eggs');
  p = parseIngredient('1 can (14.5 oz) diced tomatoes');
  assert.equal(p.unit, 'can'); close(p.size.qty, 14.5);
  p = parseIngredient('400g chickpeas');
  close(p.qty, 400); assert.equal(p.unit, 'g'); assert.equal(p.name, 'chickpeas');
  p = parseIngredient('1 cup cilantro (optional)');
  assert.equal(p.optional, true); assert.equal(p.name, 'cilantro');
  p = parseIngredient('Kosher salt');
  assert.equal(p.qty, null); assert.equal(p.name, 'Kosher salt');
  p = parseIngredient('1 large onion, chopped');
  assert.equal(p.sizeWord, 'large'); assert.equal(p.name, 'onion');
  p = parseIngredient('1 inch ginger, grated');
  assert.equal(p.unit, 'inch');
  p = parseIngredient('3 cloves garlic, minced');
  assert.equal(p.unit, 'clove'); assert.equal(p.name, 'garlic');
});

test('joined allrecipes splitter', () => {
  const j = '2 tablespoons olive oil, or to taste, ½  onion, finely chopped, 2 cloves garlic, finely chopped, 8 cups tomato sauce, salt and pepper to taste, 4 skinless, boneless chicken breast halves, cooking spray';
  const parts = splitJoinedIngredients(j);
  assert.deepEqual(parts, [
    '2 tablespoons olive oil, or to taste', '½ onion, finely chopped', '2 cloves garlic, finely chopped', '8 cups tomato sauce',
    'salt and pepper to taste', '4 skinless, boneless chicken breast halves', 'cooking spray',
  ]);
});

test('keys', () => {
  assert.equal(shoppingKey('fresh basil leaves'), 'basil leaf');
  assert.equal(shoppingKey('large eggs'), 'egg');
  assert.equal(shoppingKey('kosher salt'), 'salt');
  assert.equal(shoppingKey('extra-virgin olive oil'), 'olive oil');
  assert.equal(shoppingKey('Roma tomatoes'), 'roma tomato');
  assert.equal(nutritionKey('uncooked long-grain white rice'), 'uncooked long-grain white rice');
});

test('format & scale', () => {
  assert.equal(formatQty(0.5), '½');
  assert.equal(formatQty(1.333), '1 ⅓');
  assert.equal(formatQty(2.74), '2 ¾');
  assert.equal(formatQty(0.98), '1');
  const p = parseIngredient('1 cup rice');
  assert.equal(scaledText(p, 0.5), '½ cup rice');
  assert.equal(scaledText(parseIngredient('3 tablespoons butter'), 0.25), '2 ¼ tsp butter');
  assert.equal(scaledText(parseIngredient('2 teaspoons garlic powder'), 1.9), '1 ¼ Tbsp garlic powder');
  assert.equal(scaledText(parseIngredient('1 egg'), 1.9), '2 eggs');
  assert.equal(scaledText(parseIngredient('1 large potato, diced'), 2), '2 large potatoes, diced');
  assert.equal(scaledText(parseIngredient('2 tablespoons soy sauce'), 2), '¼ cup soy sauce');
  assert.equal(scaledText(parseIngredient('1 (15 ounce) can black beans, drained'), 2), '2 (15 ounce) cans black beans, drained');
});

test('"About 3 cups" and "your favorite" are not part of the ingredient', () => {
  let p = parseIngredient('About 3 cups of your favorite tomato sauce');
  assert.equal(p.qty, 3);
  assert.equal(p.unit, 'cup');
  assert.equal(p.name, 'tomato sauce');
  p = parseIngredient('approximately 1/2 cup milk');
  assert.equal(p.qty, 0.5);
  assert.equal(p.name, 'milk');
  assert.equal(parseIngredient('1 cup salsa of your choice').name, 'salsa');
});

test('allergens: plurals and run-together words are caught, look-alikes are not', () => {
  const tags = (...lines) => dietAndAllergens(lines);
  // the words that used to slip through
  for (const l of ['2 pounds lump crabmeat, picked over', '1 lb shrimps', '2 lobsters', '1 lb crayfish tails', '8 oz imitation crab (surimi)', 'seafood stock']) {
    const d = tags(l);
    assert.ok(d.allergens.includes('shellfish'), l);
    assert.equal(d.vegetarian, false, l);
  }
  for (const l of ['4 anchovies, minced', '1/2 cup Caesar dressing', '1 tablespoon Worcestershire sauce', '2 tablespoons fish sauce']) {
    assert.ok(tags(l).allergens.includes('fish'), l);
  }
  assert.ok(tags('1 cup soymilk').allergens.includes('soy'));
  assert.ok(tags('8 ounces textured vegetable protein').allergens.includes('soy'));
  // look-alikes that are fine
  for (const l of ['8 oz oyster mushrooms', '1 cup oyster crackers', '1 tablespoon vegetarian oyster sauce', '2 tbsp vegan fish sauce', '1 crabapple', '1 tablespoon Old Bay seafood seasoning']) {
    const d = tags(l);
    assert.ok(!d.allergens.includes('shellfish') && !d.allergens.includes('fish'), l);
    assert.equal(d.vegetarian, true, l);
  }
  assert.ok(!tags('1 pound zucchini noodles').allergens.includes('gluten'));
  assert.ok(!tags('1 spaghetti squash').allergens.includes('gluten'));
  assert.ok(tags('8 oz egg noodles').allergens.includes('gluten'));
  assert.ok(!tags('1 cup coconut milk').allergens.includes('dairy'));
  assert.ok(!tags('1/4 teaspoon ground nutmeg').allergens.includes('treenuts'));
});
