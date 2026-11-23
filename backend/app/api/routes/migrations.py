import re
from datetime import date
from decimal import Decimal, InvalidOperation
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import User, LegacyData, Category, Transaction, SavingsGoal, GoalContribution, Bill, Budget
from app.services.finance import EXPENSE_CATEGORIES, INCOME_CATEGORIES

router=APIRouter(prefix="/migrations",tags=["Data migration"])

class LegacyImportIn(BaseModel):
    payload: dict

def parse_legacy_date(value):
    text=str(value or "").strip()
    if not text: return None
    try: return date.fromisoformat(text[:10])
    except ValueError: pass
    match=re.match(r"^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$",text)
    if not match: return None
    first,second,year=map(int,match.groups())
    # Existing SabiBudget runs in Nigeria; slash dates use day/month/year.
    day,month=(first,second)
    try: return date(year,month,day)
    except ValueError: return None

async def category_for(db,user_id,name,kind):
    label=str(name or "Other").strip()[:60] or "Other"
    row=await db.scalar(select(Category).where(Category.user_id==user_id,func.lower(Category.name)==label.lower(),Category.kind==kind))
    if row: return row
    row=Category(user_id=user_id,name=label,kind=kind,is_default=False)
    db.add(row); await db.flush()
    return row

@router.post("/import-legacy")
async def import_legacy(data:LegacyImportIn,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    payload=data.payload
    if payload.get("format")!="sabibudget-migration" or payload.get("schemaVersion")!=1:
        raise HTTPException(400,"This is not a supported SabiBudget migration export.")
    source_email=str((payload.get("sourceAccount") or {}).get("email") or "").strip().lower()
    if not source_email or source_email!=user.email.lower():
        raise HTTPException(403,"The export email must match this verified SabiBudget account.")
    if payload.get("sourceAppId")!="pocketbudget-b0pulv":
        raise HTTPException(400,"This export is not from the supported SabiBudget source app.")
    existing=await db.get(LegacyData,user.id)
    if existing:
        raise HTTPException(409,"A legacy import has already been completed for this account.")
    if len(str(payload))>750_000:
        raise HTTPException(413,"This export exceeds the supported file size.")
    personal=payload.get("personalData") or {}
    if not isinstance(personal,dict):
        raise HTTPException(400,"The personal data section is invalid.")
    transactions=personal.get("transactions") if isinstance(personal.get("transactions"),list) else []
    goals=personal.get("goals") if isinstance(personal.get("goals"),list) else []
    bills=personal.get("bills") if isinstance(personal.get("bills"),list) else []
    if len(transactions)>5000 or len(goals)>500 or len(bills)>500:
        raise HTTPException(413,"This export exceeds the supported migration record limits.")
    existing_count=await db.scalar(select(func.count()).select_from(Transaction).where(Transaction.user_id==user.id))
    goal_count=await db.scalar(select(func.count()).select_from(SavingsGoal).where(SavingsGoal.user_id==user.id))
    bill_count=await db.scalar(select(func.count()).select_from(Bill).where(Bill.user_id==user.id))
    budget_count=await db.scalar(select(func.count()).select_from(Budget).where(Budget.user_id==user.id))
    if existing_count or goal_count or bill_count or budget_count:
        raise HTTPException(409,"This account already contains financial records. Export a backup and resolve the conflict before importing.")
    imported_transactions=0
    for item in transactions:
        if not isinstance(item,dict): continue
        kind=str(item.get("type") or "")
        try: amount=Decimal(str(item.get("amount")))
        except (InvalidOperation,ValueError): continue
        occurred=parse_legacy_date(item.get("date"))
        if kind not in {"income","expense"} or amount<=0 or amount>=Decimal("1000000000000") or occurred is None: continue
        label=item.get("category",item.get("cat","Other"))
        category=await category_for(db,user.id,label,kind)
        description=str(item.get("name",item.get("description","Imported transaction"))).strip()[:160] or "Imported transaction"
        db.add(Transaction(user_id=user.id,category_id=category.id,type=kind,amount=amount,description=description,occurred_at=occurred,source="migration"))
        imported_transactions+=1
    imported_goals=0
    for item in goals:
        if not isinstance(item,dict): continue
        try:
            target=Decimal(str(item.get("target")))
            saved=Decimal(str(item.get("saved") or 0))
        except (InvalidOperation,ValueError): continue
        name=str(item.get("name") or "Imported savings goal").strip()[:100]
        if not name or target<=0 or target>=Decimal("1000000000000") or saved<0: continue
        goal=SavingsGoal(user_id=user.id,name=name,target_amount=target,description="Imported from previous SabiBudget records")
        db.add(goal); await db.flush()
        if saved>0:
            db.add(GoalContribution(goal_id=goal.id,amount=saved,contributed_at=date.today(),note="Opening balance imported from previous SabiBudget records"))
        imported_goals+=1
    imported_bills=0
    frequency_map={"Weekly":"weekly","Monthly":"monthly","Yearly":"yearly","one_time":"one_time","weekly":"weekly","monthly":"monthly","yearly":"yearly"}
    for item in bills:
        if not isinstance(item,dict): continue
        try: amount=Decimal(str(item.get("amount")))
        except (InvalidOperation,ValueError): continue
        due=parse_legacy_date(item.get("dueDate",item.get("due_date")))
        if amount<=0 or amount>=Decimal("1000000000000") or due is None: continue
        name=str(item.get("name") or "Imported bill").strip()[:120]
        frequency=frequency_map.get(str(item.get("frequency") or "one_time"),"one_time")
        db.add(Bill(user_id=user.id,name=name,amount=amount,due_date=due,frequency=frequency,status="upcoming",notes="Imported from previous SabiBudget records"))
        imported_bills+=1
    # Import existing monthly limits into the normalized budget table.
    today=date.today()
    period_start=today.replace(day=1)
    from calendar import monthrange
    period_end=today.replace(day=monthrange(today.year,today.month)[1])
    raw_global=personal.get("budget")
    if raw_global is not None:
        try: global_amount=Decimal(str(raw_global))
        except (InvalidOperation,ValueError): global_amount=Decimal("0")
        if global_amount>0 and global_amount<Decimal("1000000000000"):
            db.add(Budget(user_id=user.id,category_id=None,amount=global_amount,period_start=period_start,period_end=period_end,warning_threshold=80))
    category_budgets=personal.get("categoryBudgets") if isinstance(personal.get("categoryBudgets"),dict) else {}
    for category_name,raw_amount in list(category_budgets.items())[:100]:
        try: limit=Decimal(str(raw_amount))
        except (InvalidOperation,ValueError): continue
        if limit<=0 or limit>=Decimal("1000000000000"): continue
        category=await category_for(db,user.id,category_name,"expense")
        db.add(Budget(user_id=user.id,category_id=category.id,amount=limit,period_start=period_start,period_end=period_end,warning_threshold=80))
    # Keep the source snapshot as a reversible audit trail for the copied UI during cutover.
    db.add(LegacyData(user_id=user.id,payload=personal))
    await db.commit()
    return {"message":"Personal records imported into this account. The original AppDeploy records were not changed.","imported":{"transactions":imported_transactions,"savings_goals":imported_goals,"bills":imported_bills},"sourceAccountEmail":source_email,"currency":"NGN"}

@router.get("/export")
async def export_new_data(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    transactions=(await db.scalars(select(Transaction).where(Transaction.user_id==user.id))).all()
    goals=(await db.scalars(select(SavingsGoal).where(SavingsGoal.user_id==user.id))).all()
    bills=(await db.scalars(select(Bill).where(Bill.user_id==user.id))).all()
    return {"format":"sabibudget-fastapi-export","schemaVersion":1,"sourceAccount":{"email":user.email},"currency":"NGN","transactions":[{"id":str(t.id),"type":t.type,"amount":str(t.amount),"description":t.description,"category_id":str(t.category_id) if t.category_id else None,"date":t.occurred_at.isoformat(),"notes":t.notes} for t in transactions],"savingsGoals":[{"id":str(g.id),"name":g.name,"target_amount":str(g.target_amount)} for g in goals],"bills":[{"id":str(b.id),"name":b.name,"amount":str(b.amount),"due_date":b.due_date.isoformat(),"frequency":b.frequency,"status":b.status} for b in bills]}
