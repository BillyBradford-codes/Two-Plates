# Recipe database report

Built 2026-12-09T17:12:22.598Z. **12,849 meal recipes** (7,323 from Allrecipes with publisher nutrition, 5,526 from Epicurious with USDA-estimated nutrition).

Every recipe links to the page it was published on. Nothing in this database was written by an AI: titles, ingredient lines and instructions are copied verbatim from the source datasets below, each pinned by SHA-256.

## Sources

| Dataset | SHA-256 | Notes |
|---|---|---|
| [allrecipes.csv](https://raw.githubusercontent.com/owlzyseyes/tastyR/main/data-raw/allrecipes.csv) | `c70060dbd0ef57b4…` | tastyR (CRAN, Brian Mubia, 2025): 14,426 recipes scraped from allrecipes.com with per-serving nutrition, ratings, times and the recipe URL. |
| [cuisines.csv](https://raw.githubusercontent.com/owlzyseyes/tastyR/main/data-raw/cuisines.csv) | `fdd756a0c44bcda4…` | tastyR cuisines: 2,218 allrecipes.com recipes labelled with country/region of origin. |
| [epicurious-13k.csv](https://raw.githubusercontent.com/josephrmartinez/recipe-dataset/main/13k-recipes.csv) | `d0e3977da7c1dc28…` | "Food Ingredients and Recipe Dataset" (Kaggle) scraped from epicurious.com: title, ingredients, instructions and the page slug. |
| [SR28_ABBREV.txt](https://registry.npmjs.org/fda-nutrient-database/-/fda-nutrient-database-1.0.2.tgz) | `4c42235a001efd5e…` | USDA National Nutrient Database for Standard Reference, Release 28 (public domain), abbreviated file. |
| [SR28_FOOD_DES.txt](https://registry.npmjs.org/fda-nutrient-database/-/fda-nutrient-database-1.0.2.tgz) | `bb2047218cdad1d8…` | USDA SR28 food descriptions (public domain). |

## What was kept and why

- Allrecipes rows read: 16644 (duplicates across files: 1055).
- Dropped for missing nutrition: 441; for internally inconsistent nutrition (calories ≠ 4·protein + 4·carbs + 9·fat by >25%): 188.
- Not meals (desserts, drinks, sauces, breads…): {"dessert/drink":1837,"not-a-meal":2914,"condiment":236,"unclassified":2096,"too-light":503,"too-few-ingredients":51}.
- Kept: 7323. Flagged (publisher calories differ from a USDA ingredient-based estimate by >50%; not auto-planned): 515.
- Epicurious rows read: 13501; duplicates 196; no page slug 30; nutrition could not be estimated confidently (<85% of ingredient weight matched to USDA): 1206; not meals: {"unclassified":2151,"not-a-meal":2570,"dessert/drink":1284,"incomplete":115,"condiment":418}; kept 5526.

## Coverage

| Meal type | Recipes |
|---|---|
| breakfast | 1,295 |
| lunch | 9,938 |
| dinner | 9,628 |
| snack | 483 |
| side | 1,843 |

| Cuisine | Recipes |
|---|---|
| American | 5,499 |
| Italian | 2,719 |
| Mexican | 1,097 |
| Indian | 460 |
| Chinese | 391 |
| Japanese | 376 |
| French | 363 |
| Middle Eastern | 333 |
| Cajun & Southern | 298 |
| Thai | 270 |
| Caribbean & Latin | 261 |
| European | 180 |
| Greek | 156 |
| Korean | 134 |
| Spanish | 128 |
| Vietnamese | 76 |
| Filipino | 67 |
| Southeast Asian | 35 |
| African | 6 |

| Main protein | Recipes |
|---|---|
| chicken | 2,135 |
| pork | 2,049 |
| beef | 1,815 |
| cheese | 1,336 |
| eggs | 921 |
| fish | 559 |
| shrimp | 526 |
| legumes | 486 |
| shellfish | 388 |
| turkey | 329 |
| lamb | 274 |
| salmon | 264 |
| tofu | 142 |

| Diet | Recipes |
|---|---|
| vegetarian | 3,952 |
| vegan | 1,039 |
| pescatarian | 5,442 |
| glutenFree | 6,558 |
| dairyFree | 5,732 |

## Fresh ingredients

Each recipe's ingredient lines are matched to 72 perishables (package sizes and storage times in [STORE_SIZES.md](STORE_SIZES.md)), so the planner knows how much of each package a meal uses. 11,057 recipes (86%) use at least one perishable the planner tries to finish; on average a recipe uses 2.4.

| Perishable | Recipes using it |
|---|---|
| Butter | 3,001 |
| Eggs | 2,727 |
| Lemons | 2,020 |
| Parsley | 1,575 |
| Parmesan | 1,529 |
| Green onions | 1,526 |
| Carrots | 1,281 |
| Milk | 1,265 |
| Bell peppers | 1,264 |
| Cilantro | 1,097 |
| Celery | 1,094 |
| Tomatoes | 911 |
| Limes | 901 |
| Cheddar (shredded or block) | 881 |
| Ground beef | 837 |
| Fresh ginger | 825 |
| Chicken breasts | 801 |
| Sour cream | 726 |
| Mushrooms (white / baby bella) | 699 |
| Bacon | 699 |
| Thyme (fresh) | 650 |
| Basil | 649 |
| Heavy cream | 557 |
| Jalapeños | 459 |
| Cabbage | 453 |
