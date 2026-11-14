# ML data and training workflow

No transaction dataset or model artifact is included. This is deliberate: no labelled dataset has been selected or licensed, and fabricated examples would make evaluation meaningless. Until a classifier is trained on an approved dataset, ML inference reports `model_unavailable`; the importer then uses conservative phrase matches for a small set of recognizable descriptions and leaves unfamiliar expenses unassigned. Phrase matches are deterministic fallbacks, not AI predictions or measured model confidence.

## Model A: text classification

Obtain a transaction-description dataset whose license permits the intended use. Keep its original license and source documentation outside private user data. Map labels into the eight FinSight categories and review mapping decisions. The training CSV must have `Description,Category` columns and at least eight labelled rows per represented category so stratified train, validation, and test sets can be formed. Run from `ml/`:

```powershell
pip install -r requirements.txt
python train_classifier.py --input C:/private-data/labelled-transactions.csv --output artifacts
```

The script creates `classifier.joblib` and `classifier_metrics.json`. It uses a stratified train/validation/test split: train fits the TF-IDF + Logistic Regression pipeline, validation selects a confidence threshold at a minimum 50% coverage, and the untouched test split reports per-class/overall precision, recall, F1 and a confusion matrix. Low confidence becomes a review suggestion. Inspect class counts and metrics before distributing an artifact; scores from one dataset are not a guarantee for another user's transactions.

## Model B: expense forecast

Run `python train_forecast.py --input C:/private-data/transactions.csv --output artifacts/forecast.joblib` with `Date,Amount,Type` columns and at least six consecutive calendar months with expense activity. The script aggregates by month, evaluates the last one or two months chronologically, reports MAE/RMSE and actual-versus-predicted holdout values, then fits the baseline on the available series to estimate the next month. Ambiguous dates and gaps between expense months are rejected instead of filled with invented zero-spend months. It is a simple trend baseline and can be unstable. Input coverage must still be reviewed; missing transaction exports can look like low-spend months.

## Model C: anomaly review

Run `python train_anomaly.py --input C:/private-data/categorized-transactions.csv --output artifacts/anomaly.joblib` with `Date,Description,Amount,Type,Category` and at least 20 valid expense rows. It encodes category and scales log amount, weekday, and month for Isolation Forest. The stored 95th-percentile training score marks candidates for review. Flags are not evidence of fraud.

## Installing artifacts

The API reads artifacts from `FINSIGHT_ARTIFACT_DIR` (default `ml/artifacts`) during startup. Restart the API after installing or replacing artifacts. Keep private data and generated `.joblib` files out of source control unless their provenance and redistribution rights permit sharing. Do not retrain on every request.
