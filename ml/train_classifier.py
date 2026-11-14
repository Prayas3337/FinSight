"""Train and evaluate the transaction text classifier from a licensed CSV.

Expected columns: Description, Category. Training records are never bundled
with this repository; pass the approved dataset path explicitly.
"""
import argparse
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

CATEGORIES = ["Food & Dining", "Shopping", "Transport", "Healthcare", "Entertainment",
              "Bills & Utilities", "Education", "Others"]


def train(input_path: Path, output_dir: Path, random_state: int = 42) -> dict:
    data = pd.read_csv(input_path)
    if not {"Description", "Category"}.issubset(data.columns):
        raise ValueError("Dataset must include Description and Category columns")
    data = data[["Description", "Category"]].dropna()
    data["Description"] = data["Description"].astype(str).str.strip()
    data["Category"] = data["Category"].astype(str).str.strip()
    data = data[data["Description"].ne("")]
    unknown = sorted(set(data["Category"]) - set(CATEGORIES))
    if unknown:
        raise ValueError(f"Unmapped labels must be resolved before training: {unknown}")
    counts = data["Category"].value_counts()
    too_small = counts[counts < 8].index.tolist()
    if too_small:
        raise ValueError(f"At least eight labelled rows are needed per represented category: {too_small}")
    x_train, x_holdout, y_train, y_holdout = train_test_split(
        data["Description"], data["Category"], test_size=0.3,
        random_state=random_state, stratify=data["Category"],
    )
    x_validation, x_test, y_validation, y_test = train_test_split(
        x_holdout, y_holdout, test_size=0.5, random_state=random_state, stratify=y_holdout,
    )
    pipeline = Pipeline([
        ("tfidf", TfidfVectorizer(lowercase=True, strip_accents="unicode", ngram_range=(1, 2),
                                   sublinear_tf=True, max_features=100_000)),
        ("classifier", LogisticRegression(max_iter=1000, class_weight="balanced", random_state=random_state)),
    ])
    pipeline.fit(x_train, y_train)
    validation_predicted = pipeline.predict(x_validation)
    probabilities = pipeline.predict_proba(x_validation)
    confidence = probabilities.max(axis=1)
    labels = sorted(data["Category"].unique())
    # Threshold selection is confined to validation data. Held-out test data
    # remains untouched for the reported model evaluation.
    thresholds = [round(value / 100, 2) for value in range(30, 91, 5)]
    eligible = []
    for threshold in thresholds:
        selective = [guess if score >= threshold else "__review__"
                     for guess, score in zip(validation_predicted, confidence)]
        coverage = float(np.mean(confidence >= threshold))
        if coverage >= 0.5:
            eligible.append((f1_score(y_validation, selective, labels=labels, average="macro", zero_division=0), threshold))
    threshold = max(eligible)[1] if eligible else 1.0

    predicted = pipeline.predict(x_test)
    report = classification_report(y_test, predicted, labels=labels, output_dict=True, zero_division=0)
    metrics = {
        "rows_total": int(len(data)), "rows_train": int(len(x_train)),
        "rows_validation": int(len(x_validation)), "rows_test": int(len(x_test)),
        "labels": labels,
        "precision_macro": report["macro avg"]["precision"],
        "recall_macro": report["macro avg"]["recall"],
        "f1_macro": report["macro avg"]["f1-score"],
        "confidence_threshold": threshold,
        "classification_report": report,
        "confusion_matrix": {"labels": labels, "values": confusion_matrix(y_test, predicted, labels=labels).tolist()},
    }
    output_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump({"pipeline": pipeline, "labels": labels, "confidence_threshold": threshold}, output_dir / "classifier.joblib")
    (output_dir / "classifier_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    return metrics


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, required=True, help="Licensed labelled CSV path")
    parser.add_argument("--output", type=Path, default=Path("artifacts"))
    args = parser.parse_args()
    print(json.dumps(train(args.input, args.output), indent=2))
