import hashlib
import hmac
import time
from urllib.parse import urlencode
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config.settings import get_settings
from app.core.database.postgres import get_db
from app.core.security.auth import (
    AUTH_SECRET,
    create_access_token,
    get_optional_user,
    hash_password,
    verify_password,
)
from app.models.db.user import User

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    full_name: str = Field(..., min_length=2, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    credits: int = 250
    auth_provider: str = "local"
    avatar_url: str | None = None
    created_at: str | None = None


class AuthResponse(BaseModel):
    access_token: str
    user: UserOut


def _user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        credits=user.credits,
        auth_provider=user.auth_provider,
        avatar_url=user.avatar_url,
        created_at=user.created_at.isoformat() if user.created_at else None,
    )


def _sign_oauth_state() -> str:
    ts = str(int(time.time()))
    sig = hmac.new(AUTH_SECRET, ts.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
    return f"{ts}.{sig}"


def _verify_oauth_state(state: str) -> bool:
    try:
        ts_str, sig = state.split(".", 1)
        expected = hmac.new(AUTH_SECRET, ts_str.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
        if not hmac.compare_digest(sig, expected):
            return False
        return abs(time.time() - int(ts_str)) <= 600
    except Exception:
        return False


@router.post("/register", response_model=AuthResponse)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)) -> AuthResponse:
    settings = get_settings()
    email = payload.email.strip().lower()
    existing = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        auth_provider="local",
        credits=settings.INITIAL_USER_CREDITS,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=_user_out(user))


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)) -> AuthResponse:
    email = payload.email.strip().lower()
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if user.auth_provider == "google" and not user.password_hash:
        raise HTTPException(
            status_code=400,
            detail="This account uses Google Sign-In. Please click 'Continue with Google'.",
        )
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=_user_out(user))


@router.get("/me", response_model=UserOut)
async def me(user: User | None = Depends(get_optional_user)) -> UserOut:
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    return _user_out(user)


@router.get("/google/status")
async def google_oauth_status() -> dict[str, bool]:
    settings = get_settings()
    return {"configured": bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)}


@router.get("/google/login")
async def google_login():
    settings = get_settings()
    if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
        raise HTTPException(
            status_code=501,
            detail="Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.",
        )

    params = urlencode(
        {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "redirect_uri": settings.GOOGLE_REDIRECT_URI,
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "offline",
            "prompt": "select_account",
            "state": _sign_oauth_state(),
        }
    )
    return RedirectResponse(url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}")


@router.get("/google/callback")
async def google_callback(
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    frontend_auth = f"{settings.FRONTEND_URL.rstrip('/')}/auth"

    if error or not code or not state or not _verify_oauth_state(state):
        msg = error or "Google authentication failed or expired."
        return RedirectResponse(url=f"{frontend_auth}?{urlencode({'error': msg})}")

    async with httpx.AsyncClient(timeout=15) as client:
        token_res = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        if token_res.status_code != 200:
            return RedirectResponse(
                url=f"{frontend_auth}?{urlencode({'error': 'Failed to exchange Google OAuth code.'})}"
            )
        access_token = token_res.json().get("access_token")
        if not access_token:
            return RedirectResponse(
                url=f"{frontend_auth}?{urlencode({'error': 'Google token response missing access_token.'})}"
            )

        info_res = await client.get(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if info_res.status_code != 200:
            return RedirectResponse(
                url=f"{frontend_auth}?{urlencode({'error': 'Failed to fetch Google user profile.'})}"
            )
        profile = info_res.json()

    email = str(profile.get("email", "")).strip().lower()
    if not email or not profile.get("email_verified"):
        return RedirectResponse(
            url=f"{frontend_auth}?{urlencode({'error': 'Google account email is not verified.'})}"
        )

    full_name = str(profile.get("name") or email.split("@")[0]).strip()
    avatar_url = profile.get("picture")

    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if not user:
        user = User(
            email=email,
            full_name=full_name,
            password_hash="",
            auth_provider="google",
            avatar_url=avatar_url,
            credits=settings.INITIAL_USER_CREDITS,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
    else:
        if avatar_url and user.avatar_url != avatar_url:
            user.avatar_url = avatar_url
            await db.commit()
            await db.refresh(user)

    jwt_token = create_access_token(user.id, user.email)
    return RedirectResponse(url=f"{frontend_auth}?{urlencode({'token': jwt_token})}")
