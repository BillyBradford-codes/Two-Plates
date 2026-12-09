// Ingredient line parsing, scaling and normalisation.
// Pure ES module: used by the app (browser/WebView) and by the Node data pipeline.

export const UNICODE_FRACTIONS = {
  '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅕': 1 / 5, '⅖': 2 / 5,
  '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8,
  '⅞': 7 / 8, '⅐': 1 / 7, '⅑': 1 / 9, '⅒': 1 / 10,
};
const FRAC_CHARS = Object.keys(UNICODE_FRACTIONS).join('');

// canonical unit -> { kind, ml | g }
export const UNITS = {
  tsp: { kind: 'vol', ml: 4.92892 },
  tbsp: { kind: 'vol', ml: 14.7868 },
  cup: { kind: 'vol', ml: 236.588 },
  floz: { kind: 'vol', ml: 29.5735 },
  pint: { kind: 'vol', ml: 473.176 },
  quart: { kind: 'vol', ml: 946.353 },
  gallon: { kind: 'vol', ml: 3785.41 },
  ml: { kind: 'vol', ml: 1 },
  cl: { kind: 'vol', ml: 10 },
  dl: { kind: 'vol', ml: 100 },
  l: { kind: 'vol', ml: 1000 },
  pinch: { kind: 'vol', ml: 0.31 },
  dash: { kind: 'vol', ml: 0.62 },
  drop: { kind: 'vol', ml: 0.05 },
  g: { kind: 'wt', g: 1 },
  mg: { kind: 'wt', g: 0.001 },
  kg: { kind: 'wt', g: 1000 },
  oz: { kind: 'wt', g: 28.3495 },
  lb: { kind: 'wt', g: 453.592 },
};
// container-ish and count-ish units (no fixed conversion)
export const COUNT_UNITS = new Set([
  'can', 'package', 'jar', 'bottle', 'container', 'envelope', 'bag', 'box', 'carton', 'packet', 'tub',
  'tube', 'pouch', 'clove', 'bunch', 'head', 'sprig', 'slice', 'stalk', 'rib', 'piece', 'fillet',
  'stick', 'loaf', 'sheet', 'link', 'handful', 'leaf', 'ear', 'strip', 'cube', 'scoop', 'wedge',
  'round', 'square', 'knob', 'inch', 'rack', 'block', 'bulb', 'pod', 'sprinkle', 'splash', 'shot',
  'jigger', 'serving', 'portion', 'tortilla', 'breast', 'thigh', 'drumstick', 'wing', 'steak', 'chop',
]);
export const PACKAGE_UNITS = new Set(['can', 'package', 'jar', 'bottle', 'container', 'envelope', 'bag', 'box', 'carton', 'packet', 'tub', 'tube', 'pouch', 'block']);

const UNIT_ALIASES = (() => {
  const m = {};
  const add = (canon, ...names) => names.forEach((n) => { m[n] = canon; });
  add('tsp', 'teaspoon', 'teaspoons', 'tsp', 'tsps', 'teaspoonful', 'teaspoonfuls', 't');
  add('tbsp', 'tablespoon', 'tablespoons', 'tbsp', 'tbsps', 'tbs', 'tbl', 'tbls', 'tablespoonful', 'tablespoonfuls', 'T');
  add('cup', 'cup', 'cups', 'c');
  add('floz', 'fl oz', 'fl. oz', 'fluid ounce', 'fluid ounces', 'fl ounce', 'fl ounces', 'fl.oz', 'floz');
  add('pint', 'pint', 'pints', 'pt', 'pts');
  add('quart', 'quart', 'quarts', 'qt', 'qts');
  add('gallon', 'gallon', 'gallons', 'gal', 'gals');
  add('ml', 'ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres', 'mls');
  add('cl', 'cl', 'centiliter', 'centiliters');
  add('dl', 'dl', 'deciliter', 'deciliters');
  add('l', 'l', 'liter', 'liters', 'litre', 'litres');
  add('pinch', 'pinch', 'pinches');
  add('dash', 'dash', 'dashes');
  add('drop', 'drop', 'drops');
  add('g', 'g', 'gram', 'grams', 'gr', 'grs', 'gm', 'gms');
  add('mg', 'mg', 'milligram', 'milligrams');
  add('kg', 'kg', 'kgs', 'kilogram', 'kilograms', 'kilo', 'kilos');
  add('oz', 'oz', 'ounce', 'ounces', 'ozs');
  add('lb', 'lb', 'lbs', 'pound', 'pounds', '#');
  add('can', 'can', 'cans', 'tin', 'tins');
  add('package', 'package', 'packages', 'pkg', 'pkgs', 'pack', 'packs');
  add('jar', 'jar', 'jars');
  add('bottle', 'bottle', 'bottles');
  add('container', 'container', 'containers');
  add('envelope', 'envelope', 'envelopes');
  add('bag', 'bag', 'bags');
  add('box', 'box', 'boxes');
  add('carton', 'carton', 'cartons');
  add('packet', 'packet', 'packets', 'sachet', 'sachets');
  add('tub', 'tub', 'tubs');
  add('tube', 'tube', 'tubes');
  add('pouch', 'pouch', 'pouches');
  add('block', 'block', 'blocks');
  add('clove', 'clove', 'cloves');
  add('bunch', 'bunch', 'bunches');
  add('head', 'head', 'heads');
  add('sprig', 'sprig', 'sprigs');
  add('slice', 'slice', 'slices');
  add('stalk', 'stalk', 'stalks');
  add('rib', 'rib', 'ribs');
  add('piece', 'piece', 'pieces', 'pc', 'pcs');
  add('fillet', 'fillet', 'fillets', 'filet', 'filets');
  add('stick', 'stick', 'sticks');
  add('loaf', 'loaf', 'loaves');
  add('sheet', 'sheet', 'sheets');
  add('link', 'link', 'links');
  add('handful', 'handful', 'handfuls');
  add('leaf', 'leaf', 'leaves');
  add('ear', 'ear', 'ears');
  add('strip', 'strip', 'strips');
  add('cube', 'cube', 'cubes');
  add('scoop', 'scoop', 'scoops');
  add('wedge', 'wedge', 'wedges');
  add('knob', 'knob', 'knobs');
  add('inch', 'inch', 'inches', 'in', '"', '”', "''");
  add('rack', 'rack', 'racks');
  add('bulb', 'bulb', 'bulbs');
  add('pod', 'pod', 'pods');
  add('sprinkle', 'sprinkle', 'sprinkles');
  add('splash', 'splash', 'splashes');
  add('jigger', 'jigger', 'jiggers');
  add('shot', 'shot', 'shots');
  return m;
})();

const SIZE_WORDS = new Set(['small', 'medium', 'large', 'extra-large', 'extra large', 'xl', 'jumbo', 'big', 'medium-size', 'medium-sized', 'large-size', 'small-size', 'heaping', 'heaped', 'level', 'scant', 'generous', 'good', 'whole']);

const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/** Normalise unicode/odd characters so the grammar below can stay simple. */
export function normalizeLine(s) {
  if (s == null) return '';
  let t = String(s)
    .replace(/⁄/g, '/') // fraction slash
    .replace(/[‒–—―−]/g, '-')
    .replace(/[   ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // "2½" -> "2 ½"
  t = t.replace(new RegExp(`(\\d)([${FRAC_CHARS}])`, 'g'), '$1 $2');
  return t;
}

// ---- quantity -------------------------------------------------------------
const NUM_RE = new RegExp(
  // 1 1/2 | 1/2 | 1 ½ | ½ | 1.5 | .5 | 1
  `^(?:(\\d+)\\s+(\\d+)\\s*/\\s*(\\d+)|(\\d+)\\s*/\\s*(\\d+)|(\\d+)\\s*([${FRAC_CHARS}])|([${FRAC_CHARS}])|(\\d*\\.\\d+|\\d+))`,
);

function readNumber(str) {
  const m = NUM_RE.exec(str);
  if (!m) return null;
  let v;
  if (m[1] != null) v = +m[1] + +m[2] / +m[3];
  else if (m[4] != null) v = +m[5] === 0 ? null : +m[4] / +m[5];
  else if (m[6] != null) v = +m[6] + UNICODE_FRACTIONS[m[7]];
  else if (m[8] != null) v = UNICODE_FRACTIONS[m[8]];
  else v = parseFloat(m[9]);
  if (v == null || !isFinite(v)) return null;
  return { value: v, len: m[0].length };
}

/** Reads "2", "1 ½", "1-2", "2 to 3", "2 or 3" at the start of str. */
export function readQuantity(str) {
  const a = readNumber(str);
  if (!a) return null;
  let rest = str.slice(a.len);
  let max = null;
  const rm = /^\s*(?:-|to|or)\s*/i.exec(rest);
  if (rm) {
    const b = readNumber(rest.slice(rm[0].length));
    if (b && b.value > a.value) {
      max = b.value;
      rest = rest.slice(rm[0].length + b.len);
    }
  }
  return { qty: a.value, qtyMax: max, rest: rest.trimStart(), len: str.length - rest.trimStart().length };
}

function readUnit(str) {
  // returns { unit, len } ; tries 2-word units first
  const m = /^([A-Za-z#"”']+\.?)(?:\s+([A-Za-z]+\.?))?/.exec(str);
  if (!m) {
    if (str[0] === '"' || str[0] === '”') return { unit: 'inch', len: 1 };
    return null;
  }
  const w1 = m[1].replace(/\.$/, '');
  const w2 = (m[2] || '').replace(/\.$/, '');
  if (w2) {
    const two = `${w1} ${w2}`.toLowerCase();
    if (UNIT_ALIASES[two]) return { unit: UNIT_ALIASES[two], len: m[0].length };
  }
  // keep case for 'T' (tablespoon) vs 't' (teaspoon)
  if (w1 === 'T' || w1 === 'Tb' || w1 === 'Tbs') return { unit: 'tbsp', len: m[1].length };
  if (w1 === 't') return { unit: 'tsp', len: m[1].length };
  const lw = w1.toLowerCase();
  if (lw === 'c' || lw === 'l' || lw === 'g' || lw === 'in') {
    // single letters are units only when followed by space/punct and something else follows
    const after = str.slice(m[1].length);
    if (!/^(\s|\.|,|$)/.test(after)) return null;
    if (lw === 'in') return null; // "in" is almost always the preposition
  }
  if (UNIT_ALIASES[lw] && lw !== 't') return { unit: UNIT_ALIASES[lw], len: m[1].length };
  return null;
}

/** Splits text on commas that are not inside parentheses. */
function splitTopLevel(s, sep = ',') {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && depth > 0) depth--;
    if (ch === sep && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

const DESCRIPTOR_ONLY = new Set(['skinless', 'boneless', 'bone-in', 'skin-on', 'fresh', 'frozen', 'large', 'small', 'medium', 'ripe', 'firm', 'lean', 'extra-lean', 'thick', 'thin', 'thick-cut', 'center-cut', 'trimmed', 'peeled', 'cooked', 'uncooked', 'raw', 'whole', 'dried', 'pitted', 'seedless', 'hot', 'sweet', 'mild', 'unsalted', 'salted', 'low-sodium', 'reduced-sodium', 'fat-free', 'low-fat', 'reduced-fat', 'light', 'organic', 'shelled', 'deveined', 'cleaned']);
const NO_QTY_MARKERS =/\b(to taste|as needed|for garnish|for serving|for dusting|for frying|for greasing|for brushing|for drizzling|optional)\b/i;

/**
 * Parse one ingredient line.
 * @returns {{raw:string, qty:number|null, qtyMax:number|null, unit:string|null, size:null|{qty:number,unit:string|null,text:string}, sizeWord:string|null, name:string, note:string, optional:boolean, toTaste:boolean}}
 */
export function parseIngredient(line) {
  const raw = String(line ?? '').trim();
  let s = normalizeLine(raw);
  const res = { raw, qty: null, qtyMax: null, unit: null, size: null, sizeWord: null, name: '', note: '', optional: false, toTaste: false };
  if (!s) return res;
  // leading bullet chars
  s = s.replace(/^[-*•·]\s*/, '');
  // "About 3 cups ...", "approximately ½ cup ...": the hedge is not part of the amount or the name
  s = s.replace(/^(?:about|approximately|approx\.?|roughly|around)\s+(?=[\d½⅓⅔¼¾⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]|(?:one|two|three|four|five|six|half)\b)/i, '');
  // "Pinch of salt", "A pinch of", "a dash"
  let m = /^(?:an?\s+)?(pinch|dash|splash|handful|sprinkle|few)\s+(?:of\s+)?/i.exec(s);
  if (m && !/^\d/.test(s)) {
    res.qty = m[1].toLowerCase() === 'few' ? 3 : 1;
    if (m[1].toLowerCase() !== 'few') res.unit = UNIT_ALIASES[m[1].toLowerCase()];
    s = s.slice(m[0].length);
  } else {
    const q = readQuantity(s);
    if (q) {
      res.qty = q.qty; res.qtyMax = q.qtyMax; s = q.rest;
      // "x" multiplier, e.g. "2 x 400g cans"
      const xm = /^x\s+/i.exec(s);
      if (xm) s = s.slice(xm[0].length);
      // number directly followed by unit like "400g" or "2lb"
    } else if (/^an?\s+/i.test(s) && readUnit(s.replace(/^an?\s+/i, ''))) {
      res.qty = 1; s = s.replace(/^an?\s+/i, '');
    }
  }
  // parenthetical size right after quantity: "(15 ounce)" "(3½–4-lb.)"
  m = /^\(([^)]*)\)\s*/.exec(s);
  if (m && res.qty != null) {
    const inner = normalizeLine(m[1]);
    const q = readQuantity(inner.replace(/^about\s+/i, ''));
    if (q) {
      const rest = q.rest.replace(/^-/, '').trim();
      const u = readUnit(rest);
      const sq = q.qtyMax ? (q.qty + q.qtyMax) / 2 : q.qty;
      res.size = { qty: sq, unit: u ? u.unit : null, text: m[1] };
    } else {
      res.note = m[1];
    }
    s = s.slice(m[0].length);
  }
  // glued unit "400g", "2lb" was consumed as number; check unit now
  if (res.qty != null) {
    // size word before unit: "1 large can", "2 medium onions"
    const sw = /^(extra[- ]large|medium[- ]sized?|large[- ]size|small[- ]size|small|medium|large|jumbo|heaping|heaped|level|scant|generous|big)\b\s*/i.exec(s);
    if (sw) { res.sizeWord = sw[1].toLowerCase().replace(' ', '-'); s = s.slice(sw[0].length); }
    const u = readUnit(s);
    if (u) {
      res.unit = u.unit; s = s.slice(u.len).replace(/^\.\s*/, '').trimStart();
      // "1 (8 ounce) package" already handled; also "1 can (15 oz)"
      const m2 = /^\(([^)]*)\)\s*/.exec(s);
      if (m2 && !res.size) {
        const inner = normalizeLine(m2[1]);
        const q = readQuantity(inner.replace(/^about\s+/i, ''));
        if (q) { const u2 = readUnit(q.rest.replace(/^-/, '').trim()); res.size = { qty: q.qtyMax ? (q.qty + q.qtyMax) / 2 : q.qty, unit: u2 ? u2.unit : null, text: m2[1] }; s = s.slice(m2[0].length); }
      }
      // "1 inch piece ginger" -> unit piece with size inch
      if (res.unit === 'inch') {
        const pm = /^-?\s*(?:piece|pieces|knob|chunk)\b\s*(?:of\s+)?/i.exec(s);
        if (pm) { res.size = { qty: res.qty, unit: 'inch', text: `${res.qty} inch` }; res.unit = 'piece'; res.qty = 1; s = s.slice(pm[0].length); }
      }
    }
    if (!res.sizeWord) {
      const sw2 = /^(extra[- ]large|small|medium|large|jumbo)\b\s*/i.exec(s);
      if (sw2) { res.sizeWord = sw2[1].toLowerCase().replace(' ', '-'); s = s.slice(sw2[0].length); }
    }
  }
  s = s.replace(/^of\s+/i, '');
  // "your favorite tomato sauce", "salsa of your choice": keep the food, drop the chatter
  s = s.replace(/^(?:your|any)\s+(?:favou?rite|preferred)\s+/i, '').replace(/\s+of\s+(?:your|choice)\s*(?:choice)?\b/i, '');
  // split name / notes at first top-level comma
  const parts = splitTopLevel(s);
  let name = parts[0];
  let used = 1;
  // "skinless, boneless chicken breast" -> keep descriptor-only fragments attached to the noun
  while (used < parts.length && name.trim() && name.trim().split(/\s+/).every((w) => DESCRIPTOR_ONLY.has(w.toLowerCase()))) {
    name = `${name.trim()} ${parts[used].trim()}`;
    used++;
  }
  let note = parts.slice(used).join(',').trim();
  // Allrecipes style "apple - peeled, cored": " - " separates the prep note
  const dash = /\s+[-–]\s+/.exec(name);
  if (dash) { const tail = name.slice(dash.index + dash[0].length); note = note ? `${tail}, ${note}` : tail; name = name.slice(0, dash.index); }
  // parentheticals inside name become notes
  name = name.replace(/\(([^)]*)\)/g, (_, inner) => { note = note ? `${inner}; ${note}` : inner; return ' '; });
  // trailing "to taste" etc in name
  const tm = /\s+(?:or\s+)?(to taste|as needed|for garnish|for serving|for dusting|for frying|for greasing|optional)\b.*$/i.exec(name);
  if (tm) { note = note ? `${tm[0].trim()}, ${note}` : tm[0].trim(); name = name.slice(0, tm.index); }
  res.name = name.replace(/\s+/g, ' ').replace(/^[\s,;:-]+|[\s,;:-]+$/g, '').trim();
  res.note = note.replace(/^[\s,;-]+/, '').trim();
  const all = `${res.name} ${res.note}`;
  res.optional = /\boptional\b/i.test(all);
  res.toTaste = /\bto taste\b/i.test(all) || (res.qty == null && NO_QTY_MARKERS.test(all));
  return res;
}

// ---- Allrecipes joined-string splitter -------------------------------------
const STANDALONE_START = new RegExp(
  '^(' + [
    'salt', 'kosher salt', 'sea salt', 'coarse salt', 'table salt', 'flaky salt', 'seasoned salt', 'garlic salt',
    'ground black pepper', 'black pepper', 'freshly ground', 'fresh ground', 'pepper', 'white pepper', 'cayenne pepper',
    'cooking spray', 'nonstick cooking spray', 'non-stick cooking spray', 'vegetable cooking spray', 'butter-flavored cooking spray',
    'olive oil', 'vegetable oil', 'canola oil', 'oil for', 'peanut oil', 'water', 'ice', 'sour cream', 'whipped cream', 'whipped topping',
    'lemon wedges', 'lime wedges', 'fresh parsley', 'fresh basil', 'fresh cilantro', 'fresh mint', 'fresh dill', 'chopped fresh',
    'hot sauce', 'garlic powder', 'onion powder', 'crushed red pepper', 'red pepper flakes', 'paprika', 'smoked paprika', 'ground cinnamon',
    'pinch of', 'dash of', 'a pinch', 'a dash', 'aluminum foil', 'parchment paper', 'plastic wrap', 'toothpicks', 'wooden skewers', 'skewers', 'kitchen twine',
    "confectioners' sugar", 'confectioners sugar', 'powdered sugar', 'all-purpose flour', 'flour for', 'cornmeal for', 'cornstarch', 'sesame seeds',
    'green onions', 'sliced green onions', 'chopped green onions', 'shredded cheddar', 'grated parmesan', 'parmesan', 'salsa', 'guacamole',
    'tortilla chips', 'cooked rice', 'hot cooked', 'steamed rice', 'lemon juice', 'lime juice', 'honey', 'maple syrup', 'soy sauce', 'ketchup',
    'mayonnaise', 'barbeque sauce', 'barbecue sauce', 'ranch dressing', 'butter', 'melted butter', 'shortening', 'lard', 'bacon grease',
  ].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'i');

/**
 * Allrecipes rows store the ingredient list joined with ", " which collides with
 * commas inside lines ("1 onion, chopped"). Re-split using quantity starts and a
 * whitelist of quantity-less ingredients.
 */
export function splitJoinedIngredients(joined) {
  if (!joined) return [];
  const frags = String(joined).split(/,\s+/);
  const out = [];
  for (let i = 0; i < frags.length; i++) {
    const f = frags[i].trim();
    if (!f) continue;
    const startsQty = new RegExp(`^(\\d|[${FRAC_CHARS}]|\\.\\d)`).test(f);
    const isNew = out.length === 0 || startsQty || STANDALONE_START.test(f);
    if (isNew) out.push(f);
    else out[out.length - 1] += `, ${f}`;
  }
  return out.map((x) => x.replace(/\s{2,}/g, ' ').trim());
}

// ---- name normalisation -----------------------------------------------------
const PREP_WORDS = [
  'fresh', 'freshly', 'chopped', 'finely', 'coarsely', 'roughly', 'minced', 'diced', 'sliced', 'thinly', 'thickly', 'grated',
  'shredded', 'crushed', 'packed', 'firmly', 'lightly', 'loosely', 'sifted', 'softened', 'melted', 'cubed', 'halved', 'quartered',
  'julienned', 'beaten', 'divided', 'trimmed', 'peeled', 'seeded', 'deveined', 'pitted', 'stemmed', 'cored', 'drained', 'rinsed',
  'thawed', 'room', 'temperature', 'organic', 'good-quality', 'high-quality', 'quality', 'store-bought', 'homemade', 'prepared',
  'cut', 'into', 'pieces', 'piece', 'bite-size', 'bite-sized', 'small', 'medium', 'large', 'extra-large', 'jumbo', 'very', 'well',
  'about', 'plus', 'more', 'chilled', 'cold', 'warm', 'warmed', 'toasted', 'roasted', 'torn', 'smashed', 'crumbled', 'mashed',
  'uncooked', 'cooked', 'boneless', 'skinless', 'skin-on', 'bone-in', 'trimmed', 'zested', 'juiced', 'and', 'or', 'of', 'the', 'a', 'an',
  'for', 'garnish', 'serving', 'taste', 'to', 'needed', 'as', 'optional', 'such', 'whole', 'raw', 'frozen', 'canned', 'dried',
];
const PREP_SET = new Set(PREP_WORDS);
const KEEP_FOR_NUTRITION = new Set(['uncooked', 'cooked', 'dried', 'canned', 'frozen', 'raw', 'whole', 'boneless', 'skinless', 'toasted', 'roasted']);
const PLURAL_EXCEPTIONS = new Set(['molasses', 'hummus', 'couscous', 'asparagus', 'grits', 'swiss', 'citrus', 'bass', 'octopus', 'hibiscus', 'schnapps', 'brussels', 'cress', 'watercress', 'swiss', 'chips', 'oats', 'greens', 'peas', 'lentils', 'noodles']);

export function singularize(w) {
  if (w.length <= 3 || PLURAL_EXCEPTIONS.has(w)) return w;
  if (/(ss|us|is)$/.test(w)) return w;
  if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
  if (/(tomato|potato|mango|avocado|jalapeno|jalapeño|hero|echo)es$/.test(w)) return w.slice(0, -2);
  if (/(ches|shes|xes|zes)$/.test(w)) return w.slice(0, -2);
  if (/ves$/.test(w)) { if (/(leaves|loaves|halves)$/.test(w)) return w.replace(/ves$/, 'f'); if (/olives$/.test(w)) return w.slice(0, -1); return w.slice(0, -1); }
  if (/s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
  return w;
}

function words(name) {
  return String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[®™©]/g, '')
    .replace(/[^a-z0-9%'\- ]+/g, ' ')
    .split(/\s+/).filter(Boolean);
}

/** Key used to merge identical ingredients across recipes (shopping list). */
export function shoppingKey(name) {
  const ws = words(name).filter((w) => !PREP_SET.has(w) || w === 'whole' && false);
  const out = ws.filter((w) => !PREP_SET.has(w)).map(singularize);
  let k = out.join(' ').replace(/\s+/g, ' ').trim();
  k = k.replace(/^extra-virgin /, '').replace(/^extra virgin /, '').replace(/^(kosher|sea|table|coarse|fine) salt$/, 'salt')
    .replace(/^(ground )?black pepper$/, 'black pepper').replace(/^ground pepper$/, 'black pepper');
  return k || words(name).join(' ');
}

/** Key used for nutrition matching: keeps qualifiers that change nutrition. */
export function nutritionKey(name) {
  const ws = words(name).filter((w) => !PREP_SET.has(w) || KEEP_FOR_NUTRITION.has(w));
  return ws.map(singularize).join(' ').trim();
}

// ---- scaling & formatting ---------------------------------------------------
const NICE_FRACTIONS = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];

export function formatQty(x) {
  if (x == null || !isFinite(x)) return '';
  if (x <= 0) return '0';
  if (x >= 20) return String(Math.round(x));
  if (x >= 10) return String(Math.round(x * 2) / 2).replace('.5', ' ½');
  let whole = Math.floor(x);
  const frac = x - whole;
  let best = NICE_FRACTIONS[0], err = Infinity;
  for (const f of NICE_FRACTIONS) { const e = Math.abs(frac - f[0]); if (e < err) { err = e; best = f; } }
  if (best[0] === 1) { whole += 1; best = [0, '']; }
  if (whole === 0 && best[1] === '') return x < 0.0625 ? 'a pinch of' : formatQty(1 / 8);
  return `${whole || ''}${whole && best[1] ? ' ' : ''}${best[1]}`.trim();
}

const UNIT_LABEL = {
  tsp: ['tsp', 'tsp'], tbsp: ['Tbsp', 'Tbsp'], cup: ['cup', 'cups'], floz: ['fl oz', 'fl oz'], pint: ['pint', 'pints'],
  quart: ['quart', 'quarts'], gallon: ['gallon', 'gallons'], ml: ['ml', 'ml'], cl: ['cl', 'cl'], dl: ['dl', 'dl'], l: ['l', 'l'], pinch: ['pinch', 'pinches'],
  dash: ['dash', 'dashes'], drop: ['drop', 'drops'], g: ['g', 'g'], mg: ['mg', 'mg'], kg: ['kg', 'kg'], oz: ['oz', 'oz'], lb: ['lb', 'lb'],
  box: ['box', 'boxes'], bunch: ['bunch', 'bunches'], pouch: ['pouch', 'pouches'], leaf: ['leaf', 'leaves'], loaf: ['loaf', 'loaves'], inch: ['inch', 'inches'],
};
export function unitLabel(unit, qty) {
  if (!unit) return '';
  const l = UNIT_LABEL[unit];
  if (l) return qty != null && qty > 1 ? l[1] : l[0];
  return qty != null && qty > 1 ? `${unit}s` : unit;
}

/** Scales a parsed ingredient and renders a display string. */
export function scaledText(p, factor) {
  if (!p) return '';
  if (p.qty == null || factor === 1) return p.raw;
  let q = p.qty * factor;
  let qMax = p.qtyMax != null ? p.qtyMax * factor : null;
  let unit = p.unit;
  // promote/demote volume units for readability (only when the result is a tidy amount)
  const tidy = (x) => Math.abs(x * 4 - Math.round(x * 4)) < 0.12 || Math.abs(x * 3 - Math.round(x * 3)) < 0.1;
  if (unit === 'tsp' && q >= 3 && tidy(q / 3)) { q /= 3; qMax = qMax && qMax / 3; unit = 'tbsp'; }
  if (unit === 'tbsp' && q >= 4 && tidy(q / 16)) { q /= 16; qMax = qMax && qMax / 16; unit = 'cup'; }
  if (unit === 'cup' && q < 0.25) { q *= 16; qMax = qMax && qMax * 16; unit = 'tbsp'; }
  if (unit === 'tbsp' && q < 1) { q *= 3; qMax = qMax && qMax * 3; unit = 'tsp'; }
  // whole items (eggs, onions, cans) are rounded to the nearest half
  if (!unit || COUNT_UNITS.has(unit)) { q = Math.max(0.5, Math.round(q * 2) / 2); if (qMax) qMax = Math.max(q, Math.round(qMax * 2) / 2); }
  const qty = `${formatQty(q)}${qMax ? `–${formatQty(qMax)}` : ''}`;
  const size = p.size ? ` (${p.size.text})` : '';
  const sw = p.sizeWord ? ` ${p.sizeWord}` : '';
  const u = unit ? ` ${unitLabel(unit, q)}` : '';
  const note = p.note ? `, ${p.note}` : '';
  const name = !unit && !p.size && q > 1 && p.qty <= 1 ? pluralizeLast(p.name) : p.name;
  return `${qty}${size}${sw}${u} ${name}${note}`.replace(/\s+/g, ' ').trim();
}

/** "egg" -> "eggs", "large potato" -> "large potatoes" (only for simple count nouns). */
export function pluralizeLast(name) {
  const m = /^(.*?)([A-Za-z]+)$/.exec(name);
  if (!m) return name;
  const w = m[2];
  if (/s$/i.test(w) || PLURAL_EXCEPTIONS.has(w.toLowerCase())) return name;
  if (/(o)$/i.test(w) && /(tomato|potato|mango|avocado|jalapeno)$/i.test(w)) return m[1] + w + 'es';
  if (/[^aeiou]y$/i.test(w)) return m[1] + w.slice(0, -1) + 'ies';
  if (/(ch|sh|x|z)$/i.test(w)) return m[1] + w + 'es';
  if (/f$/i.test(w) && /(leaf|loaf|half)$/i.test(w)) return m[1] + w.slice(0, -1) + 'ves';
  return m[1] + w + 's';
}

// ------------------------------------------------------------------ diet and allergens
// Shared by the data build (pipeline/lib/classify.mjs) and by recipes imported in the app, so both
// are tagged the same way. Patterns match plurals and run-together forms ("crabmeat", "anchovies",
// "shrimps", "soymilk"): a missed word here means a recipe slips past someone's allergy filter.
export const MEAT_RX = /\b(chicken|beef|pork|bacon|ham|prosciutto|pancetta|sausages?|chorizo|kielbasa|andouille|bratwurst|pepperoni|salami|lard|turkey|duck|lamb|mutton|goat(?! cheese)|veal|venison|bison|steak|sirloin|ribeye|brisket|meatballs?|ground round|hamburger|hot dogs?|frankfurters?|gelatin|bone broth|beef broth|chicken broth|chicken stock|beef stock|bouillon|oxtail|liver|giblets|cornish hen|quail|rabbit|pheasant|carnitas|spam|luncheon meat|jerky|guanciale|lardons?|speck|mortadella|capicola|soppressata|bresaola|chicharr)/i;
const SHELLFISH_WORDS = 'shrimps?|prawns?|scallops?|crab\\w*|lobsters?|langoustines?|langostinos?|mussels?|clams?|oysters?|calamari|squids?|octop\\w*|crawfish|crayfish|cockles?|whelks?|conch|abalone|sea urchins?|krill|scampi|surimi|seafood|oyster sauce|shrimp paste';
const FISH_WORDS = 'fish\\w*|salmon|tuna|cod|codfish|tilapia|halibut|haddock|pollock|snapper|bass|mahi|swordfish|trout|catfish|sole|flounder|anchov\\w*|sardines?|mackerel|branzino|grouper|perch|whitefish|arctic char|hake|monkfish|herring|lox|caviar|roe|bonito|katsuobushi|dashi|worcestershire|fish sauce|nam pla|caesar dressing|surimi|seafood';
export const FISH_RX = new RegExp(`\\b(${FISH_WORDS}|${SHELLFISH_WORDS})\\b`, 'i');
const SEAFOOD_EXEMPT = /\b(crab ?apples?|oyster mushrooms?|oyster crackers?|(vegan|vegetarian|mushroom) (oyster|fish) sauce|(vegan|vegetarian) worcestershire|seafood (seasoning|spice|rub|boil seasoning)|fish-free|fishless)\b/i;
const DAIRY_RX = /\b(milk|butter(?!nut|milk squash)|buttermilk|cream|cheeses?|cheddar|mozzarella|parmesan|parmigiano|pecorino|romano|ricotta|feta|gruy[eè]re|brie|camembert|gouda|provolone|swiss|monterey|jack|colby|mascarpone|yogh?urts?|kefir|ghee|whey|casein|half[- ]and[- ]half|sour cream|cr[eè]me fra[iî]che|paneer|queso|cotija|halloumi|burrata|labneh|custard|ice cream|condensed milk|evaporated milk)\b/i;
const NONDAIRY_EXEMPT = /\b(coconut milk|almond milk|oat milk|soy milk|rice milk|cashew milk|peanut butter|almond butter|cashew butter|sunflower butter|apple butter|cocoa butter|shea butter|cream of tartar|dairy[- ]free|vegan (butter|cheese)|non-?dairy|plant[- ]based|coconut cream|coconut yogh?urt|nutritional yeast|butter beans?|butternut|butter lettuce|buttercup|ice cream maker)\b/i;
const EGG_RX = /\beggs?\b(?!plant)|\b(egg (yolks?|whites?)|mayonnaise|mayo|aioli|meringue|egg noodles?)\b/i;
const GLUTEN_RX = /\b(flour(?! tortillas? \(gluten)|wheat|bread|breadcrumbs?|bread crumbs|panko|crackers?|croutons?|pasta|spaghetti|spaghettini|linguine|fettuccine|penne|rigatoni|macaroni|elbow|rotini|fusilli|farfalle|orzo|ziti|lasagna|lasagne|bucatini|tagliatelle|pappardelle|angel hair|orecchiette|gnocchi|couscous|bulgur|barley|rye|farro|spelt|semolina|seitan|soy sauce(?! \(gluten)|teriyaki|hoisin|beer|ale|lager|malt|tortillas?(?!.*corn)|pitas?|naan|buns?|rolls?|bagels?|biscuits?|muffins?|pie crust|puff pastry|phyllo|filo|wonton|dumpling wrappers?|egg roll wrappers?|udon|ramen|soba|lo mein|chow mein|noodles?(?!.*rice)|cake|cookies?|graham|pretzels?|stuffing|cereal|bisquick|baking mix|pancake mix|cream of (mushroom|chicken|celery) soup|gravy mix|breading|batter|matzo|crumbs?)\b/i;
const GLUTEN_EXEMPT = /\b(gluten[- ]free|rice flour|almond flour|coconut flour|corn tortillas?|cornstarch|corn ?flour|tapioca flour|chickpea flour|buckwheat flour|rice noodles?|rice paper|tamari|coconut aminos|potato starch|arrowroot|oat flour \(gluten|(zucchini|squash|vegetable|veggie|sweet potato|kelp|shirataki|glass|cellophane|bean thread|mung bean) noodles?|zoodles|spaghetti squash|noodle[- ](shaped?|like))/i;
const ALLERGENS = {
  peanuts: [/\bpeanut\w*|\bsatay\b/i, null],
  treenuts: [/\b(almond\w*|walnuts?|pecans?|cashews?|pistachios?|hazelnuts?|filberts?|macadamias?|pine ?nuts?|pignoli|brazil nuts?|chestnuts?(?! water)|praline|marzipan|nutella|frangipane|gianduja|amaretto|pesto)\b/i, /\b(nutmeg|coconut|butternut|water chestnuts?|pine ?apple|nut-?free|nutritional yeast)\b/i],
  shellfish: [new RegExp(`\\b(${SHELLFISH_WORDS})\\b`, 'i'), SEAFOOD_EXEMPT],
  fish: [new RegExp(`\\b(${FISH_WORDS})\\b`, 'i'), SEAFOOD_EXEMPT],
  eggs: [EGG_RX, /\b(eggplant|egg-?free|vegan mayo|egg replacer|flax egg)\b/i],
  dairy: [DAIRY_RX, NONDAIRY_EXEMPT],
  soy: [/\b(soy\w*|soya|tofu|tempeh|edamame|miso|tamari|teriyaki|hoisin|shoyu|natto|ponzu|textured vegetable protein)\b/i, null],
  sesame: [/\b(sesame|tahini|furikake|za'?atar|gomashio|benne|halva|halvah)\b/i, null],
  gluten: [GLUTEN_RX, GLUTEN_EXEMPT],
};

function anyLine(lines, rxp, exempt) {
  return lines.some((l) => {
    const t = l.toLowerCase();
    if (!rxp.test(t)) return false;
    if (exempt && exempt.test(t)) {
      // remove exempt phrases and re-test
      const cleaned = t.replace(new RegExp(exempt.source, 'gi'), ' ');
      return rxp.test(cleaned);
    }
    return true;
  });
}

/** Diet flags and allergens from a recipe's ingredient lines. */
export function dietAndAllergens(lines) {
  const ing = (lines || []).map((l) => String(l).toLowerCase().replace(/\(([^)]*such as[^)]*)\)/g, ' '));
  const meat = anyLine(ing, MEAT_RX, /\b(vegetable broth|vegetable stock|veggie broth|mushroom broth|vegetarian|vegan|meatless|plant[- ]based|beyond|impossible|chicken[- ]style seasoning|chicken of the woods|egg ?plant|turkey hill)\b/i);
  const fish = anyLine(ing, FISH_RX, SEAFOOD_EXEMPT);
  const dairy = anyLine(ing, DAIRY_RX, NONDAIRY_EXEMPT);
  const egg = anyLine(ing, ALLERGENS.eggs[0], ALLERGENS.eggs[1]);
  const honey = anyLine(ing, /\bhoney\b(?!dew)/i);
  const gluten = anyLine(ing, GLUTEN_RX, GLUTEN_EXEMPT);
  const allergens = Object.entries(ALLERGENS).filter(([, [r, ex]]) => anyLine(ing, r, ex)).map(([k]) => k);
  const vegetarian = !meat && !fish;
  return { vegetarian, vegan: vegetarian && !dairy && !egg && !honey, pescatarian: !meat, glutenFree: !gluten, dairyFree: !dairy, allergens };
}

export { round };
