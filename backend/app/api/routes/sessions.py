import time
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.postgres import get_db
from app.core.security.auth import get_optional_user, require_user, verify_session_access
from app.models.db.dataset import DatasetRecord
from app.models.db.message import MessageRecord
from app.models.db.session import AnalysisSession
from app.models.db.user import User
from app.models.schemas.chat_schema import SessionCreateRequest, SessionOut
from app.services.execution.duckdb_runner import run_duckdb_query

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


@router.get("")
async def list_sessions(
    user: User = Depends(require_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    """List past analysis sessions owned by the authenticated user."""
    query = (
        select(AnalysisSession)
        .where(AnalysisSession.user_id == user.id)
        .order_by(desc(AnalysisSession.created_at))
        .limit(30)
    )

    sessions = (await db.execute(query)).scalars().all()
    results: list[dict] = []
    for s in sessions:
        ds_count = (
            await db.execute(select(func.count()).select_from(DatasetRecord).where(DatasetRecord.session_id == s.id))
        ).scalar_one()
        msg_count = (
            await db.execute(select(func.count()).select_from(MessageRecord).where(MessageRecord.session_id == s.id))
        ).scalar_one()
        results.append(
            {
                "id": str(s.id),
                "title": s.title,
                "created_at": s.created_at.isoformat(),
                "dataset_count": ds_count,
                "message_count": msg_count,
            }
        )
    return results


@router.post("", response_model=SessionOut)
async def create_session(
    payload: SessionCreateRequest,
    user: User = Depends(require_user),
    db: AsyncSession = Depends(get_db),
) -> SessionOut:
    """Create a new isolated analysis workspace session."""
    session = AnalysisSession(title=payload.title, user_id=user.id)
    db.add(session)
    await db.commit()
    await db.refresh(session)
    return SessionOut.model_validate(session, from_attributes=True)


@router.get("/{session_id}", response_model=SessionOut)
async def get_session(
    session_id: UUID,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> SessionOut:
    session = await verify_session_access(session_id, user, db)
    return SessionOut.model_validate(session, from_attributes=True)


@router.patch("/{session_id}", response_model=SessionOut)
async def rename_session(
    session_id: UUID,
    payload: SessionCreateRequest,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> SessionOut:
    """Rename an existing analysis session."""
    session = await verify_session_access(session_id, user, db)
    session.title = payload.title.strip()[:255] or session.title
    await db.commit()
    await db.refresh(session)
    return SessionOut.model_validate(session, from_attributes=True)


@router.delete("/{session_id}")
async def delete_session(
    session_id: UUID,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    session = await verify_session_access(session_id, user, db)
    await db.delete(session)
    await db.commit()
    return {"status": "deleted"}


class ExecuteSqlRequest(BaseModel):
    sql: str


@router.post("/{session_id}/execute-sql")
async def execute_session_sql(
    session_id: UUID,
    payload: ExecuteSqlRequest,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Validate SQL via AST guard and execute live against the session's DuckDB tables."""
    await verify_session_access(session_id, user, db)
    ds_res = await db.execute(
        select(DatasetRecord).where(DatasetRecord.session_id == session_id)
    )
    datasets = ds_res.scalars().all()
    if not datasets:
        raise HTTPException(status_code=400, detail="No datasets uploaded in this session.")

    table_paths = {d.table_name: d.parquet_path for d in datasets}
    t0 = time.perf_counter()
    try:
        result = run_duckdb_query(payload.sql, table_paths)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    elapsed_ms = (time.perf_counter() - t0) * 1000
    return {
        "sql": result.sql,
        "columns": result.columns,
        "rows": result.rows[:100],
        "row_count": result.row_count,
        "latency_ms": round(elapsed_ms, 1),
    }
