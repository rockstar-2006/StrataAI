from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest


def detect_anomalies(parquet_path: str, table_name: str, top_k: int = 25) -> dict[str, Any]:
    """Run deterministic univariate (Modified Z-score + IQR) and multivariate (IsolationForest) anomaly detection."""
    df = pd.read_parquet(parquet_path)
    if df.empty:
        return {"table_name": table_name, "total_rows": 0, "anomalies_found": 0, "flagged_records": []}

    numeric_cols = [
        c
        for c in df.select_dtypes(include=[np.number]).columns
        if not c.endswith("_id") and c != "id" and df[c].nunique(dropna=True) > 2
    ]

    if not numeric_cols:
        return {
            "table_name": table_name,
            "total_rows": len(df),
            "anomalies_found": 0,
            "numeric_columns_analyzed": [],
            "flagged_records": [],
            "note": "No continuous numeric columns available for statistical anomaly detection.",
        }

    work = df[numeric_cols].copy()
    medians = work.median()
    work_filled = work.fillna(medians)

    # 1. Univariate Modified Z-Score (MAD-based)
    z_scores = pd.DataFrame(index=df.index)
    for col in numeric_cols:
        col_vals = work_filled[col].astype(float)
        med = float(col_vals.median())
        mad = float(np.median(np.abs(col_vals - med)))
        if mad > 1e-9:
            z_scores[col] = 0.6745 * (col_vals - med) / mad
        else:
            std = float(col_vals.std())
            z_scores[col] = (col_vals - float(col_vals.mean())) / std if std > 1e-9 else 0.0

    max_abs_z = z_scores.abs().max(axis=1)
    top_feature = z_scores.abs().idxmax(axis=1)

    # 2. Univariate IQR (1.5 * IQR fence)
    q1 = work_filled.quantile(0.25)
    q3 = work_filled.quantile(0.75)
    iqr = q3 - q1
    iqr_matrix = pd.DataFrame(False, index=df.index, columns=numeric_cols)
    for col in numeric_cols:
        col_iqr = float(iqr[col])
        if col_iqr > 1e-9:
            low_fence = float(q1[col]) - 1.5 * col_iqr
            high_fence = float(q3[col]) + 1.5 * col_iqr
            iqr_matrix[col] = (work_filled[col] < low_fence) | (work_filled[col] > high_fence)
    iqr_any = iqr_matrix.any(axis=1)

    # 3. Multivariate IsolationForest
    iso_flags = np.zeros(len(df), dtype=bool)
    iso_scores = np.zeros(len(df), dtype=float)
    if len(df) >= 10:
        iso = IsolationForest(contamination=min(0.08, max(0.02, 5 / len(df))), random_state=42)
        preds = iso.fit_predict(work_filled)
        iso_flags = preds == -1
        iso_scores = -iso.decision_function(work_filled)

    # Combine signals
    is_anomaly = (max_abs_z >= 3.5) | iqr_any | iso_flags
    anomaly_indices = df.index[is_anomaly].tolist()

    if not anomaly_indices:
        return {
            "table_name": table_name,
            "total_rows": len(df),
            "anomalies_found": 0,
            "numeric_columns_analyzed": numeric_cols,
            "flagged_records": [],
        }

    # Rank by combined severity
    ranked = sorted(
        anomaly_indices,
        key=lambda idx: (float(max_abs_z.loc[idx]) + float(iso_scores[df.index.get_loc(idx)]) * 2.0),
        reverse=True,
    )[:top_k]

    flagged_records: list[dict[str, Any]] = []
    for idx in ranked:
        row_dict = {}
        for k, v in df.loc[idx].to_dict().items():
            if isinstance(v, float) and (np.isnan(v) or np.isinf(v)):
                row_dict[k] = None
            elif hasattr(v, "isoformat"):
                row_dict[k] = v.isoformat()
            elif isinstance(v, (np.integer,)):
                row_dict[k] = int(v)
            elif isinstance(v, (np.floating,)):
                row_dict[k] = round(float(v), 4)
            else:
                row_dict[k] = v

        driver_col = str(top_feature.loc[idx])
        driver_z = round(float(z_scores.loc[idx, driver_col]), 2)
        driver_med = round(float(medians[driver_col]), 2)
        driver_val = row_dict.get(driver_col)

        flagged_columns: list[dict[str, Any]] = []
        for col in numeric_cols:
            col_z = round(float(z_scores.loc[idx, col]), 2)
            col_iqr_flag = bool(iqr_matrix.loc[idx, col])
            if abs(col_z) >= 3.5 or col_iqr_flag:
                flagged_columns.append(
                    {
                        "column": col,
                        "value": row_dict.get(col),
                        "median": round(float(medians[col]), 4),
                        "modified_z_score": col_z,
                        "iqr_outlier": col_iqr_flag,
                    }
                )

        method_tags = []
        z_cols = [fc["column"] for fc in flagged_columns if abs(fc["modified_z_score"]) >= 3.5]
        iqr_cols = [fc["column"] for fc in flagged_columns if fc["iqr_outlier"]]
        if z_cols:
            method_tags.append(f"Modified Z-Score ({', '.join(z_cols)})")
        if iqr_cols:
            method_tags.append(f"IQR 1.5x ({', '.join(iqr_cols)})")
        if iso_flags[df.index.get_loc(idx)]:
            method_tags.append("IsolationForest (Multivariate)")

        flagged_records.append(
            {
                "row_index": int(idx) if isinstance(idx, (int, np.integer)) else str(idx),
                "primary_driver": driver_col,
                "observed_value": driver_val,
                "column_median": driver_med,
                "modified_z_score": driver_z,
                "flagged_columns": flagged_columns,
                "methods_triggered": method_tags,
                "classification": "unusual_observation",
                "record": row_dict,
            }
        )

    return {
        "table_name": table_name,
        "total_rows": len(df),
        "anomalies_found": int(is_anomaly.sum()),
        "numeric_columns_analyzed": numeric_cols,
        "flagged_records": flagged_records,
    }
