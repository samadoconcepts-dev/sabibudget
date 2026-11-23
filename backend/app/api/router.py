from fastapi import APIRouter
from app.api.routes import auth,users,transactions,categories,budgets,savings_goals,bills,analytics,receipts,insights,migrations,legacy_compat,plans

api_router=APIRouter()
for module in (auth,users,transactions,categories,budgets,savings_goals,bills,analytics,receipts,insights,migrations,legacy_compat,plans):
    api_router.include_router(module.router)
