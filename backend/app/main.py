from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.router import api_router
from app.api.routes.legacy_compat import router as legacy_compat_router
from app.core.config import settings
from app.core.rate_limit import limiter
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

@asynccontextmanager
async def lifespan(app:FastAPI):
    settings.upload_dir.mkdir(parents=True,exist_ok=True)
    yield

app=FastAPI(title=settings.app_name,version="0.1.0",description="Nigeria-first personal budgeting and expense tracking API.",lifespan=lifespan)
app.state.limiter=limiter
app.add_exception_handler(RateLimitExceeded,_rate_limit_exceeded_handler)
app.add_middleware(CORSMiddleware,allow_origins=settings.allowed_origins,allow_credentials=True,allow_methods=["GET","POST","PATCH","PUT","DELETE","OPTIONS"],allow_headers=["Authorization","Content-Type"])
app.include_router(api_router,prefix=settings.api_v1_prefix)
app.include_router(legacy_compat_router)

@app.get("/api/_healthcheck",tags=["Health"])
async def healthcheck():
    return {"status":"ok","service":"sabibudget-api"}

@app.get("/",include_in_schema=False)
async def root():
    return {"name":"SabiBudget API","docs":"/docs","health":"/api/_healthcheck"}
