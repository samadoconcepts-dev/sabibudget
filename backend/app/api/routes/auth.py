from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import settings
from app.db.database import get_db
from app.models.entities import User, RefreshSession, ActionToken
from app.schemas.common import RegisterIn, LoginIn, RefreshIn, TokenOut, UserOut, ActionTokenIn
from app.services.security import hash_password, verify_password, create_access_token, new_opaque_token, token_digest
from app.services.email import send_action_email
from app.services.finance import seed_categories

router = APIRouter(prefix="/auth", tags=["Authentication"])

async def issue_action_token(db, user, purpose: str, expires: timedelta) -> str:
    raw = new_opaque_token()
    db.add(ActionToken(user_id=user.id, token_hash=token_digest(raw), purpose=purpose, expires_at=datetime.now(timezone.utc) + expires))
    await db.flush()
    return raw

@router.post("/register", status_code=201)
async def register(data: RegisterIn, db: AsyncSession = Depends(get_db)):
    email = data.email.lower().strip()
    if await db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists.")
    user = User(email=email, full_name=data.full_name.strip(), password_hash=hash_password(data.password))
    db.add(user)
    await db.flush()
    await seed_categories(db, user.id)
    token = await issue_action_token(db, user, "verify_email", timedelta(hours=settings.verification_token_hours))
    await db.commit()
    url = settings.frontend_base_url.rstrip("/") + "/#/verify-email?token=" + token
    sent = send_action_email(user.email, "Verify your SabiBudget email", url)
    response = {"message": "Account created. Check your email to verify your address.", "user_id": str(user.id), "email_sent": sent}
    if settings.app_env != "production" and not sent:
        response["development_token"] = token
    return response

@router.post("/verify-email")
async def verify_email(data: ActionTokenIn, db: AsyncSession = Depends(get_db)):
    row = await db.scalar(select(ActionToken).where(ActionToken.token_hash == token_digest(data.token), ActionToken.purpose == "verify_email", ActionToken.used_at.is_(None)))
    now = datetime.now(timezone.utc)
    if row is None or row.expires_at <= now:
        raise HTTPException(400, "Verification link is invalid or has expired.")
    user = await db.get(User, row.user_id)
    if user is None:
        raise HTTPException(400, "Account is unavailable.")
    user.is_verified = True
    row.used_at = now
    await db.commit()
    return {"message": "Email verified. You can now sign in."}

@router.post("/login", response_model=TokenOut)
async def login(data: LoginIn, db: AsyncSession = Depends(get_db)):
    user = await db.scalar(select(User).where(User.email == data.email.lower().strip()))
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Email or password is incorrect.")
    if not user.is_active:
        raise HTTPException(403, "This account is disabled.")
    if not user.is_verified:
        raise HTTPException(403, "Verify your email before signing in.")
    raw = new_opaque_token()
    expiry = datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days)
    db.add(RefreshSession(user_id=user.id, token_hash=token_digest(raw), expires_at=expiry))
    await db.commit()
    return TokenOut(access_token=create_access_token(str(user.id)), refresh_token=raw, expires_in=settings.access_token_minutes * 60, user=user)

@router.post("/refresh")
async def refresh(data: RefreshIn, db: AsyncSession = Depends(get_db)):
    session = await db.scalar(select(RefreshSession).where(RefreshSession.token_hash == token_digest(data.refresh_token), RefreshSession.revoked_at.is_(None)))
    now = datetime.now(timezone.utc)
    if session is None or session.expires_at <= now:
        raise HTTPException(401, "Refresh token is invalid or expired.")
    user = await db.get(User, session.user_id)
    if user is None or not user.is_active:
        raise HTTPException(401, "Account is unavailable.")
    session.revoked_at = now
    raw = new_opaque_token()
    db.add(RefreshSession(user_id=user.id, token_hash=token_digest(raw), expires_at=now + timedelta(days=settings.refresh_token_days)))
    await db.commit()
    return {"access_token": create_access_token(str(user.id)), "refresh_token": raw, "token_type": "bearer", "expires_in": settings.access_token_minutes * 60}

@router.post("/logout")
async def logout(data: RefreshIn, db: AsyncSession = Depends(get_db)):
    session = await db.scalar(select(RefreshSession).where(RefreshSession.token_hash == token_digest(data.refresh_token), RefreshSession.revoked_at.is_(None)))
    if session:
        session.revoked_at = datetime.now(timezone.utc)
        await db.commit()
    return {"message": "Signed out."}

@router.post("/forgot-password")
async def forgot_password(data: dict, db: AsyncSession = Depends(get_db)):
    from pydantic import EmailStr, TypeAdapter, ValidationError
    try:
        email = TypeAdapter(EmailStr).validate_python(data.get("email", "")).lower()
    except ValidationError:
        return {"message": "If an account exists for that email, a reset link will be sent."}
    user = await db.scalar(select(User).where(User.email == email, User.is_active.is_(True)))
    if user:
        token = await issue_action_token(db, user, "reset_password", timedelta(minutes=settings.password_reset_token_minutes))
        await db.commit()
        url = settings.frontend_base_url.rstrip("/") + "/#/reset-password?token=" + token
        sent = send_action_email(user.email, "Reset your SabiBudget password", url)
        if settings.app_env != "production" and not sent:
            return {"message": "If an account exists for that email, a reset link will be sent.", "development_token": token}
    return {"message": "If an account exists for that email, a reset link will be sent."}

@router.post("/reset-password")
async def reset_password(data: dict, db: AsyncSession = Depends(get_db)):
    token = str(data.get("token", ""))
    password = str(data.get("password", ""))
    if len(password) < 12 or len(password) > 128:
        raise HTTPException(422, "Password must contain 12 to 128 characters.")
    row = await db.scalar(select(ActionToken).where(ActionToken.token_hash == token_digest(token), ActionToken.purpose == "reset_password", ActionToken.used_at.is_(None)))
    now = datetime.now(timezone.utc)
    if row is None or row.expires_at <= now:
        raise HTTPException(400, "Password reset link is invalid or has expired.")
    user = await db.get(User, row.user_id)
    if user is None:
        raise HTTPException(400, "Account is unavailable.")
    user.password_hash = hash_password(password)
    row.used_at = now
    sessions = (await db.scalars(select(RefreshSession).where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None)))).all()
    for item in sessions:
        item.revoked_at = now
    await db.commit()
    return {"message": "Password updated. Sign in with your new password."}
