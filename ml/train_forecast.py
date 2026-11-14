"""Train an offline monthly expense Linear Regression baseline from CSV."""
import argparse
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error
from data_utils import parse_training_date


def prepare_monthly(input_path: Path) -> pd.Series:
    df = pd.read_csv(input_path)
    required = {"Date", "Amount", "Type"}
    if not required.issubset(df.columns):
        raise ValueError("Input CSV must include Date, Amount, and Type")
    df["Date"] = pd.to_datetime(df["Date"].map(parse_training_date), errors="coerce")
    df["Amount"] = pd.to_numeric(df["Amount"].astype(str).str.replace(r"[^0-9.\-]", "", regex=True), errors="coerce").abs()
    df["Type"] = df["Type"].astype(str).str.strip().str.casefold()
    df = df.dropna(subset=["Date", "Amount"])
    df = df[(df["Amount"] > 0) & df["Type"].eq("expense")]
    monthly = df.set_index("Date")["Amount"].resample("MS").sum(min_count=1)
    return monthly


def train(input_path: Path, output_path: Path) -> dict:
    monthly = prepare_monthly(input_path)
    if monthly.isna().any():
        raise ValueError("Expense history has empty months between the first and last expense. Confirm complete monthly coverage before forecasting.")
    if len(monthly) < 6:
        raise ValueError("At least 6 calendar months of expense history are required")
    values = monthly.to_numpy(dtype=float)
    steps = np.arange(len(values)).reshape(-1, 1)
    holdout = 2 if len(values) >= 8 else 1
    model = LinearRegression().fit(steps[:-holdout], values[:-holdout])
    evaluation = model.predict(steps[-holdout:])
    evaluation_rows = [
        {"month": monthly.index[index].strftime("%Y-%m"), "actual": float(values[index]),
         "predicted": float(prediction)}
        for index, prediction in zip(range(len(values) - holdout, len(values)), evaluation)
    ]
    metrics = {"mae": float(mean_absolute_error(values[-holdout:], evaluation)),
               "rmse": float(np.sqrt(mean_squared_error(values[-holdout:], evaluation))),
               "holdout_months": holdout, "history_months": len(values)}
    final_model = LinearRegression().fit(steps, values)
    prediction = float(final_model.predict(np.array([[len(values)]]))[0])
    output_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": final_model, "next_month": str((monthly.index[-1] + pd.offsets.MonthBegin()).date()),
                 "prediction": prediction, "metrics": metrics, "evaluation": evaluation_rows,
                 "history_months": len(values)}, output_path)
    return {"next_month": str((monthly.index[-1] + pd.offsets.MonthBegin()).date()),
            "prediction": prediction, "metrics": metrics, "evaluation": evaluation_rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, required=True, help="CSV with Date, Amount, Type")
    parser.add_argument("--output", type=Path, default=Path("artifacts/forecast.joblib"))
    args = parser.parse_args()
    print(train(args.input, args.output))
