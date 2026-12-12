from typing import Any

from app.models.schemas.dataset_schema import DataQualityReport


def build_schema_card(table_name: str, report: DataQualityReport) -> dict[str, Any]:
    """Build a compact (~500 tokens) schema representation so the LLM never needs raw CSV rows."""
    cols_summary = []
    for col in report.columns:
        entry: dict[str, Any] = {
            "name": col.name,
            "type": col.dtype,
            "distinct": col.distinct_count,
            "null_pct": col.null_pct,
        }
        if col.min_value is not None:
            entry["min"] = col.min_value
            entry["max"] = col.max_value
        if col.mean_value is not None:
            entry["mean"] = col.mean_value
        if col.sample_values:
            entry["samples"] = col.sample_values[:5]
        cols_summary.append(entry)

    return {
        "table_name": table_name,
        "row_count": report.row_count,
        "columns": cols_summary,
    }
