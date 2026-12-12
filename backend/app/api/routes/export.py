from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.postgres import get_db
from app.core.security.auth import get_optional_user, verify_session_access
from app.models.db.dataset import DatasetRecord
from app.models.db.message import MessageRecord
from app.models.db.user import User
from app.services.export.report_exporter import generate_markdown_report

router = APIRouter(prefix="/api/sessions/{session_id}/export", tags=["export"])


@router.get("/markdown", response_class=PlainTextResponse)
async def export_markdown(
    session_id: UUID,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> PlainTextResponse:
    """Export the full session analysis, data quality report, SQL, and insights as Markdown."""
    sess = await verify_session_access(session_id, user, db)

    datasets = (
        await db.execute(select(DatasetRecord).where(DatasetRecord.session_id == session_id))
    ).scalars().all()
    messages = (
        await db.execute(
            select(MessageRecord)
            .where(MessageRecord.session_id == session_id)
            .order_by(MessageRecord.created_at)
        )
    ).scalars().all()

    md = generate_markdown_report(
        session_title=sess.title,
        datasets=[
            {
                "table_name": d.table_name,
                "original_filename": d.original_filename,
                "row_count": d.row_count,
                "column_count": d.column_count,
                "quality_report": d.quality_report,
            }
            for d in datasets
        ],
        messages=[
            {
                "role": m.role,
                "content": m.content,
                "generated_sql": m.generated_sql,
                "generated_pandas": m.generated_pandas,
                "reasoning_steps": m.reasoning_steps,
            }
            for m in messages
        ],
    )
    return PlainTextResponse(
        content=md,
        headers={"Content-Disposition": f'attachment; filename="analysis_{session_id}.md"'},
    )
