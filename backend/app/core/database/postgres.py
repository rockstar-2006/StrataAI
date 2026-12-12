from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config.settings import get_settings


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy ORM models."""


settings = get_settings()


def _normalize_db_url(raw: str) -> str:
    url = (raw or "").strip().strip('"').strip("'")
    if not url or url.startswith("<"):
        return "sqlite+aiosqlite:///./local_analyst.db"
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]
    # asyncpg rejects psycopg-style ?sslmode=... query params
    if url.startswith("postgresql+asyncpg://") and "sslmode=" in url:
        url = url.replace("sslmode=require", "ssl=require").replace("&channel_binding=require", "")
    return url


db_url = _normalize_db_url(settings.DATABASE_URL)
is_sqlite = db_url.startswith("sqlite")
engine_kwargs = {"echo": False} if is_sqlite else {
    "echo": False,
    "pool_pre_ping": True,
    "pool_size": 10,
    "max_overflow": 20,
}

engine = create_async_engine(db_url, **engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def init_db() -> None:
    """Create database tables if they do not exist and auto-migrate lightweight columns."""
    from sqlalchemy import text

    from app.models.db import dataset, message, session, user  # noqa: F401

    async with engine.begin() as conn:
        if not is_sqlite:
            # Serialize DDL across concurrent Uvicorn workers on cold Postgres startup
            await conn.execute(text("SELECT pg_advisory_xact_lock(74829103)"))
        await conn.run_sync(Base.metadata.create_all)
        if not is_sqlite:
            await conn.execute(text("ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_id UUID"))
            await conn.execute(
                text("ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(32) NOT NULL DEFAULT 'local'")
            )
            await conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(512)"))
            await conn.execute(
                text("ALTER TABLE users ADD COLUMN IF NOT EXISTS credits INTEGER NOT NULL DEFAULT 100")
            )
        if is_sqlite:
            cols = (await conn.execute(text("PRAGMA table_info(sessions)"))).fetchall()
            col_names = {c[1] for c in cols}
            if "user_id" not in col_names:
                await conn.execute(text("ALTER TABLE sessions ADD COLUMN user_id CHAR(36)"))

            u_cols = (await conn.execute(text("PRAGMA table_info(users)"))).fetchall()
            u_col_names = {c[1] for c in u_cols}
            if "auth_provider" not in u_col_names:
                await conn.execute(
                    text("ALTER TABLE users ADD COLUMN auth_provider VARCHAR(32) NOT NULL DEFAULT 'local'")
                )
            if "avatar_url" not in u_col_names:
                await conn.execute(text("ALTER TABLE users ADD COLUMN avatar_url VARCHAR(512)"))
            if "credits" not in u_col_names:
                await conn.execute(
                    text("ALTER TABLE users ADD COLUMN credits INTEGER NOT NULL DEFAULT 100")
                )


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async database session."""
    async with AsyncSessionLocal() as db:
        try:
            yield db
        finally:
            await db.close()
