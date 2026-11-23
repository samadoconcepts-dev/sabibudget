from contextlib import asynccontextmanager
from time import perf_counter
from uuid import UUID
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from app.api.router import api_router
from app.db.database import SessionLocal
from app.models.entities import ActivityEvent, User
from app.services.security import decode_access_token
from sqlalchemy import select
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


@app.middleware("http")
async def capture_product_activity(request: Request, call_next):
    """Capture API usage metadata without request bodies, query strings or finance data."""
    started = perf_counter()
    response = await call_next(request)
    path = request.url.path
    prefix = settings.api_v1_prefix.rstrip("/")
    if not getattr(request.app.state, "disable_activity_tracking", False) and (path.startswith(prefix + "/") or path.startswith("/api/")):
        route_obj = request.scope.get("route")
        route_path = getattr(route_obj, "path", "") or "/unmatched"
        if route_path not in {
            prefix + "/admin/analytics",
            prefix + "/auth/refresh",
            prefix + "/analytics/events",
            "/api/_healthcheck",
        }:
            if route_path.startswith(prefix + "/"):
                relative = route_path.removeprefix(prefix).strip("/")
            else:
                relative = route_path.removeprefix("/api/").strip("/")
            area = (relative.split("/", 1)[0] if relative else "other")[:40]
            event_name = "api.request"
            if area == "auth" and route_path.endswith(("/auth/login", "/auth/privy")):
                event_name = "auth.signin" if response.status_code < 400 else "auth.signin_failed"
            elif area == "auth" and route_path.endswith("/auth/register"):
                event_name = "auth.signup" if response.status_code < 400 else "auth.signup_failed"
            elif area == "auth" and route_path.endswith("/auth/logout"):
                event_name = "auth.logout"

            user_id = None
            authorization = request.headers.get("authorization", "")
            scheme, _, token = authorization.partition(" ")
            if scheme.casefold() == "bearer" and token:
                try:
                    user_id = UUID(decode_access_token(token)["sub"])
                except Exception:
                    user_id = None

            try:
                async with SessionLocal() as session:
                    if user_id is not None:
                        exists = await session.scalar(
                            select(User.id).where(User.id == user_id, User.is_active.is_(True))
                        )
                        if exists is None:
                            user_id = None
                    session.add(ActivityEvent(
                        user_id=user_id,
                        event_name=event_name,
                        area=area,
                        method=request.method.upper(),
                        route=route_path[:160],
                        status_code=response.status_code,
                        duration_ms=max(0, round((perf_counter() - started) * 1000)),
                    ))
                    await session.commit()
            except Exception:
                # Analytics must never make a customer-facing request fail.
                pass
    return response

@app.get("/api/_healthcheck",tags=["Health"])
async def healthcheck():
    return {"status":"ok","service":"sabibudget-api"}

@app.get("/",include_in_schema=False)
async def root():
    return {"name":"SabiBudget API","docs":"/docs","health":"/api/_healthcheck"}
