from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models import ImportBatch, Transaction
from app.schemas.imports import ImportResult
from app.schemas.transaction import CategoryUpdate, TransactionPage, TransactionRead
from app.services.csv_import import import_csv
from app.services.category_fallback import fallback_category
from app.services.ml_inference import classify

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.delete("")
def clear_transaction_data(db: Session = Depends(get_db)):
    transaction_count = db.scalar(select(func.count()).select_from(Transaction)) or 0
    batch_count = db.scalar(select(func.count()).select_from(ImportBatch)) or 0
    db.execute(delete(Transaction))
    db.execute(delete(ImportBatch))
    db.commit()
    return {"deleted_transactions": transaction_count, "deleted_import_batches": batch_count}


@router.post("/auto-categorize")
def auto_categorize_unassigned(db: Session = Depends(get_db)):
    records = db.scalars(select(Transaction).where(Transaction.category.is_(None))).all()
    categorized = model_categorized = rule_categorized = 0
    for transaction in records:
        prediction = classify(transaction.description) if transaction.type == "expense" else {
            "status": "skip", "category": None, "confidence": None,
        }
        category = prediction.get("category") if prediction.get("status") == "predicted" else None
        if category:
            transaction.category = category
            transaction.category_source = "model"
            transaction.classification_confidence = prediction.get("confidence")
            model_categorized += 1
        else:
            category = fallback_category(transaction.description, transaction.type)
            if category:
                transaction.category = category
                transaction.category_source = "rule"
                transaction.classification_confidence = None
                rule_categorized += 1
        if transaction.category:
            categorized += 1
    db.commit()
    return {"total_uncategorized": len(records), "categorized": categorized,
            "model_categorized": model_categorized, "rule_categorized": rule_categorized,
            "still_uncategorized": len(records) - categorized}


@router.post("/import", response_model=ImportResult)
async def upload_transactions(file: UploadFile = File(...), db: Session = Depends(get_db)):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=422, detail="Upload a .csv file")
    content = await file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        limit_mb = max(1, settings.max_upload_bytes // (1024 * 1024))
        raise HTTPException(status_code=413, detail=f"CSV exceeds the {limit_mb} MB upload limit")
    try:
        return import_csv(db, file.filename, content)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("", response_model=TransactionPage)
def list_transactions(
    search: str | None = None,
    category: str | None = None,
    tx_type: str | None = Query(default=None, alias="type", pattern="^(income|expense)$"),
    date_from: str | None = None,
    date_to: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    filters = []
    if search:
        filters.append(or_(Transaction.description.ilike(f"%{search[:100]}%"), Transaction.category.ilike(f"%{search[:100]}%")))
    if category:
        filters.append(Transaction.category == category)
    if tx_type:
        filters.append(Transaction.type == tx_type)
    for name, value, op in (("date_from", date_from, "ge"), ("date_to", date_to, "le")):
        if value:
            from datetime import date
            try:
                parsed = date.fromisoformat(value)
            except ValueError:
                raise HTTPException(status_code=422, detail=f"{name} must be YYYY-MM-DD") from None
            filters.append(Transaction.date >= parsed if op == "ge" else Transaction.date <= parsed)
    total = db.scalar(select(func.count()).select_from(Transaction).where(*filters)) or 0
    records = db.scalars(select(Transaction).where(*filters).order_by(Transaction.date.desc(), Transaction.id.desc()).limit(limit).offset(offset)).all()
    return {"items": records, "total": total, "limit": limit, "offset": offset}


@router.patch("/{transaction_id}/category", response_model=TransactionRead)
def update_category(transaction_id: int, body: CategoryUpdate, db: Session = Depends(get_db)):
    transaction = db.get(Transaction, transaction_id)
    if transaction is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    transaction.category = body.category.strip() if body.category and body.category.strip() else None
    transaction.category_source = "manual" if transaction.category else "unassigned"
    transaction.classification_confidence = None
    db.commit()
    db.refresh(transaction)
    return transaction
