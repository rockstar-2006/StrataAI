import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # LLM Settings
    LLM_PROVIDER: Literal["openai", "gemini", "anthropic", "groq"] = "groq"
    LLM_MODEL: str = "openai/gpt-oss-120b"
    OPENAI_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""
    GROQ_API_KEY: str = ""

    # Persistence & Cache (defaults to local SQLite; overridden to Postgres in docker-compose.yml / Vercel)
    DATABASE_URL: str = (
        "sqlite+aiosqlite:////tmp/local_analyst.db"
        if os.getenv("VERCEL")
        else "sqlite+aiosqlite:///./local_analyst.db"
    )
    REDIS_URL: str = "redis://localhost:6379/0"

    # Storage & Execution Guardrails
    DATA_DIR: Path = Path("/tmp/sessions") if os.getenv("VERCEL") else Path("./data/sessions")
    MAX_UPLOAD_SIZE_MB: int = 50
    QUERY_TIMEOUT_SECONDS: int = 10
    MAX_QUERY_ROWS: int = 500
    MAX_AGENT_RETRIES: int = 2
    DUCKDB_MEMORY_LIMIT: str = "512MB"

    # Server
    BACKEND_CORS_ORIGINS: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    LOG_LEVEL: str = "INFO"
    AUTH_SECRET: str = ""

    # Google OAuth2 & Credits
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/auth/google/callback"
    FRONTEND_URL: str = "http://localhost:3000"
    INITIAL_USER_CREDITS: int = 250


@lru_cache
def get_settings() -> Settings:
    return Settings()
