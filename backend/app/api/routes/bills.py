from datetime import date
from decimal import Decimal
from uuid import UUID
from fastapi import APIRouter,Depends,HTTPException
from pydantic import BaseModel,Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import Bill,User
from app.schemas.common import BillIn
from app.services.finance import check_category

router=APIRouter(prefix="/bills",tags=["Bills"])
FREQUENCIES={"one_time","weekly","monthly","yearly"}

class BillPatch(BaseModel):
    name:str|None=Field(default=None,min_length=1,max_length=120)
    amount:Decimal|None=Field(default=None,gt=0,max_digits=14,decimal_places=2)
    category_id:UUID|None=None
    due_date:date|None=None
    frequency:str|None=None
    status:str|None=None
    notes:str|None=Field(default=None,max_length=1000)

@router.get("")
async def list_bills(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    rows=(await db.scalars(select(Bill).where(Bill.user_id==user.id).order_by(Bill.due_date))).all()
    return {"items":rows}

@router.post("",status_code=201)
async def create_bill(data:BillIn,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    if data.frequency not in FREQUENCIES: raise HTTPException(422,"Unsupported recurrence frequency.")
    if data.status not in {"upcoming","paid","overdue"}: raise HTTPException(422,"Invalid bill status.")
    try: await check_category(db,user.id,data.category_id)
    except ValueError as exc: raise HTTPException(422,str(exc))
    row=Bill(user_id=user.id,**data.model_dump()); db.add(row); await db.commit(); await db.refresh(row); return row

@router.patch("/{bill_id}")
async def patch_bill(bill_id:UUID,data:BillPatch,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Bill).where(Bill.id==bill_id,Bill.user_id==user.id))
    if row is None: raise HTTPException(404,"Bill not found.")
    changes=data.model_dump(exclude_unset=True)
    if changes.get("frequency",row.frequency) not in FREQUENCIES or changes.get("status",row.status) not in {"upcoming","paid","overdue"}: raise HTTPException(422,"Invalid bill frequency or status.")
    if "category_id" in changes:
        try: await check_category(db,user.id,changes["category_id"])
        except ValueError as exc: raise HTTPException(422,str(exc))
    for key,value in changes.items(): setattr(row,key,value)
    await db.commit(); await db.refresh(row); return row

@router.delete("/{bill_id}",status_code=204)
async def delete_bill(bill_id:UUID,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Bill).where(Bill.id==bill_id,Bill.user_id==user.id))
    if row is None: raise HTTPException(404,"Bill not found.")
    await db.delete(row); await db.commit(); return None

@router.post("/{bill_id}/mark-paid")
async def mark_paid(bill_id:UUID,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Bill).where(Bill.id==bill_id,Bill.user_id==user.id))
    if row is None: raise HTTPException(404,"Bill not found.")
    row.status="paid"
    await db.commit(); await db.refresh(row); return row
