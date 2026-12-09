# Recipe database report

Built 2026-12-09T18:52:34.572Z. **11,483 meal recipes** (6,037 from Allrecipes with publisher nutrition, 5,446 from Epicurious with USDA-estimated nutrition).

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
- Not meals (desserts, drinks, sauces, breads…): {"dessert/drink":1837,"not-a-meal":3678,"condiment":188,"unclassified":2755,"too-light":419,"too-few-ingredients":46}.
- Kept: 6037. Flagged (publisher calories differ from a USDA ingredient-based estimate by >50%; not auto-planned): 377.
- Epicurious rows read: 13501; duplicates 196; no page slug 30; nutrition could not be estimated confidently (<85% of ingredient weight matched to USDA): 1206; not meals: {"unclassified":1802,"not-a-meal":3029,"condiment":388,"dessert/drink":1284,"incomplete":115}; kept 5446.

## Coverage

| Meal type | Recipes |
|---|---|
| breakfast | 1,005 |
| lunch | 8,685 |
| dinner | 8,059 |
| snack | 0 |
| side | 2,216 |

| Cuisine | Recipes |
|---|---|
| American | 4,879 |
| Italian | 2,433 |
| Mexican | 986 |
| Indian | 443 |
| Japanese | 338 |
| French | 336 |
| Chinese | 327 |
| Middle Eastern | 311 |
| Cajun & Southern | 270 |
| Thai | 255 |
| Caribbean & Latin | 207 |
| European | 150 |
| Greek | 144 |
| Spanish | 129 |
| Korean | 110 |
| Vietnamese | 70 |
| Filipino | 59 |
| Southeast Asian | 32 |
| African | 4 |

| Main protein | Recipes |
|---|---|
| chicken | 1,907 |
| pork | 1,789 |
| beef | 1,583 |
| cheese | 1,197 |
| eggs | 795 |
| fish | 487 |
| legumes | 452 |
| shrimp | 445 |
| shellfish | 346 |
| turkey | 283 |
| lamb | 253 |
| salmon | 236 |
| tofu | 112 |

| Diet | Recipes |
|---|---|
| vegetarian | 3,611 |
| vegan | 991 |
| pescatarian | 4,902 |
| glutenFree | 5,978 |
| dairyFree | 5,028 |

## Fresh ingredients

Each recipe's ingredient lines are matched to 72 perishables (package sizes and storage times in [STORE_SIZES.md](STORE_SIZES.md)), so the planner knows how much of each package a meal uses. 9,959 recipes (87%) use at least one perishable the planner tries to finish; on average a recipe uses 2.4.

| Perishable | Recipes using it |
|---|---|
| Butter | 2,763 |
| Eggs | 2,355 |
| Lemons | 1,841 |
| Parsley | 1,463 |
| Parmesan | 1,379 |
| Green onions | 1,370 |
| Carrots | 1,184 |
| Milk | 1,150 |
| Bell peppers | 1,115 |
| Cilantro | 1,026 |
| Celery | 1,011 |
| Tomatoes | 825 |
| Limes | 814 |
| Cheddar (shredded or block) | 765 |
| Fresh ginger | 759 |
| Ground beef | 724 |
| Chicken breasts | 695 |
| Sour cream | 670 |
| Bacon | 640 |
| Thyme (fresh) | 637 |
| Mushrooms (white / baby bella) | 597 |
| Basil | 593 |
| Heavy cream | 536 |
| Cabbage | 423 |
| Mint | 390 |
