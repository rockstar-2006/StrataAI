from typing import Any

import numpy as np
import pandas as pd

from app.models.schemas.dataset_schema import ColumnProfile, DataQualityReport, QualityWarning


def _to_json_safe(val: Any) -> Any:
    if val is None or (isinstance(val, float) and (np.isnan(val) or np.isinf(val))):
        return None
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating,)):
        return round(float(val), 4)
    if isinstance(val, (pd.Timestamp,)):
        return val.isoformat()
    return str(val) if not isinstance(val, (int, float, bool, str)) else val


def profile_dataframe(df: pd.DataFrame, normalization_warnings: list[str] | None = None) -> DataQualityReport:
    """Compute comprehensive Data Quality Scorecard and per-column statistics."""
    row_count = int(len(df))
    col_count = int(len(df.columns))
    duplicate_rows = int(df.duplicated().sum()) if row_count > 0 else 0
    total_cells = max(row_count * col_count, 1)
    total_nulls = int(df.isna().sum().sum())
    missing_cells_pct = round((total_nulls / total_cells) * 100.0, 2)

    warnings: list[QualityWarning] = [
        QualityWarning(severity="info", message=msg) for msg in (normalization_warnings or [])
    ]

    if duplicate_rows > 0:
        warnings.append(
            QualityWarning(
                severity="warning",
                message=f"Found {duplicate_rows} exact duplicate row(s) ({round(duplicate_rows / max(row_count, 1) * 100, 1)}%).",
            )
        )

    columns: list[ColumnProfile] = []
    high_null_cols = 0

    for col in df.columns:
        series = df[col]
        null_count = int(series.isna().sum())
        null_pct = round((null_count / max(row_count, 1)) * 100.0, 2)
        distinct_count = int(series.nunique(dropna=True))

        if null_pct > 20.0:
            high_null_cols += 1
            warnings.append(
                QualityWarning(
                    severity="warning" if null_pct < 50 else "critical",
                    column=col,
                    message=f"Column '{col}' has {null_pct}% missing values.",
                )
            )

        min_val = None
        max_val = None
        mean_val = None

        if pd.api.types.is_numeric_dtype(series) and not pd.api.types.is_bool_dtype(series):
            non_null = series.dropna()
            if not non_null.empty:
                min_val = _to_json_safe(non_null.min())
                max_val = _to_json_safe(non_null.max())
                mean_val = _to_json_safe(non_null.mean())

                col_low = col.lower()
                neg_count = int((non_null < 0).sum())
                if neg_count > 0 and any(k in col_low for k in ("age", "quantity", "qty", "price", "cost", "salary")):
                    warnings.append(
                        QualityWarning(
                            severity="warning",
                            column=col,
                            message=(
                                f"Suggested review: Column '{col}' has {neg_count} negative value(s) "
                                "(verify if these are refunds/credits or data entry errors)."
                            ),
                        )
                    )
                if any(k in col_low for k in ("discount", "pct", "percent")) and float(non_null.max()) > 100.0:
                    warnings.append(
                        QualityWarning(
                            severity="warning",
                            column=col,
                            message=f"Suggested review: Column '{col}' has values > 100 (check percentage scaling).",
                        )
                    )
        elif pd.api.types.is_datetime64_any_dtype(series):
            non_null = series.dropna()
            if not non_null.empty:
                min_val = _to_json_safe(non_null.min())
                max_val = _to_json_safe(non_null.max())
        elif pd.api.types.is_object_dtype(series) or pd.api.types.is_string_dtype(series):
            non_null_str = series.dropna().astype(str)
            if not non_null_str.empty:
                stripped = non_null_str.str.strip()
                ambig_missing = int(
                    stripped.str.lower().isin({"-", "--", "not available", "unknown", ""}).sum()
                )
                if ambig_missing > 0:
                    warnings.append(
                        QualityWarning(
                            severity="warning",
                            column=col,
                            message=(
                                f"Suggested review: Column '{col}' has {ambig_missing} ambiguous placeholder(s) "
                                "('-', 'unknown', 'Not Available', or blank spaces). Preserved as-is; review if they should be NULL."
                            ),
                        )
                    )

                if 2 <= distinct_count <= 30:
                    norm_distinct = int(stripped.str.lower().nunique())
                    if norm_distinct < distinct_count:
                        warnings.append(
                            QualityWarning(
                                severity="warning",
                                column=col,
                                message=(
                                    f"Suggested review: Column '{col}' has {distinct_count - norm_distinct} "
                                    "casing/whitespace variant(s) (e.g., 'Asia' vs 'asia '). Preserved without auto-merging."
                                ),
                            )
                        )

                slash_dates = int(stripped.str.match(r"^\d{1,2}/\d{1,2}/\d{2,4}$").sum())
                if slash_dates > 0:
                    warnings.append(
                        QualityWarning(
                            severity="info",
                            column=col,
                            message=(
                                f"Suggested review: Column '{col}' contains {slash_dates} slash-formatted date(s) "
                                "(DD/MM vs MM/DD). Verify date order before time-series filtering."
                            ),
                        )
                    )

        top_values = [_to_json_safe(v) for v in series.dropna().value_counts().head(5).index.tolist()]

        columns.append(
            ColumnProfile(
                name=col,
                dtype=str(series.dtype),
                null_count=null_count,
                null_pct=null_pct,
                distinct_count=distinct_count,
                min_value=min_val,
                max_value=max_val,
                mean_value=mean_val,
                sample_values=top_values,
            )
        )

    penalty = min(40, int(missing_cells_pct * 1.2)) + min(20, duplicate_rows > 0 and 10 or 0) + min(20, high_null_cols * 5)
    health_score = max(10, 100 - penalty)

    return DataQualityReport(
        row_count=row_count,
        column_count=col_count,
        duplicate_rows=duplicate_rows,
        missing_cells_pct=missing_cells_pct,
        health_score=health_score,
        warnings=warnings,
        columns=columns,
    )
