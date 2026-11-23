from datetime import date, datetime, time, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.database import get_db
from app.dependencies.authentication import current_user
from app.models.entities import (
    ActivityEvent, Bill, Budget, Receipt, SavingsGoal, Transaction, User,
)

router = APIRouter(prefix="/admin", tags=["Admin analytics"])


async def require_admin(user: User = Depends(current_user)) -> User:
    allowed = settings.admin_email_list
    if not allowed or user.email.casefold() not in allowed:
        raise HTTPException(status_code=403, detail="You do not have access to the SabiBudget admin dashboard.")
    return user


async def count_rows(db: AsyncSession, model) -> int:
    value = await db.scalar(select(func.count()).select_from(model))
    return int(value or 0)


@router.get("/analytics")
async def admin_analytics(
    days: int = Query(default=30, ge=7, le=90),
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Return aggregate product metrics and a privacy-minimised audit feed."""
    now = datetime.now(timezone.utc)
    today = now.date()
    start_date = today - timedelta(days=days - 1)
    start_at = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
    previous_start = start_at - timedelta(days=days)

    total_users = await count_rows(db, User)
    verified_users = int(await db.scalar(
        select(func.count(User.id)).where(User.is_verified.is_(True))
    ) or 0)
    disabled_users = int(await db.scalar(
        select(func.count(User.id)).where(User.is_active.is_(False))
    ) or 0)
    new_users = int(await db.scalar(
        select(func.count(User.id)).where(User.created_at >= start_at)
    ) or 0)
    previous_new_users = int(await db.scalar(
        select(func.count(User.id)).where(User.created_at >= previous_start, User.created_at < start_at)
    ) or 0)

    async def active_users(since: datetime) -> int:
        value = await db.scalar(
            select(func.count(func.distinct(ActivityEvent.user_id))).where(
                ActivityEvent.user_id.is_not(None),
                ActivityEvent.created_at >= since,
                ActivityEvent.event_name == "api.request",
            )
        )
        return int(value or 0)

    active_7d = await active_users(now - timedelta(days=7))
    active_30d = await active_users(now - timedelta(days=30))
    active_period = await active_users(start_at)

    sign_ins = int(await db.scalar(
        select(func.count(ActivityEvent.id)).where(
            ActivityEvent.event_name == "auth.signin",
            ActivityEvent.created_at >= start_at,
        )
    ) or 0)
    sign_in_failures = int(await db.scalar(
        select(func.count(ActivityEvent.id)).where(
            ActivityEvent.event_name == "auth.signin_failed",
            ActivityEvent.created_at >= start_at,
        )
    ) or 0)

    api_requests = int(await db.scalar(
        select(func.count(ActivityEvent.id)).where(
            ActivityEvent.event_name == "api.request",
            ActivityEvent.created_at >= start_at,
        )
    ) or 0)
    api_errors = int(await db.scalar(
        select(func.count(ActivityEvent.id)).where(
            ActivityEvent.status_code >= 400,
            ActivityEvent.created_at >= start_at,
        )
    ) or 0)

    transaction_total = await count_rows(db, Transaction)
    recent_transactions = int(await db.scalar(
        select(func.count(Transaction.id)).where(Transaction.created_at >= start_at)
    ) or 0)
    budget_total = await count_rows(db, Budget)
    goal_total = await count_rows(db, SavingsGoal)
    bill_total = await count_rows(db, Bill)
    receipt_total = await count_rows(db, Receipt)

    signup_rows = (await db.execute(
        select(func.date(User.created_at), func.count(User.id))
        .where(User.created_at >= start_at)
        .group_by(func.date(User.created_at))
    )).all()
    signup_map = {str(day): int(total) for day, total in signup_rows}

    activity_rows = (await db.execute(
        select(
            func.date(ActivityEvent.created_at),
            func.count(ActivityEvent.id),
            func.count(func.distinct(ActivityEvent.user_id)),
        )
        .where(
            ActivityEvent.created_at >= start_at,
            ActivityEvent.event_name == "api.request",
        )
        .group_by(func.date(ActivityEvent.created_at))
    )).all()
    activity_map = {
        str(day): {"requests": int(total), "active_users": int(users or 0)}
        for day, total, users in activity_rows
    }

    daily = []
    for offset in range(days):
        day = start_date + timedelta(days=offset)
        key = day.isoformat()
        activity = activity_map.get(key, {})
        daily.append({
            "date": key,
            "signups": signup_map.get(key, 0),
            "requests": activity.get("requests", 0),
            "active_users": activity.get("active_users", 0),
        })

    feature_rows = (await db.execute(
        select(ActivityEvent.area, func.count(ActivityEvent.id))
        .where(
            ActivityEvent.created_at >= start_at,
            ActivityEvent.event_name == "api.request",
        )
        .group_by(ActivityEvent.area)
        .order_by(func.count(ActivityEvent.id).desc())
    )).all()
    feature_usage = [{"feature": str(area).replace("_", " ").title(), "requests": int(total)} for area, total in feature_rows]

    recent_rows = (await db.execute(
        select(ActivityEvent, User.email)
        .outerjoin(User, User.id == ActivityEvent.user_id)
        .order_by(ActivityEvent.created_at.desc())
        .limit(50)
    )).all()
    recent_activity = []
    for event, email in recent_rows:
        recent_activity.append({
            "id": str(event.id),
            "event": event.event_name,
            "area": event.area,
            "method": event.method,
            "route": event.route,
            "status_code": event.status_code,
            "duration_ms": event.duration_ms,
            "user_email": email or ("Signed-out / unknown visitor" if event.user_id is None else "Deleted account"),
            "created_at": event.created_at.isoformat(),
        })

    telemetry_started = await db.scalar(select(func.min(ActivityEvent.created_at)))
    return {
        "generated_at": now.isoformat(),
        "range_days": days,
        "telemetry_started_at": telemetry_started.isoformat() if telemetry_started else None,
        "summary": {
            "total_users": total_users,
            "verified_users": verified_users,
            "disabled_users": disabled_users,
            "new_users": new_users,
            "previous_new_users": previous_new_users,
            "active_users_period": active_period,
            "active_users_7d": active_7d,
            "active_users_30d": active_30d,
            "sign_ins": sign_ins,
            "sign_in_failures": sign_in_failures,
            "api_requests": api_requests,
            "api_errors": api_errors,
            "api_error_rate": round(api_errors / api_requests * 100, 1) if api_requests else 0,
            "transactions_total": transaction_total,
            "transactions_period": recent_transactions,
            "budgets_total": budget_total,
            "goals_total": goal_total,
            "bills_total": bill_total,
            "receipts_total": receipt_total,
        },
        "daily": daily,
        "feature_usage": feature_usage,
        "recent_activity": recent_activity,
    }
