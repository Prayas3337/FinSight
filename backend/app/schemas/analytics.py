from decimal import Decimal

from pydantic import BaseModel, Field


class BudgetWrite(BaseModel):
    category: str = Field(min_length=1, max_length=64)
    monthly_limit: Decimal = Field(gt=0, max_digits=14, decimal_places=2)


class BudgetRead(BudgetWrite):
    id: int


class Overview(BaseModel):
    income: Decimal
    expenditure: Decimal
    net_savings: Decimal
    savings_rate: float | None
    transaction_count: int


class MonthlyPoint(BaseModel):
    month: str
    income: Decimal
    expenditure: Decimal


class CategoryTotal(BaseModel):
    category: str
    expenditure: Decimal
