from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression


def generate_forecast(
    table_paths: dict[str, str],
    horizon_months: int = 3,
    target_hint: str | None = None,
) -> dict[str, Any]:
    """Fit a deterministic linear trend forecast over monthly aggregated time-series data."""
    chosen_table = None
    chosen_dt = None
    chosen_num = None
    chosen_df = None

    for t_name, p_path in table_paths.items():
        df = pd.read_parquet(p_path)
        dt_cols = [c for c in df.columns if pd.api.types.is_datetime64_any_dtype(df[c])]
        if not dt_cols:
            for c in df.columns:
                if any(tok in c.lower() for tok in ("date", "time", "month")):
                    parsed = pd.to_datetime(df[c], errors="coerce")
                    if parsed.notna().mean() >= 0.7:
                        df[c] = parsed
                        dt_cols.append(c)
                        break

        num_cols = [
            c for c in df.select_dtypes(include=[np.number]).columns
            if not c.endswith("_id") and c != "id"
        ]
        if dt_cols and num_cols:
            chosen_table = t_name
            chosen_dt = dt_cols[0]
            chosen_num = None
            if target_hint:
                hint_lower = target_hint.lower()
                matched = [c for c in num_cols if c.lower() in hint_lower]
                if not matched:
                    matched = [
                        c for c in num_cols
                        if any(tok in hint_lower for tok in c.lower().split("_") if len(tok) > 2)
                    ]
                if matched:
                    chosen_num = matched[0]
            if chosen_num is None:
                priority = [c for c in num_cols if any(k in c.lower() for k in ("revenue", "sales", "amount", "total"))]
                chosen_num = priority[0] if priority else num_cols[0]
            chosen_df = df
            break

    if chosen_df is None or not chosen_dt or not chosen_num:
        raise ValueError("No dataset with both a date column and a numeric metric was found for forecasting.")

    work = chosen_df[[chosen_dt, chosen_num]].dropna().copy()
    work["_period"] = pd.to_datetime(work[chosen_dt]).dt.to_period("M")
    monthly = work.groupby("_period")[chosen_num].sum().sort_index()

    if len(monthly) < 3:
        raise ValueError("At least 3 monthly periods are required to compute a trend forecast.")

    X = np.arange(len(monthly)).reshape(-1, 1)
    y = monthly.values.astype(float)
    model = LinearRegression().fit(X, y)
    fitted = model.predict(X)
    residual_std = float(np.std(y - fitted)) if len(y) > 2 else 0.0

    last_period = monthly.index[-1]
    future_X = np.arange(len(monthly), len(monthly) + horizon_months).reshape(-1, 1)
    future_y = np.maximum(0.0, model.predict(future_X))

    rows: list[dict[str, Any]] = []
    hist_x, hist_y = [], []
    for p, val in zip(monthly.index, y, strict=True):
        p_str = str(p)
        hist_x.append(p_str)
        hist_y.append(round(float(val), 2))
        rows.append(
            {
                "month": p_str,
                "type": "Historical",
                "value": round(float(val), 2),
                "lower_95": None,
                "upper_95": None,
            }
        )

    fc_x, fc_y = [hist_x[-1]], [hist_y[-1]]
    for idx, f_val in enumerate(future_y, start=1):
        p_str = str(last_period + idx)
        val_r = round(float(f_val), 2)
        low_r = round(max(0.0, float(f_val) - 1.96 * residual_std), 2)
        high_r = round(float(f_val) + 1.96 * residual_std, 2)
        fc_x.append(p_str)
        fc_y.append(val_r)
        rows.append(
            {
                "month": p_str,
                "type": "Forecast",
                "value": val_r,
                "lower_95": low_r,
                "upper_95": high_r,
            }
        )

    chart_spec = {
        "chart_type": "line",
        "data": [
            {
                "type": "scatter",
                "mode": "lines+markers",
                "name": f"Historical {chosen_num}",
                "x": hist_x,
                "y": hist_y,
                "line": {"color": "#2563eb", "width": 3},
                "marker": {"size": 6, "color": "#2563eb"},
            },
            {
                "type": "scatter",
                "mode": "lines+markers",
                "name": f"Forecast ({horizon_months}mo)",
                "x": fc_x,
                "y": fc_y,
                "line": {"color": "#059669", "width": 3, "dash": "dash"},
                "marker": {"size": 7, "color": "#059669"},
            },
        ],
        "layout": {
            "title": {
                "text": f"{chosen_num.replace('_', ' ').title()} — {horizon_months}-Month Forecast ({chosen_table})",
                "font": {"color": "#06303b", "size": 15},
            },
            "paper_bgcolor": "rgba(255,255,255,0.85)",
            "plot_bgcolor": "#f0f9ff",
            "font": {"color": "#0b4757", "family": "Plus Jakarta Sans, Inter, sans-serif"},
            "xaxis": {"title": "Month", "gridcolor": "#bae6fd"},
            "yaxis": {"title": chosen_num.replace("_", " ").title(), "gridcolor": "#bae6fd"},
            "margin": {"l": 56, "r": 24, "t": 48, "b": 56},
            "legend": {"orientation": "h", "y": -0.2},
        },
    }

    return {
        "table_name": chosen_table,
        "metric": chosen_num,
        "slope_per_month": round(float(model.coef_[0]), 2),
        "r2_score": round(float(model.score(X, y)), 3),
        "rows": rows,
        "chart_spec": chart_spec,
    }
