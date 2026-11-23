from decimal import Decimal
from datetime import date
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import GoalContribution, SavingsGoal, User
from app.schemas.common import GoalIn, ContributionIn
from app.services.finance import goal_total

router=APIRouter(prefix="/savings-goals",tags=["Savings goals"])

class GoalPatch(BaseModel):
    name:str|None=Field(default=None,min_length=1,max_length=100)
    description:str|None=Field(default=None,max_length=1000)
    target_amount:Decimal|None=Field(default=None,gt=0,max_digits=14,decimal_places=2)
    target_date:date|None=None

async def output(db,row):
    current=await goal_total(db,row)
    return {"id":row.id,"name":row.name,"description":row.description,"target_amount":row.target_amount,"current_amount":current,"remaining_amount":max(Decimal("0"),row.target_amount-current),"target_date":row.target_date,"status":"completed" if current>=row.target_amount else row.status,"created_at":row.created_at}

@router.get("")
async def list_goals(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    rows=(await db.scalars(select(SavingsGoal).where(SavingsGoal.user_id==user.id).order_by(SavingsGoal.created_at.desc()))).all()
    return {"items":[await output(db,row) for row in rows]}

@router.post("",status_code=201)
async def create_goal(data:GoalIn,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=SavingsGoal(user_id=user.id,**data.model_dump()); db.add(row); await db.commit(); await db.refresh(row)
    return await output(db,row)

@router.get("/{goal_id}")
async def get_goal(goal_id:UUID,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(SavingsGoal).where(SavingsGoal.id==goal_id,SavingsGoal.user_id==user.id))
    if row is None: raise HTTPException(404,"Savings goal not found.")
    return await output(db,row)

@router.patch("/{goal_id}")
async def patch_goal(goal_id:UUID,data:GoalPatch,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(SavingsGoal).where(SavingsGoal.id==goal_id,SavingsGoal.user_id==user.id))
    if row is None: raise HTTPException(404,"Savings goal not found.")
    for key,value in data.model_dump(exclude_unset=True).items(): setattr(row,key,value)
    await db.commit(); await db.refresh(row); return await output(db,row)

@router.delete("/{goal_id}",status_code=204)
async def delete_goal(goal_id:UUID,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(SavingsGoal).where(SavingsGoal.id==goal_id,SavingsGoal.user_id==user.id))
    if row is None: raise HTTPException(404,"Savings goal not found.")
    await db.delete(row); await db.commit(); return None

@router.post("/{goal_id}/contributions",status_code=201)
async def add_contribution(goal_id:UUID,data:ContributionIn,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(SavingsGoal).where(SavingsGoal.id==goal_id,SavingsGoal.user_id==user.id))
    if row is None: raise HTTPException(404,"Savings goal not found.")
    db.add(GoalContribution(goal_id=row.id,**data.model_dump()))
    await db.commit(); await db.refresh(row)
    # Contributions are ledger entries, not income transactions.
    return await output(db,row)
