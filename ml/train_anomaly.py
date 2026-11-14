"""Train an offline Isolation Forest from imported transaction CSV rows."""
import argparse
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import IsolationForest
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from data_utils import parse_training_date


def train(input_path: Path, output_path: Path) -> dict:
    df = pd.read_csv(input_path)
    required = {"Date", "Description", "Amount", "Type", "Category"}
    if not required.issubset(df.columns):
        raise ValueError("Input CSV must include Date, Description, Amount, Type, and Category")
    df["Date"] = pd.to_datetime(df["Date"].map(parse_training_date), errors="coerce")
    df["Amount"] = pd.to_numeric(df["Amount"].astype(str).str.replace(r"[^0-9.\-]", "", regex=True), errors="coerce").abs()
    df["Type"] = df["Type"].astype(str).str.strip().str.casefold()
    df = df.dropna(subset=["Date", "Amount", "Category"])
    df = df[(df["Amount"] > 0) & df["Type"].eq("expense")].copy()
    if len(df) < 20:
        raise ValueError("At least 20 valid expense transactions are required for anomaly training")
    df["log_amount"] = np.log1p(df["Amount"])
    df["weekday"] = df["Date"].dt.weekday
    df["month"] = df["Date"].dt.month
    features = df[["log_amount", "weekday", "month", "Category"]]
    transform = ColumnTransformer([
        ("numeric", StandardScaler(), ["log_amount", "weekday", "month"]),
        ("category", OneHotEncoder(handle_unknown="ignore"), ["Category"]),
    ])
    model = Pipeline([("features", transform), ("isolation_forest", IsolationForest(
        n_estimators=200, contamination="auto", random_state=42))])
    model.fit(features)
    scores = -model.decision_function(features)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": model, "score_threshold": float(np.quantile(scores, 0.95)),
                 "training_rows": int(len(df)), "feature_version": 1}, output_path)
    return {"training_rows": int(len(df)), "score_threshold_95th_percentile": float(np.quantile(scores, 0.95))}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, required=True, help="Imported activity with a Category column")
    parser.add_argument("--output", type=Path, default=Path("artifacts/anomaly.joblib"))
    args = parser.parse_args()
    print(train(args.input, args.output))
