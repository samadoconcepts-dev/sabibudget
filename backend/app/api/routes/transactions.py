from datetime import date
from decimal import Decimal
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import User, Transaction
from app.schemas.common import TransactionCreate, TransactionUpdate, TransactionOut
from app.services.finance import check_category

router = APIRouter(prefix="/transactions", tags=["Transactions"])

@router.get("")
async def list_transactions(user: User = Depends(current_user), db: AsyncSession = Depends(get_db), page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100), kind: str | None = None, category_id: UUID | None = None, date_from: date | None = None, date_to: date | None = None, q: str | None = None, amount_min: Decimal | None = None, amount_max: Decimal | None = None):
    query = select(Transaction).where(Transaction.user_id == user.id)
    if kind:
        if kind not in {"income","expense"}: raise HTTPException(422,"Invalid transaction type.")
        query = query.where(Transaction.type == kind)
    if category_id: query = query.where(Transaction.category_id == category_id)
    if date_from: query = query.where(Transaction.occurred_at >= date_from)
    if date_to: query = query.where(Transaction.occurred_at <= date_to)
    if q: query = query.where(Transaction.description.ilike("%" + q[:80] + "%"))
    if amount_min is not None: query = query.where(Transaction.amount >= amount_min)
    if amount_max is not None: query = query.where(Transaction.amount <= amount_max)
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    rows = (await db.scalars(query.order_by(Transaction.occurred_at.desc(), Transaction.created_at.desc()).offset((page-1)*page_size).limit(page_size))).all()
    return {"items":[TransactionOut.model_validate(row) for row in rows],"page":page,"page_size":page_size,"total":total or 0}

@router.post("", response_model=TransactionOut, status_code=201)
async def create_transaction(data: TransactionCreate, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    try: await check_category(db,user.id,data.category_id,data.type)
    except ValueError as exc: raise HTTPException(422,str(exc))
    row=Transaction(user_id=user.id,**data.model_dump())
    db.add(row); await db.commit(); await db.refresh(row)
    return row

@router.get("/{transaction_id}", response_model=TransactionOut)
async def get_transaction(transaction_id: UUID, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row=await db.scalar(select(Transaction).where(Transaction.id==transaction_id,Transaction.user_id==user.id))
    if row is None: raise HTTPException(404,"Transaction not found.")
    return row

@router.patch("/{transaction_id}", response_model=TransactionOut)
async def update_transaction(transaction_id: UUID, data: TransactionUpdate, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row=await db.scalar(select(Transaction).where(Transaction.id==transaction_id,Transaction.user_id==user.id))
    if row is None: raise HTTPException(404,"Transaction not found.")
    changes=data.model_dump(exclude_unset=True)
    target_type=changes.get("type",row.type)
    if target_type is not None and target_type not in {"income","expense"}: raise HTTPException(422,"type must be income or expense")
    category_id=changes.get("category_id",row.category_id)
    try: await check_category(db,user.id,category_id,target_type)
    except ValueError as exc: raise HTTPException(422,str(exc))
    for key,value in changes.items(): setattr(row,key,value)
    await db.commit(); await db.refresh(row)
    return row

@router.delete("/{transaction_id}", status_code=204)
async def delete_transaction(transaction_id: UUID, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row=await db.scalar(select(Transaction).where(Transaction.id==transaction_id,Transaction.user_id==user.id))
    if row is None: raise HTTPException(404,"Transaction not found.")
    await db.delete(row); await db.commit()
    return None
