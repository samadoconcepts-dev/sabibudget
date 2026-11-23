from decimal import Decimal
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.entities import Budget, Category, Transaction, SavingsGoal, GoalContribution

EXPENSE_CATEGORIES = ["Food & groceries","Transportation","Rent & housing","Utilities","Airtime & data","Shopping","Health","Education","Entertainment","Personal care","Family","Savings","Debt repayment","Other"]
INCOME_CATEGORIES = ["Salary","Business income","Freelance","Investments","Gifts","Other income"]

async def seed_categories(db: AsyncSession, user_id):
    for name in EXPENSE_CATEGORIES:
        db.add(Category(user_id=user_id, name=name, kind="expense", is_default=True))
    for name in INCOME_CATEGORIES:
        db.add(Category(user_id=user_id, name=name, kind="income", is_default=True))
    await db.flush()

async def check_category(db: AsyncSession, user_id, category_id, kind: str | None = None):
    if category_id is None: return None
    query = select(Category).where(Category.id == category_id, Category.user_id == user_id)
    if kind: query = query.where(Category.kind == kind)
    category = await db.scalar(query)
    if category is None: raise ValueError("Category does not belong to this account or has the wrong type.")
    return category

async def budget_actual(db: AsyncSession, user_id, budget: Budget):
    query = select(func.coalesce(func.sum(Transaction.amount), 0)).where(Transaction.user_id == user_id, Transaction.type == "expense", Transaction.occurred_at >= budget.period_start, Transaction.occurred_at <= budget.period_end)
    if budget.category_id is not None: query = query.where(Transaction.category_id == budget.category_id)
    value = await db.scalar(query)
    return Decimal(str(value or 0))

async def goal_total(db: AsyncSession, goal: SavingsGoal):
    value = await db.scalar(select(func.coalesce(func.sum(GoalContribution.amount), 0)).where(GoalContribution.goal_id == goal.id))
    return Decimal(str(value or 0))
