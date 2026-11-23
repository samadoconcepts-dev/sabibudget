from datetime import date
from decimal import Decimal
from fastapi import APIRouter,Depends
from sqlalchemy import select,func,delete
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import User,Transaction,Category,Budget,Insight
from app.services.finance import budget_actual

router=APIRouter(prefix="/insights",tags=["Insights"])

async def generate(db,user):
    today=date.today(); start=today.replace(day=1)
    rows=(await db.scalars(select(Transaction).where(Transaction.user_id==user.id,Transaction.occurred_at>=start,Transaction.occurred_at<=today))).all()
    income=sum((r.amount for r in rows if r.type=="income"),Decimal("0"))
    expenses=sum((r.amount for r in rows if r.type=="expense"),Decimal("0"))
    items=[]
    if not rows:
        items.append(("Start with your first record","There are no transactions recorded for this month yet. Add income or expenses to unlock evidence-based insights.","activity","normal",{}))
    else:
        items.append(("Your recorded cash flow",f"You recorded ₦{income:,.2f} in income and ₦{expenses:,.2f} in expenses this month. Net recorded cash flow is ₦{income-expenses:,.2f}.","cash_flow","normal",{"income":str(income),"expenses":str(expenses),"net":str(income-expenses)}))
        stmt=select(Category.name,func.sum(Transaction.amount)).join(Category,Category.id==Transaction.category_id,isouter=True).where(Transaction.user_id==user.id,Transaction.type=="expense",Transaction.occurred_at>=start,Transaction.occurred_at<=today).group_by(Category.name).order_by(func.sum(Transaction.amount).desc())
        top=(await db.execute(stmt)).first()
        if top:
            items.append(("Largest spending category",f"{top[0] or 'Other'} is your largest recorded expense category this month at ₦{Decimal(str(top[1])):,.2f}.","spending","normal",{"category":top[0] or "Other","amount":str(top[1])}))
    budgets=(await db.scalars(select(Budget).where(Budget.user_id==user.id,Budget.period_start<=today,Budget.period_end>=today))).all()
    for budget in budgets:
        actual=await budget_actual(db,user.id,budget)
        pct=float(actual/budget.amount*100) if budget.amount else 0
        if pct>=budget.warning_threshold:
            items.append(("Budget needs attention",f"This budget has used {pct:.1f}% of its ₦{budget.amount:,.2f} limit. Recorded spending is ₦{actual:,.2f}.","budget","high" if pct>=100 else "warning",{"actual":str(actual),"limit":str(budget.amount),"percent":round(pct,1)}))
    await db.execute(delete(Insight).where(Insight.user_id==user.id,Insight.period_start==start))
    result=[]
    for title,description,kind,priority,figures in items:
        row=Insight(user_id=user.id,title=title,description=description,insight_type=kind,priority=priority,figures=figures,period_start=start,period_end=today)
        db.add(row); result.append(row)
    await db.commit()
    return result

@router.get("")
async def list_insights(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    rows=(await db.scalars(select(Insight).where(Insight.user_id==user.id).order_by(Insight.generated_at.desc()).limit(30))).all()
    return {"items":rows}

@router.post("/generate")
async def generate_insights(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    rows=await generate(db,user)
    return {"source":"deterministic_fallback","items":rows,"generated_count":len(rows)}
