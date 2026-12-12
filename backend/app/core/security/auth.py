import base64
import hashlib
import hmac
import json
import os
import time
from uuid import UUID

from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config.settings import get_settings
from app.core.database.postgres import get_db
from app.models.db.session import AnalysisSession
from app.models.db.user import User

_raw_secret = get_settings().AUTH_SECRET or os.environ.get("AUTH_SECRET")
if not _raw_secret:
    raise RuntimeError("AUTH_SECRET environment variable must be set")
AUTH_SECRET = _raw_secret.encode("utf-8")
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"{base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_b64, dk_b64 = stored_hash.split("$", 1)
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(dk_b64)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("utf-8")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_access_token(user_id: UUID, email: str) -> str:
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    payload = _b64url(
        json.dumps(
            {
                "sub": str(user_id),
                "email": email,
                "exp": int(time.time()) + TOKEN_TTL_SECONDS,
            }
        ).encode("utf-8")
    )
    signing_input = f"{header}.{payload}".encode("utf-8")
    sig = _b64url(hmac.new(AUTH_SECRET, signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}"


def decode_access_token(token: str) -> dict | None:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header, payload, sig = parts
        signing_input = f"{header}.{payload}".encode("utf-8")
        expected_sig = _b64url(hmac.new(AUTH_SECRET, signing_input, hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected_sig):
            return None
        data = json.loads(_b64url_decode(payload))
        if data.get("exp", 0) < time.time():
            return None
        return data
    except Exception:
        return None


async def get_optional_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Return authenticated User if Bearer token is valid, else None (guest/demo mode)."""
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_access_token(token)
    if not payload or not payload.get("sub"):
        return None
    try:
        uid = UUID(payload["sub"])
    except ValueError:
        return None
    res = await db.execute(select(User).where(User.id == uid))
    return res.scalar_one_or_none()


async def require_user(
    user: User | None = Depends(get_optional_user),
) -> User:
    """Require a valid authenticated user for protected workspace routes."""
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    return user


async def verify_session_access(
    session_id: UUID,
    user: User | None,
    db: AsyncSession,
) -> AnalysisSession:
    """Verify the session exists and belongs to the authenticated user."""
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    res = await db.execute(select(AnalysisSession).where(AnalysisSession.id == session_id))
    session = res.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    if session.user_id != user.id:
        raise HTTPException(status_code=403, detail="You do not have access to this session.")
    return session
