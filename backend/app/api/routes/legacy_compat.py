import json
from datetime import date, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import User, LegacyData, Transaction, Category, Budget, SavingsGoal, GoalContribution, Bill
from app.services.finance import budget_actual, goal_total

router=APIRouter(tags=["Existing frontend compatibility"])

def validate_snapshot(value):
    if not isinstance(value,dict): raise HTTPException(400,"The financial data payload must be an object.")
    transactions=value.get("transactions",[])
    goals=value.get("goals",[])
    bills=value.get("bills",[])
    if not isinstance(transactions,list) or len(transactions)>5000: raise HTTPException(400,"Transaction list is invalid or too large.")
    if not isinstance(goals,list) or len(goals)>500: raise HTTPException(400,"Savings goal list is invalid or too large.")
    if not isinstance(bills,list) or len(bills)>500: raise HTTPException(400,"Bill list is invalid or too large.")
    for item in transactions:
        if not isinstance(item,dict): raise HTTPException(400,"A transaction record is invalid.")
        try: amount=Decimal(str(item.get("amount")))
        except Exception: raise HTTPException(400,"A transaction amount is invalid.")
        if amount<=0 or amount>=Decimal("1000000000000") or item.get("type") not in {"income","expense"}:
            raise HTTPException(400,"A transaction amount or type is invalid.")
        if not str(item.get("name",item.get("description",""))).strip(): raise HTTPException(400,"Every transaction needs a description.")
    for item in goals:
        if not isinstance(item,dict): raise HTTPException(400,"A savings goal record is invalid.")
        try: target=Decimal(str(item.get("target"))); saved=Decimal(str(item.get("saved") or 0))
        except Exception: raise HTTPException(400,"A savings goal amount is invalid.")
        if target<=0 or saved<0 or target>=Decimal("1000000000000"): raise HTTPException(400,"A savings goal amount is invalid.")
    for item in bills:
        if not isinstance(item,dict): raise HTTPException(400,"A bill record is invalid.")
        try: amount=Decimal(str(item.get("amount")))
        except Exception: raise HTTPException(400,"A bill amount is invalid.")
        if amount<=0 or amount>=Decimal("1000000000000"): raise HTTPException(400,"A bill amount is invalid.")
    result={
        "transactions":transactions,
        "goals":goals,
        "bills":bills,
        "currency":"NGN",
        "budget":float(value.get("budget",250000) or 0),
        "categoryBudgets":value.get("categoryBudgets",{}) if isinstance(value.get("categoryBudgets",{}),dict) else {},
        "payday":str(value.get("payday","25"))[:2],
        "incomePlan":float(value.get("incomePlan",0) or 0),
        "updatedAt":date.today().isoformat()
    }
    if result["budget"]<0 or result["incomePlan"]<0: raise HTTPException(400,"Budget and expected income cannot be negative.")
    for name,amount in list(result["categoryBudgets"].items())[:100]:
        try: parsed=Decimal(str(amount))
        except Exception: raise HTTPException(400,"A category budget is invalid.")
        if parsed<0 or parsed>=Decimal("1000000000000"): raise HTTPException(400,"A category budget is invalid.")
        result["categoryBudgets"][str(name)[:60]]=float(parsed)
    if len(json.dumps(result,default=str))>500_000: raise HTTPException(413,"The financial data payload is too large.")
    return result

@router.get("/api/data")
async def get_legacy_data(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    record=await db.get(LegacyData,user.id)
    return {"data":record.payload if record else None}

@router.put("/api/data")
async def put_legacy_data(payload:dict,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    clean=validate_snapshot(payload)
    record=await db.get(LegacyData,user.id)
    if record:
        record.payload=clean
    else:
        db.add(LegacyData(user_id=user.id,payload=clean))
    await db.commit()
    return {"ok":True,"saved_at":date.today().isoformat()}

@router.get("/api/migration/export")
async def export_legacy_format(user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    record=await db.get(LegacyData,user.id)
    return {
        "format":"sabibudget-migration",
        "schemaVersion":1,
        "exportedAt":date.today().isoformat(),
        "sourceAppId":"pocketbudget-b0pulv",
        "sourceAccount":{"userId":str(user.id),"email":user.email},
        "personalData":record.payload if record else {"transactions":[],"goals":[],"bills":[],"currency":"NGN","budget":0,"categoryBudgets":{},"payday":"25","incomePlan":0},
        "workspaces":[],
        "teamExpenses":[],
        "completeness":{"workspaceListComplete":True,"teamExpensesComplete":True},
        "notice":"This export contains only records associated with the authenticated account. It does not export credentials or delete source data."
    }

@router.post("/api/coach")
async def coach(payload:dict,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    record=await db.get(LegacyData,user.id)
    data=record.payload if record else {}
    transactions=data.get("transactions",[])
    income=sum(Decimal(str(x.get("amount",0))) for x in transactions if x.get("type")=="income")
    expenses=sum(Decimal(str(x.get("amount",0))) for x in transactions if x.get("type")=="expense")
    question=str(payload.get("question","")).strip()
    if not question: raise HTTPException(400,"Enter a question first.")
    if not transactions:
        answer="There are no recorded transactions yet, so I cannot make a personal spending assessment. Add or import your income and expenses first."
    else:
        answer=(f"Your recorded transactions show ₦{income:,.2f} in income and ₦{expenses:,.2f} in expenses, giving a net recorded cash flow of ₦{income-expenses:,.2f}. "
                f"This is based on {len(transactions)} records saved in your SabiBudget account. It is not a live bank balance. "
                "Review upcoming bills and any cash movements that are not yet recorded before making a spending decision.")
    return {"ok":True,"source":"calculated","answer":answer}

@router.post("/api/analytics")
async def legacy_analytics(payload:dict,user:User=Depends(current_user),db:AsyncSession=Depends(get_db)):
    record=await db.get(LegacyData,user.id)
    data=record.payload if record else {}
    transactions=data.get("transactions",[])
    if not transactions: return {"ok":True,"source":"calculated","insight":"Add or import transactions to generate personal financial insights.","summary":{"income":0,"expenses":0,"net":0}}
    income=sum(Decimal(str(x.get("amount",0))) for x in transactions if x.get("type")=="income")
    expenses=sum(Decimal(str(x.get("amount",0))) for x in transactions if x.get("type")=="expense")
    categories={}
    for item in transactions:
        if item.get("type")=="expense":
            label=str(item.get("cat",item.get("category","Other")))
            categories[label]=categories.get(label,Decimal("0"))+Decimal(str(item.get("amount",0)))
    top=sorted(categories.items(),key=lambda x:x[1],reverse=True)[:3]
    summary={"transaction_count":len(transactions),"income":income,"expenses":expenses,"net":income-expenses,"top_categories":[{"category":k,"amount":v} for k,v in top]}
    insight=(f"Recorded income: ₦{income:,.2f}. Recorded expenses: ₦{expenses:,.2f}. "
             f"Net recorded cash flow: ₦{income-expenses:,.2f}. ")
    if top: insight+="Largest spending category: "+top[0][0]+f" (₦{top[0][1]:,.2f})."
    else: insight+="No expense categories are recorded yet."
    return {"ok":True,"source":"calculated","insight":insight,"summary":summary}
