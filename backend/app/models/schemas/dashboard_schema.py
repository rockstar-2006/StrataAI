from typing import Any

from pydantic import BaseModel, Field


class KpiMetric(BaseModel):
    label: str
    value: str
    subtext: str | None = None


class DashboardResponse(BaseModel):
    session_id: str
    kpis: list[KpiMetric] = Field(default_factory=list)
    charts: list[dict[str, Any]] = Field(default_factory=list)
    summary_insights: list[str] = Field(default_factory=list)
