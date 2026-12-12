import duckdb
from fastapi import APIRouter
from sqlalchemy import text

from app.core.cache.redis import get_redis
from app.core.database.postgres import AsyncSessionLocal

router = APIRouter(tags=["health"])


@router.get("/health")
async def health_check() -> dict[str, str]:
    """Readiness probe verifying Postgres, Redis, and DuckDB."""
    db_status = "ok"
    redis_status = "ok"
    duckdb_status = "ok"

    try:
        async with AsyncSessionLocal() as db:
            await db.execute(text("SELECT 1"))
    except Exception:
        db_status = "error"

    try:
        await get_redis().ping()
    except Exception:
        redis_status = "degraded"

    try:
        conn = duckdb.connect(":memory:")
        conn.execute("SELECT 1").fetchone()
        conn.close()
    except Exception:
        duckdb_status = "error"

    overall = "healthy" if db_status == "ok" and duckdb_status == "ok" else "unhealthy"
    return {
        "status": overall,
        "postgres": db_status,
        "redis": redis_status,
        "duckdb": duckdb_status,
    }
