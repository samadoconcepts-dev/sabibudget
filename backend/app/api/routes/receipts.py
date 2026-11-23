from datetime import date
from decimal import Decimal, InvalidOperation
from uuid import UUID
from fastapi import APIRouter,Depends,File,UploadFile,HTTPException,Request
from app.core.rate_limit import limiter
from pydantic import BaseModel,Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import Receipt,Transaction,User
from app.services.receipt import store_and_extract
from app.services.finance import check_category

router=APIRouter(prefix="/receipts",tags=["Receipts"])

class ConfirmReceipt(BaseModel):
    amount:Decimal=Field(gt=0,max_digits=14,decimal_places=2)
    description:str=Field(min_length=1,max_length=160)
    type:str="expense"
    category_id:UUID|None=None
    occurred_at:date|None=None

@router.post("/upload",status_code=201)
@limiter.limit("10/hour")
async def upload_receipt(request:Request,file:UploadFile=File(...),user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    parsed=await store_and_extract(file,str(user.id))
    row=Receipt(user_id=user.id,storage_key=parsed["storage_key"],original_filename=parsed["filename"],mime_type=parsed["mime_type"],merchant=parsed["merchant"],extracted_amount=parsed["amount"],receipt_date=parsed["receipt_date"],ocr_status=parsed["ocr_status"])
    db.add(row); await db.commit(); await db.refresh(row)
    return {"id":row.id,"merchant":row.merchant,"amount":row.extracted_amount,"date":row.receipt_date,"ocr_status":row.ocr_status,"category_suggestion":parsed["category_suggestion"],"requires_confirmation":True}

@router.get("")
async def list_receipts(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    rows=(await db.scalars(select(Receipt).where(Receipt.user_id==user.id).order_by(Receipt.created_at.desc()))).all()
    return {"items":[{"id":r.id,"filename":r.original_filename,"merchant":r.merchant,"amount":r.extracted_amount,"date":r.receipt_date,"ocr_status":r.ocr_status,"transaction_id":r.transaction_id} for r in rows]}

@router.get("/{receipt_id}")
async def get_receipt(receipt_id:UUID,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Receipt).where(Receipt.id==receipt_id,Receipt.user_id==user.id))
    if row is None: raise HTTPException(404,"Receipt not found.")
    return {"id":row.id,"filename":row.original_filename,"merchant":row.merchant,"amount":row.extracted_amount,"date":row.receipt_date,"ocr_status":row.ocr_status,"transaction_id":row.transaction_id}

@router.post("/{receipt_id}/confirm-transaction",status_code=201)
async def confirm_receipt(receipt_id:UUID,data:ConfirmReceipt,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    row=await db.scalar(select(Receipt).where(Receipt.id==receipt_id,Receipt.user_id==user.id))
    if row is None: raise HTTPException(404,"Receipt not found.")
    if row.transaction_id: raise HTTPException(409,"This receipt has already been converted.")
    if data.type not in {"income","expense"}: raise HTTPException(422,"Transaction type must be income or expense.")
    try: await check_category(db,user.id,data.category_id,data.type)
    except ValueError as exc: raise HTTPException(422,str(exc))
    transaction=Transaction(user_id=user.id,amount=data.amount,type=data.type,description=data.description.strip(),category_id=data.category_id,occurred_at=data.occurred_at or row.receipt_date or date.today(),source="receipt")
    db.add(transaction); await db.flush(); row.transaction_id=transaction.id
    await db.commit(); await db.refresh(transaction)
    return {"transaction_id":transaction.id,"message":"Receipt reviewed and transaction saved."}
