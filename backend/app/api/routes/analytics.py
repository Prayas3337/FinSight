from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import Budget, Transaction
from app.schemas.analytics import BudgetRead, BudgetWrite, CategoryTotal, MonthlyPoint, Overview

router = APIRouter(tags=["analytics"])


def totals(db: Session):
    income = db.scalar(
        select(func.coalesce(func.sum(Transaction.amount), 0)).where(Transaction.type == "income")
    )
    expenditure = db.scalar(
        select(func.coalesce(func.sum(Transaction.amount), 0)).where(Transaction.type == "expense")
    )
    transaction_count = db.scalar(select(func.count(Transaction.id))) or 0
    return Decimal(str(income or 0)), Decimal(str(expenditure or 0)), transaction_count


@router.get("/analytics/overview", response_model=Overview)
def overview(db: Session = Depends(get_db)):
    income, expenditure, transaction_count = totals(db)
    net = income - expenditure
    return {"income": income, "expenditure": expenditure, "net_savings": net,
            "savings_rate": float(net / income * 100) if income else None,
            "transaction_count": transaction_count}


@router.get("/analytics/monthly", response_model=list[MonthlyPoint])
def monthly(db: Session = Depends(get_db)):
    txs = db.scalars(select(Transaction).order_by(Transaction.date)).all()
    buckets: dict[str, dict[str, Decimal]] = defaultdict(lambda: {"income": Decimal("0"), "expense": Decimal("0")})
    for tx in txs:
        key = tx.date.strftime("%Y-%m")
        buckets[key][tx.type] += tx.amount
    return [{"month": month, "income": values["income"], "expenditure": values["expense"]}
            for month, values in sorted(buckets.items())]


@router.get("/analytics/categories", response_model=list[CategoryTotal])
def categories(month: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"), db: Session = Depends(get_db)):
    sums: dict[str, Decimal] = defaultdict(Decimal)
    statement = select(Transaction).where(Transaction.type == "expense")
    if month:
        try:
            month_start = date.fromisoformat(f"{month}-01")
        except ValueError:
            raise HTTPException(status_code=422, detail="month must be a valid YYYY-MM") from None
        month_end = (month_start.replace(day=28) + timedelta(days=4)).replace(day=1)
        statement = statement.where(Transaction.date >= month_start, Transaction.date < month_end)
    for tx in db.scalars(statement).all():
        sums[tx.category or "Uncategorized"] += tx.amount
    return [{"category": category, "expenditure": amount}
            for category, amount in sorted(sums.items(), key=lambda item: item[1], reverse=True)]


@router.get("/budgets", response_model=list[BudgetRead])
def list_budgets(db: Session = Depends(get_db)):
    return db.scalars(select(Budget).order_by(Budget.category)).all()


@router.put("/budgets/{category}", response_model=BudgetRead)
def put_budget(category: str, body: BudgetWrite, db: Session = Depends(get_db)):
    if category != body.category:
        raise HTTPException(status_code=422, detail="Path category must match request category")
    budget = db.scalar(select(Budget).where(Budget.category == category))
    if budget is None:
        budget = Budget(category=category, monthly_limit=body.monthly_limit)
        db.add(budget)
    else:
        budget.monthly_limit = body.monthly_limit
    db.commit()
    db.refresh(budget)
    return budget


@router.get("/insights")
def insights(db: Session = Depends(get_db)):
    today = date.today()
    this_month = today.strftime("%Y-%m")
    previous_month_date = today.replace(day=1) - timedelta(days=1)
    previous_month = previous_month_date.strftime("%Y-%m")
    txs = db.scalars(select(Transaction).where(Transaction.type == "expense")).all()
    current_total = sum((tx.amount for tx in txs if tx.date.strftime("%Y-%m") == this_month), Decimal("0"))
    previous_total = sum((tx.amount for tx in txs if tx.date.strftime("%Y-%m") == previous_month), Decimal("0"))
    category_totals: dict[str, Decimal] = defaultdict(Decimal)
    current_categories: dict[str, Decimal] = defaultdict(Decimal)
    for tx in txs:
        name = tx.category or "Uncategorized"
        category_totals[name] += tx.amount
        if tx.date.strftime("%Y-%m") == this_month:
            current_categories[name] += tx.amount
    items = []
    if category_totals:
        top = max(category_totals, key=category_totals.get)
        items.append({"kind": "highest_spending_category", "category": top,
                      "amount": str(category_totals[top]), "period": "all_time"})
    if previous_total > 0:
        delta_pct = float((current_total - previous_total) / previous_total * 100)
        items.append({"kind": "month_over_month", "current": str(current_total),
                      "previous": str(previous_total), "change_percent": round(delta_pct, 1),
                      "period": this_month})
    for budget in db.scalars(select(Budget)).all():
        spent = current_categories.get(budget.category, Decimal("0"))
        if spent > budget.monthly_limit:
            items.append({"kind": "budget_overspend", "category": budget.category,
                          "spent": str(spent), "budget": str(budget.monthly_limit),
                          "period": this_month})
    return {"items": items, "as_of": today.isoformat()}
