// Weekly shopping list: scales every planned recipe to the amount you will actually cook
// (both people's portions + tomorrow's leftovers), merges identical ingredients, and groups
// them by aisle.
import { parseIngredient, shoppingKey, UNITS, formatQty, unitLabel } from './ingredients.js';
import { cookServings, snackParts, sayQty } from './planner.js';
import { lineUsage, fmtPurchase, PERISHABLE_BY_ID, matchPerishable } from './perishables.js';

// Ordered: the first rule that matches wins, so processed foods ("chicken broth", "tomato paste",
// "pepper jack cheese", "apple cider vinegar") are caught before the produce and meat rules.
const NOT_LEMON = (k) => /\bjuice\b/.test(k) && !/\b(lemons?|limes?)\b/.test(k);
const RULES = [
  ['Frozen', /\bfrozen\b/],
  ['Pantry & spices', /\boils?\b|\bcooking spray\b|\bsalt$|\bdried (basil|parsley|thyme|dill|rosemary|sage|tarragon|mint|chives?|marjoram|herbs?|cilantro|oregano|porcini|shiitake|mushrooms?|chil(e|i)s?|chil(e|i) peppers?)\b/],
  ['Nuts, seeds & dried fruit', /\bdried (cranberr|cherr|apricot|fig|mango|blueberr|fruit|dates?)\w*|\b(raisins?|prunes?|currants?)\b/],
  ['Produce', /\b(green beans?|string beans?|wax beans?|haricots? verts?|bean sprouts?|tofu|tempeh)\b/],
  ['Canned & jarred', /\b(broth|stock|bouillon|consomm[eé]|soup|tomato (paste|sauce|pur[eé]e)|(crushed|diced|stewed|peeled|fire[- ]roasted|canned|plum) tomato(es)?|passata|canned|condensed|evaporated milk|salsa|enchilada sauce|marinara|pasta sauce|pizza sauce|in adobo|adobo sauce|roasted red peppers?|pimientos?|sun-?dried tomato(es)?|green chil(e|i)s?|pickled|pickles?|relish|olives?|capers?|coconut (milk|cream)|beans?|chickpeas?|garbanzos?|lentils?|pumpkin pur[eé]e|artichoke hearts?|water chestnuts?|bamboo shoots?|hearts of palm|refried)\b/],
  ['Sauces & condiments', /\b(vinegar|soy sauce|tamari|fish sauce|oyster sauce|hoisin|sriracha|hot sauce|chil(i|e) sauce|chil(i|e) garlic sauce|sambal|ketchup|mustard|mayonnaise|mayo|aioli|bbq sauce|barbecue sauce|worcestershire|teriyaki|pesto|dressing|miso|gochujang|harissa|tahini|curry paste|anchovy paste|honey|maple syrup|agave|syrup|jam|jelly|preserves|marmalade|(peanut|almond|cashew|sunflower|nut) butter|nutella|liquid smoke)\b/],
  ['Juice & drinks', (k) => NOT_LEMON(k) || /\b(cider|coffee|espresso|tea|soda|seltzer|club soda|tonic water|kombucha|cola)\b/.test(k)],
  ['Dairy & eggs', /\b(cheese|cheddar|mozzarella|parmesan|parmigiano|pecorino|ricotta|feta|gruy[eè]re|brie|mascarpone|cotija|paneer|halloumi|queso|buttermilk|half-and-half|sour cream|cr[eè]me fra[iî]che|yog(h)?urt|kefir)\b/],
  ['Produce', /\b(onion|garlic|shallot|leek|scallion|green onion|carrot|celery|tomato|potato|sweet potato|yam|pepper(?!corn)|jalape(n|ñ)o|chil[ei]|mushroom|zucchini|squash|spinach|kale|chard|lettuce|romaine|arugula|greens|cabbage|bok choy|broccoli|broccolini|cauliflower|brussels|asparagus|snap pea|snow pea|pea shoot|cucumber|eggplant|avocado|corn on|ear of corn|beet|radish|turnip|parsnip|fennel|ginger|lemongrass|herb|basil|cilantro|parsley|mint|dill|chive|thyme|rosemary|sage|oregano leaves|tarragon|lemon|lime|orange|grapefruit|apple|pear|banana|grape|peach|nectarine|plum|mango|pineapple|melon|cantaloupe|watermelon|kiwi|pomegranate|fig|date(?!s? syrup)|sprout|okra|artichoke|jicama|watercress|endive|radicchio|frisee|microgreen|tomatillo|plantain)(e?s)?\b|berr(y|ies)\b|\bcherr(y|ies)\b/],
  ['Meat & seafood', /\b(chicken|turkey|beef|steak|sirloin|brisket|chuck|pork|bacon|ham|prosciutto|pancetta|sausage|chorizo|kielbasa|salami|pepperoni|lamb|veal|bison|venison|duck|salmon|tuna|cod|tilapia|halibut|haddock|snapper|bass|trout|fish|shrimp|prawn|scallop|crab|lobster|mussel|clam|oyster|squid|calamari|anchov(y|ies))s?\b/],
  ['Wine, beer & spirits', /\b(wine|beer|sake|mirin|sherry|vermouth|bourbon|rum|vodka|tequila|brandy|cognac|whiskey|whisky)\b/],
  ['Pasta, rice & grains', /\b(pasta|spaghetti|linguine|fettuccine|penne|rigatoni|macaroni|orzo|noodles?|ramen|udon|soba|lasagna|gnocchi|tortellini|ravioli|couscous|quinoa|rice|farro|barley|bulgur|oats|oatmeal|polenta|grits|cornmeal|panko|bread ?crumbs?)\b/],
  ['Bakery & tortillas', /\b(bread|baguette|ciabatta|rolls?|buns?|bagels?|pitas?|naan|tortillas?|flatbreads?|english muffins?|croissants?|brioche|sourdough|wraps?)\b/],
  ['Dairy & eggs', /\b(milk|butter|cream|eggs?|ghee)\b/],
  ['Nuts, seeds & dried fruit', /\b(almonds?|walnuts?|pecans?|cashews?|pistachios?|peanuts?|pine nuts?|hazelnuts?|macadamias?|sesame seeds?|sunflower seeds?|pumpkin seeds?|pepitas|chia|flax(seed)?|coconut)\b/],
  ['Baking', /\b(flour|sugar|baking powder|baking soda|yeast|cornstarch|cocoa|chocolate|vanilla|extract|gelatin|molasses|corn syrup|powdered sugar|confectioners)\b/],
];
const PANTRY_EXACT = /^(salt|black pepper|white pepper|ground black pepper|ground pepper|pepper|peppercorns?|black peppercorns?|olive oil|vegetable oil|canola oil|oil|cooking spray|sugar|white sugar|granulated sugar|brown sugar|light brown sugar|dark brown sugar|all-purpose flour|flour|baking powder|baking soda|vanilla extract|vanilla|water|salt black pepper|salt pepper|salt ground black pepper)$/;
const SPICES = /\b(cumin|paprika|chili powder|chile powder|cayenne|oregano|dried thyme|garlic powder|onion powder|cinnamon|nutmeg|turmeric|coriander|curry powder|garam masala|red pepper flakes?|crushed red pepper|bay lea(f|ves)|italian seasoning|dried basil|dried parsley|allspice|ground cloves?|cardamom|seasoning|spice|sumac|za'?atar|five-spice|celery seed|mustard powder|dry mustard|mustard seeds?|ground ginger|fennel seeds?|caraway|saffron|peppercorns?|star anise|cloves? \(whole\))\b/;

export function aisleOf(key) {
  if (PANTRY_EXACT.test(key) || (SPICES.test(key) && !/\b(ground (beef|pork|turkey|chicken|lamb))\b/.test(key))) return 'Pantry & spices';
  for (const [name, rule] of RULES) if (typeof rule === 'function' ? rule(key) : rule.test(key)) return name;
  return 'Other';
}

function displayAmount(entry) {
  const parts = [];
  if (entry.ml > 0) {
    const ml = entry.ml;
    if (ml >= UNITS.cup.ml * 0.25) parts.push(`${formatQty(ml / UNITS.cup.ml)} ${unitLabel('cup', ml / UNITS.cup.ml)}`);
    else if (ml >= UNITS.tbsp.ml) parts.push(`${formatQty(ml / UNITS.tbsp.ml)} Tbsp`);
    else parts.push(`${formatQty(ml / UNITS.tsp.ml)} tsp`);
  }
  if (entry.g > 0) {
    const g = entry.g;
    if (g >= 453.592 * 0.9) parts.push(`${formatQty(g / 453.592)} lb`);
    else parts.push(`${formatQty(g / 28.3495)} oz`);
  }
  for (const [u, n0] of Object.entries(entry.count)) {
    // you buy whole things: round counts up (a pinch/dash stays as is)
    const n = n0 > 0.2 ? Math.ceil(n0 - 0.05) : n0;
    if (u === 'each') parts.push(formatQty(n));
    else parts.push(`${formatQty(n)} ${u.startsWith('pkg:') ? u.slice(4) : unitLabel(u, n)}`);
  }
  if (!parts.length && entry.toTaste) parts.push('to taste');
  return parts.join(' + ');
}

/**
 * @param db RecipeDB
 * @param plan weekly plan
 * @param linesFor (recipeId) => string[]  ingredient lines (verified page lines if available)
 * @param boosters booster definitions
 * @param people settings.people
 * @param dayFilter optional set of day indexes to include
 * @param opts.sim  grocery simulation (perishables.simulateGroceries): fresh items are listed once, as the
 *                  packages to buy, with which meal uses how much and what's left
 */
export function buildShoppingList(db, plan, linesFor, boosters = [], people = [], dayFilter = null, opts = {}) {
  const merged = new Map();
  const fresh = new Map(); // pid -> { variants, recipes }
  const sim = opts.sim || null;
  const add = (key, name, amt, recipeTitle) => {
    if (!merged.has(key)) merged.set(key, { key, name, ml: 0, g: 0, count: {}, toTaste: false, recipes: new Set() });
    const e = merged.get(key);
    if (amt.ml) e.ml += amt.ml;
    if (amt.g) e.g += amt.g;
    if (amt.countUnit) e.count[amt.countUnit] = (e.count[amt.countUnit] || 0) + amt.count;
    if (amt.toTaste) e.toTaste = true;
    if (recipeTitle) e.recipes.add(recipeTitle);
  };
  plan.days.forEach((day, d) => {
    if (dayFilter && !dayFilter.has(d)) return;
    for (const it of day.items) {
      if (!it.recipeId || it.leftoverFrom) continue;
      const r = db.get(it.recipeId);
      if (!r) continue;
      const factor = cookServings(plan, it) / Math.max(r.servings || 1, 0.1);
      for (const line of linesFor(it.recipeId) || []) {
        const p = parseIngredient(line);
        if (!p.name) continue;
        if (sim) {
          const lu = lineUsage(p);
          if (lu && sim.has(lu.it.id)) {
            if (!fresh.has(lu.it.id)) fresh.set(lu.it.id, { variants: new Set(), recipes: new Set() });
            const f = fresh.get(lu.it.id);
            f.variants.add(shoppingKey(p.name));
            f.recipes.add(r.title);
            continue;
          }
        }
        let key = shoppingKey(p.name);
        // "¾ teaspoon basil" is the dried jar, not a bunch from the produce aisle
        const herb = /^(?:dried )?(basil|parsley|thyme|rosemary|sage|tarragon|dill(?: weed)?|mint|chive|cilantro|marjoram|oregano)(?: lea(?:f|ves))?$/.exec(key || '');
        if (herb && !matchPerishable(p)) key = `dried ${herb[1].replace(' weed', '')}`;
        if (!key || /^(water|ice|ice cube)$/.test(key) || /\b(foil|parchment|plastic wrap|toothpick|skewer|twine|thermometer)\b/.test(key)) continue;
        const name = key;
        if (p.qty == null) { add(key, name, { toTaste: true }, r.title); continue; }
        const q = (p.qtyMax != null ? (p.qty + p.qtyMax) / 2 : p.qty) * factor;
        const u = p.unit;
        if (u && UNITS[u]?.kind === 'vol') add(key, name, { ml: q * UNITS[u].ml }, r.title);
        else if (u && UNITS[u]?.kind === 'wt') add(key, name, { g: q * UNITS[u].g }, r.title);
        else if (p.size && p.size.unit && UNITS[p.size.unit]) {
          const label = `pkg:${u || 'package'}${u ? '' : ''} (${formatQty(p.size.qty)} ${unitLabel(p.size.unit, p.size.qty)})`;
          add(key, name, { countUnit: label.replace('pkg:', 'pkg:'), count: q }, r.title);
        } else add(key, name, { countUnit: u || 'each', count: q }, r.title);
      }
    }
  });
  // boosters: total servings per booster across people/days
  const bTotals = new Map();
  plan.days.forEach((day, d) => {
    if (dayFilter && !dayFilter.has(d)) return;
    for (const pid of Object.keys(day.boosters || {})) for (const b of day.boosters[pid]) bTotals.set(b.id, (bTotals.get(b.id) || 0) + b.servings);
  });
  const sections = new Map();
  for (const [pid, f] of fresh) {
    const it = PERISHABLE_BY_ID.get(pid);
    const r = sim.get(pid);
    const main = r.buys.filter((b) => !b.topUp && (b.trip ?? 0) === 0);
    const amount = main.length ? main.map(fmtPurchase).join(' + ') : r.buys.length ? 'see below' : 'already have';
    if (!sections.has(it.aisle)) sections.set(it.aisle, []);
    sections.get(it.aisle).push({ key: `p:${pid}`, name: it.name, amount, recipes: [...f.recipes], fresh: { pid, variants: [...f.variants] } });
  }
  for (const e of merged.values()) {
    const aisle = aisleOf(e.key);
    if (!sections.has(aisle)) sections.set(aisle, []);
    sections.get(aisle).push({ key: e.key, name: e.name, amount: displayAmount(e), recipes: [...e.recipes] });
  }
  if (bTotals.size) {
    const arr = [];
    for (const [id, n] of bTotals) {
      const b = boosters.find((x) => x.id === id);
      if (b) arr.push({ key: `booster:${id}`, name: b.name, amount: `${formatQty(n)} × ${b.serving}`, recipes: ['Add-ons'] });
    }
    sections.set('Add-ons (macro boosters)', arr);
  }
  // snacks: how much of each snack food the shown days need, for everyone
  const snackTotals = new Map();
  plan.days.forEach((day, d) => {
    if (dayFilter && !dayFilter.has(d)) return;
    for (const sn of Object.values(day.snacks || {})) for (const part of snackParts(sn)) snackTotals.set(part.food, (snackTotals.get(part.food) || 0) + part.servings);
  });
  if (snackTotals.size) {
    sections.set('Snacks', [...snackTotals].map(([id, sv]) => {
      const b = boosters.find((x) => x.id === id);
      return { key: `snack:${id}`, name: b?.name || id, amount: sayQty(id, sv), recipes: ['Snacks'] };
    }));
  }
  const ORDER = ['Produce', 'Meat & seafood', 'Dairy & eggs', 'Bakery & tortillas', 'Pasta, rice & grains', 'Canned & jarred', 'Frozen', 'Sauces & condiments', 'Nuts, seeds & dried fruit', 'Baking', 'Juice & drinks', 'Wine, beer & spirits', 'Snacks', 'Add-ons (macro boosters)', 'Other', 'Pantry & spices'];
  return ORDER.filter((s) => sections.has(s)).map((s) => ({ name: s, items: sections.get(s).sort((a, b) => a.name.localeCompare(b.name)) }));
}

export function shoppingListText(sections, checked = {}) {
  const out = [];
  for (const s of sections) {
    const items = s.items.filter((i) => !checked[i.key]);
    if (!items.length) continue;
    out.push(`${s.name.toUpperCase()}`);
    for (const i of items) out.push(`☐ ${i.name}${i.amount ? ` — ${i.amount}` : ''}`);
    out.push('');
  }
  return out.join('\n').trim();
}
