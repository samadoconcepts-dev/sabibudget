from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Response, Cookie, Request
from app.core.rate_limit import limiter
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import settings
from app.db.database import get_db
from app.models.entities import User, RefreshSession, ActionToken
from app.schemas.common import RegisterIn, LoginIn, ActionTokenIn
from app.schemas.privy import PrivyLoginIn
from app.services.security import hash_password, verify_password, create_access_token, new_opaque_token, token_digest
from app.services.email import send_action_email
from app.services.finance import seed_categories
from app.services.privy import PrivyConfigurationError, PrivyTokenError, google_profile_from_identity_claims, verify_privy_token

router = APIRouter(prefix="/auth", tags=["Authentication"])

async def issue_action_token(db, user, purpose: str, expires: timedelta) -> str:
    raw = new_opaque_token()
    db.add(ActionToken(user_id=user.id, token_hash=token_digest(raw), purpose=purpose, expires_at=datetime.now(timezone.utc) + expires))
    await db.flush()
    return raw

@router.post("/register", status_code=201)
@limiter.limit("5/minute")
async def register(request: Request, data: RegisterIn, db: AsyncSession = Depends(get_db)):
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
    expiry = row.expires_at.replace(tzinfo=timezone.utc) if row and row.expires_at.tzinfo is None else (row.expires_at if row else now)
    if row is None or expiry <= now:
        raise HTTPException(400, "Verification link is invalid or has expired.")
    user = await db.get(User, row.user_id)
    if user is None:
        raise HTTPException(400, "Account is unavailable.")
    user.is_verified = True
    row.used_at = now
    await db.commit()
    return {"message": "Email verified. You can now sign in."}

def set_refresh_cookie(response: Response, token: str | None):
    response.set_cookie(
        key="sb_refresh",
        value=token or "",
        httponly=True,
        secure=settings.app_env == "production",
        samesite="none" if settings.app_env == "production" else "lax",
        path="/api/v1/auth",
        max_age=settings.refresh_token_days * 24 * 60 * 60 if token else 0,
    )

@router.post("/login")
@limiter.limit("5/minute")
async def login(request: Request, data: LoginIn, response: Response, db: AsyncSession = Depends(get_db)):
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
    set_refresh_cookie(response, raw)
    return {"access_token":create_access_token(str(user.id)),"token_type":"bearer","expires_in":settings.access_token_minutes*60,"user":{"id":str(user.id),"email":user.email,"full_name":user.full_name,"is_verified":user.is_verified}}


@router.post("/privy")
@limiter.limit("10/minute")
async def login_with_privy(request: Request, data: PrivyLoginIn, response: Response, db: AsyncSession = Depends(get_db)):
    """Authenticate a Google social login through Privy's signed tokens."""
    try:
        access_claims = verify_privy_token(data.access_token)
        identity_claims = verify_privy_token(data.identity_token)
        if access_claims.get("sub") != identity_claims.get("sub"):
            raise PrivyTokenError("The Privy access and identity tokens belong to different users.")
        email, full_name = google_profile_from_identity_claims(identity_claims)
    except PrivyConfigurationError:
        raise HTTPException(503, "Privy social login is not configured on this server.")
    except PrivyTokenError as exc:
        raise HTTPException(401, str(exc))

    privy_user_id = access_claims["sub"]
    user = await db.scalar(select(User).where(User.privy_user_id == privy_user_id))

    if user is None:
        # Never merge an existing password account based only on a matching email.
        # Account linking must be an authenticated, explicit user action.
        existing_email = await db.scalar(select(User.id).where(User.email == email))
        if existing_email:
            raise HTTPException(
                409,
                "An account already uses this email. Sign in with your existing method; accounts are not auto-merged.",
            )

        user = User(
            email=email,
            full_name=full_name[:100],
            password_hash=hash_password(new_opaque_token()),
            privy_user_id=privy_user_id,
            is_verified=True,
            is_active=True,
        )
        db.add(user)
        try:
            await db.flush()
            await seed_categories(db, user.id)
        except IntegrityError:
            await db.rollback()
            raise HTTPException(409, "This Privy account or email is already registered. Please sign in again.")

    if not user.is_active:
        raise HTTPException(403, "This SabiBudget account is disabled.")

    raw = new_opaque_token()
    now = datetime.now(timezone.utc)
    db.add(RefreshSession(
        user_id=user.id,
        token_hash=token_digest(raw),
        expires_at=now + timedelta(days=settings.refresh_token_days),
    ))
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "Could not create a session for this account. Please try again.")

    set_refresh_cookie(response, raw)
    return {
        "access_token": create_access_token(str(user.id)),
        "token_type": "bearer",
        "expires_in": settings.access_token_minutes * 60,
        "user": {
            "id": str(user.id),
            "email": user.email,
            "full_name": user.full_name,
            "is_verified": user.is_verified,
        },
    }

@router.post("/refresh")
@limiter.limit("15/minute")
async def refresh(request: Request, response: Response, refresh_token: str | None = Cookie(default=None, alias="sb_refresh"), db: AsyncSession = Depends(get_db)):
    if not refresh_token:
        raise HTTPException(401, "Refresh session is unavailable.")
    session = await db.scalar(select(RefreshSession).where(RefreshSession.token_hash == token_digest(refresh_token), RefreshSession.revoked_at.is_(None)))
    now = datetime.now(timezone.utc)
    expiry = session.expires_at.replace(tzinfo=timezone.utc) if session and session.expires_at.tzinfo is None else (session.expires_at if session else now)
    if session is None or expiry <= now:
        set_refresh_cookie(response, None)
        raise HTTPException(401, "Refresh session is invalid or expired.")
    user = await db.get(User, session.user_id)
    if user is None or not user.is_active:
        set_refresh_cookie(response, None)
        raise HTTPException(401, "Account is unavailable.")
    session.revoked_at = now
    raw = new_opaque_token()
    db.add(RefreshSession(user_id=user.id, token_hash=token_digest(raw), expires_at=now + timedelta(days=settings.refresh_token_days)))
    await db.commit()
    set_refresh_cookie(response, raw)
    return {"access_token":create_access_token(str(user.id)),"token_type":"bearer","expires_in":settings.access_token_minutes*60}

@router.post("/logout")
async def logout(response: Response, refresh_token: str | None = Cookie(default=None, alias="sb_refresh"), db: AsyncSession = Depends(get_db)):
    if refresh_token:
        session = await db.scalar(select(RefreshSession).where(RefreshSession.token_hash == token_digest(refresh_token), RefreshSession.revoked_at.is_(None)))
        if session:
            session.revoked_at = datetime.now(timezone.utc)
            await db.commit()
    set_refresh_cookie(response, None)
    return {"message":"Signed out."}

@router.post("/forgot-password")
@limiter.limit("3/hour")
async def forgot_password(request: Request, data: dict, db: AsyncSession = Depends(get_db)):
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
@limiter.limit("5/hour")
async def reset_password(request: Request, data: dict, db: AsyncSession = Depends(get_db)):
    token = str(data.get("token", ""))
    password = str(data.get("password", ""))
    if len(password) < 12 or len(password) > 128:
        raise HTTPException(422, "Password must contain 12 to 128 characters.")
    row = await db.scalar(select(ActionToken).where(ActionToken.token_hash == token_digest(token), ActionToken.purpose == "reset_password", ActionToken.used_at.is_(None)))
    now = datetime.now(timezone.utc)
    expiry = row.expires_at.replace(tzinfo=timezone.utc) if row and row.expires_at.tzinfo is None else (row.expires_at if row else now)
    if row is None or expiry <= now:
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
