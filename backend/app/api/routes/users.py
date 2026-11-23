import csv
import io
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
from datetime import datetime, timezone
from app.core.config import settings
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import User, Transaction, Category, Bill, Budget, SavingsGoal, GoalContribution, Receipt, Insight, RefreshSession, ActionToken, LegacyData
from app.services.security import verify_password, hash_password

router = APIRouter(prefix="/users", tags=["Users"])

class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)

class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)

class NotificationPreferences(BaseModel):
    email_reminders: bool = True
    budget_alerts: bool = True
    bill_reminders: bool = True
    weekly_summary: bool = False

class FinancialPreferences(BaseModel):
    payday: int = Field(default=25, ge=1, le=31)

@router.get("/me")
async def me(user: User = Depends(current_user)):
    return {"id":str(user.id),"email":user.email,"full_name":user.full_name,"is_verified":user.is_verified,"notification_preferences":user.notification_preferences,"financial_preferences":user.financial_preferences,"currency":"NGN"}

@router.patch("/me")
async def update_me(data: ProfileUpdate,user: User = Depends(current_user),db: AsyncSession = Depends(get_db)):
    user.full_name=data.full_name.strip()
    await db.commit()
    return {"id":str(user.id),"email":user.email,"full_name":user.full_name,"is_verified":user.is_verified}

@router.get("/me/preferences")
async def get_preferences(user:User=Depends(current_user)):
    return {"notification_preferences":user.notification_preferences or {},"financial_preferences":user.financial_preferences or {"currency":"NGN","payday":25}}

@router.patch("/me/preferences")
async def update_preferences(data:NotificationPreferences,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    user.notification_preferences=data.model_dump()
    await db.commit()
    return {"notification_preferences":user.notification_preferences}

@router.patch("/me/financial-preferences")
async def update_financial_preferences(data:FinancialPreferences,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    user.financial_preferences={"currency":"NGN","payday":data.payday}
    await db.commit()
    return {"financial_preferences":user.financial_preferences}

@router.post("/me/change-password")
async def change_password(data:PasswordChange,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    if not verify_password(data.current_password,user.password_hash):
        raise HTTPException(400,"Your current password is incorrect.")
    user.password_hash=hash_password(data.new_password)
    now=datetime.now(timezone.utc)
    sessions=(await db.scalars(select(RefreshSession).where(RefreshSession.user_id==user.id,RefreshSession.revoked_at.is_(None)))).all()
    for session in sessions: session.revoked_at=now
    await db.commit()
    return {"message":"Password updated. Sign in again on your devices."}

@router.get("/me/export.csv")
async def export_csv(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    rows=(await db.execute(select(Transaction,Category.name).join(Category,Category.id==Transaction.category_id,isouter=True).where(Transaction.user_id==user.id).order_by(Transaction.occurred_at.desc()))).all()
    output=io.StringIO()
    writer=csv.writer(output)
    writer.writerow(["Transaction ID","Type","Description","Category","Amount (NGN)","Date","Notes","Source"])
    for transaction,category_name in rows:
        writer.writerow([str(transaction.id),transaction.type,transaction.description,category_name or "Other",str(transaction.amount),transaction.occurred_at.isoformat(),transaction.notes or "",transaction.source])
    return Response(content=output.getvalue(),media_type="text/csv",headers={"Content-Disposition":'attachment; filename="sabibudget-transactions.csv"'})

@router.delete("/me",status_code=204)
async def delete_me(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    receipts=(await db.scalars(select(Receipt).where(Receipt.user_id==user.id))).all()
    root=settings.upload_dir.resolve()
    for receipt in receipts:
        try:
            path=Path(receipt.storage_key).resolve()
            if path.is_relative_to(root) and path.is_file(): path.unlink()
        except (OSError,ValueError):
            pass
    goal_ids=(await db.scalars(select(SavingsGoal.id).where(SavingsGoal.user_id==user.id))).all()
    if goal_ids:
        await db.execute(delete(GoalContribution).where(GoalContribution.goal_id.in_(goal_ids)))
    for model in (Receipt,Insight,Bill,Budget,Transaction,SavingsGoal,Category,LegacyData,ActionToken,RefreshSession):
        await db.execute(delete(model).where(model.user_id==user.id))
    await db.delete(user)
    await db.commit()
    return None
