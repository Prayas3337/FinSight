from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict


class TransactionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    date: date
    description: str
    amount: Decimal
    type: Literal["income", "expense"]
    category: str | None
    category_source: str
    classification_confidence: float | None
    import_batch_id: int | None
    created_at: datetime


class TransactionPage(BaseModel):
    items: list[TransactionRead]
    total: int
    limit: int
    offset: int


class CategoryUpdate(BaseModel):
    category: Literal[
        "Food & Dining", "Shopping", "Transport", "Healthcare",
        "Entertainment", "Bills & Utilities", "Education", "Others",
    ] | None
