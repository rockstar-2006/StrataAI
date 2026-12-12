from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import auth, chat, dashboard, datasets, export, health, llm, sessions
from app.core.config.settings import get_settings
from app.core.database.postgres import init_db
from app.core.logging.logger import configure_logging, get_logger

configure_logging()
logger = get_logger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
    await init_db()
    logger.info("backend_started", data_dir=str(settings.DATA_DIR))
    yield


app = FastAPI(
    title="AI Data Analyst API",
    version="1.0.0",
    description="Production-grade AI Data Analyst powered by DuckDB, LangGraph, and Statistical Anomaly Detection.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(llm.router)
app.include_router(sessions.router)
app.include_router(datasets.router)
app.include_router(chat.router)
app.include_router(dashboard.router)
app.include_router(export.router)
