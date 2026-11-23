from datetime import date, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from typing import Literal
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import Transaction, User, Category, Budget, ActivityEvent
from app.services.finance import budget_actual

router=APIRouter(prefix="/analytics",tags=["Analytics"])


class UiEventIn(BaseModel):
    event_name: Literal["ui.tab_view"]
    area: Literal["Home", "Activity", "Insights", "Reports", "Plan", "Goals", "Bills", "Connect", "Team", "Profile", "Help"]


@router.post("/events", status_code=202)
async def record_ui_event(data: UiEventIn, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Record a small allow-listed UI event; no user-entered values are accepted."""
    db.add(ActivityEvent(
        user_id=user.id,
        event_name=data.event_name,
        area=data.area,
        method="CLIENT",
        route=f"ui:{data.area}",
        status_code=200,
        duration_ms=0,
    ))
    await db.commit()
    return {"ok": True}



@router.get("/overview")
async def overview(user:User=Depends(current_user),db:AsyncSession=Depends(get_db),date_from:date|None=None,date_to:date|None=None):
    today=date.today(); start=date_from or today.replace(day=1); end=date_to or today
    rows=(await db.scalars(select(Transaction).where(Transaction.user_id==user.id,Transaction.occurred_at>=start,Transaction.occurred_at<=end))).all()
    income=sum((r.amount for r in rows if r.type=="income"),Decimal("0"))
    expenses=sum((r.amount for r in rows if r.type=="expense"),Decimal("0"))
    budgets=(await db.scalars(select(Budget).where(Budget.user_id==user.id,Budget.period_start<=end,Budget.period_end>=start))).all()
    budget_usage=[]
    for budget in budgets:
        actual=await budget_actual(db,user.id,budget)
        budget_usage.append({"budget_id":budget.id,"amount":budget.amount,"actual":actual,"remaining":max(Decimal("0"),budget.amount-actual)})
    return {"period":{"from":start,"to":end},"income":income,"expenses":expenses,"net":income-expenses,"recorded_balance":income-expenses,"transaction_count":len(rows),"budgets":budget_usage}

@router.get("/spending")
async def spending(user:User=Depends(current_user),db:AsyncSession=Depends(get_db),date_from:date|None=None,date_to:date|None=None):
    today=date.today(); start=date_from or today.replace(day=1); end=date_to or today
    stmt=select(Category.name,func.sum(Transaction.amount)).join(Category,Category.id==Transaction.category_id,isouter=True).where(Transaction.user_id==user.id,Transaction.type=="expense",Transaction.occurred_at>=start,Transaction.occurred_at<=end).group_by(Category.name).order_by(func.sum(Transaction.amount).desc())
    rows=(await db.execute(stmt)).all()
    total=sum((Decimal(str(row[1] or 0)) for row in rows),Decimal("0"))
    return {"period":{"from":start,"to":end},"items":[{"category":name or "Other","amount":amount,"share_percent":round(float(Decimal(str(amount or 0))/total*100),1) if total else 0} for name,amount in rows]}

@router.get("/income")
async def income(user:User=Depends(current_user),db:AsyncSession=Depends(get_db),date_from:date|None=None,date_to:date|None=None):
    today=date.today(); start=date_from or today.replace(day=1); end=date_to or today
    value=await db.scalar(select(func.coalesce(func.sum(Transaction.amount),0)).where(Transaction.user_id==user.id,Transaction.type=="income",Transaction.occurred_at>=start,Transaction.occurred_at<=end))
    return {"period":{"from":start,"to":end},"total":Decimal(str(value or 0))}

@router.get("/categories")
async def categories(user:User=Depends(current_user),db:AsyncSession=Depends(get_db),date_from:date|None=None,date_to:date|None=None):
    return await spending(user,db,date_from,date_to)

@router.get("/trends")
async def trends(user:User=Depends(current_user),db:AsyncSession=Depends(get_db),months:int=Query(6,ge=1,le=24)):
    end=date.today(); start=(end.replace(day=1)-timedelta(days=months*31)).replace(day=1)
    rows=(await db.scalars(select(Transaction).where(Transaction.user_id==user.id,Transaction.occurred_at>=start,Transaction.occurred_at<=end))).all()
    totals={}
    for row in rows:
        key=row.occurred_at.strftime("%Y-%m")
        item=totals.setdefault(key,{"income":Decimal("0"),"expenses":Decimal("0")})
        item["income" if row.type=="income" else "expenses"]+=row.amount
    return {"items":[{"month":key,"income":v["income"],"expenses":v["expenses"],"net":v["income"]-v["expenses"]} for key,v in sorted(totals.items())]}
