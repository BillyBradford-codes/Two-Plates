// Estimates recipe nutrition from ingredient lines using USDA SR28 (public domain).
// Used for (a) recipes that do not publish nutrition (Epicurious) and (b) cross-checking
// publisher-stated nutrition. Every estimate reports how much of the recipe it could match.
import { sourcePath, readSR } from './sources.mjs';
import { parseIngredient, UNITS, PACKAGE_UNITS } from '../../app/src/main/assets/www/js/core/ingredients.js';

// ---------------------------------------------------------------------------------------
// USDA database
const EXCLUDED_GROUPS = new Set(['0300', '2100', '2200', '3500', '3600']); // baby, fast food, meals, AI/AN, restaurant
let DB = null;

export function loadFoodDB() {
  if (DB) return DB;
  const abb = new Map(readSR(sourcePath('sr28abbrev')).map((r) => [r[0], r]));
  const foods = [];
  const byNdb = new Map();
  for (const d of readSR(sourcePath('sr28des'))) {
    const a = abb.get(d[0]);
    if (!a) continue;
    const n = (x) => (x === '' || x == null ? 0 : parseFloat(x));
    const f = {
      ndb: d[0], grp: d[1], desc: d[2], mfr: d[5] || '',
      kcal: n(a[3]), p: n(a[4]), f: n(a[5]), c: n(a[7]), fib: n(a[8]), sug: n(a[9]), na: n(a[15]), sat: n(a[44]),
      w: [[n(a[48]), a[49] || ''], [n(a[50]), a[51] || '']].filter((x) => x[0] > 0),
    };
    f.tokens = tokenize(f.desc);
    foods.push(f);
    byNdb.set(f.ndb, f);
  }
  // inverted index for fuzzy search
  const index = new Map();
  const df = new Map();
  for (const f of foods) {
    if (EXCLUDED_GROUPS.has(f.grp) || f.mfr) continue;
    for (const t of new Set(f.tokens)) {
      if (!index.has(t)) index.set(t, []);
      index.get(t).push(f);
      df.set(t, (df.get(t) || 0) + 1);
    }
  }
  DB = { foods, byNdb, index, df, N: foods.length };
  return DB;
}

const STOP = new Set(['and', 'or', 'with', 'without', 'of', 'the', 'a', 'in', 'ns', 'as', 'to', 'type', 'includes', 'all', 'from', 'for', 'made', 'plus', 'added', 'not', 'other', 'than', 'commercial', 'varieties', 'variety', 'year', 'round', 'average', 'regular', 'mixed', 'species', 'fresh', 'prepared', 'ready', 'serve', 'rts', 'vitamin', 'enriched', 'unenriched']);
function stem(w) {
  if (w.length <= 3) return w;
  if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
  if (/(oes|ches|shes|sses)$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w) && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}
export function tokenize(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9% ]+/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w)).map(stem);
}

// ---------------------------------------------------------------------------------------
// Curated mappings for high-impact ingredients. Order matters: first match wins.
// each: grams per piece (number or {default, small, medium, large, ...})
// cup: grams per US cup when SR28 has no usable cup weight (or the SR one is for a different form)
// u: grams for count-ish units (clove, slice, bunch, head, stick, ...)
// pkg: default grams for one can/package/jar with no stated size
// yieldPct: edible fraction for items bought with bone/peel stated by weight
const C = (re, ndb, opts = {}) => ({ re, ndb, ...opts });
export const CANON = [
  // --- zero / negligible
  C(/\b(water|ice cubes?|ice)\b(?!.*(chestnut|cream|melon))/, '14411', { zero: true }),
  C(/\bcooking spray\b|\bnon-?stick spray\b/, null, { zero: true }),
  C(/\b(salt|kosher salt|sea salt)\b(?!.*(pork|cod|butter|peanut|nut|cracker|caramel))/, '02047', { cup: 288, zero: true }),
  C(/\b(aluminum foil|parchment|plastic wrap|toothpick|skewer|twine|cheesecloth|paper towel|thermometer|ice cream maker|spice mill|mortar|pestle|special equipment|baking (sheet|dish|pan)|cake pan|loaf pan|muffin (pan|tin|cups?|liners?)|ramekins?|blender|food processor|stand mixer|piping bag|cookie cutter|mandoline|grill pan|cast[- ]iron|dutch oven|slow cooker liner|mason jars?|storage containers?|wooden spoon|kitchen string|butcher'?s twine|grill basket|smoker|wood chips)/, null, { zero: true, nonfood: true }),
  C(/\b(food coloring|gel paste|edible glitter|sprinkles|bitters|espresso powder|instant espresso|liquid smoke|msg|monosodium|xanthan|cream of tartar|citric acid|pink curing salt|meat tenderizer|browning sauce|file powder|filé)\b/, null, { zero: true }),
  C(/\bmascarpone\b/, '01017', { cup: 232, pkg: 227 }),
  C(/\b(squid|calamari|octopus)\b/, 'desc:Mollusks, squid, mixed species, raw', { each: 100 }),
  C(/\b(matzo meal|matzo|matzah)\b/, '18228', { cup: 120, each: 28 }),
  C(/\b(pastry dough|tart dough|pâte brisée|pate brisee|pastry shell|tart shell)\b/, '18334', { each: 173, pkg: 173 }),
  C(/\b(champagne|prosecco|cava|sparkling wine|port|sherry|tawny port|ruby port)\b/, '14096', { cup: 235, u: { bottle: 750 } }),
  C(/\brhubarb\b/, 'desc:Rhubarb, raw', { cup: 122, each: 51, u: { stalk: 51 } }),
  C(/\b(masa harina|masa)\b/, 'desc:Corn flour, masa, enriched, white', { cup: 114 }),
  C(/\b(okra)\b/, 'desc:Okra, raw', { cup: 100 }),
  C(/\b(pepperoncini|banana peppers?|giardiniera|pimentos?)\b/, 'desc:Pickles, cucumber, dill or kosher dill', { cup: 120, each: 10 }),
  C(/\b(pico de gallo)\b/, '06164', { cup: 160 }),
  C(/\b(tzatziki)\b/, '01116', { cup: 240 }),
  C(/\b(crescent rolls?|crescent dough|biscuit dough|refrigerated biscuits?)\b/, 'desc:Rolls, dinner, plain, commercially prepared (includes brown-and-serve)', { pkg: 227, each: 28 }),
  C(/\b(tortellini|ravioli)\b/, 'desc:Pasta, fresh-refrigerated, plain, as purchased', { cup: 120, pkg: 255 }),
  C(/\b(potato chips|chips)\b(?!.*chocolate)/, 'desc:Snacks, potato chips, plain, salted', { cup: 28 }),
  C(/\b(hoagie|sub|submarine|french|ciabatta|kaiser|sandwich) rolls?\b/, '18350', { each: 85 }),
  C(/\b(salami|soppressata|capicola|mortadella|bologna|luncheon meat|spam)\b/, 'desc:Salami, Italian, pork', { u: { slice: 10 }, each: 10, cup: 140 }),
  C(/\b(venison|bison|elk|buffalo meat)\b/, '23562'),
  C(/\b(crawfish|crayfish)\b/, '15270'),
  C(/\b(nori|seaweed|kombu|wakame)\b/, null, { zero: true }),
  C(/\b(textured vegetable protein|tvp|vegetarian (burger )?crumbles|veggie crumbles|meatless crumbles|plant[- ]based (ground|crumbles))\b/, 'desc:Meat extender', { cup: 100, pkg: 340 }),

  // --- early special cases that contain misleading words
  C(/\b(shirataki|konjac|miracle noodles|zucchini noodles|zoodles|cauliflower rice|riced cauliflower)\b/, '11135', { cup: 107, pkg: 340 }),
  C(/\bspaghetti squash\b/, 'desc:Squash, winter, spaghetti, raw', { cup: 101, each: 1200 }),
  C(/\b(oyster|fish) sauce\b/, '06176', { cup: 288 }),
  C(/\bpretzels?\b/, 'desc:Snacks, pretzels, hard, plain, salted', { cup: 60, each: 6 }),
  C(/\bhoney[- ]mustard\b|\bhorseradish sauce\b/, '04639', { cup: 240 }),
  C(/\b(udon|fresh noodles|lo mein noodles|yakisoba noodles|pre-?cooked noodles|cooked noodles)\b/, '20121', { cup: 140, pkg: 200 }),
  C(/\b(ramen noodles|instant ramen|ramen)\b/, '20120', { cup: 60, pkg: 85 }),
  C(/\bcornish (game )?hens?\b/, '05006', { each: 340 }),
  C(/\bbok choy\b|\bpak choi\b/, 'desc:Cabbage, chinese (pak-choi), raw', { cup: 70, each: 120, u: { head: 120 } }),
  C(/\b(light|reduced[- ]fat|low[- ]fat) mayonnaise\b/, 'desc:Salad dressing, mayonnaise, light', { cup: 240 }),
  C(/\b(low[- ]fat|nonfat|non-fat|fat-free|skim) (plain |vanilla )?yogh?urt\b/, '01117', { cup: 245, pkg: 170 }),
  C(/\bmushrooms?\b|\bcremini\b|\bportobell?o\b|\bshiitake\b|\bbaby bella\b/, '11260', { each: 18, cup: 70, pkg: 227 }),

  // --- eggs (before 'egg' substrings)
  C(/\begg noodles?\b|\bnoodles?, egg\b/, '20109', { cup: 38, pkg: 340 }),
  C(/\begg ?yolks?\b|\byolks?\b/, '01125', { each: 17, cup: 243 }),
  C(/\begg ?whites?\b|\bwhites?\b(?=.*\begg)/, '01124', { each: 33, cup: 243 }),
  C(/\beggs?\b(?!plant|nog| roll| wash)/, '01123', { each: { default: 50, small: 38, medium: 44, large: 50, 'extra-large': 56, jumbo: 63 }, cup: 243 }),

  // --- fats & oils
  C(/\b(almond|oat|soy|rice|cashew|hemp|flax)[ -]?milk\b|almondmilk|almond breeze/, 'desc:Beverages, almond milk, unsweetened, shelf stable', { cup: 240 }),
  C(/\bpeanut butter\b/, '16398', { cup: 258 }),
  C(/\b(almond|cashew|sunflower) butter\b/, '16398', { cup: 258 }),
  C(/\bbuttermilk\b/, '01088', { cup: 245 }),
  C(/\bmargarine\b/, '04610', { cup: 227, u: { stick: 113 } }),
  C(/\b(ghee|clarified butter|butter oil)\b/, '01003', { cup: 205 }),
  C(/\bbutter\b(?!.*(lettuce|bean|squash|cookie|cracker|milk|nut|scotch|cream))/, '01145', { cup: 227, u: { stick: 113, slice: 10, pat: 5 } }),
  C(/\bolive oil\b/, '04053', { cup: 216 }),
  C(/\bsesame oil\b/, '04058', { cup: 218 }),
  C(/\bcoconut oil\b/, '04047', { cup: 218 }),
  C(/\bpeanut oil\b/, '04042', { cup: 216 }),
  C(/\bcanola oil\b/, '04582', { cup: 218 }),
  C(/\b(vegetable|corn|sunflower|safflower|grapeseed|avocado|neutral|frying|cooking|salad) oil\b|^oil\b/, '04044', { cup: 218 }),
  C(/\bshortening\b/, '04031', { cup: 205 }),
  C(/\b(lard|bacon (grease|drippings|fat))\b/, '04002', { cup: 205 }),
  C(/\bmayonnaise\b|\bmayo\b/, '04025', { cup: 220 }),

  // --- sugars & syrups
  C(/\b(confectioners'?|powdered|icing) sugar\b/, '19336', { cup: 120 }),
  C(/\b(light |dark )?brown sugar\b|\bmuscovado\b|\bturbinado\b|\bdemerara\b/, '19334', { cup: 220 }),
  C(/\b(white |granulated |cane |caster |superfine )?sugar\b(?!.*(snap|pea|cookie|syrup|free))/, '19335', { cup: 200 }),
  C(/\bhoney\b(?!dew)(?!.*(mustard|dressing|ham|roasted|pretzel|glazed|nut|graham|crisp|oat|wheat|bbq|barbecue|sauce))/, '19296', { cup: 339 }),
  C(/\bmaple syrup\b|\bpancake syrup\b/, '19353', { cup: 315 }),
  C(/\b(light |dark )?corn syrup\b/, '19350', { cup: 341 }),
  C(/\bmolasses\b/, '19304', { cup: 337 }),
  C(/\bagave\b/, '19296', { cup: 330 }),

  // --- flours, grains, starches
  C(/\bself[- ]rising flour\b/, '20082', { cup: 125 }),
  C(/\bbread flour\b/, '20083', { cup: 137 }),
  C(/\bwhole[- ]wheat (pastry )?flour\b|\bwhole[- ]grain flour\b/, '20080', { cup: 120 }),
  C(/\bcorn ?starch\b|\bcornflour\b|\barrowroot\b|\btapioca (starch|flour)\b|\bpotato starch\b/, '20027', { cup: 128 }),
  C(/\b(corn ?meal|polenta|grits)\b/, '20020', { cup: 157 }),
  C(/\b(all[- ]purpose |plain |cake |pastry |00 |unbleached )?flour\b(?!.*tortilla)/, '20081', { cup: 125 }),
  C(/\b(rolled |old[- ]fashioned |quick[- ]cooking |quick |steel[- ]cut )?oats\b|\boatmeal\b/, '08120', { cup: 81 }),
  C(/\bpanko\b/, '18079', { cup: 60 }),
  C(/\b(dry |dried |plain |seasoned |italian[- ]seasoned |fresh )?bread ?crumbs\b/, '18079', { cup: 108 }),
  C(/\brice noodles?\b|\bvermicelli\b|\bpad thai noodles?\b|\brice sticks?\b/, '20133', { cup: 50, pkg: 227 }),
  C(/\bcooked (white |jasmine |basmati |long[- ]grain )?rice\b|\b(white|jasmine|basmati|steamed) rice, cooked\b|\bleftover rice\b|\bday-old rice\b/, '20345', { cup: 158 }),
  C(/\bcooked brown rice\b|\bbrown rice, cooked\b/, 'desc:Rice, brown, long-grain, cooked', { cup: 195 }),
  C(/\bbrown rice\b(?!.*(syrup|vinegar|flour|paper))/, '20036', { cup: 185 }),
  C(/\b(arborio|sushi|short[- ]grain|calrose|risotto) rice\b|\bcarnaroli\b/, '20050', { cup: 195 }),
  C(/\b(wild) rice\b/, 'desc:Wild rice, raw', { cup: 160 }),
  C(/\brice\b(?!.*(vinegar|wine|paper|flour|krispies|cereal|milk|cake|noodle|syrup|bran))/, '20044', { cup: 185 }),
  C(/\bcooked quinoa\b|\bquinoa, cooked\b/, '20137', { cup: 185 }),
  C(/\bquinoa\b/, '20035', { cup: 170 }),
  C(/\bcouscous\b/, '20028', { cup: 173 }),
  C(/\bbulgur\b|\bfarro\b|\bbarley\b|\bfreekeh\b/, 'desc:Bulgur, dry', { cup: 140 }),
  C(/\bcooked (pasta|spaghetti|macaroni|penne|noodles)\b/, '20121', { cup: 140 }),
  C(/\b(whole[- ]wheat|whole[- ]grain) (pasta|spaghetti|penne|linguine|fettuccine|rotini)\b/, 'desc:Pasta, whole-wheat, dry', { cup: 91, pkg: 454 }),
  C(/\b(?!.*squash)(pasta|spaghetti|spaghettini|linguine|fettuccine|fettucine|penne|rigatoni|macaroni|elbow|rotini|fusilli|farfalle|bow ?tie|orzo|ziti|lasagna|lasagne|bucatini|tagliatelle|pappardelle|angel hair|capellini|orecchiette|cavatappi|gemelli|shells|conchiglie|manicotti|noodles|ramen|udon|soba)\b(?!.*sauce)/, '20120', { cup: 91, pkg: 454, u: { sheet: 18, piece: 20 } }),
  C(/\bgnocchi\b/, 'desc:Potatoes, mashed, home-prepared, whole milk and butter added', { pkg: 454 }),
  C(/\b(flour )?tortillas?\b(?=.*flour)|\bflour tortillas?\b|\bburrito[- ]size tortillas?\b|\bwraps?\b(?=.*tortilla)/, '18364', { each: 48, u: { tortilla: 48 } }),
  C(/\bcorn tortillas?\b|\btostada shells?\b|\btaco shells?\b/, '18363', { each: 26, u: { tortilla: 26 } }),
  C(/\btortillas?\b(?!.*chip)/, '18364', { each: 48 }),
  C(/\btortilla chips?\b|\bcorn chips?\b/, 'desc:Snacks, tortilla chips, plain, white corn', { cup: 28 }),
  C(/\bpitas?\b|\bpita bread\b|\bnaan\b|\bflatbreads?\b/, '18041', { each: 60 }),
  C(/\b(hamburger|hot dog|hotdog|burger|slider|brioche|kaiser|sandwich) (buns?|rolls?)\b|\bbuns?\b/, '18350', { each: 52 }),
  C(/\bpuff pastry\b/, '18337', { u: { sheet: 245 }, pkg: 490 }),
  C(/\b(pie crust|pastry crust|pie shell|pie pastry|refrigerated pie crust)\b/, '18334', { each: 173, pkg: 173 }),
  C(/\b(pizza dough|bread dough)\b/, 'desc:Bread, white, commercially prepared (includes soft bread crumbs)', { pkg: 454, each: 454 }),
  C(/\bcrackers?\b|\bsaltines?\b/, '18228', { each: 3, cup: 60 }),
  C(/\bgranola\b/, '08037', { cup: 122 }),
  C(/\b(whole[- ]wheat|whole[- ]grain|multigrain) bread\b/, '18075', { u: { slice: 32 }, each: 32 }),
  C(/\b(bread|baguette|ciabatta|sourdough|french bread|italian bread|loaf|croutons|brioche|challah|english muffin|bagel)\b/, '18069', { u: { slice: 29, loaf: 454 }, each: 29, cup: 45 }),

  // --- dairy
  C(/\bsweetened condensed milk\b|\bcondensed milk\b/, '01095', { cup: 306, pkg: 397 }),
  C(/\bevaporated milk\b/, '01096', { cup: 252, pkg: 354 }),
  C(/\bcoconut milk\b|\bcoconut cream\b/, '12118', { cup: 226, pkg: 400 }),
  C(/\b(almond|oat|soy|rice|cashew|hemp|flax)[ -]?milk\b|almondmilk|almond breeze|\bnon-?dairy milk\b|\bplant[- ]based milk\b/, 'desc:Beverages, almond milk, unsweetened, shelf stable', { cup: 240 }),
  C(/\bcream cheese\b|\bneufchatel\b/, '01017', { cup: 232, pkg: 227 }),
  C(/\b(sour cream|creme fraiche|crème fraîche)\b/, '01056', { cup: 230 }),
  C(/\bhalf[- ]and[- ]half\b|\bhalf & half\b/, '01049', { cup: 242 }),
  C(/\b(heavy|whipping|double|heavy whipping|light) cream\b|^cream$/, '01053', { cup: 238 }),
  C(/\bwhipped (cream|topping)\b|\bcool whip\b/, 'desc:Cream, whipped, cream topping, pressurized', { cup: 60 }),
  C(/\bgreek yogh?urt\b(?=.*(nonfat|non-fat|fat-free|0%))/, '01256', { cup: 227, pkg: 170 }),
  C(/\bgreek yogh?urt\b/, '01287', { cup: 227, pkg: 170 }),
  C(/\byogh?urt\b/, '01116', { cup: 245, pkg: 170 }),
  C(/\b(skim|nonfat|non-fat|fat-free) milk\b/, '01085', { cup: 245 }),
  C(/\b(1%|low[- ]fat|lowfat) milk\b/, '01082', { cup: 244 }),
  C(/\bwhole milk\b/, 'desc:Milk, whole, 3.25% milkfat, with added vitamin D', { cup: 244 }),
  C(/\bmilk\b(?!.*(chocolate|powder|shake))/, '01079', { cup: 244 }),
  C(/\bricotta\b/, '01036', { cup: 246, pkg: 425 }),
  C(/\bcottage cheese\b/, '01012', { cup: 210 }),
  C(/\b(parmesan|parmigiano|pecorino|romano|grana padano|asiago)\b/, '01032', { cup: 100 }),
  C(/\b(mozzarella|burrata|bocconcini)\b(?=.*(part[- ]skim|low))/, '01028', { cup: 113 }),
  C(/\b(mozzarella|burrata|bocconcini)\b/, '01026', { cup: 113 }),
  C(/\bfeta\b/, '01019', { cup: 150 }),
  C(/\b(goat cheese|chevre|chèvre)\b/, '01159', { cup: 140 }),
  C(/\b(blue cheese|gorgonzola|roquefort|stilton)\b/, '01004', { cup: 135 }),
  C(/\b(swiss|emmental|jarlsberg)\b/, '01040', { cup: 108, u: { slice: 28 } }),
  C(/\bgruy[eè]re\b|\bcomt[eé]\b|\bfontina\b|\bmanchego\b|\bhavarti\b|\bgouda\b/, '01023', { cup: 108, u: { slice: 28 } }),
  C(/\bprovolone\b/, '01035', { cup: 113, u: { slice: 21 } }),
  C(/\b(monterey jack|pepper jack|jack cheese|colby|mexican[- ]style cheese|mexican blend|queso fresco|cotija|oaxaca)\b/, '01025', { cup: 113, u: { slice: 21 } }),
  C(/\bamerican cheese\b|\bprocessed cheese\b|\bvelveeta\b|\bcheese sauce\b/, 'desc:Cheese, pasteurized process, American, fortified with vitamin D', { cup: 113, u: { slice: 21 } }),
  C(/\b(cheddar|cheese)\b/, '01009', { cup: 113, u: { slice: 21 } }),

  // --- poultry
  C(/\bchicken (broth|stock|bouillon|soup base)\b|\bbroth\b|\bstock\b|\bbouillon\b|\bconsomm[eé]\b/, '06008', { cup: 240, pkg: 411, u: { cube: 4 } }),
  C(/\bcream of (chicken|mushroom|celery|potato) soup\b|\bcondensed cream of\b/, '06043', { cup: 252, pkg: 305 }),
  C(/\b(rotisserie|cooked|roasted|leftover|shredded cooked|diced cooked|cubed cooked) chicken\b|\bchicken\b(?=.*\bcooked\b)/, '05013', { cup: 140 }),
  C(/\bground chicken\b/, '05332'),
  C(/\bground turkey\b(?=.*(93|99|lean|extra))/, 'desc:Ground turkey, 93% lean, 7% fat, raw'),
  C(/\bground turkey\b|\bturkey sausage\b(?!.*link)/, 'desc:Ground turkey, raw'),
  C(/\bturkey (breast|tenderloin|cutlets?)\b/, 'desc:Turkey, breast, from whole bird, meat only, raw', { each: 680 }),
  C(/\b(deli|sliced|smoked) turkey\b|\bturkey (deli|lunch) meat\b/, 'desc:Turkey, breast, from whole bird, meat only, roasted', { u: { slice: 28 } }),
  C(/\bwhole turkey\b|\bturkey\b(?=.*\b(pound|lb)\b)/, '05167', { yieldPct: 0.62 }),
  C(/\bchicken wings?\b|\bwings?\b(?=.*chicken)|\bwingettes?\b|\bdrumettes?\b/, '05100', { each: 45, yieldPct: 0.7 }),
  C(/\bchicken drumsticks?\b|\bdrumsticks?\b|\bchicken legs?\b|\bleg quarters?\b/, '05066', { each: 75, yieldPct: 0.7 }),
  C(/\bbone-?in\b.*\bthighs?\b|\bskin-?on\b.*\bthighs?\b|\bthighs?\b.*\b(bone-?in|skin-?on)\b/, '05091', { each: 130, yieldPct: 0.75 }),
  C(/\bchicken thighs?\b|\bthighs?\b(?=.*(chicken|boneless))|\bboneless.*thighs?\b|\bthigh meat\b/, '05096', { each: 110 }),
  C(/\bchicken (breasts?|breast halves|tenders|tenderloins|cutlets?)\b|\bbreasts?\b(?=.*chicken)|\bboneless.*breast/, '05062', { each: 174, u: { breast: 174 } }),
  C(/\bwhole chicken\b|\bchickens?\b(?=.*\b(whole|fryer|roaster|cut into))|\bfryer\b|\bcornish hens?\b/, '05006', { each: 1400, yieldPct: 0.68 }),
  C(/\bchicken\b(?!.*(sausage|bouillon|seasoning|gravy|soup|nuggets|strips))/, '05011', { cup: 140, each: 174 }),

  // --- beef, pork, lamb
  C(/\bground (beef|chuck|round|sirloin)\b(?=.*(93|95|97|extra[- ]lean))|\bextra[- ]lean ground beef\b/, '23472'),
  C(/\bground (beef|chuck|round|sirloin)\b(?=.*(90|92|lean))|\blean ground beef\b/, '23562'),
  C(/\bground (beef|chuck)\b(?=.*85)/, '23567'),
  C(/\bground (beef|chuck|round|sirloin)\b|\bhamburger( meat)?\b|\bbeef mince\b|\bminced beef\b/, '23572'),
  C(/\bground (pork|meat)\b|\bminced pork\b/, '10219'),
  C(/\bground (lamb|veal)\b/, 'desc:Lamb, ground, raw'),
  C(/\b(italian|sweet italian|hot italian|mild italian) sausage\b|\bsausage\b(?=.*(italian|casing))/, '07036', { each: 113, u: { link: 113 } }),
  C(/\bchorizo\b/, '07019', { each: 60, u: { link: 60 } }),
  C(/\b(kielbasa|polish sausage|smoked sausage|andouille|bratwurst|brats?)\b/, '07916', { each: 76, u: { link: 76 } }),
  C(/\b(hot dogs?|frankfurters?|wieners?)\b/, '07022', { each: 50 }),
  C(/\bpepperoni\b/, '07057', { each: 2, u: { slice: 2 }, cup: 112 }),
  C(/\bturkey bacon\b/, 'desc:Turkey bacon, unprepared', { each: 15, u: { slice: 15 } }),
  C(/\b(bacon|pancetta|lardons?)\b/, '10123', { each: 25, u: { slice: 25, strip: 25 } }),
  C(/\bprosciutto\b|\bserrano ham\b/, '10182', { u: { slice: 15 }, each: 15 }),
  C(/\bham\b(?!burger)/, '10182', { u: { slice: 28 }, cup: 140 }),
  C(/\bsausage\b/, '07036', { each: 60, u: { link: 60 } }),
  C(/\bpork tenderloins?\b/, '10060', { each: 454 }),
  C(/\bpork (loin|chops?)\b|\bloin chops?\b/, '10094', { each: 170, u: { chop: 170 } }),
  C(/\bpork (shoulder|butt|roast)\b|\bboston butt\b|\bpork belly\b|\bspare ?ribs?\b|\bbaby back ribs?\b|\bpork ribs?\b/, '10070', { yieldPct: 0.85 }),
  C(/\bpork\b/, '10094', { each: 170 }),
  C(/\b(lamb|mutton)\b/, '17011', { yieldPct: 0.85, each: 120 }),
  C(/\b(rib[- ]?eye|ribeye|prime rib|strip steaks?|new york strip|porterhouse|t-bone)\b/, 'desc:Beef, rib eye, small end (ribs 10-12), separable lean and fat, trimmed to 0" fat, choice, raw', { each: 340 }),
  C(/\b(chuck|pot roast|stew meat|stewing beef|beef stew|short ribs?|brisket|oxtail|beef shank)\b/, 'desc:Beef, chuck, arm pot roast, separable lean and fat, trimmed to 1/8" fat, all grades, raw', { yieldPct: 0.9 }),
  C(/\b(flank|skirt|sirloin|tenderloin|filet mignon|round steak|london broil|tri-?tip|hanger|flat iron|beef steak|steaks?|roast beef|beef)\b/, '13065', { each: 225, u: { steak: 225 } }),
  C(/\bveal\b/, 'desc:Veal, leg (top round), separable lean only, raw'),

  // --- fish & seafood
  C(/\bsmoked salmon\b|\blox\b/, 'desc:Fish, salmon, chinook, smoked', { u: { slice: 15 } }),
  C(/\bsalmon\b/, '15236', { each: 170, u: { fillet: 170 } }),
  C(/\b(tuna)\b(?=.*(can|drained|oil|water|chunk|solid|albacore))/, '15121', { pkg: 120 }),
  C(/\b(tuna|ahi)\b/, '15127', { each: 170, u: { steak: 170 } }),
  C(/\b(shrimp|prawns?|scampi)\b/, '15270', { each: 15 }),
  C(/\bscallops?\b/, '15172', { each: 30 }),
  C(/\b(crab|crabmeat|lobster|langostino)\b/, '15141', { cup: 135, pkg: 170 }),
  C(/\b(mussels?|clams?|oysters?)\b(?!.*(sauce|mushroom|cracker))/, 'desc:Mollusks, mussel, blue, raw', { each: 10, yieldPct: 0.4 }),
  C(/\b(cod|haddock|pollock|halibut|sole|flounder|snapper|sea bass|bass|grouper|mahi[- ]mahi|white fish|whitefish|fish fillets?|hake|branzino|trout|catfish|swordfish|perch)\b/, '15015', { each: 170, u: { fillet: 170 } }),
  C(/\btilapia\b/, '15261', { each: 116, u: { fillet: 116 } }),
  C(/\b(anchov(y|ies)|sardines?)\b/, 'desc:Fish, anchovy, european, canned in oil, drained solids', { each: 4 }),

  // --- legumes, soy, nuts, seeds
  C(/\bblack beans?\b/, '16316', { cup: 240, pkg: 432 }),
  C(/\b(red )?kidney beans?\b/, '16034', { cup: 256, pkg: 432 }),
  C(/\b(chickpeas?|garbanzo)\b/, '16058', { cup: 240, pkg: 432 }),
  C(/\b(cannellini|white beans?|great northern|navy beans?|butter beans?|lima beans?|white kidney)\b/, '16051', { cup: 262, pkg: 432 }),
  C(/\bpinto beans?\b|\bbeans\b(?=.*(chili|ranch))/, '16044', { cup: 240, pkg: 432 }),
  C(/\brefried beans?\b/, '16103', { cup: 238, pkg: 454 }),
  C(/\b(lentils?|split peas?|dal|dhal)\b/, '16069', { cup: 192 }),
  C(/\bedamame\b/, '11212', { cup: 155 }),
  C(/\bhummus\b/, '16158', { cup: 246 }),
  C(/\bextra[- ]firm tofu\b|\btofu\b(?=.*extra)/, '16159', { pkg: 397, each: 397, u: { block: 397 } }),
  C(/\btofu\b/, '16126', { pkg: 397, each: 397, u: { block: 397 } }),
  C(/\btempeh\b/, '16114', { pkg: 227 }),
  C(/\bbeans?\b(?!.*(green|string|snap|wax|sprout|vanilla|coffee|jelly|paste|sauce))/, '16044', { cup: 240, pkg: 432 }),
  C(/\bpeanuts?\b/, '16087', { cup: 146 }),
  C(/\balmonds?\b(?=.*(sliced|slivered|flaked))/, '12061', { cup: 92 }),
  C(/\balmond (flour|meal)\b/, '12062', { cup: 112 }),
  C(/\balmonds?\b/, '12061', { cup: 143, each: 1.2 }),
  C(/\bwalnuts?\b/, 'desc:Nuts, walnuts, english', { cup: 117 }),
  C(/\bpecans?\b/, '12142', { cup: 109 }),
  C(/\bcashews?\b/, '12087', { cup: 137 }),
  C(/\bpine ?nuts?\b|\bpignoli\b/, 'desc:Nuts, pine nuts, dried', { cup: 135 }),
  C(/\bpistachios?\b/, 'desc:Nuts, pistachio nuts, raw', { cup: 123 }),
  C(/\b(hazelnuts?|filberts?|macadamia|nuts|mixed nuts)\b/, '12142', { cup: 120 }),
  C(/\btahini\b|\bsesame paste\b/, 'desc:Seeds, sesame butter, tahini, from roasted and toasted kernels (most common type)', { cup: 240 }),
  C(/\bsesame seeds?\b/, '12023', { cup: 144 }),
  C(/\bchia\b/, '12006', { cup: 160 }),
  C(/\b(flax ?seeds?|flaxseed meal|ground flax)\b/, '12220', { cup: 168 }),
  C(/\b(sunflower|pumpkin) seeds?\b|\bpepitas\b/, '12036', { cup: 140 }),
  C(/\bcoconut\b(?=.*(unsweetened|desiccated))/, 'desc:Nuts, coconut meat, dried (desiccated), not sweetened', { cup: 80 }),
  C(/\b(shredded |flaked |sweetened )?coconut\b(?!.*(water|aminos|sugar|vinegar|extract))/, '12179', { cup: 93 }),

  // --- chocolate & baking
  C(/\bchocolate chips?\b|\bchocolate chunks?\b|\bmini chips\b/, '19080', { cup: 170, each: 0.3 }),
  C(/\b(chocolate chips?|semisweet chocolate|bittersweet chocolate|dark chocolate|chocolate chunks?|baking chocolate|unsweetened chocolate|white chocolate|milk chocolate|chocolate)\b(?!.*(syrup|milk|sauce|cookie|cake|frosting|pudding|liqueur))/, '19080', { cup: 170, u: { square: 28 } }),
  C(/\bcocoa\b/, '19165', { cup: 86 }),
  C(/\bbaking powder\b/, '18369', { cup: 220 }),
  C(/\bbaking soda\b|\bbicarbonate\b/, '18372', { cup: 220 }),
  C(/\byeast\b/, '18375', { u: { packet: 7, envelope: 7 }, pkg: 7 }),
  C(/\bvanilla\b(?!.*(ice|pudding|wafer|yogurt|bean paste))/, '02050', { each: 4, cup: 208 }),
  C(/\bgelatin\b/, '19177', { u: { envelope: 7, packet: 7 }, pkg: 7 }),

  // --- vegetables
  C(/\b(green onions?|scallions?|spring onions?)\b/, '11291', { each: 15, cup: 100, u: { bunch: 100, stalk: 15 } }),
  C(/\bonion powder\b/, 'desc:Spices, onion powder', { cup: 110 }),
  C(/\bonion soup mix\b/, 'desc:Soup, onion, dry, mix', { pkg: 28, u: { envelope: 28, packet: 28 } }),
  C(/\b(fried onions|french[- ]fried onions)\b/, 'desc:Onions, dehydrated flakes', { cup: 60 }),
  C(/\bshallots?\b/, '11677', { each: 30, cup: 160 }),
  C(/\bleeks?\b/, '11246', { each: 89, cup: 89 }),
  C(/\bonions?\b(?!.*(powder|salt|soup|rings))/, '11282', { each: { default: 110, small: 70, medium: 110, large: 150, 'extra-large': 200 }, cup: 160 }),
  C(/\bgarlic powder\b|\bgranulated garlic\b/, 'desc:Spices, garlic powder', { cup: 155 }),
  C(/\bgarlic salt\b/, '02047', { zero: true }),
  C(/\bgarlic\b/, '11215', { each: 3, cup: 136, u: { clove: 3, head: 45, bulb: 45 } }),
  C(/\bginger\b(?!.*(ale|bread|snaps?|ground|powder|beer))/, '11216', { each: 6, cup: 96, u: { piece: 6, inch: 6, knob: 15 } }),
  C(/\bcarrots?\b/, '11124', { each: { default: 61, small: 50, medium: 61, large: 72 }, cup: 128 }),
  C(/\bcelery\b(?!.*(seed|salt))/, '11143', { each: 40, cup: 101, u: { stalk: 40, rib: 40, head: 450, bunch: 450 } }),
  C(/\b(cherry|grape) tomato(es)?\b/, '11529', { each: 17, cup: 149, u: { pint: 300 } }),
  C(/\b(sun[- ]dried tomato(es)?)\b/, 'desc:Tomatoes, sun-dried, packed in oil, drained', { cup: 110, each: 4 }),
  C(/\btomato paste\b/, '11546', { cup: 262, pkg: 170 }),
  C(/\b(tomato puree|tomato purée|passata)\b/, '11547', { cup: 250, pkg: 822 }),
  C(/\b(marinara|pasta sauce|spaghetti sauce|tomato[- ]basil sauce|arrabbiata)\b/, 'desc:Sauce, pasta, spaghetti/marinara, ready-to-serve', { cup: 250, pkg: 680 }),
  C(/\b(pizza sauce|tomato sauce)\b/, '11549', { cup: 245, pkg: 227 }),
  C(/\b(canned |diced |crushed |stewed |whole peeled |fire[- ]roasted |san marzano )tomato(es)?\b|\btomato(es)?\b(?=.*\b(can|canned|undrained|with juice|in juice)\b)|\brotel\b|\bro\*tel\b/, '11531', { cup: 240, pkg: 411 }),
  C(/\btomato(es)?\b(?!.*(juice|ketchup|soup|sauce|paste|salsa))/, '11529', { each: { default: 123, small: 91, medium: 123, large: 182, roma: 62 }, cup: 180 }),
  C(/\bsweet potato(es)?\b|\byams?\b/, '11507', { each: { default: 130, small: 100, medium: 130, large: 180 }, cup: 133 }),
  C(/\b(russet|idaho|baking) potato(es)?\b/, '11353', { each: { default: 213, small: 170, medium: 213, large: 369 }, cup: 150 }),
  C(/\b(red|yukon gold|gold|new|baby|fingerling|white|creamer) potato(es)?\b/, '11355', { each: { default: 170, small: 92, medium: 170, large: 299 }, cup: 150 }),
  C(/\b(frozen hash browns?|hash browns?|tater tots?|french fries)\b/, 'desc:Potatoes, frozen, whole, cooked, boiled, drained, without salt', { cup: 160, pkg: 907 }),
  C(/\bpotato(es)?\b(?!.*(chip|starch|flake|bread|roll))/, '11352', { each: { default: 213, small: 170, medium: 213, large: 369 }, cup: 150 }),
  C(/\bjalape[nñ]os?\b|\bserrano (peppers?|chiles?)\b|\bthai chil(i|e)s?\b|\bfresno\b|\bhabanero\b|\bbird'?s eye chil/, '11979', { each: 14, cup: 90 }),
  C(/\bchipotle\b/, '11979', { each: 10 }),
  C(/\b(poblano|anaheim|hatch|green chil(e|i)|green chiles?|chiles?|chil(i|e) peppers?)\b(?!.*(powder|flakes|sauce|paste|oil))/, '11333', { each: 80, cup: 149, pkg: 113 }),
  C(/\b(red|yellow|orange|green|bell|sweet) peppers?\b|\bcapsicums?\b|\bpimientos?\b|\broasted red peppers?\b/, '11821', { each: { default: 119, small: 74, medium: 119, large: 164 }, cup: 149, pkg: 340 }),
  C(/\bmushrooms?\b|\bcremini\b|\bportobello\b|\bshiitake\b|\boyster mushrooms\b|\bbaby bella\b/, '11260', { each: 18, cup: 70, pkg: 227 }),
  C(/\b(zucchini|zucchinis|courgettes?|summer squash|yellow squash)\b/, '11477', { each: { default: 196, small: 118, medium: 196, large: 323 }, cup: 124 }),
  C(/\bspinach\b/, '11457', { cup: 30, u: { bunch: 340, handful: 30 }, pkg: 283 }),
  C(/\bbroccolini\b|\bbroccoli rabe\b|\brapini\b|\bbroccoli\b/, '11090', { cup: 91, u: { head: 608, bunch: 608, crown: 300 }, each: 300, pkg: 340 }),
  C(/\bcauliflower\b/, '11135', { cup: 107, u: { head: 588 }, each: 588, pkg: 340 }),
  C(/\b(cabbage|coleslaw mix|bok choy|napa|savoy|brussels sprouts?)\b/, '11109', { cup: 89, u: { head: 908 }, each: 908, pkg: 397 }),
  C(/\b(kale|collard|chard|swiss chard|mustard greens|greens|arugula|rocket|watercress|mixed greens|spring mix|baby greens|microgreens)\b/, '11233', { cup: 21, u: { bunch: 200, handful: 20 }, pkg: 142 }),
  C(/\b(lettuce|romaine|iceberg|butter lettuce|bibb|boston lettuce|radicchio|endive|frisee)\b/, '11251', { cup: 47, u: { head: 626, leaf: 10 }, each: 626 }),
  C(/\bcucumbers?\b/, '11205', { each: { default: 301, small: 158, medium: 301, large: 400, english: 400, persian: 120 }, cup: 133 }),
  C(/\b(green beans?|string beans?|haricots? verts|snap beans?|wax beans?)\b/, '11052', { cup: 100, pkg: 340 }),
  C(/\b(snow peas?|sugar snap peas?|snap peas?)\b/, 'desc:Peas, edible-podded, raw', { cup: 63 }),
  C(/\bcorn\b(?=.*(cream[- ]style|creamed))/, 'desc:Corn, sweet, yellow, canned, cream style, regular pack', { cup: 256, pkg: 418 }),
  C(/\bcorn\b(?=.*(can|drained))/, '11172', { cup: 164, pkg: 290 }),
  C(/\bcorn\b(?=.*frozen)/, '11178', { cup: 136, pkg: 454 }),
  C(/\bcorn\b(?!.*(starch|meal|syrup|tortilla|chip|flake|bread|muffin|husk|oil))|\bcorn kernels\b/, '11167', { cup: 145, u: { ear: 102 }, each: 102 }),
  C(/\b(green )?peas\b|\bpetite peas\b/, '11312', { cup: 134, pkg: 284 }),
  C(/\bavocados?\b|\bguacamole\b/, '09037', { each: { default: 150, small: 100, medium: 150, large: 200 }, cup: 150 }),
  C(/\beggplants?\b|\baubergines?\b/, '11209', { each: { default: 458, small: 300, medium: 458, large: 548, japanese: 200 }, cup: 82 }),
  C(/\basparagus\b/, '11011', { each: 16, cup: 134, u: { bunch: 450, spear: 16 } }),
  C(/\b(butternut|acorn|kabocha|delicata|winter|spaghetti) squash\b|\bpumpkin\b(?!.*(seed|pie spice))/, '11485', { cup: 140, each: 1000, pkg: 425 }),
  C(/\b(beets?|beetroot|turnips?|parsnips?|rutabagas?|radish(es)?|celery root|celeriac|jicama|fennel|kohlrabi)\b/, 'desc:Beets, raw', { each: 100, cup: 136 }),
  C(/\b(artichoke hearts?|artichokes?)\b/, 'desc:Artichokes, (globe or french), raw', { each: 30, cup: 168, pkg: 400 }),
  C(/\b(olives?)\b(?!.*oil)/, 'desc:Olives, ripe, canned (small-extra large)', { each: 4, cup: 134, pkg: 170 }),
  C(/\b(capers?)\b/, 'desc:Capers, canned', { cup: 136 }),
  C(/\b(pickles?|gherkins?|cornichons?|relish|sauerkraut|kimchi)\b/, 'desc:Pickles, cucumber, dill or kosher dill', { each: 35, cup: 150 }),
  C(/\bbean sprouts\b|\bsprouts\b/, 'desc:Mung beans, mature seeds, sprouted, raw', { cup: 104 }),
  C(/\bwater chestnuts?\b|\bbamboo shoots?\b/, 'desc:Waterchestnuts, chinese, canned, solids and liquids', { cup: 140, pkg: 227 }),
  C(/\b(mixed vegetables|frozen vegetables|stir[- ]fry vegetables|vegetable medley|mirepoix)\b/, 'desc:Vegetables, mixed, frozen, unprepared', { cup: 135, pkg: 454 }),
  C(/\bsalsa\b/, '06164', { cup: 259, pkg: 454 }),
  C(/\b(cilantro|coriander leaves|fresh coriander)\b/, '11165', { cup: 16, u: { bunch: 50, sprig: 2, handful: 10 } }),
  C(/\b(parsley|mint|dill|chives|tarragon|chervil|herbs)\b(?!.*(dried|flakes))/, '11297', { cup: 60, u: { bunch: 60, sprig: 1, handful: 10 } }),
  C(/\bbasil\b(?!.*dried)/, '02044', { cup: 42, u: { bunch: 60, sprig: 2, leaf: 0.5, handful: 10 } }),
  C(/\b(thyme|rosemary|oregano|sage|marjoram|bay lea(f|ves)|lemongrass|kaffir|curry leaves)\b(?!.*(dried|ground))/, '11297', { cup: 40, u: { sprig: 1, bunch: 25, leaf: 0.2, stalk: 20 } }),

  // --- fruit
  C(/\blemon juice\b|\bjuice of\b.*\blemons?\b|\blemons?\b(?=.*\bjuiced?\b)/, '09152', { cup: 244, each: 47 }),
  C(/\blime juice\b|\bjuice of\b.*\blimes?\b|\blimes?\b(?=.*\bjuiced?\b)/, '09160', { cup: 242, each: 30 }),
  C(/\b(lemon|lime|orange) (zest|peel|rind)\b|\bzest\b/, '09156', { cup: 96, each: 6 }),
  C(/\borange juice\b/, '09206', { cup: 248, each: 86 }),
  C(/\b(apple|pineapple|cranberry|grape|pomegranate) juice\b|\bcider\b(?!.*vinegar)/, 'desc:Apple juice, canned or bottled, unsweetened, without added ascorbic acid', { cup: 248 }),
  C(/\blemons?\b/, '09150', { each: 58, cup: 212 }),
  C(/\blimes?\b/, '09159', { each: 67 }),
  C(/\b(oranges?|clementines?|tangerines?|mandarins?|blood oranges?)\b/, '09200', { each: { default: 131, small: 96, medium: 131, large: 184, clementine: 74 }, cup: 180, pkg: 312 }),
  C(/\bapples?\b(?!.*(juice|sauce|vinegar|cider|butter))/, '09003', { each: { default: 182, small: 149, medium: 182, large: 223 }, cup: 125 }),
  C(/\bapplesauce\b/, 'desc:Applesauce, canned, unsweetened, without added ascorbic acid (includes USDA commodity)', { cup: 244 }),
  C(/\bbananas?\b/, '09040', { each: { default: 118, small: 101, medium: 118, large: 136 }, cup: 150 }),
  C(/\bstrawberr(y|ies)\b/, '09316', { each: 12, cup: 152, u: { pint: 330, quart: 660 }, pkg: 454 }),
  C(/\b(blueberr(y|ies)|huckleberr)/, '09050', { cup: 148, u: { pint: 290 }, pkg: 340 }),
  C(/\b(raspberr(y|ies)|blackberr(y|ies)|mixed berries|berries)\b/, 'desc:Raspberries, raw', { cup: 123, u: { pint: 250 }, pkg: 340 }),
  C(/\braisins?\b|\bcurrants?\b|\bsultanas?\b/, '09298', { cup: 145 }),
  C(/\b(dried cranberr(y|ies)|craisins)\b/, '09079', { cup: 160 }),
  C(/\b(dates?|medjool)\b/, '09421', { each: 24, cup: 147 }),
  C(/\b(dried apricots?|prunes?|dried figs?|dried cherries|dried mango)\b/, 'desc:Apricots, dried, sulfured, uncooked', { each: 8, cup: 130 }),
  C(/\bpineapple\b/, '09266', { cup: 165, pkg: 567, each: 905 }),
  C(/\bmangos?\b|\bmangoes\b/, '09176', { each: 200, cup: 165 }),
  C(/\b(peach(es)?|nectarines?|plums?|apricots?)\b/, 'desc:Peaches, yellow, raw', { each: 150, cup: 154 }),
  C(/\b(pears?)\b/, 'desc:Pears, raw', { each: 178, cup: 140 }),
  C(/\b(cherries|cherry)\b(?!.*tomato)/, 'desc:Cherries, sweet, raw', { each: 8, cup: 154 }),
  C(/\b(grapes?)\b/, 'desc:Grapes, red or green (European type, such as Thompson seedless), raw', { each: 5, cup: 151 }),
  C(/\b(cranberr(y|ies))\b/, 'desc:Cranberries, raw', { cup: 100, pkg: 340 }),
  C(/\b(pomegranate (seeds|arils)|pomegranate)\b/, 'desc:Pomegranates, raw', { cup: 174, each: 282 }),
  C(/\b(melon|cantaloupe|honeydew|watermelon|papaya|kiwi|figs?|grapefruit|fruit)\b/, 'desc:Melons, cantaloupe, raw', { cup: 160, each: 150 }),

  // --- condiments & sauces
  C(/\b(soy sauce|tamari|shoyu|liquid aminos|coconut aminos)\b/, '16123', { cup: 255 }),
  C(/\bfish sauce\b/, '06179', { cup: 288 }),
  C(/\boyster sauce\b/, '06176', { cup: 288 }),
  C(/\bhoisin\b/, '06175', { cup: 256 }),
  C(/\bteriyaki\b/, '06112', { cup: 288 }),
  C(/\b(barbecue|barbeque|bbq) sauce\b/, '06150', { cup: 286 }),
  C(/\b(sriracha|hot sauce|hot pepper sauce|tabasco|chili garlic sauce|sambal|harissa|gochujang|chili paste|buffalo sauce|wing sauce)\b/, '06168', { cup: 230 }),
  C(/\b(sweet chili sauce|chili sauce|duck sauce|plum sauce)\b/, 'desc:Sauce, sweet and sour, ready-to-serve', { cup: 280 }),
  C(/\b(ketchup|catsup)\b/, '11935', { cup: 272 }),
  C(/\bmustard\b(?!.*(seed|powder|greens|dry|ground))/, '02046', { cup: 249 }),
  C(/\bworcestershire\b/, 'desc:Sauce, worcestershire', { cup: 275 }),
  C(/\branch\b/, '04639', { cup: 240 }),
  C(/\b(italian|vinaigrette|caesar|greek|balsamic vinaigrette) dressing\b|\bdressing\b/, '04114', { cup: 235 }),
  C(/\bpesto\b/, 'desc:Sauce, pesto, ready-to-serve, refrigerated', { cup: 256 }),
  C(/\b(vinegar)\b/, '02048', { cup: 239 }),
  C(/\b(white|dry white|red|dry red|rice|marsala|sherry|port|madeira) wine\b|\bwine\b|\bsake\b|\bmirin\b|\bvermouth\b/, '14096', { cup: 235, u: { bottle: 750 } }),
  C(/\b(beer|ale|lager|stout|porter)\b/, '14003', { cup: 237, pkg: 356, u: { bottle: 356 } }),
  C(/\b(bourbon|whiskey|whisky|rum|vodka|tequila|brandy|cognac|gin|liqueur|kahlua|amaretto|grand marnier|triple sec)\b/, 'desc:Alcoholic beverage, distilled, all (gin, rum, vodka, whiskey) 80 proof', { cup: 222, u: { shot: 42, jigger: 42 } }),
  C(/\b(jam|jelly|preserves|marmalade|fruit spread)\b/, 'desc:Jams and preserves', { cup: 320 }),
  C(/\b(miso)\b/, 'desc:Miso', { cup: 275 }),
  C(/\b(curry paste)\b/, '06168', { cup: 260, pkg: 113 }),
  C(/\b(enchilada sauce|taco sauce|mole)\b/, '11549', { cup: 245, pkg: 283 }),
  C(/\b(alfredo sauce)\b/, 'desc:Sauce, cheese, ready-to-serve', { cup: 250, pkg: 425 }),
  C(/\b(gravy)\b/, 'desc:Gravy, brown, dry', { cup: 250, pkg: 25 }),
  C(/\b(taco seasoning|fajita seasoning|ranch (dressing )?mix|italian dressing mix|seasoning mix)\b/, 'desc:Spices, chili powder', { pkg: 28, u: { envelope: 28, packet: 28 } }),
  C(/\bmarshmallows?\b/, 'desc:Candies, marshmallows', { cup: 50, each: 7 }),

  // --- spices (small masses; matched so they count as "known")
  C(/\b(black pepper|white pepper|peppercorns?|pepper)\b(?!.*(bell|red|green|yellow|orange|chil|jalap|cayenne|flakes|sauce|jack))/, 'desc:Spices, pepper, black', { cup: 110 }),
  C(/\b(cayenne|red pepper flakes|crushed red pepper|chili flakes|aleppo|chile flakes|chili powder|chile powder|ancho|paprika|smoked paprika)\b/, '02009', { cup: 128 }),
  C(/\b(cumin|coriander|turmeric|curry powder|garam masala|cinnamon|nutmeg|allspice|cloves|cardamom|ginger|fennel seeds?|mustard seeds?|caraway|anise|star anise|five[- ]spice|sumac|za'?atar|ras el hanout|old bay|cajun seasoning|creole seasoning|italian seasoning|herbes de provence|poultry seasoning|pumpkin pie spice|apple pie spice|celery seed|celery salt|saffron|seasoning|spice|dried (oregano|thyme|basil|rosemary|sage|dill|parsley|marjoram|tarragon)|oregano|thyme|rosemary|sage|bay lea(f|ves)|dill weed|onion flakes|minced onion)\b/, 'desc:Spices, cumin seed', { cup: 96 }),
];

// Default grams for volume units when SR28 + canon have nothing: by food group
const GROUP_G_PER_CUP = { '0100': 240, '0200': 100, '0400': 218, '0600': 250, '0900': 150, '1100': 130, '1200': 130, '1400': 240, '1600': 200, '1800': 60, '1900': 250, '2000': 150 };

let canonResolved = null;
function resolveCanon() {
  if (canonResolved) return canonResolved;
  const db = loadFoodDB();
  const byDesc = new Map(db.foods.map((f) => [f.desc.toLowerCase(), f]));
  canonResolved = CANON.map((c) => {
    let food = null;
    if (c.ndb && c.ndb.startsWith('desc:')) food = byDesc.get(c.ndb.slice(5).toLowerCase()) || null;
    else if (c.ndb) food = db.byNdb.get(c.ndb) || null;
    if (c.ndb && !food) {
      // tolerate wording differences: fuzzy within the description
      const q = c.ndb.startsWith('desc:') ? c.ndb.slice(5) : c.ndb;
      food = fuzzyFood(q) || null;
      if (!food) console.warn(`[nutrition] canon target not found: ${c.ndb}`);
    }
    return { ...c, food };
  });
  return canonResolved;
}

export function canonFor(text) {
  const t = text.toLowerCase();
  for (const c of resolveCanon()) if (c.re.test(t)) return c;
  return null;
}

const fuzzyCache = new Map();
export function fuzzyFood(query) {
  const key = query.toLowerCase();
  if (fuzzyCache.has(key)) return fuzzyCache.get(key);
  const db = loadFoodDB();
  const q = [...new Set(tokenize(query))];
  if (!q.length) { fuzzyCache.set(key, null); return null; }
  const idf = (t) => Math.log((db.N + 1) / ((db.df.get(t) || 0) + 1));
  const qw = q.reduce((s, t) => s + idf(t), 0);
  const scores = new Map();
  for (const t of q) for (const f of db.index.get(t) || []) scores.set(f, (scores.get(f) || 0) + idf(t));
  let best = null, bestScore = 0;
  for (const [f, s] of scores) {
    const cover = s / qw;
    const extra = f.tokens.filter((t) => !q.includes(t)).length;
    let sc = cover - 0.04 * extra;
    if (f.tokens[0] && q.includes(f.tokens[0])) sc += 0.15; // main noun matches
    if (/\braw\b/.test(f.desc) && ['0500', '0700', '0900', '1000', '1100', '1300', '1500', '1700'].includes(f.grp)) sc += 0.06;
    if (/(cooked|boiled|fried|roasted|baked|broiled|braised|stewed|microwaved)/.test(f.desc) && !/cooked|roasted|fried|baked/.test(key)) sc -= 0.05;
    if (cover >= 0.6 && sc > bestScore) { best = f; bestScore = sc; }
  }
  fuzzyCache.set(key, best);
  return best;
}

function weightFromSR(food, re) {
  if (!food) return null;
  for (const [g, d] of food.w) if (re.test(d)) {
    const m = /^([\d.]+)/.exec(d.trim());
    const n = m ? parseFloat(m[1]) : 1;
    return g / (n || 1);
  }
  return null;
}

function gramsPerCup(food, canon) {
  if (canon && canon.cup) return canon.cup;
  let g = weightFromSR(food, /\bcup\b/);
  if (g) return g;
  g = weightFromSR(food, /\btbsp\b|\btablespoon\b/);
  if (g) return g * 16;
  g = weightFromSR(food, /\btsp\b|\bteaspoon\b/);
  if (g) return g * 48;
  if (food && GROUP_G_PER_CUP[food.grp]) return GROUP_G_PER_CUP[food.grp];
  return 200;
}

function eachGrams(food, canon, p) {
  if (canon && canon.each != null) {
    if (typeof canon.each === 'number') return canon.each;
    const name = p.name.toLowerCase();
    for (const k of Object.keys(canon.each)) if (k !== 'default' && name.includes(k)) return canon.each[k];
    return canon.each[p.sizeWord] || canon.each.default;
  }
  const sw = p.sizeWord || 'medium';
  const single = (re) => (food ? food.w.find(([g, d]) => re.test(d) && !/\b(cup|tbsp|tsp|tablespoon|teaspoon|oz|ounce|lb|package|container|can|serving|slices?|pieces|cubic|chopped|diced|sliced)\b/.test(d)) : null);
  const hit = single(new RegExp(`^1\\s+${sw}\\b`)) || single(/^1\s+(medium|large|small)\b/) || single(/^1\s+(fruit|whole|unit|each|item)\b/);
  return hit ? hit[0] : null;
}

const UNIT_DEFAULT_G = { clove: 3, slice: 28, stick: 113, sprig: 1, leaf: 0.5, bunch: 60, head: 500, stalk: 40, rib: 40, piece: 30, fillet: 170, link: 75, strip: 25, cube: 5, scoop: 30, wedge: 20, handful: 30, ear: 100, sheet: 30, loaf: 454, breast: 174, thigh: 110, drumstick: 75, wing: 45, steak: 225, chop: 170, tortilla: 45, square: 28, knob: 15, inch: 6, round: 20, bulb: 45, pod: 5, splash: 15, sprinkle: 1, shot: 42, jigger: 42, serving: 100, portion: 100, rack: 700, block: 397, pat: 5 };
const PKG_DEFAULT_G = { can: 425, package: 340, jar: 450, bottle: 350, container: 450, envelope: 28, bag: 340, box: 454, carton: 946, packet: 28, tub: 450, tube: 300, pouch: 200, block: 397 };

/**
 * Converts a parsed ingredient to grams. Returns { g, how } or { g: null } when unknown.
 */
export function toGrams(p, food, canon) {
  if (p.qty == null) return { g: null, how: 'no-qty' };
  const qty = p.qtyMax != null ? (p.qty + p.qtyMax) / 2 : p.qty;
  const u = p.unit;
  if (u && UNITS[u]) {
    const def = UNITS[u];
    if (def.kind === 'wt') return { g: qty * def.g, how: 'weight' };
    const ml = qty * def.ml;
    return { g: ml * gramsPerCup(food, canon) / 236.588, how: 'volume' };
  }
  // packages with stated size
  if (p.size && p.size.qty) {
    const s = p.size;
    if (s.unit && UNITS[s.unit]) {
      const def = UNITS[s.unit];
      const each = def.kind === 'wt' ? s.qty * def.g : s.qty * def.ml * gramsPerCup(food, canon) / 236.588;
      return { g: qty * each, how: 'package-size' };
    }
  }
  if (u && PACKAGE_UNITS.has(u)) {
    const g = (canon && (canon.u?.[u] ?? canon.pkg)) || PKG_DEFAULT_G[u] || 340;
    return { g: qty * g, how: 'package-default' };
  }
  if (u) {
    const g = canon?.u?.[u] ?? (u === 'piece' || u === 'fillet' || u === 'breast' ? eachGrams(food, canon, p) : null) ?? UNIT_DEFAULT_G[u];
    if (g != null) return { g: qty * g, how: `unit:${u}` };
  }
  // count of whole items
  const e = eachGrams(food, canon, p);
  if (e) return { g: qty * e, how: 'each' };
  return { g: null, how: 'unknown-count' };
}

const FRYING = /\b(for (deep[- ]?)?frying|deep[- ]?fry(ing)?|for (pan[- ])?frying|frying oil|oil for (deep|frying)|to fry|for the fryer|for shallow frying)\b/i;
const FRY_ABSORB = 0.06;
const NEGLIGIBLE = /\b(bay lea(f|ves)|sprigs?|cinnamon sticks?|vanilla beans?|vanilla pods?|whole cloves?|star anise|cardamom pods?|peppercorns?|wedges?|twists?|kaffir|lime leaves|curry lea(f|ves)|lemongrass|allspice berries|juniper|saffron|chiles? de arbol|dried chil(e|i)s?|garnish)\b/i;

/**
 * Estimates whole-recipe nutrition from ingredient lines.
 * @returns {{kcal,p,c,f,fib,sug,na,sat, matchedG, unknownG, lines:[...] , coverage:number}}
 */
export function estimateRecipe(lines) {
  const tot = { kcal: 0, p: 0, c: 0, f: 0, fib: 0, sug: 0, na: 0, sat: 0 };
  let matchedG = 0, unknownG = 0, unknownLines = 0, consideredLines = 0;
  const detail = [];
  for (const raw of lines) {
    const p = parseIngredient(raw);
    if (!p.name) continue;
    const text = `${p.name} ${p.note}`.trim();
    const canon = canonFor(p.name) || canonFor(text);
    if (canon && canon.nonfood) continue;
    let food = canon ? canon.food : null; // eslint-disable-line prefer-const
    if (!canon) food = fuzzyFood(p.name);
    if (canon && canon.zero) { detail.push({ raw, zero: true }); continue; }
    // "Juice of 1 lemon", "Zest of 2 limes"
    const jm = /^(?:the\s+)?(juice|zest|finely grated zest|grated zest|zest and juice)\s+(?:of\s+)?(\d+|½|one|two|half|a|an)\s+(lemons?|limes?|oranges?)/i.exec(raw.trim());
    if (jm && p.qty == null) {
      const n = /^\d/.test(jm[2]) ? +jm[2] : jm[2] === '½' || jm[2] === 'half' ? 0.5 : jm[2] === 'two' ? 2 : 1;
      const isJuice = /juice/i.test(jm[1]);
      const fruit = jm[3].toLowerCase().startsWith('lim') ? 'lime' : jm[3].toLowerCase().startsWith('or') ? 'orange' : 'lemon';
      const c2 = canonFor(isJuice ? `${fruit} juice` : `${fruit} zest`);
      const g = n * (isJuice ? (fruit === 'orange' ? 86 : fruit === 'lime' ? 30 : 47) : 2);
      if (c2?.food) { const k = g / 100; tot.kcal += c2.food.kcal * k; tot.p += c2.food.p * k; tot.c += c2.food.c * k; tot.f += c2.food.f * k; matchedG += g; }
      continue;
    }
    // lines without a quantity ("Kosher salt", "Olive oil, for drizzling") are not counted, as in standard nutrition calculators
    if (p.qty == null) { detail.push({ raw, noQty: true }); continue; }
    consideredLines++;
    const { g, how } = toGrams(p, food, canon);
    if (!food) {
      unknownLines++;
      if (g) unknownG += g;
      detail.push({ raw, g, how, food: null });
      continue;
    }
    if (g == null) {
      // tiny aromatics (bay leaf, cinnamon stick, sprigs, wedges) are negligible
      if (food.grp === '0200' || NEGLIGIBLE.test(text) || food.kcal < 60) { detail.push({ raw, negligible: true, food: food.desc }); continue; }
      unknownLines++; detail.push({ raw, g: null, how, food: food.desc }); continue;
    }
    let eg = g * (canon?.yieldPct && (p.unit === 'lb' || p.unit === 'oz' || p.unit === 'kg' || p.unit === 'g' || p.size) ? canon.yieldPct : 1);
    // Deep-frying oil: only the absorbed part is eaten (USDA/ESHA-style ~6% of the oil used).
    const isFat = food.grp === '0400' && food.f > 90;
    // ("About 4 cups vegetable oil" with no other note is frying oil too: nobody eats 3+ cups of oil)
    if (isFat && (FRYING.test(text) || (eg > 400 && /\bas needed\b|\bfor (the )?(pan|pot|skillet)\b/.test(text)) || eg > 600)) {
      eg = Math.min(eg, Math.max(eg * FRY_ABSORB, 0));
    }
    // "1 (4 pound) chicken, cut into pieces": bone-in whole bird, edible meat+skin
    if (canon && canon.ndb === '05011' && p.size && eg > 1000) {
      const whole = canonFor('whole chicken');
      if (whole?.food) { food = whole.food; eg *= whole.yieldPct || 0.68; }
    }
    // whole fish bought by weight: ~45% edible
    if (food.grp === '1500' && /\bwhole\b/.test(p.name.toLowerCase()) && eg > 300) eg *= 0.45;
    const k = eg / 100;
    tot.kcal += food.kcal * k; tot.p += food.p * k; tot.c += food.c * k; tot.f += food.f * k;
    tot.fib += food.fib * k; tot.sug += food.sug * k; tot.na += food.na * k; tot.sat += food.sat * k;
    matchedG += eg;
    detail.push({ raw, g: Math.round(eg), how, food: food.desc, kcal: Math.round(food.kcal * k), canon: !!canon });
  }
  const coverage = matchedG + unknownG > 0 ? matchedG / (matchedG + unknownG) : 0;
  const lineCoverage = consideredLines ? 1 - unknownLines / consideredLines : 0;
  return { ...tot, matchedG, unknownG, coverage, lineCoverage, unknownLines, consideredLines, lines: detail };
}
