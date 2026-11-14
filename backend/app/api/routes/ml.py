from datetime import date
from decimal import Decimal

import numpy as np
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Transaction
from app.services.ml_inference import classify, forecast, score_anomalies

router = APIRouter(prefix="/ml", tags=["machine learning"])


class ClassificationRequest(BaseModel):
    descriptions: list[str] = Field(min_length=1, max_length=100)


@router.post("/classify")
def classify_descriptions(body: ClassificationRequest):
    return {"predictions": [classify(description.strip()) if description.strip() else {
        "status": "needs_review", "category": None, "confidence": None,
        "message": "Description is empty."} for description in body.descriptions]}


@router.get("/forecast")
def expense_forecast():
    return forecast()


@router.get("/anomalies")
def anomalies(db: Session = Depends(get_db)):
    transactions = db.scalars(select(Transaction).where(Transaction.type == "expense").order_by(Transaction.date.desc())).all()
    rows = []
    for tx in transactions:
        rows.append({
            "transaction_id": tx.id,
            "date": tx.date.isoformat(),
            "description": tx.description,
            "amount": tx.amount,
            "log_amount": float(np.log1p(float(tx.amount))),
            "weekday": tx.date.weekday(),
            "month": tx.date.month,
            "Category": tx.category or "Uncategorized",
        })
    return score_anomalies(rows)
