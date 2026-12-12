from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class ColumnProfile(BaseModel):
    name: str
    dtype: str
    null_count: int
    null_pct: float
    distinct_count: int
    min_value: Any | None = None
    max_value: Any | None = None
    mean_value: float | None = None
    sample_values: list[Any] = Field(default_factory=list)


class QualityWarning(BaseModel):
    severity: str  # info | warning | critical
    column: str | None = None
    message: str


class DataQualityReport(BaseModel):
    row_count: int
    column_count: int
    duplicate_rows: int
    missing_cells_pct: float
    health_score: int  # 0 - 100
    warnings: list[QualityWarning] = Field(default_factory=list)
    columns: list[ColumnProfile] = Field(default_factory=list)


class JoinSuggestion(BaseModel):
    left_table: str
    left_column: str
    right_table: str
    right_column: str
    confidence: float


class DatasetOut(BaseModel):
    id: UUID
    session_id: UUID
    table_name: str
    original_filename: str
    row_count: int
    column_count: int
    quality_report: DataQualityReport
    schema_card: dict[str, Any]
    created_at: datetime


class DatasetUploadResponse(BaseModel):
    datasets: list[DatasetOut]
    suggested_joins: list[JoinSuggestion] = Field(default_factory=list)
