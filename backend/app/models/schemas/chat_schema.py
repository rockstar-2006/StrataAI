from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=4000)
    active_dataset_id: UUID | None = None


class FeedbackRequest(BaseModel):
    rating: Literal["up", "down"]


class ChartConfigRequest(BaseModel):
    should_render: bool = False
    chart_type: Literal["bar", "line", "pie", "scatter", "box", "histogram"] = "bar"
    x_key: str | None = None
    y_keys: list[str] = Field(default_factory=list)
    title: str = "Analysis Chart"
    x_label: str | None = None
    y_label: str | None = None


class MessageOut(BaseModel):
    id: UUID
    session_id: UUID
    role: str
    content: str
    intent: str | None = None
    reasoning_steps: list[str] = Field(default_factory=list)
    generated_sql: str | None = None
    generated_pandas: str | None = None
    chart_spec: dict[str, Any] | None = None
    anomaly_report: dict[str, Any] | None = None
    trace_meta: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class SessionCreateRequest(BaseModel):
    title: str = "New Data Analysis"


class SessionOut(BaseModel):
    id: UUID
    title: str
    created_at: datetime
