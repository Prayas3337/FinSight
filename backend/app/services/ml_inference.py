from functools import lru_cache
import logging
import os
from pathlib import Path

import joblib
import pandas as pd

ARTIFACT_DIR = Path(os.getenv("FINSIGHT_ARTIFACT_DIR", Path(__file__).resolve().parents[3] / "ml" / "artifacts"))


@lru_cache(maxsize=3)
def load_artifact(name: str):
    path = ARTIFACT_DIR / name
    if not path.exists():
        return None
    try:
        return joblib.load(path)
    except Exception as exc:
        logging.warning("Could not load ML artifact %s: %s", path, exc)
        return None


def warm_artifacts():
    for name in ("classifier.joblib", "forecast.joblib", "anomaly.joblib"):
        load_artifact(name)


def classify(description: str) -> dict:
    bundle = load_artifact("classifier.joblib")
    if bundle is None:
        return {"status": "model_unavailable", "category": None, "confidence": None,
                "message": "Train and install the classifier artifact before requesting predictions."}
    pipeline = bundle["pipeline"]
    probabilities = pipeline.predict_proba([description])[0]
    index = int(probabilities.argmax())
    confidence = float(probabilities[index])
    category = str(pipeline.classes_[index])
    threshold = float(bundle.get("confidence_threshold", 1.0))
    if confidence < threshold:
        return {"status": "needs_review", "category": None, "suggested_category": category,
                "confidence": confidence, "threshold": threshold}
    return {"status": "predicted", "category": category, "confidence": confidence, "threshold": threshold}


def forecast() -> dict:
    bundle = load_artifact("forecast.joblib")
    if bundle is None:
        return {"status": "insufficient_history", "forecast": None,
                "message": "No trained forecast is available. Train from at least six calendar months of expenses."}
    prediction = float(bundle["prediction"])
    if prediction < 0:
        return {"status": "unavailable", "forecast": None,
                "message": "The linear baseline produced a negative estimate; no forecast is shown."}
    return {"status": "available", "month": bundle["next_month"], "forecast": round(prediction, 2),
            "metrics": bundle["metrics"], "evaluation": bundle.get("evaluation", []),
            "history_months": bundle["history_months"]}


def score_anomalies(rows: list[dict]) -> dict:
    bundle = load_artifact("anomaly.joblib")
    if bundle is None:
        return {"status": "model_unavailable", "items": [],
                "message": "Train and install the Isolation Forest artifact before reviewing unusual spending."}
    if not rows:
        return {"status": "available", "items": []}
    frame = pd.DataFrame(rows)
    model = bundle["model"]
    scores = -model.decision_function(frame)
    threshold = float(bundle["score_threshold"])
    return {"status": "available", "items": [
        {"transaction_id": int(row["transaction_id"]), "date": row["date"],
         "description": row["description"], "amount": str(row["amount"]),
         "category": row["Category"], "anomaly_score": float(score),
         "flagged_for_review": bool(score >= threshold)}
        for row, score in zip(rows, scores)
    ], "score_threshold": threshold,
       "notice": "These model scores mark unusual spending patterns for review; they are not fraud findings."}
