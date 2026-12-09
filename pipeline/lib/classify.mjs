// Rule-based tagging of recipes: meal type, cuisine, main protein, diet flags, allergens.
// Uses the title plus the parsed ingredient lines (and their USDA matches from the estimator).

import { MEAT_RX, FISH_RX, dietAndAllergens } from '../../app/src/main/assets/www/js/core/ingredients.js';
export { dietAndAllergens };

const rx = (words) => new RegExp(`\\b(${words.join('|')})\\b`, 'i');

// ---------- things that are not meals --------------------------------------------------
const NOT_MEAL_TITLE = rx([
  'cakes?', 'cupcakes?', 'cookies?', 'brownies?', 'blondies?', 'fudge', 'cand(y|ies)', 'frosting', 'icing', 'ganache', 'pie crust', 'pastry cream',
  'cheesecakes?', 'tarts?', 'tartlets?', 'cobblers?', 'crisps?', 'crumble', 'puddings?', 'custards?', 'mousse', 'souffl[eé]', 'trifle', 'tiramisu', 'panna cotta',
  'ice cream', 'gelato', 'sorbet', 'sherbet', 'popsicles?', 'ice pops?', 'truffles?', 'bon ?bons?', 'macarons?', 'macaroons?', 'meringues?', 'marshmallows?',
  'doughnuts?', 'donuts?', 'churros?', 'beignets?', 'eclairs?', 'cannoli', 'baklava', 'biscotti', 'shortbread', 'scones?', 'muffins?', 'cinnamon rolls?', 'sticky buns?',
  'sweet rolls?', 'danish', 'strudel', 'pies?', 'galettes?', 'bread pudding', 'banana bread', 'zucchini bread', 'pumpkin bread', 'quick bread', 'loaf cake', 'bundt',
  'cocktails?', 'martinis?', 'margaritas?', 'mojitos?', 'sangria', 'punch', 'lemonade', 'limeade', 'eggnog', 'nog', 'toddy', 'spritz', 'negroni', 'old fashioned', 'manhattan', 'daiquiri',
  'smoothie', 'milkshake', 'shake', 'latte', 'coffee', 'cappuccino', 'mocha', 'tea', 'cocoa', 'hot chocolate', 'cider', 'juice', 'liqueur', 'syrup', 'shrub', 'sodas?', 'spritzer', 'mule', 'sour', 'julep', 'bellini', 'mimosa', 'paloma', 'bloody mary',
  'sauces?', 'dressings?', 'vinaigrette', 'marinade', 'rubs?', 'seasoning', 'spice mix', 'spice blend', 'aioli', 'mayonnaise', 'ketchup', 'mustard', 'relish', 'chutney', 'salsa', 'pesto',
  'dips?', 'spreads?', 'jams?', 'jelly', 'jellies', 'preserves', 'marmalade', 'compote', 'curd', 'butter', 'glaze', 'gravy', 'stock', 'broth', 'pickles?', 'pickled', 'brine',
  'breads?', 'rolls', 'buns', 'biscuits', 'bagels', 'baguette', 'focaccia', 'ciabatta', 'brioche', 'challah', 'naan', 'pita', 'tortillas', 'crackers', 'croutons', 'dough', 'starter',
  'granola bars?', 'energy bars?', 'dog treats?', 'dog food', 'cat treats?', 'play ?dough', 'baby food', 'puree for baby', 'bird', 'slime', 'ornaments?', 'bath', 'soap', 'candle',
  'popcorn', 'chex mix', 'party mix', 'snack mix', 'trail mix', 'brittle', 'toffee', 'caramels?', 'pralines?', 'bark', 'clusters', 'candied', 'sugared',
  // powders, mixes and kits are ingredients, not meals ("Homemade Protein Powder", "Pancake Mix")
  'powders?', 'mix', 'mixes', 'blend', 'kit', 'starter', 'base', 'concentrate', 'extract', 'infused', 'cones?', 'gulab jamun', 'jamun',
  // party food and snacks: the plan's snacks are simple foods, not recipes
  'appetizers?', 'hors d.oeuvres?', 'canap[eé]s?', 'crostini', 'bruschetta', 'deviled eggs?', 'pinwheels?', 'poppers?', 'cheese balls?', 'energy balls?',
  'protein balls?', 'power balls?', 'energy bites?', 'protein bites?', 'bites', 'bars?', 'jerky', 'chips', 'crisps', 'party', 'game day', 'tailgate',
]);
// words that rescue a title from the exclusion list ("Pot pie" is a meal, "Shepherd's pie" too)
const MEAL_RESCUE = rx(['french toast', 'waffles?', 'oatmeal', 'overnight oats', 'breakfast casserole', 'pot pie', "shepherd'?s pie", 'cottage pie', 'tamale pie', 'chicken pie', 'meat pie', 'pork pie', 'fish pie', 'savory', 'quiche', 'crab cakes?', 'fish cakes?', 'salmon cakes?', 'potato cakes?', 'rice cakes?', 'pancakes?', 'griddle cakes?', 'muffin tin', 'egg muffins?', 'breakfast muffins?', 'meatball', 'sandwich', 'burger', 'sliders?', 'bowl', 'tacos?', 'chicken', 'beef', 'pork', 'shrimp', 'salmon', 'tofu', 'lentil', 'bean', 'chili', 'curry', 'stew', 'soup', 'pasta', 'noodles?', 'rice', 'stir[- ]fry', 'skillet', 'casserole', 'bake', 'tart', 'pizza', 'flatbread', 'galette', 'turkey', 'lamb', 'steak', 'fish', 'cod', 'tuna', 'sausage', 'eggs?', 'frittata', 'omelets?', 'hash']);
const DESSERT_HARD = rx(['desserts?', 'cakes?', 'cupcakes?', 'cookies?', 'brownies?', 'fudge', 'frosting', 'icing', 'cheesecake', 'ice cream', 'sorbet', 'pudding', 'truffles?', 'cocktail', 'martini', 'margarita', 'smoothie', 'milkshake', 'latte', 'liqueur', 'lemonade', 'punch', 'sangria', 'mojito']);

const BAKED_END = /\b(pies?|crusts?|muffins?|scones?|breads?|loaf|loaves|cakes?|cookies?|bars?|biscotti|brownies?|blondies?|cobblers?|crumbles?|crisps?|tarts?|tartlets?|turnovers?|danish|strudel|whoopie pies?|cinnamon rolls?|sweet rolls?|buns?)$/;
const BAKED_END_RESCUE = /\b(pot pies?|shepherd'?s pie|cottage pie|meat pies?|pork pies?|fish pies?|chicken pies?|tamale pie|taco pie|pizza pie|egg muffins?|omelet muffins?|quiche muffins?|crab cakes?|fish cakes?|salmon cakes?|tuna cakes?|potato cakes?|rice cakes?|pancakes?|griddle cakes?|hot ?cakes?|johnny ?cakes?|bao buns?|bao)$/;
const APPETIZER = /\b(fondue|stuffed mushrooms?|mushroom caps|jalape[nñ]o poppers?|poppers?|potato skins|egg rolls?|spring rolls?|summer rolls?|wontons?|rangoons?|pinwheels?|roll-?ups?|deviled eggs?|crostini|bruschetta|canap[eé]s?|appetizers?|party meatballs|cocktail meatballs|cheese balls?|dip|spread|taquitos)$/;
const SIDE_END = /\b(beans|potatoes|potato|greens|carrots|corn|slaw|coleslaw|stuffing|dressing|cornbread|pilaf|gratin|succotash|fries|mushrooms|asparagus|broccoli|brussels sprouts|sprouts|cauliflower|zucchini|squash|spinach|cabbage|kale|vegetables|veggies|rice)$/;
const PROTEIN_WORD = /\b(chicken|beef|pork|ham|steak|turkey|sausages?|salmon|shrimp|prawns?|fish|cod|tuna|tofu|lamb|meatballs?|chorizo|kielbasa|brisket|ribs|eggs?|tempeh|lentils?|chickpeas?|black beans?|pinto beans?|crab|scallops?|duck|bison|venison|spam|hot dogs?|franks?|bratwurst|andouille|teriyaki|burrito|bowl|curry|jambalaya|paella|risotto|biryani|fried rice|stew|chili)\b/;
const SNACK_SHAPE = rx(['cones?', 'bites', 'bars?', 'balls?', 'chewy', 'chews', 'cookies?', 'clusters', 'bark', 'fries', 'rings?', 'twists?', 'sticks', 'poppers?', 'bombs?', 'squares', 'drops', 'treats?', 'cups']);
const MAIN_RESCUE = rx(['chicken', 'beef', 'pork', 'steak', 'shrimp', 'salmon', 'tuna', 'fish', 'turkey', 'lamb', 'sausage', 'tofu', 'meatballs?', 'egg cups', 'egg bites', 'soup', 'stew', 'curry', 'bowl']);
// Breakfast is decided by what the dish is, not by a word that happens to be in its name:
// "Lamb Chops with Everything-Bagel Yogurt" is a dinner even though it says "bagel".
const SWEET_BREAKFAST = rx(['pancakes?', 'waffles?', 'french toast', 'oatmeal', 'overnight oats', 'baked oats', 'oats', 'porridge', 'granola', 'parfaits?', 'chia pudding', 'crepes?', 'cr[eê]pes?', 'dutch baby', 'muesli', 'smoothie bowls?', 'acai', 'a[cç]a[ií] bowls?', 'yogurt bowls?', 'cream of wheat']);
const SAVORY_BREAKFAST = rx(['breakfast', 'brunch', 'omelets?', 'omelettes?', 'frittatas?', 'scrambled eggs', 'egg scramble', 'tofu scramble', 'scramble', 'eggs benedict', 'benedict', 'shakshuka', 'shakshouka', 'huevos rancheros', 'huevos', 'chilaquiles', 'strata', 'quiche', 'egg muffins?', 'egg cups?', 'egg bites', 'migas', 'congee', 'avocado toast', 'egg sandwich', 'biscuits and gravy', 'sausage gravy', 'baked eggs', 'eggs in (a )?(basket|hole|purgatory|nest|a nest)', 'poached eggs?', 'fried eggs?', 'sunny[- ]side', 'fry[- ]up', 'full english', 'kedgeree', 'lox', 'egg (and|&) cheese', 'eggs? (on|and) toast', 'toad in (the|a) hole', 'breakfast hash', 'hash (and|with) eggs']);
// dinner dishes that never count as breakfast unless the title says breakfast or brunch
const NOT_BREAKFAST = rx(['lamb', 'steaks?', 'chops?', 'ribs?', 'shanks?', 'roast', 'roasted', 'rag[uù]', 'curry', 'stew', 'chili', 'meatloaf', 'brisket', 'tenderloin', 'lasagna', 'pasta', 'spaghetti', 'linguine', 'noodles', 'pizza', 'burgers?', 'sliders?', 'wings?', 'tacos?', 'enchiladas?', 'fajitas?', 'salad', 'soup', 'shrimp', 'prawns?', 'scallops?', 'lobster', 'crab', 'clams?', 'mussels?', 'duck', 'veal', 'osso buco', 'confit', 'risotto', 'paella', 'biryani', 'kebabs?', 'skewers?', 'gnocchi', 'ravioli', 'meatballs?', 'casserole', 'pot pie', 'grits']);
// savory brunch dishes that also make a normal lunch or dinner
const ANYTIME_EGGS = rx(['frittatas?', 'quiche', 'shakshuka', 'shakshouka', 'strata', 'huevos rancheros', 'chilaquiles', 'tortilla espa[nñ]ola', 'spanish tortilla']);
const SIDE_TITLE = rx(['side', 'slaw', 'coleslaw', 'mashed', 'roasted (vegetables|veggies|potatoes|carrots|broccoli|cauliflower|brussels sprouts|asparagus|green beans|squash|beets|sweet potatoes)', 'steamed', 'sauteed', 'sautéed', 'glazed carrots', 'rice pilaf', 'pilaf', 'fried rice', 'potato salad', 'pasta salad', 'green salad', 'garden salad', 'side salad', 'mac and cheese', 'macaroni and cheese', 'gratin', 'scalloped', 'au gratin', 'stuffing', 'dressing', 'corn on the cob', 'cornbread', 'baked beans', 'french fries', 'fries', 'wedges', 'tater', 'hash browns', 'risotto', 'polenta', 'couscous', 'quinoa salad', 'tabbouleh', 'grain salad', 'succotash', 'creamed spinach', 'green beans', 'brussels sprouts', 'asparagus', 'broccoli', 'cauliflower', 'zucchini', 'potatoes', 'sweet potatoes', 'carrots', 'beets', 'mushrooms', 'eggplant', 'cabbage', 'kale', 'collard greens', 'greens', 'spinach', 'vegetables', 'veggies', 'salad']);

// ---------- cuisine -----------------------------------------------------------------
const CUISINES = [
  ['Thai', ['thai', 'pad thai', 'pad see ew', 'pad kra pao', 'krapow', 'larb', 'laab', 'tom yum', 'tom kha', 'massaman', 'panang', 'penang', 'green curry', 'red curry', 'yellow curry', 'satay', 'khao soi', 'drunken noodles', 'pad woon sen']],
  ['Vietnamese', ['vietnamese', 'pho', 'banh mi', 'bánh mì', 'nuoc cham', 'bun cha', 'bún', 'vermicelli bowl', 'lemongrass chicken', 'goi cuon', 'caramelized pork', 'thit kho', 'ca kho']],
  ['Korean', ['korean', 'bulgogi', 'bibimbap', 'gochujang', 'kimchi', 'japchae', 'galbi', 'kalbi', 'tteokbokki', 'dakgalbi', 'gochugaru', 'kimbap', 'jjigae', 'bossam', 'samgyeopsal']],
  ['Japanese', ['japanese', 'japan', 'teriyaki', 'sushi', 'sashimi', 'miso', 'ramen', 'udon', 'soba', 'katsu', 'tonkatsu', 'donburi', 'oyakodon', 'katsudon', 'gyudon', 'tempura', 'yakitori', 'gyoza', 'okonomiyaki', 'furikake', 'ponzu', 'yakisoba', 'karaage', 'chawanmushi', 'onigiri', 'nori', 'japanese curry']],
  ['Chinese', ['chinese', 'stir[- ]fry', 'stir[- ]fried', 'lo mein', 'chow mein', 'chow fun', 'kung pao', 'general tso', "general tso's", 'orange chicken', 'sesame chicken', 'sweet and sour', 'fried rice', 'soup dumplings', 'dim sum', 'bao', 'wontons?', 'mapo', 'char siu', 'hoisin', 'five[- ]spice', 'szechuan', 'sichuan', 'cantonese', 'hunan', 'egg foo young', 'moo shu', 'mu shu', 'bok choy', 'dan dan', 'potstickers', 'xiao long', 'cashew chicken', 'beef and broccoli', 'mongolian', 'egg rolls?', 'congee']],
  ['Indian', ['indian', 'curry', 'tikka', 'masala', 'tandoori', 'korma', 'vindaloo', 'dal', 'dhal', 'daal', 'biryani', 'paneer', 'chana', 'chole', 'saag', 'palak', 'garam masala', 'butter chicken', 'aloo', 'gobi', 'samosa', 'pakora', 'raita', 'rogan josh', 'jalfrezi', 'keema', 'madras', 'bhuna', 'dosa', 'pulao', 'kichdi', 'khichdi', 'makhani', 'naan']],
  ['Middle Eastern', ['middle eastern', 'shawarma', 'falafel', 'hummus', 'tahini', "za'?atar", 'kofta', 'kofte', 'kebabs?', 'kabobs?', 'tabbouleh', 'tabouli', 'fattoush', 'shakshuka', 'harissa', 'sumac', 'lebanese', 'persian', 'turkish', 'israeli', 'baba ganoush', 'mujadara', 'tagine', 'moroccan', 'ras el hanout', 'chermoula', 'dukkah', 'labneh', 'kibbeh', 'freekeh', 'pomegranate molasses']],
  ['Greek', ['greek', 'gyros?', 'souvlaki', 'tzatziki', 'moussaka', 'spanakopita', 'pastitsio', 'avgolemono', 'kleftiko', 'horiatiki', 'feta and olives', 'greek salad', 'orzo']],
  ['Mexican', ['mexican', 'tex[- ]mex', 'tacos?', 'burritos?', 'enchiladas?', 'quesadillas?', 'fajitas?', 'salsa', 'chipotle', 'carnitas', 'carne asada', 'pozole', 'posole', 'mole', 'tamales?', 'elote', 'guacamole', 'al pastor', 'birria', 'chilaquiles', 'tostadas?', 'nachos', 'taquitos', 'flautas', 'chimichanga', 'huevos rancheros', 'barbacoa', 'cochinita', 'sopes?', 'gorditas?', 'pico de gallo', 'queso', 'chorizo', 'adobo sauce', 'poblano', 'tomatillo', 'cotija', 'ancho', 'guajillo', 'chile verde', 'chili verde', 'mexicana', 'tortilla soup', 'burrito bowl', 'taco bowl']],
  ['Caribbean & Latin', ['jerk', 'jamaican', 'cuban', 'puerto rican', 'dominican', 'caribbean', 'plantains?', 'mojo', 'ropa vieja', 'empanadas?', 'ceviche', 'arepas?', 'chimichurri', 'argentin', 'brazilian', 'peruvian', 'colombian', 'venezuelan', 'salvadoran', 'pupusas?', 'sofrito', 'arroz con pollo', 'picadillo', 'lomo saltado', 'aji', 'feijoada', 'chilean', 'latin']],
  ['Filipino', ['filipino', 'adobo', 'pancit', 'sinigang', 'lumpia', 'sisig', 'kare[- ]kare', 'tocino', 'longganisa', 'lechon', 'kaldereta', 'afritada', 'mechado', 'tinola', 'bistek']],
  ['Spanish', ['spanish', 'paella', 'romesco', 'patatas bravas', 'gazpacho', 'tapas', 'tortilla espa', 'pimentón', 'pimenton', 'manchego', 'albondigas', 'gambas', 'pisto', 'catalan', 'basque', 'piperade', 'sherry']],
  ['French', ['french', 'coq au vin', 'bourguignon', 'ratatouille', 'gratin', 'provenc', 'dijon', 'cassoulet', 'nicoise', 'niçoise', 'beurre', 'bearnaise', 'béarnaise', 'au poivre', 'confit', 'croque', 'quiche', 'crepes?', 'bouillabaisse', 'blanquette', 'fricassee', 'normandy', 'lyonnaise', 'meunière', 'meuniere', 'en papillote', 'herbes de provence', 'tarragon chicken', 'steak frites', 'pot-au-feu', 'vichyssoise', 'soupe', 'boeuf']],
  ['Italian', ['italian', 'pasta', 'spaghetti', 'linguine', 'fettuccine', 'penne', 'rigatoni', 'lasagna', 'lasagne', 'ravioli', 'tortellini', 'gnocchi', 'risotto', 'parmesan', 'parmigiana', 'parm', 'marinara', 'bolognese', 'carbonara', 'cacio e pepe', 'amatriciana', 'puttanesca', 'arrabbiata', 'alfredo', 'pesto', 'piccata', 'marsala', 'cacciatore', 'saltimbocca', 'osso buco', 'polenta', 'bruschetta', 'caprese', 'prosciutto', 'pancetta', 'calzone', 'pizza', 'focaccia', 'ziti', 'orecchiette', 'pappardelle', 'tagliatelle', 'bucatini', 'farro', 'minestrone', 'ribollita', 'panzanella', 'florentine', 'tuscan', 'sicilian', 'roman', 'milanese', 'scampi', 'fra diavolo', 'stromboli', 'arancini', 'frittata', 'agrodolce', 'gremolata', 'salsa verde', 'cioppino']],
  ['Cajun & Southern', ['cajun', 'creole', 'gumbo', 'jambalaya', 'etouffee', 'étouffée', 'po[- ]?boy', 'red beans and rice', 'dirty rice', 'shrimp and grits', 'southern', 'soul food', 'fried chicken', 'collard', 'hoppin', 'blackened', 'boudin', 'andouille', 'low country', 'lowcountry']],
  ['American', ['bbq', 'barbecue', 'barbeque', 'burgers?', 'cheeseburger', 'meatloaf', 'mac and cheese', 'macaroni and cheese', 'pot pie', 'sloppy joes?', 'buffalo', 'ranch', 'pulled pork', 'chili', 'chowder', 'casserole', 'hot dogs?', 'grilled cheese', 'philly', 'cheesesteak', 'reuben', 'cobb', 'club sandwich', 'tater tot', 'hotdish', 'pot roast', 'meatball sub', 'wings', 'brisket', 'ribs', 'corn dog', 'mashed potatoes', 'gravy', 'biscuits', 'sheet[- ]pan', 'one[- ]pan', 'slow cooker', 'crock ?pot', 'instant pot', 'air fryer', 'skillet', 'hawaiian', 'teriyaki burger', 'california']],
];
const CUISINE_ING = [
  ['Thai', /\b(fish sauce|lemongrass|thai basil|kaffir|galangal|red curry paste|green curry paste|thai chil)/],
  ['Japanese', /\b(mirin|dashi|nori|wasabi|sake|panko|miso|shichimi|bonito)/],
  ['Korean', /\b(gochujang|gochugaru|kimchi|korean)/],
  ['Indian', /\b(garam masala|turmeric|curry powder|cumin seeds?|mustard seeds?|curry leaves|ghee|paneer|cardamom|fenugreek|asafoetida|amchur|chana)/],
  ['Chinese', /\b(hoisin|oyster sauce|shaoxing|five[- ]spice|szechuan|sichuan|black bean sauce|chinese)/],
  ['Mexican', /\b(tortillas?|chipotle|cotija|queso fresco|enchilada|taco seasoning|salsa|jalape|poblano|tomatillo|adobo)/],
  ['Middle Eastern', /\b(tahini|za'?atar|sumac|harissa|pomegranate molasses|ras el hanout)/],
  ['Italian', /\b(parmesan|parmigiano|pecorino|mozzarella|ricotta|basil|oregano|marinara|prosciutto|pancetta|balsamic)/],
];
const COUNTRY_TO_CUISINE = {
  Italian: 'Italian', Mexican: 'Mexican', 'Tex-Mex': 'Mexican', Chinese: 'Chinese', Japanese: 'Japanese', Korean: 'Korean', Thai: 'Thai', Vietnamese: 'Vietnamese', Indian: 'Indian', Pakistani: 'Indian', Bangladeshi: 'Indian',
  Greek: 'Greek', Lebanese: 'Middle Eastern', Persian: 'Middle Eastern', Turkish: 'Middle Eastern', Israeli: 'Middle Eastern', French: 'French', Spanish: 'Spanish', Portuguese: 'Spanish',
  Cuban: 'Caribbean & Latin', 'Puerto Rican': 'Caribbean & Latin', Jamaican: 'Caribbean & Latin', Brazilian: 'Caribbean & Latin', Peruvian: 'Caribbean & Latin', Argentinian: 'Caribbean & Latin', Chilean: 'Caribbean & Latin', Colombian: 'Caribbean & Latin',
  Filipino: 'Filipino', Malaysian: 'Southeast Asian', Indonesian: 'Southeast Asian', 'Cajun and Creole': 'Cajun & Southern', 'Soul Food': 'Cajun & Southern', 'Southern Recipes': 'Cajun & Southern',
  German: 'European', Polish: 'European', Russian: 'European', Austrian: 'European', Swiss: 'European', Dutch: 'European', Belgian: 'European', Scandinavian: 'European', Danish: 'European', Swedish: 'European', Norwegian: 'European', Finnish: 'European', Jewish: 'European',
  Canadian: 'American', 'Amish and Mennonite': 'American', 'Australian and New Zealander': 'American', 'South African': 'African',
};
const CUISINE_RX = CUISINES.map(([c, ws]) => [c, new RegExp(`\\b(${ws.join('|')})\\b`, 'i')]);

export function detectCuisine(title, ingText, country) {
  if (country && COUNTRY_TO_CUISINE[country]) return COUNTRY_TO_CUISINE[country];
  for (const [c, r] of CUISINE_RX) if (r.test(title)) return c;
  for (const [c, r] of CUISINE_ING) if (r.test(ingText)) return c;
  return 'American';
}

// ---------- protein, diet, allergens -------------------------------------------------
const PROTEIN_RULES = [
  ['shrimp', /\b(shrimp|prawns?|scampi)\b/], ['shellfish', /\b(scallops?|crab|lobster|mussels?|clams?|oysters?|calamari|squid|octopus|crawfish|langostino)\b/],
  ['salmon', /\b(salmon|lox)\b/], ['fish', /\b(cod|tilapia|halibut|haddock|pollock|snapper|sea bass|bass|mahi|tuna|swordfish|trout|catfish|sole|flounder|fish|branzino|sardines?|anchov|grouper|perch|whitefish|arctic char|hake|monkfish|mackerel)\b/],
  ['chicken', /\b(chicken|cornish hens?|poussin)\b(?!.*(broth|stock|bouillon|base))/], ['turkey', /\bturkey\b(?!.*(bacon))/],
  ['beef', /\b(beef|steak|sirloin|ribeye|rib eye|brisket|chuck|flank|skirt|hamburger|ground round|veal|oxtail|short ribs?|filet mignon|(?<!pork )(?<!pork loin )tenderloin|tri-?tip|london broil|meatballs?)\b(?!.*(broth|stock|bouillon))/],
  ['pork', /\b(pork|bacon|ham|prosciutto|pancetta|sausage|chorizo|kielbasa|andouille|bratwurst|pepperoni|salami|lardons?|carnitas|tenderloin)\b/],
  ['lamb', /\b(lamb|mutton|goat)\b(?!.*cheese)/],
  ['tofu', /\b(tofu|tempeh|seitan|edamame)\b/], ['legumes', /\b(lentils?|chickpeas?|garbanzo|black beans?|kidney beans?|pinto beans?|cannellini|white beans?|great northern|navy beans?|split peas?|dal|dhal|beans)\b(?!.*(green|string|snap|wax|vanilla|coffee|jelly))/],
  ['eggs', /\beggs?\b(?!plant)/], ['cheese', /\b(cheese|paneer|halloumi|ricotta|mozzarella|cheddar|feta|parmesan|gruy[eè]re)\b/],
];
export function mainProteins(title, lines, estimateLines) {
  // prefer the ingredient that contributes most protein grams (from the USDA estimate)
  const found = [];
  const t = title.toLowerCase();
  const ing = lines.join(' | ').toLowerCase().replace(/\b(chicken|beef|vegetable|veggie|mushroom|fish|seafood) (broth|stock|bouillon|base|soup)\b/g, ' ');
  for (const [name, r] of PROTEIN_RULES) if (r.test(t)) found.push(name);
  for (const [name, r] of PROTEIN_RULES) if (!found.includes(name) && r.test(ing)) found.push(name);
  // rank: title hits first, then by protein mass from estimate
  if (estimateLines && estimateLines.length) {
    const mass = {};
    for (const l of estimateLines) {
      if (!l.food || !l.g) continue;
      const lt = l.raw.toLowerCase();
      for (const [name, r] of PROTEIN_RULES) if (r.test(lt)) mass[name] = (mass[name] || 0) + l.g;
    }
    found.sort((a, b) => (t.match(PROTEIN_RULES.find((x) => x[0] === b)[1]) ? 1 : 0) - (t.match(PROTEIN_RULES.find((x) => x[0] === a)[1]) ? 1 : 0) || (mass[b] || 0) - (mass[a] || 0));
  }
  // meat words in a vegetarian recipe ("vegan sausage", "tofu meatballs") are not proteins
  const vegLines = lines.join(' | ');
  if (!MEAT_RX.test(vegLines.replace(/\b(vegetable|veggie|mushroom) (broth|stock)\b|\b(vegan|vegetarian|meatless|plant[- ]based|meat substitute|imitation)\b[^|]*/gi, ' ')) && !FISH_RX.test(vegLines)) {
    for (const meat of ['chicken', 'turkey', 'beef', 'pork', 'lamb', 'salmon', 'fish', 'shrimp', 'shellfish']) {
      const i = found.indexOf(meat); if (i >= 0) found.splice(i, 1);
    }
  }
  // a recipe that has a meat/fish protein shouldn't list cheese/eggs as its main
  const animal = found.filter((x) => !['eggs', 'cheese', 'legumes', 'tofu'].includes(x));
  const ordered = animal.length ? [...animal, ...found.filter((x) => !animal.includes(x))] : found;
  return ordered.slice(0, 3);
}

/**
 * Meal-type tagging. Returns { ok, types:[...], reason }
 * perServing: {kcal,p,c,f}
 */
export function mealTypes(title, lines, perServing, totalMinutes) {
  const t = title.toLowerCase();
  const { kcal, p } = perServing;
  const hardDessert = DESSERT_HARD.test(t) && !/\b(pancakes?|crab cakes?|fish cakes?|salmon cakes?|potato cakes?|rice cakes?)\b/.test(t);
  if (hardDessert) return { ok: false, reason: 'dessert/drink' };
  // the dish is what comes before "with": "Rhubarb Pie with Oatmeal Crumble" is a pie, "Pumpkin Pie Oatmeal" is oatmeal
  const head = t.split(/\s+with\s+/)[0];
  if (NOT_MEAL_TITLE.test(t) && !MEAL_RESCUE.test(head)) return { ok: false, reason: 'not-a-meal' };
  // snack and dessert shapes stay out even when the name also says oatmeal or waffle
  // ("Oatmeal Almond Butter Bites", "Waffle Cones", "Loaded Waffle Fries"); a real main rescues them ("Steak Bites")
  if (SNACK_SHAPE.test(t) && !MAIN_RESCUE.test(t)) return { ok: false, reason: 'not-a-meal' };
  // English puts the dish last: "Oatmeal Cream Pies" and "Blueberry Oatmeal Scones" are baked goods, not oatmeal
  const core = head.replace(/\([^)]*\)/g, ' ').replace(/[^a-z'\- ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\s+(i{1,3}|iv|v|vi{1,3}|ix|x)$/, '');
  if (BAKED_END.test(core) && !BAKED_END_RESCUE.test(core)) return { ok: false, reason: 'not-a-meal' };
  // appetizers stay appetizers even with chicken or bacon in them
  if (APPETIZER.test(core)) return { ok: false, reason: 'not-a-meal' };
  if (/\b(sauce|dressing|marinade|seasoning|rub|gravy|stock|broth|syrup|spice blend|dip|spread|salsa|pesto|powder|mix)\s*$/i.test(t)) return { ok: false, reason: 'condiment' };
  if (kcal < 90) return { ok: false, reason: 'too-light' };
  if (lines.length < 3) return { ok: false, reason: 'too-few-ingredients' };
  const types = new Set();
  const namedBreakfast = /\b(breakfast|brunch)\b/.test(t);
  const sweet = SWEET_BREAKFAST.test(t) && !/\b(chicken and waffles?|chicken & waffles?)\b/.test(t);
  const savory = SAVORY_BREAKFAST.test(t);
  const isBreakfast = (sweet || savory) && (namedBreakfast || !NOT_BREAKFAST.test(t)) && !/\b(sliders?|appetizers?|party)\b/.test(t) && !/\b(salad|soup|stew|chili|slaw)$/.test(core);
  if (isBreakfast && kcal >= 150) types.add('breakfast');
  const proteinShare = kcal > 0 ? (4 * p) / kcal : 0;
  const sideLike = !isBreakfast && ((SIDE_TITLE.test(t) && !/\b(with|and|stuffed|topped)\b.*\b(chicken|beef|pork|shrimp|salmon|turkey|sausage|steak|tofu|tuna|lamb|fish|egg)/.test(t) && p < 15)
    // "Calico Beans", "Southern Collard Greens", "Au Gratin Potatoes": side dishes even when there's meat in them
    || (SIDE_END.test(core) && !PROTEIN_WORD.test(core)));
  if (sideLike) types.add('side');
  if (isBreakfast) {
    // savory breakfasts can be lunch; a few egg dishes are normal dinners too; sweet ones stay breakfast
    if (!sweet && p >= 12 && kcal >= 250) types.add('lunch');
    if (ANYTIME_EGGS.test(t) && p >= 15 && kcal >= 300 && !namedBreakfast) types.add('dinner');
  } else if (!sideLike) {
    // a dinner is a whole meal: enough food per serving to be the main thing on the plate
    if (p >= 15 && kcal >= 300 && proteinShare >= 0.12) { types.add('dinner'); types.add('lunch'); }
    else if (p >= 10 && kcal >= 220 && proteinShare >= 0.1 && /\b(salad|soup|sandwich|wrap|bowl|stew|chili|panini|burger|tacos?|quesadilla|curry|lentil|bean|chowder|pho|ramen|grain bowl|pita|gyros?|banh mi)\b/.test(t)) types.add('lunch');
  }
  if (types.size === 0) return { ok: false, reason: 'unclassified' };
  return { ok: true, types: [...types] };
}

const STAPLES = new Set(['salt', 'black pepper', 'pepper', 'water', 'olive oil', 'vegetable oil', 'canola oil', 'oil', 'butter', 'garlic', 'onion', 'sugar', 'white sugar', 'all-purpose flour', 'flour', 'kosher salt', 'cooking spray', 'egg', 'eggs', 'unsalted butter', 'ground black pepper', 'sea salt', 'brown sugar', 'baking powder', 'baking soda', 'vanilla extract', 'milk', 'lemon juice', 'cornstarch', 'garlic powder', 'onion powder', 'paprika', 'chili powder', 'cumin', 'ground cumin', 'dried oregano', 'red pepper flakes', 'cayenne pepper', 'soy sauce']);
export function keyIngredients(estimateLines, shoppingKeyFn) {
  const arr = [];
  for (const l of estimateLines || []) {
    if (!l.raw) continue;
    const k = shoppingKeyFn(l.parsedName || '');
    if (!k || STAPLES.has(k)) continue;
    arr.push([k, l.g || 0]);
  }
  arr.sort((a, b) => b[1] - a[1]);
  const out = [];
  for (const [k] of arr) { if (!out.includes(k)) out.push(k); if (out.length >= 6) break; }
  return out;
}
