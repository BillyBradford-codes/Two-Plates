# Nutrition estimator validation

Compared USDA-based estimates with Allrecipes' published per-serving nutrition for 6916 meal-type recipes.
Error = |estimate − stated| / stated (per serving).

## All recipes — n=6916

| Nutrient | median error | 75th pct | 90th pct | within ±10% | within ±20% | mean bias |
|---|---|---|---|---|---|---|
| Calories | 12.0% | 25.8% | 45.5% | 44.3% | 67.0% | +0.1% |
| Protein | 13.8% | 30.4% | 55.1% | 41.6% | 62.4% | +3.6% |
| Carbs | 11.5% | 29.7% | 63.5% | 46.0% | 65.1% | -2.0% |
| Fat | 16.2% | 35.7% | 63.7% | 36.5% | 56.4% | +4.7% |

## High-confidence (≥90% of ingredient weight matched and ≥85% of lines) — n=6649

| Nutrient | median error | 75th pct | 90th pct | within ±10% | within ±20% | mean bias |
|---|---|---|---|---|---|---|
| Calories | 11.5% | 24.9% | 43.8% | 45.4% | 68.2% | +1.2% |
| Protein | 13.3% | 29.1% | 52.4% | 42.5% | 63.4% | +5.0% |
| Carbs | 11.1% | 28.2% | 59.2% | 47.0% | 66.3% | -0.8% |
| Fat | 15.8% | 34.9% | 62.7% | 37.0% | 57.0% | +5.7% |
