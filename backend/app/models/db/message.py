import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, String, Text, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database.postgres import Base

JSONVariant = JSON().with_variant(JSONB(), "postgresql")


class MessageRecord(Base):
    """Persists conversation turns, reasoning steps, generated code, charts, and telemetry."""

    __tablename__ = "messages"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(32), nullable=False)  # user | assistant
    content: Mapped[str] = mapped_column(Text, nullable=False)
    intent: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reasoning_steps: Mapped[list[str]] = mapped_column(JSONVariant, default=list)
    generated_sql: Mapped[str | None] = mapped_column(Text, nullable=True)
    generated_pandas: Mapped[str | None] = mapped_column(Text, nullable=True)
    chart_spec: Mapped[dict[str, Any] | None] = mapped_column(JSONVariant, nullable=True)
    anomaly_report: Mapped[dict[str, Any] | None] = mapped_column(JSONVariant, nullable=True)
    trace_meta: Mapped[dict[str, Any]] = mapped_column(JSONVariant, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    session = relationship("AnalysisSession", back_populates="messages")
