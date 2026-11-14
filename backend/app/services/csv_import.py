import csv
import hashlib
import io
import json
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ImportBatch, Transaction
from app.services.ml_inference import classify
from app.services.category_fallback import fallback_category

REQUIRED_COLUMNS = {"Date", "Description", "Amount", "Type"}


def parse_date(value: str) -> date:
    raw = value.strip()
    try:
        return date.fromisoformat(raw)
    except ValueError:
        pass
    # The slash convention is explicitly day-first. Reject cases that could
    # also be interpreted month-first instead of silently choosing a date.
    if "/" in raw:
        parts = raw.split("/")
        if len(parts) == 3:
            try:
                first, second = int(parts[0]), int(parts[1])
                if first <= 12 and second <= 12:
                    raise ValueError("Ambiguous slash date; use YYYY-MM-DD")
                return datetime.strptime(raw, "%d/%m/%Y").date()
            except ValueError as exc:
                if "Ambiguous slash date" in str(exc):
                    raise
    raise ValueError("Date must use YYYY-MM-DD or DD/MM/YYYY (ambiguous slash dates are rejected)")


def parse_amount(value: str) -> Decimal:
    try:
        amount = Decimal(value.strip().replace(",", "").replace("$", "").replace("₹", ""))
    except (InvalidOperation, AttributeError):
        raise ValueError("Amount must be a valid number") from None
    if not amount.is_finite() or amount == 0:
        raise ValueError("Amount must be a finite non-zero number")
    try:
        normalized = abs(amount).quantize(Decimal("0.01"))
    except InvalidOperation:
        raise ValueError("Amount exceeds the supported precision") from None
    if normalized >= Decimal("1000000000000"):
        raise ValueError("Amount exceeds the supported precision")
    return normalized


def make_dedupe_key(tx_date: date, description: str, amount: Decimal, tx_type: str) -> str:
    normalized = "|".join((tx_date.isoformat(), " ".join(description.casefold().split()), f"{amount:.2f}", tx_type))
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def import_csv(db: Session, filename: str, content: bytes) -> dict:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValueError("CSV must be UTF-8 encoded") from None
    reader = csv.DictReader(io.StringIO(text, newline=""))
    headers = set(reader.fieldnames or [])
    missing = sorted(REQUIRED_COLUMNS - headers)
    if missing:
        raise ValueError(f"Missing required CSV columns: {', '.join(missing)}")

    batch = ImportBatch(filename=filename[:255], total_rows=0)
    db.add(batch)
    db.flush()

    errors: list[dict] = []
    accepted = duplicates = 0
    seen: set[str] = set()
    for row_num, row in enumerate(reader, start=2):
        batch.total_rows += 1
        try:
            tx_date = parse_date(row.get("Date") or "")
            description = " ".join((row.get("Description") or "").split())
            if not description:
                raise ValueError("Description is required")
            if len(description) > 500:
                raise ValueError("Description must be 500 characters or fewer")
            amount = parse_amount(row.get("Amount") or "")
            tx_type = (row.get("Type") or "").strip().casefold()
            if tx_type not in {"income", "expense"}:
                raise ValueError("Type must be income or expense")
            key = make_dedupe_key(tx_date, description, amount, tx_type)
            if key in seen or db.scalar(select(Transaction.id).where(Transaction.dedupe_key == key)):
                duplicates += 1
                seen.add(key)
                continue
            seen.add(key)
            prediction = classify(description) if tx_type == "expense" else {
                "status": "skip", "category": None, "confidence": None,
            }
            predicted_category = prediction.get("category") if prediction.get("status") == "predicted" else None
            rule_category = fallback_category(description, tx_type) if not predicted_category else None
            category = predicted_category or rule_category
            db.add(Transaction(date=tx_date, description=description, amount=amount,
                               type=tx_type, category=category,
                               category_source="model" if predicted_category else "rule" if rule_category else "unassigned",
                               classification_confidence=prediction.get("confidence") if predicted_category else None if rule_category else prediction.get("confidence"),
                               import_batch_id=batch.id, dedupe_key=key))
            accepted += 1
        except ValueError as exc:
            errors.append({"row": row_num, "reason": str(exc)})

    batch.accepted_rows = accepted
    batch.rejected_rows = len(errors)
    batch.duplicate_rows = duplicates
    batch.validation_summary = json.dumps({"errors": errors}, ensure_ascii=False)
    db.commit()
    return {"batch_id": batch.id, "filename": batch.filename, "total_rows": batch.total_rows,
            "accepted_rows": accepted, "rejected_rows": len(errors), "duplicate_rows": duplicates,
            "errors": errors}
