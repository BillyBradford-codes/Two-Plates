# Store package sizes and storage times

The planner buys fresh food the way stores sell it: whole packages. For every perishable it tracks, this lists the package sizes it can choose from at each store and how long the food keeps in the fridge. Generated from `app/src/main/assets/www/js/core/perishables.js` by `node pipeline/build-data.mjs --sizes-only`; change the catalog, not this file.

- Sizes marked * are the standard size at that kind of store, but we could not confirm them on the store’s own listing.
- "Keeps" is the refrigerator time for a sealed package, then the time once it is opened. Items that freeze can go in the freezer instead of the trash when the freezer setting is on.
- Staples (parmesan, eggs, milk, butter) show up on the grocery list as packages but the planner does not pick recipes to finish them, since they get used up anyway.
- When a store doesn’t carry an item, its sizes come from the next store (Stop & Shop, then Market Basket, then BJ’s).

## Produce

| Item | Keeps | Stop & Shop | Market Basket | BJ's |
|---|---|---|---|---|
| Cilantro | 8 days | 1 bunch; 0.5 oz organic clamshell; 2.5 oz organic pack | 1 bunch* | 2.5 oz clamshell; 2 oz clamshell |
| Parsley | 8 days | 1 bunch (flat-leaf or curly); 0.5 oz organic clamshell | 1 bunch* | 2.5 oz Italian parsley clamshell; 2 oz clamshell |
| Basil | 10 days | 2.5 oz organic basil leaves | 0.75 oz clamshell*; 2 oz clamshell* | — |
| Dill | 8 days | 1 bunch | 1 bunch* | — |
| Mint | 8 days | 2.5 oz organic pack | 1 bunch* | — |
| Chives | 8 days | 0.5 oz pack | 0.75 oz clamshell* | — |
| Thyme (fresh) | 8 days | 0.5 oz pack | 0.75 oz clamshell* | — |
| Rosemary (fresh) | 8 days | 0.5 oz pack | 0.75 oz clamshell* | — |
| Sage (fresh) | 8 days | 0.5 oz pack | 0.75 oz clamshell* | — |
| Tarragon (fresh) | 8 days | 0.5 oz pack | 0.75 oz clamshell* | — |
| Baby spinach | 5 days | 5 oz clamshell; 6 oz bag; 10 oz bag; 11 oz clamshell | 5 oz bag; 11 oz clamshell; 16 oz clamshell | 16 oz container; 20 oz bag |
| Baby arugula | 5 days | 5 oz clamshell | 5 oz clamshell | — |
| Spring mix / salad greens | 4 days | 5 oz clamshell*; 10 oz clamshell* | 5 oz clamshell; 16 oz clamshell | 16 oz clamshell |
| Romaine / iceberg lettuce | 10 days | 1 head; 3-ct romaine hearts* | 1 head* | romaine hearts, 6 ct |
| Kale | 4 days | 12 oz organic kale; 16 oz bag | 1 bunch* | — |
| Cabbage | 10 days | 1 head (about 2 lb); 14 oz coleslaw mix* | 1 head* | — |
| Celery | 10 days | 1 bunch; 16 oz celery hearts | 1 bunch* | 1 bunch; organic celery hearts, 3 ct |
| Carrots | 18 days | 1 lb bag; 2 lb bag | 1 lb bag*; 2 lb bag* | 2 lb baby-cut carrots |
| Green onions | 7 days | 1 bunch | 1 bunch* | 10 oz bag |
| Leeks | 10 days | 1 leek (loose); 3-ct bunch* | 1 leek (loose)* | — |
| Bell peppers | 9 days | 1 pepper (loose); 3-pack* | 1 pepper (loose) | mixed peppers, 4 ct |
| Jalapeños | 7 days | 1 jalapeño (loose) | 1 jalapeño (loose) | — |
| Zucchini & summer squash | 5 days | 1 zucchini (loose) | 1 zucchini (loose) | zucchini & yellow squash, 2 lb |
| Cucumbers | 5 days | 1 cucumber (loose); 1 English cucumber | 1 cucumber (loose) | mini cucumbers, 18 oz |
| Cherry / grape tomatoes | 5 days | 10 oz pack; 1 dry pint | 10 oz pack*; 1 dry pint* | grape tomatoes, 2 lb; organic grape tomatoes, 1.5 lb |
| Tomatoes | 7 days | 1 tomato (loose); 4-ct pack | 1 tomato (loose)* | Roma tomatoes, 3 lb |
| Shiitake mushrooms | 5 days | 5 oz pack*; 10 oz pack | 3.5 oz pack* | — |
| Mushrooms (white / baby bella) | 5 days | 8 oz pack; 16 oz pack | 8 oz pack; 16 oz pack | sliced mushrooms, 20 oz; baby bella mushrooms, 24 oz |
| Broccoli | 4 days | 1 crown (about 1 lb)*; 12 oz florets bag* | 1 crown (about 1 lb)* | broccoli florets, 2 lb |
| Cauliflower | 4 days | 1 head; 12 oz florets bag* | 1 head* | — |
| Asparagus | 3 days | 1 lb bunch* | 1 lb bunch* | asparagus, 28 oz |
| Green beans | 4 days | 12 oz bag*; loose, by the ¼ lb* | loose, by the ¼ lb* | snipped green beans, 2 lb |
| Brussels sprouts | 5 days | 1 lb bag* | 1 lb bag* | 2 lb bag* |
| Eggplant | 5 days | 1 eggplant (loose) | 1 eggplant (loose)* | — |
| Fennel | 7 days | 1 bulb (loose)* | 1 bulb (loose)* | — |
| Avocados | 4 days | 1 avocado (loose); 4-ct bag* | 1 avocado (loose) | Hass avocados, 5 ct |
| Lemons | 15 days | 1 lemon (loose) | 1 lemon (loose) | lemons, 2 lb bag (about 7) |
| Limes | 15 days | 1 lime (loose) | 1 lime (loose) | limes, 2 lb bag (about 13) |
| Fresh ginger | 18 days | about 2 oz knob (loose)* | about 2 oz knob (loose)* | — |
| Strawberries | 3 days | 16 oz pack | 1 lb pack* | 2 lb pack; 1 lb pack |
| Blueberries | 10 days | 6 oz pack*; 1 pint* | 6 oz pack*; 1 pint* | 18 oz pack |
| Raspberries | 3 days | 6 oz pack* | 6 oz pack* | 12 oz pack |
| Tofu | 7 days, 5 once opened, freezes | 14 oz pack; 16 oz pack | 14 oz pack* | — |

## Dairy & eggs

| Item | Keeps | Stop & Shop | Market Basket | BJ's |
|---|---|---|---|---|
| Cream cheese | 14 days, 10 once opened | 8 oz brick; 2 × 8 oz bricks | 8 oz brick* | cream cheese bars, 6 × 8 oz |
| Sour cream | 21 days, 7 once opened | 8 oz tub; 16 oz tub; 24 oz tub | 8 oz tub; 16 oz tub | 32 oz tub; squeeze pouches, 2 × 14 oz |
| Half-and-half / light cream | 21 days, 7 once opened | 1 pint; ½ gallon | 16 fl oz; 32 fl oz; 64 fl oz | 32 oz carton |
| Heavy cream | 30 days, 7 once opened | 1 pint; 1 quart | 16 fl oz; 32 fl oz | 32 oz carton |
| Buttermilk | 14 days | 1 pint*; 1 quart* | 1 quart* | — |
| Ricotta | 14 days, 7 once opened | 15 oz tub; 32 oz tub | 15 oz tub*; 32 oz tub* | 3 lb tub |
| Cottage cheese | 14 days, 7 once opened | 16 oz tub*; 24 oz tub* | 16 oz tub* | 32 oz tub |
| Plain yogurt (regular or Greek) | 14 days, 7 once opened | 5.3 oz cup; 32 oz tub | 5.3 oz cup*; 32 oz tub* | plain Greek yogurt, 40 oz |
| Fresh mozzarella | 14 days, 4 once opened | 8 oz ball*; 16 oz log* | presliced log, 16 oz | — |
| Mozzarella (shredded or block) | 30 days, 14 once opened, freezes | 8 oz bag; 32 oz bag | 8 oz bag; 16 oz bag | mozzarella shreds, 2 × 24 oz; shredded mozzarella, 2 × 1 lb |
| Cheddar (shredded or block) | 30 days, 21 once opened, freezes | 8 oz bag or block; 16 oz bag | 8 oz bag or block | sharp cheddar shreds, 2 × 24 oz; 32 oz block |
| Monterey Jack / Mexican blend | 30 days, 14 once opened, freezes | 8 oz bag; 32 oz bag | 8 oz bag; 16 oz bag | Mexican shreds, 2 × 24 oz |
| Feta | 14 days, 7 once opened, freezes | 4 oz crumbled*; 6 oz crumbled* | 4 oz crumbled*; 6 oz crumbled* | crumbled feta, 16 oz; feta chunk, 32 oz |
| Goat cheese | 14 days, 7 once opened, freezes | 4 oz log* | 4 oz log* | — |
| Parmesan | 120 days, 28 once opened | 6 oz bag; 8 oz wedge or tub* | 8 oz wedge or tub* | shredded 3-cheese blend, 20 oz |
| Eggs | 28 days | 1 dozen; 18 ct | 1 dozen; 18 ct | 18 ct; 24 ct |
| Milk | 10 days, 7 once opened | 1 quart; ½ gallon; 1 gallon | ½ gallon*; 1 gallon | 1 gallon |
| Butter | 60 days | 1 lb (4 sticks); ½ lb (2 sticks)* | 1 lb (4 sticks)* | 1 lb (4 sticks) |

## Meat & seafood

| Item | Keeps | Stop & Shop | Market Basket | BJ's |
|---|---|---|---|---|
| Ground turkey / chicken | 2 days, freezes | 16 oz pack; 3 lb tray | 1 lb pack* | ground turkey, 3 × 1.33 lb; 3 lb tray |
| Chicken breasts | 2 days, freezes | thin-sliced, about 1 lb; about 1.5 lb pack (2–3 breasts); about 2.3 lb pack; family pack, about 4.5 lb | about 1 lb pack; about 1.5 lb pack*; about 2 lb pack*; family pack, about 3 lb* | 4.5–6.5 lb pack (about 5.5 lb) |
| Chicken thighs | 2 days, freezes | about 1.5 lb pack*; about 3 lb pack*; family pack, about 5 lb | 6-ct pack (about 2 lb); boneless, about 1 lb* | boneless thighs, 3 sealed pouches (about 5.25 lb) |
| Ground beef | 2 days, freezes | 16 oz pack; about 1.1 lb pack; family pack, about 3.2 lb | about 1 lb pack; about 1.5 lb pack; about 2 lb pack | grass-fed, 3 × 1 lb; 93% lean, 4 lb; 3.75–4.5 lb pack |
| Ground pork | 2 days, freezes | about 1 lb pack* | about 1.5 lb pack | — |
| Italian / breakfast sausage (raw) | 2 days, freezes | 19 oz pack (5 links)*; 1 lb roll or pack* | about 1 lb pack* | 14 links, 3 lb |
| Bacon | 7 days, freezes | 12 oz pack; 16 oz pack | 12 oz pack*; 16 oz pack* | sliced bacon, 3 × 16 oz; thick-cut, 2 × 24 oz |
| Pork tenderloin | 4 days, freezes | 1 tenderloin, about 1.25 lb*; 2-pack, about 2.5 lb* | 1 tenderloin, about 1.25 lb* | 3.5–6 lb pack (about 4.75 lb) |
| Salmon fillets | 2 days, freezes | fish counter, by the ¼ lb | fish counter, by the ¼ lb* | fresh fillets, 1.5 lb; skinless fillets, 2.5–3.5 lb (about 3 lb) |

## Bakery & tortillas

| Item | Keeps | Stop & Shop | Market Basket | BJ's |
|---|---|---|---|---|
| Corn tortillas | 60 days | 30 ct; 12 ct* | 30 ct* | — |
| Flour tortillas | 21 days | 8 ct (burrito); 10 ct (soft taco); 20 ct (fajita) | 10 ct*; 20 ct* | 20 ct (fajita); soft taco, 2 × 20 ct |

## Sources

| Source | Used for |
|---|---|
| [Stop & Shop](https://stopandshop.com) | product listings on the store's own site |
| [Market Basket](https://www.instacart.com/store/market-basket/storefront) | Market Basket has no online store of its own; sizes are from its Instacart storefront |
| [BJ's](https://www.bjs.com) | product listings on the club's own site |
| [USDA FoodKeeper](https://www.foodsafety.gov/keep-food-safe/foodkeeper-app) | refrigerator and freezer times (data read from the public-domain export at https://github.com/jelera/food-shelflife-db) |
| [FoodSafety.gov cold storage chart](https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts) | cross-check for meat, fish, dairy and eggs |
| [USDA SR28 household measures](https://www.ars.usda.gov/northeast-area/beltsville-md-bhnrc/beltsville-human-nutrition-research-center/methods-and-application-of-food-composition-laboratory/mafcl-site-pages/sr11-sr28/) | grams per cup and per item, to turn "2 cups spinach" into ounces |

Sizes were collected in December 2026. Stores change their packaging, so if your store's spinach comes in a different clamshell, edit the item's list in the catalog and rebuild.
