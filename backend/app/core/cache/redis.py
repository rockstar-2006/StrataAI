import json
import time
from typing import Any

import redis.asyncio as aioredis

from app.core.config.settings import get_settings
from app.core.logging.logger import get_logger

logger = get_logger(__name__)

_redis_client: aioredis.Redis | None = None
_redis_backoff_until: float = 0.0

CACHE_TTL_SECONDS = 900  # 15 minutes — matches Section 7.3 of architecture.md


def get_redis() -> aioredis.Redis:
    """Return a shared async Redis client with fast connect timeout."""
    global _redis_client
    if _redis_client is None:
        settings = get_settings()
        _redis_client = aioredis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=2.5,
            socket_timeout=2.5,
        )
    return _redis_client


async def cache_get_json(key: str) -> Any | None:
    """Safely read JSON from Redis; fast-skip if Redis is offline."""
    global _redis_backoff_until
    if time.monotonic() < _redis_backoff_until:
        return None
    try:
        raw = await get_redis().get(key)
        return json.loads(raw) if raw else None
    except Exception as exc:
        _redis_backoff_until = time.monotonic() + 60.0
        logger.warning("redis_offline_fast_skip", key=key, error=str(exc))
        return None


async def cache_set_json(key: str, value: Any, ttl_seconds: int = CACHE_TTL_SECONDS) -> None:
    """Safely write JSON to Redis with TTL; fast-skip if Redis is offline."""
    global _redis_backoff_until
    if time.monotonic() < _redis_backoff_until:
        return
    try:
        await get_redis().set(key, json.dumps(value, default=str), ex=ttl_seconds)
    except Exception as exc:
        _redis_backoff_until = time.monotonic() + 60.0
        logger.warning("redis_offline_fast_skip", key=key, error=str(exc))
