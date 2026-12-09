# Two Plates

A personal Android meal planner for two people with different macro targets. You cook one dinner; the app tells each of you how much of it to eat so both of your days land on your calories, protein, carbs and fat. Every recipe is a real, published recipe with a link to its source page.

- **11,483 recipes**: 6,037 from Allrecipes (with the publisher's per-serving nutrition) and 5,446 from Epicurious (nutrition estimated from USDA data). Nothing was written by AI. Plans use only the 5,660 whose published nutrition passes the app's checks, unless you switch the Epicurious estimates on.
- **Real meals in the right slots**: breakfasts are breakfast food, dinners have at least 15 g of protein and 300 kcal, and things that aren't a meal (spice blends, protein powders, dips, bars, appetizers) are left out.
- **Simple snacks**: a snack is everyday food, not a recipe (Greek yogurt with berries, an apple with peanut butter, string cheese and grapes), sized for each person. One tap swaps it.
- **Portions per person** for shared meals, kept close to an even spread across the day, plus an "add-on" (Greek yogurt, rice, eggs…) only on a day the shared dishes can't land on target.
- **Instant swaps**: decline any meal and it's replaced right away by the option that keeps both of you closest to your macros, with five more close matches to pick from.
- **Remembers what you like**: hearted or highly rated recipes come back every few weeks; "never" recipes never return; likes nudge similar cuisines and ingredients up.
- **Variety**: no repeats inside a week, recipes rest for 4 weeks (favorites for 2), and limits on how often one cuisine or protein appears.
- **Leftovers**: dinner can be cooked in a bigger batch so tomorrow's lunch is covered.
- **Plans around whole packages**: fresh food is planned in the sizes Stop & Shop, Market Basket or BJ's actually sell (a 5 oz clamshell of spinach, a bunch of cilantro, a pint of cream). If one recipe uses 2 oz of spinach, the planner picks another that finishes the clamshell before it spoils, tells you to freeze meat you won't get to in time, and carries anything still good into next week's plan.
- **Grocery list** built from every recipe, scaled to what you'll actually cook, grouped by aisle. Fresh items are listed as the packages to buy, with which meal uses how much and what's left.
- **Source checks**: the phone loads each planned recipe's page to confirm it still exists and matches, and pulls in its steps and photo. A weekly GitHub job checks the whole library in batches.
- **Import from any recipe site** (HelloFresh, BBC Good Food, most food blogs): in Chrome, tap Share and pick Two Plates.

## Install it on your phone

You need a free GitHub account. GitHub's servers build the app for you; no software to install.

1. **Create a repository.** On github.com, click **New repository**, name it `two-plates`, choose **Private**, and click **Create repository**.
2. **Upload the files.** On the new repository's page, click **uploading an existing file**. Drag in *everything inside* the `two-plates` folder from the zip (all files and folders, not the folder itself), then click **Commit changes**.
   - GitHub's uploader skips anything whose name starts with a dot, so it counts 95 of the 98 files and leaves out the build instructions in `.github`. Add those by hand: open the **Actions** tab, click **set up a workflow yourself**, delete the sample text, paste in the contents of `.github/workflows/build-apk.yml` from the zip (open it with Notepad or TextEdit; on a Mac press **Cmd + Shift + .** in Finder to see the folder), and click **Commit changes**. Do the same with `verify-recipes.yml` if you want the weekly recipe check.
   - Later updates don't need this: uploading over the repository keeps the build file that's already there.
3. **Let it build.** Open the **Actions** tab. If GitHub asks, click **I understand my workflows, go ahead and enable them**. The **Build APK** run starts on its own and takes about 5–8 minutes. If it didn't start, click **Build APK** on the left, then **Run workflow**.
4. **Install.** On your phone, open the repository on github.com, tap **Releases** (right side, or under the file list), open the newest **Two Plates (build N)** and tap **TwoPlates.apk**. Open the download. Android asks you to allow installs from your browser or Files app once; allow it and tap **Install**.
5. **Updates** work the same way: upload the new files to the same place the old ones are (if your repository shows a `two-plates` folder, open it first), and the build makes a new release. Installing it over the old app keeps your plans and favorites (every build is signed with the same key, `app/twoplates.keystore`).

If a build fails, open the failed run in **Actions**, click the red step, and copy the log; it says exactly what went wrong.

Prefer the command line? From inside the unzipped folder:

```sh
git init && git add -A && git commit -m "Two Plates"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/two-plates.git
git push -u origin main
```

## Using it

1. **Setup** asks for each person's daily calories, protein, carbs and fat, which meals to plan, what to avoid, and where you shop. Change the calories first: the protein, carbs and fat scale with them, and you can fine-tune them after.
2. **Plan** shows one day at a time. The two dots under each date show whether each person's day is on target. Each meal shows how the pot splits between you (and tomorrow's lunch, hatched), and a green line when it finishes something another meal opened ("Uses the spinach left from Monday"). Tap a meal for the recipe, scaled ingredients, steps, and which package each fresh ingredient comes from and where the rest goes. Under the meals, each person's snack is listed with its calories and protein.
3. **Swap** (circular arrows) replaces a meal instantly. Choose *Not this week*, *Never suggest it*, or *Just show me other options*.
4. **Heart** a meal to keep it in rotation; **rate** it after eating; **lock** a meal to keep it when you re-plan.
5. **Groceries** builds the list for the days you pick; **Share** sends it to any app. The box at the top says whether every fresh item gets used up. From the second week on, **Left from last week** lists what should still be in your fridge; tap **Don't have it** for anything you've used or tossed.
6. **Settings** has targets, meals, food rules, variety, add-ons and backups. **Groceries** sets your store, one or two shopping trips a week, how hard to plan around package sizes (*Off*, *Balanced* or *Strict*), and whether the freezer is OK to use.

Accuracy: when a recipe says "Serves 4", portions are in servings. For the most precise split, weigh the finished dish and divide it by the percentages shown on the recipe screen.

## Where the recipes come from, and how they're verified

| Dataset | What it has |
|---|---|
| [tastyR (CRAN)](https://cran.r-project.org/package=tastyR), scraped from allrecipes.com | title, URL, ingredients, per-serving calories/protein/carbs/fat, ratings, times, servings |
| ["Food Ingredients and Recipe Dataset"](https://github.com/josephrmartinez/recipe-dataset) (Kaggle), scraped from epicurious.com | title, page slug, ingredients, instructions |
| [USDA SR28](https://www.ars.usda.gov/) (public domain) | nutrients for ~8,800 foods, used for estimates and cross-checks |

Every file is pinned by SHA-256 in `pipeline/lib/sources.mjs`, so the database can be rebuilt byte-for-byte. Verification happens at four levels:

1. **Provenance.** Every recipe keeps its source URL; text is copied from the datasets as-is.
2. **Internal checks** at build time: recipes whose stated calories don't match 4·protein + 4·carbs + 9·fat are dropped (188), and Allrecipes recipes whose stated calories differ from a USDA estimate of their ingredients by more than 50% are kept out of plans (377). See `docs/DATA_REPORT.md`.
3. **Weekly backend check** (`.github/workflows/verify-recipes.yml`): loads each recipe's page in batches of 300, compares title and ingredients with the page's own recipe data, and commits the results to `app/src/main/assets/www/data/verification.json` and `docs/VERIFICATION.md`. Pages that are gone or now show a different recipe stop being planned. It obeys robots.txt and waits between requests. Run it by hand from **Actions → Check recipes against their sources → Run workflow** (you can raise the count). Results reach the app on the next build.
4. **On-device check** every time a recipe is planned or opened, using your phone's connection: same comparison, plus the publisher's current steps, photo, yield and (when the page lists it) nutrition. These override the dataset values.

Diet and allergy tags (vegetarian, gluten-free, shellfish and so on) are set from each recipe's ingredient lines, the same way for the built-in library and for recipes you import, and a verified page can add an allergen but never remove one. The rules catch plurals and run-together words like "crabmeat" and "anchovies", but they're word rules, not a lab test: if an allergy is serious, read the ingredient list before you cook.

Estimated nutrition (Epicurious) is calculated from the ingredient list with USDA data. Tested against 6,916 Allrecipes recipes with published values, the median calorie error is 12% and two in three land within 20% (`docs/ESTIMATOR_VALIDATION.md`). That's why plans use publisher numbers only by default; turn off **Settings → Food rules → Only recipes with publisher nutrition** to add the Epicurious recipes.

## How the planner works

For each day and each person it solves a small optimization: choose how many servings of each planned dish to eat (within sensible bounds per meal) and, if needed, up to two add-on foods, to minimise the squared percentage error on calories, protein, carbs and fat. Recipes for each slot are picked by a local search that scores that fit together with your likes, ratings, novelty and variety limits. A full week takes a few seconds on a phone; a swap well under one.

**Fresh groceries.** Every recipe's ingredient lines are matched to 72 perishables (herbs, greens, vegetables, citrus, dairy, meat and fish), so the app knows each meal needs, say, 57 g of spinach. For a candidate week it simulates the shopping: buy the smallest set of your store's packages that covers each item until it would spoil (FoodKeeper fridge times), use the oldest open package first, freeze meat and cheese you won't reach in time, and buy on the day only when nothing else works. Whatever would be thrown out, plus small penalties for leftovers that must be rushed next week, becomes a cost the planner adds to its score. While it builds the week it offers recipes that use what's already open, and afterwards it tries swaps and day changes that finish the packages, keeping any change only if the whole week scores better. Macros still come first: across 40 random households (`node scripts/fuzz-planner.mjs`), *Balanced* cut the waste score (roughly, packages' worth of fresh food thrown out or left to rush) by about two-thirds compared with *Off* and *Strict* by about three-quarters, while calorie accuracy stayed the same (about 2% average error in all three). Package sizes, fridge times and their sources are in `docs/STORE_SIZES.md`.

## For developers

```
app/src/main/assets/www/   the app (Preact + htm, plain ES modules, no build step)
  js/core/                 planner, solver, ingredient parser, shopping list, perishables, JSON-LD reader (pure JS)
  js/ui/                   screens and components
  data/                    generated recipe database (recipes.json + details/*.json)
app/src/main/java/...      MainActivity.java: WebView shell, asset server, page fetcher, share/backup bridge
pipeline/                  Node scripts that build and check the recipe database
tests/                     unit tests (node --test) and a headless-Chrome UI test
```

- Rebuild the database: `node pipeline/fetch-sources.mjs && node pipeline/build-data.mjs`
- Store sizes and shelf lives live in `js/core/perishables.js`; after editing, `node pipeline/build-data.mjs` (or `--sizes-only` for just `docs/STORE_SIZES.md`)
- Planner sweep: `node scripts/fuzz-planner.mjs` (prefix `GROCERIES=off` to compare without package planning)
- Re-check the estimator: `node pipeline/validate-estimator.mjs`
- Unit tests: `node --test tests/*.test.mjs`
- UI test (Python Playwright + Chrome): `python3 tests/ui/smoke.py`
- Try the app in a desktop browser: `python3 -m http.server -d app/src/main/assets/www 8000`, then open http://localhost:8000 (source checks and link imports only work in the Android app).
- Android build locally: open the folder in Android Studio, or run `./gradlew assembleRelease` (JDK 17).

## Personal use

The recipe text and photos belong to their publishers (Allrecipes, Epicurious, and any site you import from). This app links back to every original. Keep the repository private and don't redistribute the APK.
