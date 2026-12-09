// Perishable groceries: what you actually have to buy (whole packages at Stop & Shop,
// Market Basket or BJ's), how long each keeps (USDA FoodKeeper), and a day-by-day simulation of
// a week's plan that says which package each recipe draws from, what is left over, and when it
// spoils. The planner uses the simulation's cost to pick recipes that finish what you buy.
// Package sizes and shelf lives, with sources, are listed in docs/STORE_SIZES.md.
import { parseIngredient, readQuantity, UNITS, PACKAGE_UNITS, formatQty } from './ingredients.js';

const OZ = 28.3495, LB = 453.592, FLOZ = 29.5735, CUP = 236.588;
const oz = (n) => n * OZ, lb = (n) => n * LB, fl = (n) => n * FLOZ;

export const STORES = [
  { id: 'ss', name: 'Stop & Shop' },
  { id: 'mb', name: 'Market Basket' },
  { id: 'bj', name: "BJ's" },
];
const FALLBACK = { ss: ['mb', 'bj'], mb: ['ss', 'bj'], bj: ['ss', 'mb'] };

// tier: 1 = spoils fast or costs a lot, 2 = normal, 3 = keeps a while, 4 = household staple (shown, not optimized)
export const TIER_WEIGHT = { 1: 1, 2: 0.7, 3: 0.3, 4: 0 };

const NOT_FRESH = /\b(frozen|canned|dried|dehydrated|freeze[- ]dried|powder(ed)?|extract|soup|broth|stock|bouillon|jarred|pickled|instant|imitation|substitute|flavou?red|jell-?o|gelatin|candy|candied|chips)\b/;
const HERB_DRIED = /\b(dried|dry|ground|flakes?|powder|seasoning|rubbed|crushed|paste|tube|pesto|sauce|dressing|chutney|jelly|tea|extract|oil|freeze[- ]dried|seeds?)\b/;
const HERB_FRESH = /\b(fresh|sprigs?|leaves|leaf|bunch|handful|chopped|minced|snipped|torn|julienned|chiffonade|sliced|picked|whole|stems?|coarsely|finely|roughly)\b/;

/**
 * Package list entries: [size in the item's base unit, label, count of sealed units in the pack, typical?]
 * "typical" marks a size that is standard at that kind of store but that we could not confirm on
 * the store's own listing.
 */
const P = (id, name, aisle, base, re, o) => ({ id, name, aisle, base, re, tier: 2, frz: false, ...o });

export const PERISHABLES = [
  // ---------------------------------------------------------------- herbs
  P('cilantro', 'Cilantro', 'Produce', 'g', /\b(cilantro|coriander (leaves|sprigs))\b/, {
    not: /\b(seeds?|ground|dressing|sauce|chutney|paste|pesto|lime rice)\b/, herb: true, cup: 25, u: { bunch: 70, sprig: 1.5, handful: 8, leaf: 0.2 }, dflt: 4,
    life: 8, tier: 1, disp: 'bunch',
    ss: [[70, '1 bunch'], [14, '0.5 oz organic clamshell'], [71, '2.5 oz organic pack']], mb: [[70, '1 bunch', 1, true]], bj: [[71, '2.5 oz clamshell'], [57, '2 oz clamshell']],
  }),
  P('parsley', 'Parsley', 'Produce', 'g', /\bparsley\b/, {
    not: /\b(flakes?|dried|root)\b/, herb: true, cup: 85, u: { bunch: 90, sprig: 2, handful: 15, leaf: 0.3 }, dflt: 5,
    life: 8, tier: 1, disp: 'bunch',
    ss: [[90, '1 bunch (flat-leaf or curly)'], [14, '0.5 oz organic clamshell']], mb: [[90, '1 bunch', 1, true]], bj: [[71, '2.5 oz Italian parsley clamshell'], [57, '2 oz clamshell']],
  }),
  P('basil', 'Basil', 'Produce', 'g', /\bbasil\b/, {
    not: /\b(pesto|dried|paste|sauce|oil|seeds?)\b/, herb: true, cup: 40, u: { bunch: 60, sprig: 3, handful: 10, leaf: 0.6 }, dflt: 4,
    life: 10, tier: 1,
    ss: [[71, '2.5 oz organic basil leaves']], mb: [[21, '0.75 oz clamshell', 1, true], [57, '2 oz clamshell', 1, true]], bj: null,
  }),
  P('dill', 'Dill', 'Produce', 'g', /\bdill\b/, {
    not: /\b(pickles?|relish|seeds?|dried)\b/, herb: true, cup: 15, u: { bunch: 50, sprig: 1, handful: 6 }, dflt: 3,
    life: 8, tier: 1, disp: 'bunch',
    ss: [[50, '1 bunch']], mb: [[50, '1 bunch', 1, true]], bj: null,
  }),
  P('mint', 'Mint', 'Produce', 'g', /\b(mint|spearmint)\b/, {
    not: /\b(jelly|extract|sauce|tea|chocolate|candies|liqueur|schnapps|creme de menthe|dried)\b/, herb: true, cup: 35, u: { bunch: 45, sprig: 1.5, handful: 8, leaf: 0.15 }, dflt: 3,
    life: 8, tier: 1,
    ss: [[71, '2.5 oz organic pack']], mb: [[45, '1 bunch', 1, true]], bj: null,
  }),
  P('chives', 'Chives', 'Produce', 'g', /\bchives?\b/, {
    not: /\b(dried|freeze[- ]dried)\b/, herb: true, cup: 50, u: { bunch: 28, handful: 8 }, dflt: 3,
    life: 8, tier: 1,
    ss: [[14, '0.5 oz pack']], mb: [[21, '0.75 oz clamshell', 1, true]], bj: null,
  }),
  P('thyme', 'Thyme (fresh)', 'Produce', 'g', /\bthyme\b/, {
    herb: true, herbStrict: true, cup: 70, u: { bunch: 21, sprig: 0.8, handful: 6 }, dflt: 2,
    life: 8, tier: 2,
    ss: [[14, '0.5 oz pack']], mb: [[21, '0.75 oz clamshell', 1, true]], bj: null,
  }),
  P('rosemary', 'Rosemary (fresh)', 'Produce', 'g', /\brosemary\b/, {
    herb: true, herbStrict: true, cup: 45, u: { bunch: 21, sprig: 1.5, handful: 6 }, dflt: 2,
    life: 8, tier: 2,
    ss: [[14, '0.5 oz pack']], mb: [[21, '0.75 oz clamshell', 1, true]], bj: null,
  }),
  P('sage', 'Sage (fresh)', 'Produce', 'g', /\bsage\b/, {
    not: /\bsausage\b/, herb: true, herbStrict: true, cup: 30, u: { bunch: 21, sprig: 1.5, leaf: 0.7, handful: 6 }, dflt: 2,
    life: 8, tier: 2,
    ss: [[14, '0.5 oz pack']], mb: [[21, '0.75 oz clamshell', 1, true]], bj: null,
  }),
  P('tarragon', 'Tarragon (fresh)', 'Produce', 'g', /\btarragon\b/, {
    not: /\bvinegar\b/, herb: true, herbStrict: true, cup: 40, u: { bunch: 21, sprig: 1, handful: 6 }, dflt: 2,
    life: 8, tier: 2,
    ss: [[14, '0.5 oz pack']], mb: [[21, '0.75 oz clamshell', 1, true]], bj: null,
  }),

  // ---------------------------------------------------------------- greens
  P('spinach', 'Baby spinach', 'Produce', 'g', /\bspinach\b/, {
    not: /\b(dip|pasta|tortillas?|wraps?|noodles?|fettuccine|ravioli|tortellini|souffle)\b/, cup: 30, u: { bunch: 340, handful: 30, leaf: 2 }, pkg: oz(10), dflt: 30,
    life: 5, tier: 1,
    ss: [[oz(5), '5 oz clamshell'], [oz(6), '6 oz bag'], [oz(10), '10 oz bag'], [oz(11), '11 oz clamshell']],
    mb: [[oz(5), '5 oz bag'], [oz(11), '11 oz clamshell'], [oz(16), '16 oz clamshell']],
    bj: [[oz(16), '16 oz container'], [oz(20), '20 oz bag']],
  }),
  P('arugula', 'Baby arugula', 'Produce', 'g', /\b(arugula|rocket)\b/, {
    cup: 20, u: { bunch: 100, handful: 20, leaf: 2 }, pkg: oz(5), dflt: 20,
    life: 5, tier: 1,
    ss: [[oz(5), '5 oz clamshell']], mb: [[oz(5), '5 oz clamshell']], bj: null,
  }),
  P('salad-greens', 'Spring mix / salad greens', 'Produce', 'g', /\b(spring mix|mixed (baby )?greens|mesclun|salad greens|baby greens|field greens|salad mix|power greens|baby lettuces?|mixed lettuces?|leaf lettuce|green leaf|red leaf|butter lettuce|boston lettuce|bibb lettuce|lettuce leaves)\b/, {
    short: 'salad greens',
    cup: 25, u: { head: 250, handful: 20, leaf: 8 }, pkg: oz(5), dflt: 30,
    life: 4, tier: 1,
    ss: [[oz(5), '5 oz clamshell', 1, true], [oz(10), '10 oz clamshell', 1, true]], mb: [[oz(5), '5 oz clamshell'], [oz(16), '16 oz clamshell']], bj: [[oz(16), '16 oz clamshell']],
  }),
  P('lettuce', 'Romaine / iceberg lettuce', 'Produce', 'g', /\b(romaine|iceberg|lettuce)\b/, {
    short: 'lettuce',
    not: /\b(wraps?|cups?)\b/, cup: 50, u: { head: 600, heart: 200, leaf: 15, handful: 25 }, each: 600, dflt: 60,
    life: 10, tier: 2,
    ss: [[600, '1 head'], [oz(20), '3-ct romaine hearts', 1, true]], mb: [[600, '1 head', 1, true]], bj: [[200, 'romaine hearts, 6 ct', 6]],
  }),
  P('kale', 'Kale', 'Produce', 'g', /\b(kale|lacinato|cavolo nero)\b/, {
    not: /\bchips\b/, cup: 20, u: { bunch: 300, leaf: 15, handful: 20 }, each: 300, pkg: oz(12), dflt: 40,
    life: 4, tier: 1,
    ss: [[oz(12), '12 oz organic kale'], [oz(16), '16 oz bag']], mb: [[300, '1 bunch', 1, true]], bj: null,
  }),
  P('cabbage', 'Cabbage', 'Produce', 'g', /\b(cabbage|coleslaw mix|slaw mix)\b/, {
    not: /\b(sauerkraut|kimchi|pickled|bok choy|pak choi)\b/, cup: 75, u: { head: 900, leaf: 25 }, each: 900, pkg: oz(14), dflt: 100,
    life: 10, tier: 3,
    ss: [[900, '1 head (about 2 lb)'], [oz(14), '14 oz coleslaw mix', 1, true]], mb: [[900, '1 head', 1, true]], bj: null,
  }),

  // ---------------------------------------------------------------- vegetables
  P('celery', 'Celery', 'Produce', 'g', /\bcelery\b/, {
    not: /\b(seeds?|salt|root|celeriac|flakes)\b/, cup: 101, u: { stalk: 40, rib: 40, bunch: 500, head: 500, heart: 170, leaf: 1 }, each: 40, dflt: 40,
    life: 10, tier: 2,
    ss: [[500, '1 bunch'], [oz(16), '16 oz celery hearts']], mb: [[500, '1 bunch', 1, true]], bj: [[500, '1 bunch'], [340, 'organic celery hearts, 3 ct', 3]],
  }),
  P('carrots', 'Carrots', 'Produce', 'g', /\bcarrots?\b/, {
    not: /\b(juice|cake|baby food|soup)\b/, cup: 128, u: { stick: 15, handful: 60 }, each: 61, dflt: 60,
    life: 18, tier: 3,
    ss: [[lb(1), '1 lb bag'], [lb(2), '2 lb bag']], mb: [[lb(1), '1 lb bag', 1, true], [lb(2), '2 lb bag', 1, true]], bj: [[lb(2), '2 lb baby-cut carrots']],
  }),
  P('green-onion', 'Green onions', 'Produce', 'g', /\b(green onions?|scallions?|spring onions?)\b/, {
    cup: 100, u: { bunch: 100, stalk: 15, handful: 30 }, each: 15, dflt: 15,
    life: 7, tier: 2, disp: 'bunch',
    ss: [[100, '1 bunch']], mb: [[100, '1 bunch', 1, true]], bj: [[oz(10), '10 oz bag']],
  }),
  P('leek', 'Leeks', 'Produce', 'g', /\bleeks?\b/, {
    cup: 89, u: { stalk: 150 }, each: 150, dflt: 150, noun: ['leek', 'leeks'], disp: 'each',
    life: 10, tier: 2,
    ss: [[150, '1 leek (loose)'], [450, '3-ct bunch', 1, true]], mb: [[150, '1 leek (loose)', 1, true]], bj: null,
  }),
  P('bell-pepper', 'Bell peppers', 'Produce', 'g', /\b(bell peppers?|sweet peppers?|(red|green|yellow|orange) (bell )?peppers?|capsicums?)\b/, {
    not: /\b(flakes?|crushed|ground|roasted|jarred|piquillo|pimi?entos?|cayenne|chil[ei]|jalape|hot|banana|pepperoncini|sauce|paste|powder|aleppo|gochu|korean|marash|urfa|espelette)\b/,
    spice: true, cup: 149, each: 150, eachRx: [[/\bmini\b/, 30]], dflt: 75, noun: ['pepper', 'peppers'], disp: 'each',
    life: 9, tier: 2,
    ss: [[150, '1 pepper (loose)'], [450, '3-pack', 1, true]], mb: [[150, '1 pepper (loose)']], bj: [[600, 'mixed peppers, 4 ct']],
  }),
  P('jalapeno', 'Jalapeños', 'Produce', 'g', /\bjalape(n|ñ)os?\b/, {
    not: /\b(jelly|sauce|powder|nacho)\b/, cup: 90, each: 14, dflt: 14, noun: ['jalapeño', 'jalapeños'], disp: 'each',
    life: 7, tier: 3,
    ss: [[14, '1 jalapeño (loose)']], mb: [[14, '1 jalapeño (loose)']], bj: null,
  }),
  P('zucchini', 'Zucchini & summer squash', 'Produce', 'g', /\b(zucchinis?|courgettes?|yellow squash|summer squash|crookneck)\b/, {
    short: 'zucchini',
    not: /\b(noodles|spirals|zoodles|bread|blossoms?)\b/, cup: 124, each: 200, dflt: 100, noun: ['zucchini', 'zucchini'], disp: 'each',
    life: 5, tier: 2,
    ss: [[200, '1 zucchini (loose)']], mb: [[200, '1 zucchini (loose)']], bj: [[lb(2), 'zucchini & yellow squash, 2 lb']],
  }),
  P('cucumber', 'Cucumbers', 'Produce', 'g', /\bcucumbers?\b/, {
    not: /\b(pickles?|relish)\b/, cup: 104, each: 300, eachRx: [[/\b(persian|mini|baby|kirby)\b/, 100], [/\b(english|hothouse|seedless|european)\b/, 400]], dflt: 150, noun: ['cucumber', 'cucumbers'], disp: 'each',
    life: 5, tier: 2,
    ss: [[300, '1 cucumber (loose)'], [400, '1 English cucumber']], mb: [[300, '1 cucumber (loose)']], bj: [[oz(18), 'mini cucumbers, 18 oz']],
  }),
  P('cherry-tomato', 'Cherry / grape tomatoes', 'Produce', 'g', /\b(cherry|grape|pear|cocktail|campari|sungold) tomato(es)?\b/, {
    short: 'cherry tomatoes',
    cup: 149, each: 17, dflt: 75, life: 5, tier: 2,
    ss: [[oz(10), '10 oz pack'], [oz(11), '1 dry pint']], mb: [[oz(10), '10 oz pack', 1, true], [oz(11), '1 dry pint', 1, true]], bj: [[lb(2), 'grape tomatoes, 2 lb'], [lb(1.5), 'organic grape tomatoes, 1.5 lb']],
  }),
  P('tomato', 'Tomatoes', 'Produce', 'g', /\btomato(es)?\b/, {
    not: /\b(sun[- ]dried|paste|sauce|puree|juice|ketchup|salsa|stewed|crushed|diced tomatoes with|whole peeled|tomatillos?|green chil|rotel|bouillon|powder|soup|pizza|marinara|chutney|jam|vinaigrette|petite)\b/,
    cup: 180, each: 123, eachRx: [[/\b(plum|roma)\b/, 62], [/\b(beefsteak|heirloom)\b/, 200]], dflt: 120, noun: ['tomato', 'tomatoes'], disp: 'each',
    life: 7, tier: 2,
    ss: [[123, '1 tomato (loose)'], [oz(20), '4-ct pack']], mb: [[123, '1 tomato (loose)', 1, true]], bj: [[lb(3), 'Roma tomatoes, 3 lb']],
  }),
  P('shiitake', 'Shiitake mushrooms', 'Produce', 'g', /\bshiitakes?\b/, {
    cup: 70, each: 19, pkg: oz(5), dflt: 50,
    life: 5, tier: 1,
    ss: [[oz(5), '5 oz pack', 1, true], [oz(10), '10 oz pack']], mb: [[oz(3.5), '3.5 oz pack', 1, true]], bj: null,
  }),
  P('mushrooms', 'Mushrooms (white / baby bella)', 'Produce', 'g', /\b(mushrooms?|cremini|crimini|baby bellas?|portobell?os?|portabell?as?|champignons?)\b/, {
    short: 'mushrooms',
    not: /\b(dried|canned|soup|porcini|morels?|chanterelles?|oyster|enoki|wood ?ear|maitake|trumpet|cream of|truffle)\b/,
    cup: 72, each: 18, eachRx: [[/\b(portobell?o|portabell?a)\b/, 85]], pkg: oz(8), dflt: 70,
    life: 5, tier: 1,
    ss: [[oz(8), '8 oz pack'], [oz(16), '16 oz pack']], mb: [[oz(8), '8 oz pack'], [oz(16), '16 oz pack']], bj: [[oz(20), 'sliced mushrooms, 20 oz'], [oz(24), 'baby bella mushrooms, 24 oz']],
  }),
  P('broccoli', 'Broccoli', 'Produce', 'g', /\bbroccoli\b/, {
    not: /\b(rabe|raab|slaw|broccolini|rice|tots)\b/, cup: 91, u: { head: 450, bunch: 600, floret: 13, stalk: 150 }, each: 450, pkg: oz(12), dflt: 90,
    life: 4, tier: 2,
    ss: [[450, '1 crown (about 1 lb)', 1, true], [oz(12), '12 oz florets bag', 1, true]], mb: [[450, '1 crown (about 1 lb)', 1, true]], bj: [[lb(2), 'broccoli florets, 2 lb']],
  }),
  P('cauliflower', 'Cauliflower', 'Produce', 'g', /\bcauliflower\b/, {
    not: /\b(rice|riced|crust|tots|gnocchi)\b/, cup: 107, u: { head: 600, floret: 13 }, each: 600, pkg: oz(12), dflt: 100, noun: ['head', 'heads'],
    life: 4, tier: 2,
    ss: [[600, '1 head'], [oz(12), '12 oz florets bag', 1, true]], mb: [[600, '1 head', 1, true]], bj: null,
  }),
  P('asparagus', 'Asparagus', 'Produce', 'g', /\basparagus\b/, {
    cup: 134, u: { bunch: lb(1), spear: 16 }, each: 16, dflt: 120,
    life: 3, tier: 1,
    ss: [[lb(1), '1 lb bunch', 1, true]], mb: [[lb(1), '1 lb bunch', 1, true]], bj: [[oz(28), 'asparagus, 28 oz']],
  }),
  P('green-beans', 'Green beans', 'Produce', 'g', /\b(green|string|french|snap) beans?\b|\bharicots? verts?\b/, {
    cup: 100, u: { handful: 60 }, each: 5, pkg: oz(12), dflt: 100,
    life: 4, tier: 2,
    ss: [[oz(12), '12 oz bag', 1, true], [lb(0.25), 'loose, by the ¼ lb', 1, true]], mb: [[lb(0.25), 'loose, by the ¼ lb', 1, true]], bj: [[lb(2), 'snipped green beans, 2 lb']],
  }),
  P('brussels', 'Brussels sprouts', 'Produce', 'g', /\bbrussels? sprouts?\b/, {
    cup: 88, each: 19, pkg: lb(1), dflt: 100,
    life: 5, tier: 2,
    ss: [[lb(1), '1 lb bag', 1, true]], mb: [[lb(1), '1 lb bag', 1, true]], bj: [[lb(2), '2 lb bag', 1, true]],
  }),
  P('eggplant', 'Eggplant', 'Produce', 'g', /\b(eggplants?|aubergines?)\b/, {
    cup: 82, each: 550, eachRx: [[/\b(japanese|chinese|asian|baby|fairy|graffiti|italian)\b/, 200]], dflt: 275, noun: ['eggplant', 'eggplants'], disp: 'each',
    life: 5, tier: 2,
    ss: [[550, '1 eggplant (loose)']], mb: [[550, '1 eggplant (loose)', 1, true]], bj: null,
  }),
  P('fennel', 'Fennel', 'Produce', 'g', /\bfennel\b/, {
    not: /\b(seeds?|ground|pollen|powder)\b/, cup: 87, u: { bulb: 234, head: 234 }, each: 234, dflt: 117, noun: ['bulb', 'bulbs'], disp: 'each',
    life: 7, tier: 2,
    ss: [[234, '1 bulb (loose)', 1, true]], mb: [[234, '1 bulb (loose)', 1, true]], bj: null,
  }),
  P('avocado', 'Avocados', 'Produce', 'g', /\bavocados?\b/, {
    not: /\b(oil|dressing|guacamole|mayo)\b/, cup: 150, each: 170, dflt: 85, noun: ['avocado', 'avocados'], disp: 'each',
    life: 4, tier: 1,
    ss: [[170, '1 avocado (loose)'], [680, '4-ct bag', 1, true]], mb: [[170, '1 avocado (loose)']], bj: [[850, 'Hass avocados, 5 ct']],
  }),
  P('lemon', 'Lemons', 'Produce', 'ea', /\blemons?\b/, {
    not: /\b(pepper|extract|curd|lemonade|lemongrass|preserved|lemon-lime|meyer lemon juice concentrate|yogurt|cake|candy|sorbet|oil)\b/,
    citrus: { juice: 45, zest: 15, wedges: 6 }, each: 1, dflt: 1, noun: ['lemon', 'lemons'],
    life: 15, tier: 3,
    ss: [[1, '1 lemon (loose)']], mb: [[1, '1 lemon (loose)']], bj: [[7, 'lemons, 2 lb bag (about 7)']],
  }),
  P('lime', 'Limes', 'Produce', 'ea', /\blimes?\b/, {
    not: /\b(kaffir|makrut|leaves|leaf|cordial|soda|pie filling|lemon-lime|sherbet|zest only)\b/,
    citrus: { juice: 30, zest: 6, wedges: 6 }, each: 1, dflt: 1, noun: ['lime', 'limes'],
    life: 15, tier: 3,
    ss: [[1, '1 lime (loose)']], mb: [[1, '1 lime (loose)']], bj: [[13, 'limes, 2 lb bag (about 13)']],
  }),
  P('ginger', 'Fresh ginger', 'Produce', 'g', /\b(ginger ?root|gingerroot|fresh ginger|ginger)\b/, {
    not: /\b(ground|powder|ale|beer|snaps?|crystallized|candied|pickled|paste|syrup|cookies?|bread|liqueur|juice)\b/,
    gingerCheck: true, cup: 96, u: { piece: 15, knob: 15, inch: 6, slice: 2, thumb: 15 }, each: 30, dflt: 6,
    life: 18, tier: 3,
    ss: [[57, 'about 2 oz knob (loose)', 1, true]], mb: [[57, 'about 2 oz knob (loose)', 1, true]], bj: null,
  }),

  // ---------------------------------------------------------------- fruit
  P('strawberries', 'Strawberries', 'Produce', 'g', /\bstrawberr(y|ies)\b/, {
    not: /\b(jam|preserves|jelly|yogurt|gelatin|ice cream|syrup|sauce|topping|pie filling|milk|daiquiri)\b/, cup: 152, each: 12, pkg: lb(1), dflt: 75,
    life: 3, tier: 1,
    ss: [[lb(1), '16 oz pack']], mb: [[lb(1), '1 lb pack', 1, true]], bj: [[lb(2), '2 lb pack'], [lb(1), '1 lb pack']],
  }),
  P('blueberries', 'Blueberries', 'Produce', 'g', /\bblueberr(y|ies)\b/, {
    not: /\b(jam|preserves|jelly|yogurt|muffin mix|pie filling|syrup|sauce)\b/, cup: 148, pkg: oz(6), dflt: 75,
    life: 10, tier: 2,
    ss: [[oz(6), '6 oz pack', 1, true], [oz(11), '1 pint', 1, true]], mb: [[oz(6), '6 oz pack', 1, true], [oz(11), '1 pint', 1, true]], bj: [[oz(18), '18 oz pack']],
  }),
  P('raspberries', 'Raspberries', 'Produce', 'g', /\braspberr(y|ies)\b/, {
    not: /\b(jam|preserves|jelly|vinegar|yogurt|liqueur|sorbet|syrup|sauce)\b/, cup: 123, pkg: oz(6), dflt: 60,
    life: 3, tier: 1,
    ss: [[oz(6), '6 oz pack', 1, true]], mb: [[oz(6), '6 oz pack', 1, true]], bj: [[oz(12), '12 oz pack']],
  }),

  // ---------------------------------------------------------------- dairy (specific items before general ones)
  P('cream-cheese', 'Cream cheese', 'Dairy & eggs', 'g', /\bcream cheese\b|\bneufch(a|â)tel\b/, {
    not: /\b(frosting|icing)\b/, cup: 232, pkg: oz(8), dflt: 30,
    life: 14, open: 10, tier: 2,
    ss: [[oz(8), '8 oz brick'], [oz(8), '2 × 8 oz bricks', 2]], mb: [[oz(8), '8 oz brick', 1, true]], bj: [[oz(8), 'cream cheese bars, 6 × 8 oz', 6]],
  }),
  P('sour-cream', 'Sour cream', 'Dairy & eggs', 'g', /\bsour cream\b|\bcr(e|è)me fra(i|î)che\b/, {
    not: /\b(onion dip|chips|and onion)\b/, cup: 230, pkg: oz(8), dflt: 60,
    life: 21, open: 7, tier: 2,
    ss: [[oz(8), '8 oz tub'], [oz(16), '16 oz tub'], [oz(24), '24 oz tub']], mb: [[oz(8), '8 oz tub'], [oz(16), '16 oz tub']], bj: [[oz(32), '32 oz tub'], [oz(14), 'squeeze pouches, 2 × 14 oz', 2]],
  }),
  P('half-and-half', 'Half-and-half / light cream', 'Dairy & eggs', 'ml', /\bhalf[- ](and|&)[- ]half\b|\blight cream\b|\bsingle cream\b/, {
    short: 'half-and-half',
    d: 1.02, pkg: fl(16), dflt: 30,
    life: 21, open: 7, tier: 2,
    ss: [[fl(16), '1 pint'], [fl(64), '½ gallon']], mb: [[fl(16), '16 fl oz'], [fl(32), '32 fl oz'], [fl(64), '64 fl oz']], bj: [[fl(32), '32 oz carton']],
  }),
  P('heavy-cream', 'Heavy cream', 'Dairy & eggs', 'ml', /\b(heavy|whipping|double) (whipping )?cream\b|\bheavy cream\b|\bcream,? heavy\b|^(fresh )?cream$/, {
    not: /\b(whipped topping|aerosol|cool whip|ice cream|sour cream|cream cheese|coconut)\b/, d: 1.0, pkg: fl(16), dflt: 30,
    life: 30, open: 7, tier: 1,
    ss: [[fl(16), '1 pint'], [fl(32), '1 quart']], mb: [[fl(16), '16 fl oz'], [fl(32), '32 fl oz']], bj: [[fl(32), '32 oz carton']],
  }),
  P('buttermilk', 'Buttermilk', 'Dairy & eggs', 'ml', /\bbuttermilk\b/, {
    not: /\b(biscuit|pancake mix|powder|dressing|ranch)\b/, d: 1.03, pkg: fl(32),
    life: 14, open: 14, tier: 2,
    ss: [[fl(16), '1 pint', 1, true], [fl(32), '1 quart', 1, true]], mb: [[fl(32), '1 quart', 1, true]], bj: null,
  }),
  P('ricotta', 'Ricotta', 'Dairy & eggs', 'g', /\bricotta\b/, {
    not: /\bsalata\b/, cup: 246, pkg: oz(15), dflt: 60,
    life: 14, open: 7, tier: 2,
    ss: [[oz(15), '15 oz tub'], [oz(32), '32 oz tub']], mb: [[oz(15), '15 oz tub', 1, true], [oz(32), '32 oz tub', 1, true]], bj: [[lb(3), '3 lb tub']],
  }),
  P('cottage-cheese', 'Cottage cheese', 'Dairy & eggs', 'g', /\bcottage cheese\b/, {
    cup: 210, pkg: oz(16), dflt: 100,
    life: 14, open: 7, tier: 2,
    ss: [[oz(16), '16 oz tub', 1, true], [oz(24), '24 oz tub', 1, true]], mb: [[oz(16), '16 oz tub', 1, true]], bj: [[oz(32), '32 oz tub']],
  }),
  P('yogurt', 'Plain yogurt (regular or Greek)', 'Dairy & eggs', 'g', /\byogh?o?urt\b/, {
    short: 'yogurt',
    not: /\b(vanilla|strawberry|blueberry|peach|honey|lemon|flavou?red|frozen|coconut|soy|almond|oat|dairy[- ]free|drinks?|dressing|sauce|covered|tzatziki|raisins|pretzels|chips)\b/,
    cup: 245, pkg: oz(32), dflt: 60,
    life: 14, open: 7, tier: 2,
    ss: [[oz(5.3), '5.3 oz cup'], [oz(32), '32 oz tub']], mb: [[oz(5.3), '5.3 oz cup', 1, true], [oz(32), '32 oz tub', 1, true]], bj: [[oz(40), 'plain Greek yogurt, 40 oz']],
  }),
  P('fresh-mozzarella', 'Fresh mozzarella', 'Dairy & eggs', 'g', /\b(fresh mozzarella|mozzarella (balls?|pearls|log)|bocconcini|burrata|ciliegine|buffalo mozzarella|mozzarella di bufala)\b/, {
    cup: 132, pkg: oz(8), dflt: 60,
    life: 14, open: 4, tier: 1,
    ss: [[oz(8), '8 oz ball', 1, true], [oz(16), '16 oz log', 1, true]], mb: [[oz(16), 'presliced log, 16 oz']], bj: null,
  }),
  P('mozzarella', 'Mozzarella (shredded or block)', 'Dairy & eggs', 'g', /\bmozzarella\b/, {
    short: 'mozzarella',
    not: /\bsticks?\b/, cup: 113, pkg: oz(8), dflt: 30,
    life: 30, open: 14, frz: true, tier: 2,
    ss: [[oz(8), '8 oz bag'], [oz(32), '32 oz bag']], mb: [[oz(8), '8 oz bag'], [oz(16), '16 oz bag']], bj: [[oz(24), 'mozzarella shreds, 2 × 24 oz', 2], [lb(1), 'shredded mozzarella, 2 × 1 lb', 2]],
  }),
  P('cheddar', 'Cheddar (shredded or block)', 'Dairy & eggs', 'g', /\bcheddar\b/, {
    short: 'cheddar',
    not: /\b(soup|sauce|crackers?|powder|biscuits?|goldfish)\b/, cup: 113, pkg: oz(8), dflt: 30,
    life: 30, open: 21, frz: true, tier: 2,
    ss: [[oz(8), '8 oz bag or block'], [oz(16), '16 oz bag']], mb: [[oz(8), '8 oz bag or block']], bj: [[oz(24), 'sharp cheddar shreds, 2 × 24 oz', 2], [oz(32), '32 oz block']],
  }),
  P('jack-cheese', 'Monterey Jack / Mexican blend', 'Dairy & eggs', 'g', /\b(monterey|pepper ?jack|colby|mexican[- ](style )?(\w+ )?(cheese )?blend|mexican cheese|taco cheese|jack cheese|queso (quesadilla|blanco|oaxaca)|oaxaca)\b/, {
    short: 'Jack cheese',
    not: /\bsauce\b/, cup: 113, pkg: oz(8), dflt: 30,
    life: 30, open: 14, frz: true, tier: 2,
    ss: [[oz(8), '8 oz bag'], [oz(32), '32 oz bag']], mb: [[oz(8), '8 oz bag'], [oz(16), '16 oz bag']], bj: [[oz(24), 'Mexican shreds, 2 × 24 oz', 2]],
  }),
  P('feta', 'Feta', 'Dairy & eggs', 'g', /\bfeta\b/, {
    cup: 150, pkg: oz(4), dflt: 30,
    life: 14, open: 7, frz: true, tier: 2,
    ss: [[oz(4), '4 oz crumbled', 1, true], [oz(6), '6 oz crumbled', 1, true]], mb: [[oz(4), '4 oz crumbled', 1, true], [oz(6), '6 oz crumbled', 1, true]], bj: [[oz(16), 'crumbled feta, 16 oz'], [oz(32), 'feta chunk, 32 oz']],
  }),
  P('goat-cheese', 'Goat cheese', 'Dairy & eggs', 'g', /\b(goat cheese|chevre|chèvre|goat's milk cheese)\b/, {
    cup: 150, pkg: oz(4), dflt: 30,
    life: 14, open: 7, frz: true, tier: 2,
    ss: [[oz(4), '4 oz log', 1, true]], mb: [[oz(4), '4 oz log', 1, true]], bj: null,
  }),
  P('parmesan', 'Parmesan', 'Dairy & eggs', 'g', /\b(parmesan|parmigiano|reggiano|grana padano|pecorino|romano)\b/, {
    not: /\b(crisps|crackers)\b/, cup: 100, pkg: oz(6), dflt: 10,
    life: 120, open: 28, tier: 4,
    ss: [[oz(6), '6 oz bag'], [oz(8), '8 oz wedge or tub', 1, true]], mb: [[oz(8), '8 oz wedge or tub', 1, true]], bj: [[oz(20), 'shredded 3-cheese blend, 20 oz']],
  }),
  P('egg', 'Eggs', 'Dairy & eggs', 'ea', /\beggs?\b|\byolks?\b|\begg whites?\b/, {
    not: /\b(eggplants?|substitutes?|beaters|noodles?|rolls?|nog|liquid|pasta|wrappers?|bagels?)\b/, eggs: true, whole: true, each: 1, cup: 4.9, dflt: 1, noun: ['egg', 'eggs'],
    life: 28, tier: 4,
    ss: [[12, '1 dozen'], [18, '18 ct']], mb: [[12, '1 dozen'], [18, '18 ct']], bj: [[18, '18 ct'], [24, '24 ct']],
  }),
  P('milk', 'Milk', 'Dairy & eggs', 'ml', /\bmilk\b/, {
    not: /\b(butter ?milk|coconut|almond|soy|oat|rice|cashew|hemp|flax|evaporated|condensed|chocolate|powder(ed)?|dry|malted|sweetened|goat|breast|kefir|milk ?(shake|chocolate))\b/, d: 1.03, pkg: fl(64), dflt: 60,
    life: 10, open: 7, tier: 4,
    ss: [[fl(32), '1 quart'], [fl(64), '½ gallon'], [fl(128), '1 gallon']], mb: [[fl(64), '½ gallon', 1, true], [fl(128), '1 gallon']], bj: [[fl(128), '1 gallon']],
  }),
  P('butter', 'Butter', 'Dairy & eggs', 'g', /\bbutter\b/, {
    not: /\b(peanut|almond|cashew|apple|nut|cocoa|shea|sunflower|seed|cookies?|butternut|butterscotch|beans?|lettuce|flavou?r(ed)?|spray|sauce|buttermilk|cream|crackers|chicken|pecan|ghee|margarine|substitute|garlic butter|herb butter|brown butter)\b/,
    cup: 227, u: { stick: 113, pat: 5, slice: 10 }, pkg: lb(1), dflt: 14,
    life: 60, tier: 4,
    ss: [[lb(1), '1 lb (4 sticks)'], [lb(0.5), '½ lb (2 sticks)', 1, true]], mb: [[lb(1), '1 lb (4 sticks)', 1, true]], bj: [[lb(1), '1 lb (4 sticks)']],
  }),

  // ---------------------------------------------------------------- meat & seafood
  P('ground-poultry', 'Ground turkey / chicken', 'Meat & seafood', 'g', /\bground (turkey|chicken)( breast| meat)?\b|\b(turkey|chicken),? ground\b/, {
    short: 'ground turkey',
    not: /\b(cooked|sausage|meatballs?)\b/, cup: 225, pkg: lb(1), dflt: lb(1),
    life: 2, frz: true, tier: 1,
    ss: [[lb(1), '16 oz pack'], [lb(3), '3 lb tray']], mb: [[lb(1), '1 lb pack', 1, true]], bj: [[lb(1.33), 'ground turkey, 3 × 1.33 lb', 3], [lb(3), '3 lb tray']],
  }),
  P('chicken-breast', 'Chicken breasts', 'Meat & seafood', 'g', /\bchicken (breasts?|breast halves|breast half|cutlets?|tenders?|tenderloins?|fillets?|breast meat|breast tenderloins?|breast cutlets?)\b|\bbreasts? of chicken\b/, {
    not: /\b(cooked|rotisserie|canned|deli|grilled strips|breaded|nuggets|fried|smoked|leftover|precooked|fully cooked|lunch ?meat|sliced chicken breast lunch)\b/,
    cup: 140, u: { breast: 200, piece: 200, fillet: 200, cutlet: 115, tender: 45, tenderloin: 45, half: 200 }, each: 200, eachRx: [[/\b(tenders?|tenderloins?)\b/, 45], [/\bcutlets?\b/, 115]], dflt: 200,
    life: 2, frz: true, tier: 1,
    ss: [[lb(1), 'thin-sliced, about 1 lb'], [lb(1.5), 'about 1.5 lb pack (2–3 breasts)'], [lb(2.3), 'about 2.3 lb pack'], [lb(4.5), 'family pack, about 4.5 lb']],
    mb: [[lb(1), 'about 1 lb pack'], [lb(1.5), 'about 1.5 lb pack', 1, true], [lb(2), 'about 2 lb pack', 1, true], [lb(3), 'family pack, about 3 lb', 1, true]],
    bj: [[lb(5.5), '4.5–6.5 lb pack (about 5.5 lb)']],
  }),
  P('chicken-thigh', 'Chicken thighs', 'Meat & seafood', 'g', /\bchicken thighs?\b|\bthighs?,? (of )?chicken\b|\bthigh fillets?\b/, {
    not: /\b(cooked|rotisserie|smoked|fried)\b/, cup: 140, u: { thigh: 120, piece: 120, fillet: 120 }, each: 120, eachRx: [[/\b(bone[- ]in|skin[- ]on|with skin|with bone)\b/, 170]], dflt: 240,
    life: 2, frz: true, tier: 1,
    ss: [[lb(1.5), 'about 1.5 lb pack', 1, true], [lb(3), 'about 3 lb pack', 1, true], [lb(5), 'family pack, about 5 lb']],
    mb: [[lb(2), '6-ct pack (about 2 lb)'], [lb(1), 'boneless, about 1 lb', 1, true]],
    bj: [[lb(1.75), 'boneless thighs, 3 sealed pouches (about 5.25 lb)', 3]],
  }),
  P('ground-beef', 'Ground beef', 'Meat & seafood', 'g', /\bground (beef|chuck|round|sirloin)\b|\bhamburger( meat)?\b|\bbeef,? ground\b|\blean ground\b/, {
    not: /\b(buns?|cooked|patties|helper|seasoning)\b/, cup: 225, pkg: lb(1), dflt: lb(1),
    life: 2, frz: true, tier: 1,
    ss: [[lb(1), '16 oz pack'], [lb(1.13), 'about 1.1 lb pack'], [lb(3.2), 'family pack, about 3.2 lb']],
    mb: [[lb(1), 'about 1 lb pack'], [lb(1.5), 'about 1.5 lb pack'], [lb(2), 'about 2 lb pack']],
    bj: [[lb(1), 'grass-fed, 3 × 1 lb', 3], [lb(4), '93% lean, 4 lb'], [lb(4.1), '3.75–4.5 lb pack']],
  }),
  P('ground-pork', 'Ground pork', 'Meat & seafood', 'g', /\bground pork\b|\bpork,? ground\b/, {
    not: /\b(sausage|cooked)\b/, cup: 225, pkg: lb(1), dflt: lb(1),
    life: 2, frz: true, tier: 1,
    ss: [[lb(1), 'about 1 lb pack', 1, true]], mb: [[lb(1.5), 'about 1.5 lb pack']], bj: null,
  }),
  P('sausage', 'Italian / breakfast sausage (raw)', 'Meat & seafood', 'g', /\b(italian|breakfast|pork|bulk|sweet|hot|mild|spicy|turkey|chicken|fresh) sausages?\b|\bsausage (links?|meat|patties|rolls?)\b|^sausages?$/, {
    short: 'sausage',
    not: /\b(smoked|kielbasa|andouille|chorizo|summer|vienna|cooked|precooked|pepperoni|salami|hot dogs?|franks?|bratwurst|polish|links? cooked|gravy|casing only)\b/,
    cup: 225, u: { link: 108, patty: 45 }, each: 108, pkg: lb(1), dflt: lb(1),
    life: 2, frz: true, tier: 1,
    ss: [[oz(19), '19 oz pack (5 links)', 1, true], [lb(1), '1 lb roll or pack', 1, true]], mb: [[lb(1), 'about 1 lb pack', 1, true]], bj: [[lb(3), '14 links, 3 lb']],
  }),
  P('bacon', 'Bacon', 'Meat & seafood', 'g', /\bbacon\b/, {
    not: /\b(bits|grease|drippings|fat|turkey|canadian|precooked|fully cooked|real bacon|crumbles|salt|bacon-flavou?red|jam)\b/, cup: 200, u: { slice: 25, strip: 25, rasher: 25, piece: 25 }, each: 25, pkg: lb(1), dflt: 100,
    life: 7, open: 7, frz: true, tier: 2,
    ss: [[oz(12), '12 oz pack'], [lb(1), '16 oz pack']], mb: [[oz(12), '12 oz pack', 1, true], [lb(1), '16 oz pack', 1, true]], bj: [[lb(1), 'sliced bacon, 3 × 16 oz', 3], [oz(24), 'thick-cut, 2 × 24 oz', 2]],
  }),
  P('pork-tenderloin', 'Pork tenderloin', 'Meat & seafood', 'g', /\bpork tenderloins?\b/, {
    not: /\bcooked\b/, cup: 140, each: 570, dflt: 570, u: { tenderloin: 570, piece: 570 },
    life: 4, frz: true, tier: 1,
    ss: [[lb(1.25), '1 tenderloin, about 1.25 lb', 1, true], [lb(2.5), '2-pack, about 2.5 lb', 1, true]], mb: [[lb(1.25), '1 tenderloin, about 1.25 lb', 1, true]], bj: [[lb(4.75), '3.5–6 lb pack (about 4.75 lb)']],
  }),
  P('salmon', 'Salmon fillets', 'Meat & seafood', 'g', /\bsalmon\b/, {
    not: /\b(smoked|canned|lox|pouch|cured|gravlax|roe|caviar|burgers?)\b/, cup: 140, u: { fillet: 170, piece: 170, steak: 200, side: 900 }, each: 170, dflt: 340,
    life: 2, frz: true, tier: 1,
    ss: [[lb(0.25), 'fish counter, by the ¼ lb']], mb: [[lb(0.25), 'fish counter, by the ¼ lb', 1, true]], bj: [[lb(1.5), 'fresh fillets, 1.5 lb'], [lb(3), 'skinless fillets, 2.5–3.5 lb (about 3 lb)']],
  }),
  P('tofu', 'Tofu', 'Produce', 'g', /\btofu\b/, {
    not: /\b(baked|marinated|smoked|seasoned|skin|puffs?|fried|dessert)\b/, cup: 250, u: { block: 397, package: 397, piece: 120, slice: 50 }, each: 397, pkg: oz(14), dflt: 200,
    life: 7, open: 5, frz: true, tier: 2,
    ss: [[oz(14), '14 oz pack'], [oz(16), '16 oz pack']], mb: [[oz(14), '14 oz pack', 1, true]], bj: null,
  }),

  // ---------------------------------------------------------------- bakery
  P('tortilla-corn', 'Corn tortillas', 'Bakery & tortillas', 'ea', /\bcorn tortillas?\b/, {
    not: /\b(chips|strips|crisps|bowls?|shells?|tostadas?)\b/, whole: true, each: 1, dflt: 4, noun: ['tortilla', 'tortillas'],
    life: 60, tier: 3,
    ss: [[30, '30 ct'], [12, '12 ct', 1, true]], mb: [[30, '30 ct', 1, true]], bj: null,
  }),
  P('tortilla', 'Flour tortillas', 'Bakery & tortillas', 'ea', /\btortillas?\b|\bwraps?\b(?=.*\b(flour|tortilla|burrito|whole wheat)\b)/, {
    not: /\b(chips|strips|crisps|bowls?|shells?|soup|tostadas?|casserole)\b/, whole: true, each: 1, dflt: 4, noun: ['tortilla', 'tortillas'],
    life: 21, tier: 3,
    ss: [[8, '8 ct (burrito)'], [10, '10 ct (soft taco)'], [20, '20 ct (fajita)']], mb: [[10, '10 ct', 1, true], [20, '20 ct', 1, true]], bj: [[20, '20 ct (fajita)'], [20, 'soft taco, 2 × 20 ct', 2]],
  }),
];

export const PERISHABLE_BY_ID = new Map(PERISHABLES.map((p) => [p.id, p]));

// ------------------------------------------------------------------ matching ingredient lines
function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[®™©*]/g, '').replace(/[^a-z0-9'&\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
const COUNT_IN_NAME = /\b(sprigs?|stalks?|ribs?|leaves|leaf|bunch(es)?|heads?|cloves?|slices?|fillets?|filets?|breasts?|thighs?|links?|strips?|spears?|florets?|bulbs?|hearts?|tenderloins?|cutlets?|tenders?)\b/;
const NAME_UNIT = { sprigs: 'sprig', sprig: 'sprig', stalks: 'stalk', stalk: 'stalk', ribs: 'rib', rib: 'rib', leaves: 'leaf', leaf: 'leaf', bunches: 'bunch', bunch: 'bunch', heads: 'head', head: 'head', hearts: 'heart', heart: 'heart', florets: 'floret', floret: 'floret', spears: 'spear', spear: 'spear', bulbs: 'bulb', bulb: 'bulb' };

/** Which perishable (if any) an ingredient line asks you to buy. */
export function matchPerishable(p) {
  const name = norm(p.name);
  if (!name || name.length > 90) return null;
  const note = norm(p.note);
  if (NOT_FRESH.test(name) || /^(frozen|canned|dried)\b/.test(note) || /\b(thawed|defrosted)\b(?! if)/.test(note)) return null;
  if (p.unit === 'can' || p.unit === 'jar' || p.unit === 'envelope' || p.unit === 'packet') return null;
  const full = `${name} ${note}`;
  for (const it of PERISHABLES) {
    if (!it.re.test(name)) continue;
    if (it.not && it.not.test(name)) return null;
    if (it.herb) {
      if (HERB_DRIED.test(name)) return null;
      if (it.herbStrict) {
        // thyme/rosemary/sage/tarragon without "fresh"/sprigs/leaves in a teaspoon amount are the dried jar
        const fresh = HERB_FRESH.test(name) || (p.unit && ['sprig', 'bunch', 'handful', 'leaf', 'cup'].includes(p.unit)) || /\bsprigs?\b/.test(full);
        if (!fresh) return null;
      } else if (it.id !== 'cilantro' && it.id !== 'parsley' && it.id !== 'chives') {
        const fresh = HERB_FRESH.test(name) || (p.unit && ['sprig', 'bunch', 'handful', 'leaf', 'cup', 'tbsp'].includes(p.unit)) || p.qty == null;
        if (!fresh) return null;
      }
    }
    if (it.spice && p.unit && ['tsp', 'pinch', 'dash'].includes(p.unit)) return null; // "¼ teaspoon ground red pepper"
    if (it.gingerCheck && !/\b(fresh|root|grated|minced|peeled|slice|sliced|knob|piece|inch|thumb|julienned|chopped|matchstick)\b/.test(full) && !['piece', 'knob', 'inch', 'slice'].includes(p.unit)) return null;
    return it;
  }
  return null;
}

function eachOf(it, p, name) {
  let e = it.each;
  if (it.eachRx) for (const [rx, g] of it.eachRx) if (rx.test(name)) { e = g; break; }
  if (e == null) return null;
  if (it.base === 'ea') return e;
  const sw = p.sizeWord;
  const k = sw === 'small' ? 0.75 : sw === 'large' ? 1.3 : sw === 'extra-large' || sw === 'jumbo' ? 1.5 : 1;
  return e * k;
}

function toBase(it, a, each) {
  if (it.base === 'g') {
    if (a.g != null) return a.g;
    if (a.ml != null) return (a.ml * (it.cup ?? 200)) / CUP;
    if (a.n != null) return each != null ? a.n * each : null;
  } else if (it.base === 'ml') {
    if (a.ml != null) return a.ml;
    if (a.g != null) return a.g / (it.d ?? 1);
    if (a.n != null) return null;
  } else {
    if (a.n != null) return a.n;
    if (a.ml != null) return (a.ml / CUP) * (it.cup ?? 4);
    if (a.g != null && it.gEach) return a.g / it.gEach;
  }
  return null;
}

const WEIGHT_NOTE = /(\d+(?:\.\d+)?(?:\s+\d\/\d)?|\d\/\d|[½¼¾⅓⅔⅛])\s*(?:-|to)?\s*(?:\d+(?:\.\d+)?\s*)?(ounces?|oz|pounds?|lbs?|lb|grams?|g)\.?\s+(total|each)\b/;
const WEIGHT_ONLY = /(?:^|; |, )(?:about |approximately |approx\.? |roughly )?(\d+(?:\.\d+)?(?:\s+\d\/\d)?|\d\/\d|[½¼¾⅓⅔⅛])\s*(?:(?:-|to)\s*\d+(?:\.\d+)?\s*)?(ounces?|oz|pounds?|lbs?|lb|grams?|g)\.?(?:$|;|,)/;
const INLINE_SIZE = /\b(\d+(?:\.\d+)?)[- ](ounces?|oz|pounds?|lbs?|lb|grams?)\b/;

/** Amount of `it` (in its base unit) that one parsed ingredient line needs, or null when unknown. */
export function perishableAmount(it, p) {
  const name = norm(p.name);
  const note = norm(p.note);
  // citrus: juice / zest / wedges / whole fruit
  if (it.citrus) return citrusAmount(it, p, name, note);
  if (it.eggs) return eggAmount(p, name);
  let q = p.qty == null ? null : p.qtyMax != null ? (p.qty + p.qtyMax) / 2 : p.qty;
  const raw = String(p.raw || '');
  if (q == null) {
    // "Juice of 1/2 lime" style lines handled above; garnish/"to taste" lines still mean buying some
    return it.dflt ?? null;
  }
  const opt = p.optional ? 0.5 : 1;
  const each = eachOf(it, p, name);
  // "(2 pounds total)" / "(about 8 ounces each)"
  const wn = WEIGHT_NOTE.exec(note) || (() => { const m = WEIGHT_ONLY.exec(String(p.note || '').toLowerCase()); return m ? [m[0], m[1], m[2], 'total'] : null; })();
  if (wn && !(p.unit && UNITS[p.unit]) && !(p.size && p.size.unit && UNITS[p.size.unit])) {
    const rq = readQuantity(wn[1].replace(/\s+/g, ' '));
    const unit = wn[2].startsWith('o') ? 'oz' : wn[2].startsWith('g') ? 'g' : 'lb';
    if (rq) {
      const g = rq.qty * UNITS[unit].g;
      const total = wn[3] === 'total' ? g : g * q;
      const v = toBase(it, { g: total }, each);
      if (v != null) return v * opt;
    }
  }
  const u = p.unit;
  if (u && UNITS[u]) {
    const d = UNITS[u];
    return (toBase(it, d.kind === 'wt' ? { g: q * d.g } : { ml: q * d.ml }, each) ?? 0) * opt || null;
  }
  if (p.size && p.size.qty && p.size.unit && UNITS[p.size.unit]) {
    const s = UNITS[p.size.unit];
    const v = toBase(it, s.kind === 'wt' ? { g: q * p.size.qty * s.g } : { ml: q * p.size.qty * s.ml }, each);
    if (v != null) return v * opt;
  }
  // "1 6-ounce bag baby spinach"
  const inl = INLINE_SIZE.exec(name) || (u && PACKAGE_UNITS.has(u) ? INLINE_SIZE.exec(raw.toLowerCase()) : null);
  if (inl) {
    const unit = inl[2].startsWith('o') ? 'oz' : inl[2].startsWith('g') ? 'g' : 'lb';
    const v = toBase(it, { g: q * +inl[1] * UNITS[unit].g }, each);
    if (v != null) return v * opt;
  }
  if (u && PACKAGE_UNITS.has(u)) return q * (it.pkg ?? smallestPackage(it)) * opt;
  let unit = u;
  if (!unit) { const m = COUNT_IN_NAME.exec(name); if (m && NAME_UNIT[m[1]] && it.u?.[NAME_UNIT[m[1]]] != null) unit = NAME_UNIT[m[1]]; }
  if (unit) {
    const sk = p.sizeWord === 'small' ? 0.75 : p.sizeWord === 'large' ? 1.3 : p.sizeWord === 'extra-large' || p.sizeWord === 'jumbo' ? 1.5 : 1;
    const g0 = it.u?.[unit];
    const g = g0 != null ? g0 * (['head', 'bunch', 'bulb', 'piece', 'stalk', 'rib'].includes(unit) ? sk : 1) : (unit === 'piece' || unit === 'fillet' || unit === 'breast' || unit === 'thigh' ? each : null);
    if (g != null) { const v = toBase(it, { g: q * g }, each); if (v != null) return v * opt; }
    if (unit === 'handful') { const v = toBase(it, { ml: q * CUP * 0.5 }, each); if (v != null) return v * opt; }
    if (unit === 'leaf' || unit === 'sprig') return null;
  }
  const v = toBase(it, { n: q }, each);
  return v != null ? v * opt : null;
}

function citrusAmount(it, p, name, note) {
  const c = it.citrus;
  const raw = String(p.raw || '').toLowerCase().replace(/⁄/g, '/');
  // "juice of 1/2 lime", "zest of 3 lemons", "zest and juice of 1 lemon"
  const of = /\b(juice|zest|peel|rind)[a-z ]*? of\s+(\d+\s+\d\/\d|\d\/\d|\d+(?:\.\d+)?|[½¼¾]|one|two|three|half an?|an?)(?=[\s,]|$)/.exec(raw);
  if (of) {
    const w = of[2];
    const n = /^\d/.test(w) ? (readQuantity(w)?.qty ?? 1) : w === 'two' ? 2 : w === 'three' ? 3 : /half|½/.test(w) ? 0.5 : w === '¼' ? 0.25 : w === '¾' ? 0.75 : 1;
    return n;
  }
  const q = p.qty == null ? null : p.qtyMax != null ? (p.qty + p.qtyMax) / 2 : p.qty;
  if (/\bwedges?\b/.test(name) || p.unit === 'wedge') return q == null ? 1 : Math.max(0.25, q / c.wedges);
  if (q == null) return /juice|zest/.test(name) ? 0.5 : it.dflt;
  const vol = p.unit && UNITS[p.unit] ? (UNITS[p.unit].kind === 'vol' ? q * UNITS[p.unit].ml : q * UNITS[p.unit].g) : null;
  if (/\bjuice\b/.test(name) || /\bjuiced\b/.test(note) && vol != null) return vol != null ? vol / c.juice : q;
  if (/\b(zest|peel|rind)\b/.test(name)) return vol != null ? vol / c.zest : q * 0.5;
  if (vol != null) return vol / c.juice; // "1 tablespoon lemon" is juice
  if (/\bslices?\b/.test(name) || p.unit === 'slice') return Math.max(0.25, q / 8);
  return q;
}

function eggAmount(p, name) {
  let q = p.qty == null ? null : p.qtyMax != null ? (p.qty + p.qtyMax) / 2 : p.qty;
  if (q == null) return 1;
  if (/\bdozen\b/.test(name) || p.unit === 'dozen') q *= 12;
  if (p.unit && UNITS[p.unit]) {
    if (UNITS[p.unit].kind === 'vol') {
      const ml = q * UNITS[p.unit].ml;
      return /\bwhites?\b/.test(name) ? ml / 30 : /\byolks?\b/.test(name) ? ml / 17 : ml / 50;
    }
    return (q * UNITS[p.unit].g) / 50;
  }
  return q;
}

/** For one ingredient line: { it, amt } or null. */
export function lineUsage(line) {
  const p = typeof line === 'string' ? parseIngredient(line) : line;
  if (!p || !p.name) return null;
  const it = matchPerishable(p);
  if (!it) return null;
  const amt = perishableAmount(it, p);
  if (amt == null || !(amt > 0) || !isFinite(amt)) return null;
  // guard against parse accidents (e.g. "5 pounds parsley")
  const cap = it.base === 'ea' ? 48 : it.base === 'ml' ? 4000 : it.herb ? 400 : 5000;
  return { it, amt: Math.min(amt, cap) };
}

/** Whole-recipe perishable needs: [[id, amount], ...] (amounts in each item's base unit). */
export function perishableUsage(lines) {
  const m = new Map();
  for (const l of lines || []) {
    const u = lineUsage(l);
    if (!u) continue;
    m.set(u.it.id, (m.get(u.it.id) || 0) + u.amt);
  }
  return [...m.entries()].map(([id, a]) => [id, roundAmt(PERISHABLE_BY_ID.get(id), a)]);
}
function roundAmt(it, a) { return it.base === 'ea' ? Math.round(a * 100) / 100 : Math.round(a * 10) / 10; }

// ------------------------------------------------------------------ packages
function smallestPackage(it) {
  const all = [...(it.ss || []), ...(it.mb || []), ...(it.bj || [])];
  return all.length ? Math.min(...all.map((x) => x[0] * (x[2] || 1))) : 1;
}
/** Reference unit for "how much food" (the smallest supermarket package). */
export function refSize(it) {
  if (it._ref) return it._ref;
  const sm = [...(it.ss || []), ...(it.mb || [])];
  it._ref = sm.length ? Math.min(...sm.map((x) => x[0] * (x[2] || 1))) : smallestPackage(it);
  return it._ref;
}

/** Packages for an item at a store: { list:[{unit, n, total, label, typical}], from: storeId, fallback: bool } */
export function storePackages(it, store) {
  const order = [store, ...(FALLBACK[store] || ['ss', 'mb', 'bj'])];
  for (const s of order) {
    const l = it[s];
    if (l && l.length) return { list: l.map(([unit, label, n = 1, typical = false]) => ({ unit, n, total: unit * n, label, typical })), from: s, fallback: s !== store };
  }
  return { list: [{ unit: 1, n: 1, total: 1, label: 'as needed', typical: true }], from: store, fallback: true };
}

/**
 * Cheapest-in-waste combination of packages that covers `need`. Returns [{pkg, count}].
 * slack: a shortfall this small still counts as covered (recipe amounts aren't that exact).
 */
export function choosePackages(list, need, slack = 1e-6) {
  if (!(need > 0)) return [];
  const pk = [...list].sort((a, b) => a.total - b.total);
  const minT = pk[0].total;
  const maxCount = Math.min(12, Math.ceil(need / minT) + 1);
  let best = null;
  const counts = new Array(pk.length).fill(0);
  const ref = minT;
  const rec = (i, total, nPk) => {
    if (total >= need - slack) {
      const left = Math.max(0, total - need);
      const cost = left + 0.15 * ref * nPk; // fewer packages when the leftover is about the same
      if (!best || cost < best.cost - 1e-9) best = { cost, counts: [...counts] };
      return;
    }
    if (i >= pk.length || nPk >= maxCount) return;
    const room = maxCount - nPk;
    for (let c = 0; c <= room; c++) {
      counts[i] = c;
      rec(i + 1, total + c * pk[i].total, nPk + c);
      if (total + c * pk[i].total >= need - slack) break;
    }
    counts[i] = 0;
  };
  rec(0, 0, 0);
  if (!best) return [{ pkg: pk[pk.length - 1], count: Math.ceil(need / pk[pk.length - 1].total) }];
  return best.counts.map((c, i) => ({ pkg: pk[i], count: c })).filter((x) => x.count > 0);
}

// ------------------------------------------------------------------ week simulation
const EPS = 1e-6;
const effExp = (l) => (l.openExp != null ? Math.min(l.exp, l.openExp) : l.exp);

/**
 * Simulates buying and using every perishable in a week.
 * @param {object} a
 *   a.uses       [{pid, day, amt, key, recipeId, title}]  cooking events (day = index from week start)
 *   a.horizon    days until the next plan starts (7)
 *   a.trips      shopping days, e.g. [0] or [0, 3]
 *   a.store      'ss' | 'mb' | 'bj'
 *   a.freezer    whether leftovers of freezable items may be frozen
 *   a.inventory  carried-over lots: [{pid, amt, exp, opened, frozen}]
 * @returns {Map<string, object>} per perishable id
 */
export function simulateGroceries(a) {
  const horizon = a.horizon ?? 7;
  const trips = [...new Set([0, ...(a.trips || [0])])].filter((d) => d >= 0 && d < horizon).sort((x, y) => x - y);
  const byPid = new Map();
  for (const u of a.uses || []) {
    if (!(u.amt > 0)) continue;
    if (!byPid.has(u.pid)) byPid.set(u.pid, []);
    byPid.get(u.pid).push(u);
  }
  for (const l of a.inventory || []) if (l.amt > EPS && (l.frozen || l.exp >= 0) && !byPid.has(l.pid)) byPid.set(l.pid, []);
  const out = new Map();
  for (const [pid, uses] of byPid) {
    const it = PERISHABLE_BY_ID.get(pid);
    if (!it) continue;
    const inv = (a.inventory || []).filter((l) => l.pid === pid && l.amt > EPS && (l.frozen || l.exp >= 0));
    out.set(pid, simulateItem(it, uses.slice().sort((x, y) => x.day - y.day || (x.order ?? 0) - (y.order ?? 0)), trips, inv, horizon, a));
  }
  return out;
}

function simulateItem(it, uses, trips, inv, horizon, a) {
  const pk = storePackages(it, a.store || 'ss');
  // shortfalls under 1% of the smallest package count as covered: 5 oz of spinach fits a 5 oz clamshell
  // even when portions add up to 5.0001 oz
  const slack = Math.max(EPS, refSize(it) * 0.01);
  const canFreeze = !!(it.frz && a.freezer !== false);
  const openLife = it.open ?? it.life;
  let lotId = 0;
  const lots = inv.map((l) => ({ id: lotId++, amt: l.amt, size: l.amt, bought: -1, exp: l.frozen ? 1e9 : l.exp, openExp: l.opened ? l.exp : null, frozen: !!l.frozen, carried: true, label: 'from last week', openedBy: l.opened ? 'last week' : null }));
  const buys = [];
  const freezeAhead = [];
  const events = uses.map((u) => ({ ...u, from: [], short: 0 }));

  const usable = (l, d) => l.amt > EPS && l.bought <= d && (l.frozen || canFreeze || effExp(l) >= d);
  const order = (l) => [l.frozen ? 2 : 0, l.openExp != null ? 0 : 1, effExp(l)];
  const cmp = (x, y) => { const a1 = order(x), b1 = order(y); return a1[0] - b1[0] || a1[1] - b1[1] || a1[2] - b1[2] || x.id - y.id; };

  const take = (pool, ev, rec) => {
    let need = ev.amt - ev.from.reduce((s, f) => s + f.amt, 0);
    const cands = pool.filter((l) => usable(l, ev.day)).sort(cmp);
    for (const l of cands) {
      if (need <= slack) break; // a sliver past one package doesn't open the next
      const t = Math.min(l.amt, need);
      if (rec && !l.frozen && canFreeze && effExp(l) < ev.day) freezeAhead.push({ amt: t, by: Math.max(l.bought, effExp(l)), forDay: ev.day, key: ev.key });
      if (!l.frozen && l.openExp == null) l.openExp = ev.day + openLife;
      if (rec) ev.from.push({ lot: l.id, amt: t, opener: l.openedBy, bought: l.bought, carried: !!l.carried });
      if (!l.openedBy) l.openedBy = ev.key;
      l.amt -= t;
      need -= t;
    }
    return need > slack ? need : 0;
  };
  const clone = (ls) => ls.map((l) => ({ ...l }));

  for (let ti = 0; ti < trips.length; ti++) {
    const T = trips[ti], Tn = trips[ti + 1] ?? horizon;
    const W = events.filter((e) => e.day >= T && e.day < Tn);
    for (let wi = 0; wi < W.length; wi++) {
      const ev = W[wi];
      // what the current lots can't cover for this use
      const sim = clone(lots);
      const short = take(sim, { ...ev, from: [] }, false);
      if (short > slack) {
        const lateForTrip = ev.day - T > it.life && !canFreeze;
        const buyDay = lateForTrip ? ev.day : T;
        // cover later uses in this window that a purchase on buyDay can still serve
        let need = short;
        const sim2 = clone(sim);
        for (let wj = wi + 1; wj < W.length; wj++) {
          const f = W[wj];
          if (!canFreeze && f.day - buyDay > it.life) break;
          need += take(sim2, { ...f, from: [] }, false);
        }
        const combo = choosePackages(pk.list, need, slack);
        for (const c of combo) for (let k = 0; k < c.count; k++) for (let s = 0; s < c.pkg.n; s++) {
          lots.push({ id: lotId++, amt: c.pkg.unit, size: c.pkg.unit, bought: buyDay, exp: buyDay + it.life, openExp: null, frozen: false, label: c.pkg.label });
        }
        buys.push({ day: buyDay, trip: lateForTrip ? null : ti, topUp: lateForTrip, need, combo, total: combo.reduce((s, c) => s + c.count * c.pkg.total, 0) });
      }
      ev.short = take(lots, ev, true);
    }
  }

  // what's left at the end of the week
  const waste = [], carry = [];
  let frozenLeft = 0;
  const freezeRest = [];
  for (const l of lots) {
    if (l.amt <= Math.max(EPS, refSize(it) * 0.05)) continue;
    if (l.frozen) { frozenLeft += l.amt; carry.push({ amt: l.amt, exp: 1e9, frozen: true, opened: true, lot: l.id }); continue; }
    const e = effExp(l);
    if (e >= horizon) { carry.push({ amt: l.amt, exp: e, frozen: false, opened: l.openExp != null, lot: l.id, label: l.label }); continue; }
    if (canFreeze) { frozenLeft += l.amt; freezeRest.push({ amt: l.amt, by: Math.max(0, e), lot: l.id }); carry.push({ amt: l.amt, exp: 1e9, frozen: true, opened: true, lot: l.id }); continue; }
    waste.push({ amt: l.amt, day: e + 1, from: Math.max(0, l.bought), lot: l.id, label: l.label });
  }
  const bought = buys.reduce((s, b) => s + b.total, 0);
  const used = events.reduce((s, e) => s + e.amt - e.short, 0);
  return { it, pk, events, buys, waste, carry, frozenLeft, freezeRest, freezeAhead, topUps: buys.filter((b) => b.topUp).length, bought, used, canFreeze, lots };
}

/**
 * One number for the planner: roughly "packages' worth of food thrown out", plus small
 * penalties for leftovers that must be used early next week, freezing, and extra shopping trips.
 * openDays: days that still have empty slots (while a plan is being built) — leftovers that one of
 * those slots could still use cost less.
 */
export function groceryCost(sim, { openDays = null } = {}) {
  let total = 0;
  for (const r of sim.values()) {
    const tw = TIER_WEIGHT[r.it.tier] ?? 0.7;
    if (!tw) continue;
    const ref = refSize(r.it);
    let c = 0;
    const open = (from, to) => { if (!openDays) return 1; for (const d of openDays) if (d >= from && d <= to) return 0.35; return 1; };
    for (const w of r.waste) c += (w.amt / ref) * open(w.from, w.day - 1);
    for (const k of r.carry) {
      if (k.frozen) continue;
      const rem = k.exp - 6;
      const cw = rem <= 1 ? 0.7 : rem <= 3 ? 0.45 : rem <= 7 ? 0.2 : rem <= 14 ? 0.08 : 0.02;
      c += (k.amt / ref) * cw * open(0, 6);
    }
    c += (r.frozenLeft / ref) * 0.12;
    c += r.topUps * 0.8;
    c += r.freezeAhead.length * 0.05;
    total += tw * c;
  }
  return total;
}

/** Leftover lots to carry into the next week's plan (dates as day offsets from the next week's start). */
export function carryOver(sim, horizon = 7) {
  const out = [];
  for (const [pid, r] of sim) for (const k of r.carry) out.push({ pid, amt: Math.round(k.amt * 100) / 100, exp: k.frozen ? 1e9 : k.exp - horizon, opened: !!k.opened, frozen: !!k.frozen });
  return out;
}


/** Leftover amounts (by perishable) still usable on `day`, after every use already in the simulation. */
export function availableOn(sim, day, minFrac = 0.15) {
  const out = [];
  for (const [pid, r] of sim) {
    if (!(TIER_WEIGHT[r.it.tier] > 0)) continue;
    let amt = 0;
    for (const l of r.lots) if (l.amt > EPS && l.bought <= day && (l.frozen || r.canFreeze || effExp(l) >= day)) amt += l.amt;
    if (amt > refSize(r.it) * minFrac) out.push({ pid, amt, it: r.it });
  }
  return out.sort((a, b) => b.amt / refSize(b.it) - a.amt / refSize(a.it));
}

/** Per-perishable share of groceryCost, highest first (same weights as groceryCost). */
export function costBreakdown(sim) {
  const out = [];
  for (const [pid, r] of sim) {
    const one = new Map([[pid, r]]);
    const c = groceryCost(one);
    if (c > 0.01) out.push({ pid, cost: c, r });
  }
  return out.sort((a, b) => b.cost - a.cost);
}

/** Packages' worth of food thrown out, weighted by how much it matters (tier). */
export function wasteWeight(r) {
  const tw = TIER_WEIGHT[r.it.tier] ?? 0.7;
  return (r.waste.reduce((s, w) => s + w.amt, 0) / refSize(r.it)) * tw;
}
/** Waste below this (about a quarter of a small package of something perishable) is a "small amount". */
export const MINOR_WASTE = 0.25;
/** Of the food that would spoil, how much came from last week's leftovers. */
export function carriedWaste(r) {
  return r.waste.filter((w) => r.lots.find((l) => l.id === w.lot)?.carried).reduce((s, w) => s + w.amt, 0);
}

/**
 * Small summary for the plan and groceries screens, stats and tests.
 * items: fresh items bought, used or left over this week; spoiling: items where a real amount would go
 * bad (MINOR_WASTE or more) or that need an extra purchase on the day; minor: items where only a little
 * would; fullyUsed: nothing wasted or left to rush next week.
 */
export function summarizeGroceries(sim) {
  let items = 0, fullyUsed = 0, wasteUnits = 0, topUps = 0, frozen = 0, carried = 0, spoiling = 0, minor = 0;
  for (const r of sim.values()) {
    if (!(TIER_WEIGHT[r.it.tier] > 0) || !(r.buys.length || r.events.length || r.waste.length)) continue;
    items++;
    const ref = refSize(r.it);
    const w = r.waste.reduce((s, x) => s + x.amt, 0);
    wasteUnits += (w / ref) * TIER_WEIGHT[r.it.tier];
    topUps += r.topUps;
    if (wasteWeight(r) >= MINOR_WASTE || r.topUps > 0) spoiling++;
    else if (r.waste.length) minor++;
    if (r.frozenLeft > ref * 0.05) frozen++;
    const soon = r.carry.filter((k) => !k.frozen && k.exp - 6 <= 3).reduce((s, k) => s + k.amt, 0);
    if (r.carry.some((k) => !k.frozen)) carried++;
    if (w <= ref * 0.05 && soon <= ref * 0.05 && r.topUps === 0) fullyUsed++;
  }
  return { items, fullyUsed, spoiling, minor, wasteUnits: Math.round(wasteUnits * 100) / 100, topUps, frozen, carried };
}

// ------------------------------------------------------------------ display helpers
export function fmtAmount(it, amt) {
  if (!(amt > 0)) return '0';
  if (it.base === 'ea') {
    const n = it.whole ? Math.max(1, Math.round(amt)) : Math.max(0.25, Math.round(amt * 4) / 4);
    return `${formatQty(n)} ${n > 1 ? it.noun?.[1] || 'items' : it.noun?.[0] || 'item'}`;
  }
  if (it.base === 'ml') {
    const cups = amt / CUP;
    if (cups >= 0.25) return `${formatQty(cups)} ${cups > 1 ? 'cups' : 'cup'}`;
    const tb = amt / 14.7868;
    return tb >= 1 ? `${formatQty(Math.round(tb * 2) / 2)} Tbsp` : `${formatQty(Math.max(0.25, amt / 4.92892))} tsp`;
  }
  if (!it.herb && it.disp === 'each' && it.each) { const n = amt / it.each; const r = Math.max(0.25, Math.round(n * 4) / 4); return `${formatQty(r)} ${r > 1 ? it.noun?.[1] || 'pieces' : it.noun?.[0] || 'piece'}`; }
  if (it.base === 'g' && it.cup && (it.herb || amt < 5)) {
    if (it.herb && it.disp === 'bunch' && it.u?.bunch && amt >= it.u.bunch * 0.2) { const n = Math.round((amt / it.u.bunch) * 4) / 4; return `${formatQty(Math.max(0.25, n))} ${n > 1 ? 'bunches' : 'bunch'}`; }
    const cups = amt / it.cup;
    if (cups >= 0.25) return `${formatQty(cups)} ${cups > 1 ? 'cups' : 'cup'}${it.herb ? ' chopped' : ''}`;
    const tb = cups * 16;
    return tb >= 1 ? `${formatQty(Math.round(tb * 2) / 2)} Tbsp${it.herb ? ' chopped' : ''}` : `${formatQty(Math.max(0.25, tb * 3))} tsp`;
  }
  if (it.disp === 'bunch' && it.u?.bunch && amt >= it.u.bunch * 0.2) { const n = Math.round((amt / it.u.bunch) * 4) / 4; return `${formatQty(Math.max(0.25, n))} ${n > 1 ? 'bunches' : 'bunch'}`; }
  const o = amt / OZ;
  if (o >= 15.5) return `${formatQty(Math.round((amt / LB) * 4) / 4)} lb`;
  if (o < 0.15) return 'a little';
  return `${formatQty(o >= 3 ? Math.round(o * 2) / 2 : Math.max(0.25, Math.round(o * 4) / 4))} oz`;
}

/** Lower-case everyday name ("spinach", "cream") for sentences. */
export function shortName(it) {
  if (it.short) return it.short;
  return it.name.replace(/\s*\(.*$/, '').replace(/^(baby|fresh) /i, '').toLowerCase();
}

/** "4 ½ oz celery", "½ bulb fennel", but "¼ jalapeño" (the amount already names it). */
export function amountWithName(it, amt) {
  const a = fmtAmount(it, amt);
  const name = shortName(it);
  const noun = (it.noun || []).find((n) => a.endsWith(` ${n}`));
  return noun && name.includes(noun.replace(/s$/, '')) ? a : `${a} ${name}`;
}

export function fmtPurchase(buy) {
  return buy.combo.map((c) => (c.count > 1 ? `${c.count} × ${c.pkg.label}` : c.pkg.label)).join(' + ');
}

// ------------------------------------------------------------------ plan-level notes (plan and recipe screens)
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MEAL_WORD = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'snack' };
/** "2026-12-07" -> "Monday" (dates are local calendar days). */
function longDay(iso) { const [y, m, d] = iso.split('-').map(Number); return LONG_DAYS[new Date(y, m - 1, d).getDay()]; }

/**
 * For each meal, the fresh ingredients it takes from a package another meal opened (or that was
 * left from last week): key -> [{ name, src }] where src is "Monday", "lunch" or "last week".
 */
export function reuseByMeal(plan, sim) {
  const out = new Map();
  if (!sim) return out;
  const where = new Map();
  plan.days.forEach((d, i) => d.items.forEach((it) => where.set(it.key, { day: i, meal: it.meal, date: d.date })));
  for (const r of sim.values()) {
    if (!(TIER_WEIGHT[r.it.tier] > 0)) continue;
    for (const e of r.events) {
      const prev = e.from.find((f) => f.carried || (f.opener && f.opener !== e.key));
      if (!prev) continue;
      let src;
      if (prev.carried) src = 'last week';
      else {
        const w = where.get(prev.opener);
        if (!w) continue;
        const meal = (MEAL_WORD[w.meal] || 'earlier');
        src = w.day !== e.day ? longDay(w.date) : w.meal === where.get(e.key)?.meal ? `the other ${meal}` : meal;
      }
      if (!out.has(e.key)) out.set(e.key, []);
      out.get(e.key).push({ name: shortName(r.it), src });
    }
  }
  return out;
}

/** "Uses the spinach and cilantro left from Monday and the feta left from last week" */
export function reuseText(list) {
  const groups = new Map();
  for (const x of list) { if (!groups.has(x.src)) groups.set(x.src, []); if (!groups.get(x.src).includes(x.name)) groups.get(x.src).push(x.name); }
  const join = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  return `Uses ${join([...groups].map(([src, names]) => `the ${join(names)} left from ${src}`))}`;
}

/**
 * Fresh ingredients this meal uses: how much, which package it comes from, and where the rest goes.
 * Built from the same grocery simulation as the groceries screen.
 */
export function freshNotes(plan, sim, itemKey, titleOf) {
  const out = [];
  if (!sim) return out;
  const where = new Map();
  plan.days.forEach((d, i) => d.items.forEach((it) => where.set(it.key, { day: i, meal: it.meal, date: d.date })));
  const dayOf = (i) => longDay(plan.days[i]?.date || plan.days[0].date);
  for (const r of sim.values()) {
    if (!(TIER_WEIGHT[r.it.tier] > 0)) continue;
    const ev = r.events.find((e) => e.key === itemKey);
    if (!ev) continue;
    const ref = (e) => {
      const w = where.get(e.key);
      const t = titleOf(e.recipeId);
      return e.day === ev.day ? `the ${t} at ${MEAL_WORD[w?.meal] || 'the same day'}` : `${dayOf(e.day)}'s ${t}`;
    };
    const lotIds = new Set(ev.from.map((f) => f.lot));
    const lot = (id) => r.lots.find((l) => l.id === id);
    const notes = [];
    // where it comes from
    if (ev.from.some((f) => f.carried)) notes.push({ t: 'Left from last week.' });
    const prev = ev.from.find((f) => !f.carried && f.opener && f.opener !== ev.key);
    if (prev) {
      const opener = r.events.find((e) => e.key === prev.opener);
      if (opener) notes.push({ t: `Uses what's left after ${ref(opener)}.` });
    }
    const opened = ev.from.filter((f) => !f.carried && !f.opener).map((f) => lot(f.lot)?.label).filter(Boolean);
    if (opened.length) {
      const counts = new Map();
      for (const l of opened) counts.set(l, (counts.get(l) || 0) + 1);
      notes.push({ t: `Opens: ${joinAnd([...counts].map(([l, n]) => (n > 1 ? `${n} × ${l}` : l)))}.` });
    }
    if (r.buys.some((b) => b.topUp && b.day === ev.day) && ev.from.some((f) => f.bought === ev.day)) notes.push({ t: `Buy it fresh on ${dayOf(ev.day)}: it won't keep from the main shop.`, warn: true });
    const fa = r.freezeAhead.filter((x) => x.key === ev.key);
    const faAmt = fa.reduce((a, x) => a + x.amt, 0);
    const faBy = fa.length ? dayOf(Math.max(0, Math.min(...fa.map((x) => x.by)))) : null; // same day as restBy: one pack
    // where the rest goes
    const later = r.events.filter((e) => e !== ev && (e.day > ev.day || (e.day === ev.day && (e.order ?? 0) > (ev.order ?? 0))) && e.from.some((f) => lotIds.has(f.lot)));
    const keys = [...new Map(later.map((e) => [e.key, e])).values()];
    const laterFA = keys.filter((e) => r.freezeAhead.some((x) => x.key === e.key));
    const wasted = r.waste.filter((w) => lotIds.has(w.lot)).reduce((a, w) => a + w.amt, 0);
    const rest = r.freezeRest.filter((w) => lotIds.has(w.lot));
    const frozen = rest.reduce((a, w) => a + w.amt, 0);
    const kept = r.carry.filter((k) => !k.frozen && lotIds.has(k.lot)).reduce((a, k) => a + k.amt, 0);
    const restBy = rest.length ? dayOf(Math.min(6, Math.max(0, Math.min(...rest.map((w) => w.by))))) : null;
    const list = (es) => `${joinAnd(es.slice(0, 3).map(ref))}${es.length > 3 ? ' and more' : ''}`;
    let restSaid = false;
    if (keys.length && laterFA.length === keys.length && !faAmt) {
      // every later meal waits in the freezer: one instruction covers it
      restSaid = frozen > 0;
      notes.push({ t: `The rest goes to ${list(keys)}. Freeze it when you get home${restSaid ? `, along with the last ${fmtAmount(r.it, frozen)} for another week` : ''}.`, freeze: true });
    } else if (keys.length) {
      notes.push({ t: `The rest goes to ${list(keys)}.`, ok: true });
      if (laterFA.length) notes.push({ t: `Freeze the share for ${list(laterFA)} when you get home.`, freeze: true });
    }
    if (faAmt > 0 && frozen > 0 && restBy === faBy) notes.push({ t: `Freeze it when you get home. Thaw ${fmtAmount(r.it, faAmt)} the night before and keep the other ${fmtAmount(r.it, frozen)} frozen.`, freeze: true });
    else {
      if (faAmt > 0) notes.push({ t: `Freeze ${fmtAmount(r.it, faAmt)} when you get home and thaw it the night before.`, freeze: true });
      if (frozen > 0 && !restSaid) notes.push({ t: `Freeze the last ${fmtAmount(r.it, frozen)} by ${restBy} to use another week.`, freeze: true });
    }
    if (kept > 0) notes.push({ t: `${fmtAmount(r.it, kept)} left over, still good next week.` });
    if (wasted > 0) notes.push({ t: `About ${fmtAmount(r.it, wasted)} left over would spoil.`, warn: (wasted / refSize(r.it)) * (TIER_WEIGHT[r.it.tier] ?? 0.7) >= MINOR_WASTE });
    if (!keys.length && !frozen && !kept && !wasted && (opened.length || prev)) notes.push({ t: prev ? 'This finishes it.' : 'Uses all of it.', ok: true });
    out.push({ name: r.it.name, amt: fmtAmount(r.it, ev.amt), notes });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function joinAnd(a) { if (a.length < 2) return a.join(''); const sep = a.some((x) => x.includes(',')) ? '; ' : ', '; return a.length === 2 && sep === ', ' ? `${a[0]} and ${a[1]}` : `${a.slice(0, -1).join(sep)}${sep === '; ' ? ';' : ''} and ${a[a.length - 1]}`; }
