from datetime import date
from decimal import Decimal
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, or_
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import Budget, User
from app.schemas.common import BudgetIn
from app.services.finance import budget_actual, check_category

router = APIRouter(prefix="/budgets", tags=["Budgets"])

class BudgetPatch(BaseModel):
    amount: Decimal | None = Field(default=None,gt=0,max_digits=14,decimal_places=2)
    category_id: UUID | None = None
    period_start: date | None = None
    period_end: date | None = None
    warning_threshold: int | None = Field(default=None,ge=1,le=100)

async def output(db,user,row):
    actual=await budget_actual(db,user.id,row)
    return {"id":row.id,"category_id":row.category_id,"amount":row.amount,"period_start":row.period_start,"period_end":row.period_end,"actual_spending":actual,"remaining":max(Decimal("0"),row.amount-actual),"percentage_used":round(float(actual/row.amount*100),2) if row.amount else 0,"warning_threshold":row.warning_threshold}

@router.get("")
async def list_budgets(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    rows=(await db.scalars(select(Budget).where(Budget.user_id==user.id).order_by(Budget.period_start.desc()))).all()
    return {"items":[await output(db,user,row) for row in rows]}

@router.post("",status_code=201)
async def create_budget(data:BudgetIn,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    if data.period_end<data.period_start: raise HTTPException(422,"period_end must not be earlier than period_start")
    try: await check_category(db,user.id,data.category_id,"expense")
    except ValueError as exc: raise HTTPException(422,str(exc))
    overlap=await db.scalar(select(Budget.id).where(Budget.user_id==user.id,Budget.category_id.is_(None) if data.category_id is None else Budget.category_id==data.category_id,Budget.period_start<=data.period_end,Budget.period_end>=data.period_start))
    if overlap: raise HTTPException(409,"An overlapping budget already exists for this category and period.")
    row=Budget(user_id=user.id,**data.model_dump()); db.add(row); await db.commit(); await db.refresh(row)
    return await output(db,user,row)

@router.get("/{budget_id}")
async def get_budget(budget_id:UUID,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Budget).where(Budget.id==budget_id,Budget.user_id==user.id))
    if row is None: raise HTTPException(404,"Budget not found.")
    return await output(db,user,row)

@router.patch("/{budget_id}")
async def patch_budget(budget_id:UUID,data:BudgetPatch,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Budget).where(Budget.id==budget_id,Budget.user_id==user.id))
    if row is None: raise HTTPException(404,"Budget not found.")
    changes=data.model_dump(exclude_unset=True)
    category_id=changes.get("category_id",row.category_id)
    start=changes.get("period_start",row.period_start); end=changes.get("period_end",row.period_end)
    if end<start: raise HTTPException(422,"Invalid budget period.")
    try: await check_category(db,user.id,category_id,"expense")
    except ValueError as exc: raise HTTPException(422,str(exc))
    overlap=await db.scalar(select(Budget.id).where(Budget.user_id==user.id,Budget.id!=row.id,Budget.category_id.is_(None) if category_id is None else Budget.category_id==category_id,Budget.period_start<=end,Budget.period_end>=start))
    if overlap: raise HTTPException(409,"An overlapping budget already exists for this category and period.")
    for key,value in changes.items(): setattr(row,key,value)
    await db.commit(); await db.refresh(row); return await output(db,user,row)

@router.delete("/{budget_id}",status_code=204)
async def delete_budget(budget_id:UUID,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Budget).where(Budget.id==budget_id,Budget.user_id==user.id))
    if row is None: raise HTTPException(404,"Budget not found.")
    await db.delete(row); await db.commit(); return None
