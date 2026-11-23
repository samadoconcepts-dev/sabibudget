from fastapi import APIRouter
from app.core.config import settings

router=APIRouter(prefix="/plans",tags=["Plans"])

@router.get("")
async def list_plans():
    return {"currency":"NGN","plans":[
        {"id":"free","name":"Free","price_monthly":0,"features":["Basic transaction tracking","Basic budgeting","Basic dashboard","Limited savings goals"]},
        {"id":"plus","name":"Plus","price_monthly":settings.plus_monthly_price_ngn,"features":["Advanced analytics","AI-assisted insights","Receipt scanning","Advanced budgeting","Enhanced financial reports"]}
    ],"payments_enabled":False}
