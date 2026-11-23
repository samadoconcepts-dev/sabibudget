from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import Category, User
from app.schemas.common import CategoryIn

router = APIRouter(prefix="/categories", tags=["Categories"])

@router.get("")
async def list_categories(user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    rows=(await db.scalars(select(Category).where(Category.user_id==user.id).order_by(Category.kind,Category.name))).all()
    return {"items":rows}

@router.post("",status_code=201)
async def create_category(data: CategoryIn,user: User=Depends(current_user),db: AsyncSession=Depends(get_db)):
    if data.kind not in {"income","expense"}: raise HTTPException(422,"kind must be income or expense")
    row=Category(user_id=user.id,name=data.name.strip(),kind=data.kind,is_default=False)
    db.add(row)
    try: await db.commit()
    except Exception:
        await db.rollback(); raise HTTPException(409,"This category already exists.")
    await db.refresh(row); return row

@router.patch("/{category_id}")
async def update_category(category_id: UUID,data: CategoryIn,user: User=Depends(current_user),db: AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Category).where(Category.id==category_id,Category.user_id==user.id))
    if row is None: raise HTTPException(404,"Category not found.")
    if row.is_default: raise HTTPException(409,"Default categories cannot be changed in the MVP.")
    if data.kind not in {"income","expense"}: raise HTTPException(422,"kind must be income or expense")
    row.name=data.name.strip(); row.kind=data.kind
    await db.commit(); await db.refresh(row); return row

@router.delete("/{category_id}",status_code=204)
async def delete_category(category_id: UUID,user: User=Depends(current_user),db: AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Category).where(Category.id==category_id,Category.user_id==user.id))
    if row is None: raise HTTPException(404,"Category not found.")
    if row.is_default: raise HTTPException(409,"Default categories cannot be deleted.")
    await db.delete(row); await db.commit(); return None
