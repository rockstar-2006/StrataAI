import math
from typing import Any

from app.models.schemas.chat_schema import ChartConfigRequest

PALETTE = ["#0b4757", "#0284c7", "#0d9488", "#f97316", "#6366f1", "#ec4899", "#eab308", "#14b8a6"]


def _clean_num(val: Any) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        num = float(val)
        return None if (math.isnan(num) or math.isinf(num)) else num
    except (TypeError, ValueError):
        return None


def build_plotly_spec(
    rows: list[dict[str, Any]],
    columns: list[str],
    config: ChartConfigRequest,
) -> dict[str, Any] | None:
    """Build a validated Plotly JSON specification directly from deterministic query results."""
    if not config.should_render or not rows or not columns:
        return None

    x_key = config.x_key if config.x_key in columns else columns[0]
    y_keys = [k for k in config.y_keys if k in columns and k != x_key]
    if not y_keys:
        # Pick numeric-looking columns other than x_key
        for col in columns:
            if col != x_key and any(_clean_num(r.get(col)) is not None for r in rows[:10]):
                y_keys.append(col)
        if not y_keys and len(columns) > 1:
            y_keys = [columns[1]]

    if not y_keys and config.chart_type != "histogram":
        return None

    traces: list[dict[str, Any]] = []
    chart_type = config.chart_type

    if chart_type == "pie":
        y_col = y_keys[0]
        # Auto-bucket >8 slices into Top 8 + Other for readability
        pairs = [(str(r.get(x_key, "Unknown")), _clean_num(r.get(y_col)) or 0.0) for r in rows]
        pairs.sort(key=lambda p: p[1], reverse=True)
        if len(pairs) > 8:
            top = pairs[:8]
            other_sum = sum(v for _, v in pairs[8:])
            top.append(("Other", round(other_sum, 2)))
            pairs = top

        traces.append(
            {
                "type": "pie",
                "labels": [p[0] for p in pairs],
                "values": [p[1] for p in pairs],
                "hole": 0.42,
                "marker": {"colors": PALETTE},
                "textinfo": "label+percent",
            }
        )
    elif chart_type == "histogram":
        col = y_keys[0] if y_keys else x_key
        traces.append(
            {
                "type": "histogram",
                "x": [_clean_num(r.get(col)) for r in rows if _clean_num(r.get(col)) is not None],
                "marker": {"color": PALETTE[0]},
                "name": col,
            }
        )
    elif chart_type == "box":
        for idx, y_col in enumerate(y_keys[:4]):
            traces.append(
                {
                    "type": "box",
                    "y": [_clean_num(r.get(y_col)) for r in rows],
                    "name": y_col,
                    "marker": {"color": PALETTE[idx % len(PALETTE)]},
                }
            )
    else:
        # Bar, Line, or Scatter (downsample scatter if >1500 rows)
        plot_rows = rows[:: max(1, len(rows) // 1500)] if chart_type == "scatter" and len(rows) > 1500 else rows
        # Multi-series long-format detection: (x_key, category_col, y_key) e.g. (month, category, total_revenue)
        extra_cats = [
            c for c in columns
            if c != x_key and c not in y_keys and any(isinstance(r.get(c), str) for r in plot_rows[:10])
        ]
        if extra_cats and len(y_keys) == 1 and chart_type in ("line", "bar"):
            series_col = extra_cats[0]
            y_col = y_keys[0]
            series_names = list(dict.fromkeys(str(r.get(series_col, "Other")) for r in plot_rows))
            for idx, s_name in enumerate(series_names[:8]):
                color = PALETTE[idx % len(PALETTE)]
                sub = [r for r in plot_rows if str(r.get(series_col, "Other")) == s_name]
                sx = [r.get(x_key) for r in sub]
                sy = [_clean_num(r.get(y_col)) for r in sub]
                if chart_type == "line":
                    traces.append(
                        {
                            "type": "scatter",
                            "mode": "lines+markers",
                            "name": s_name,
                            "x": sx,
                            "y": sy,
                            "line": {"color": color, "width": 3, "shape": "spline"},
                            "marker": {"size": 6, "color": color},
                        }
                    )
                else:
                    traces.append(
                        {
                            "type": "bar",
                            "name": s_name,
                            "x": sx,
                            "y": sy,
                            "marker": {"color": color, "cornerradius": 6},
                        }
                    )
        else:
            x_vals = [r.get(x_key) for r in plot_rows]

            for idx, y_col in enumerate(y_keys[:5]):
                color = PALETTE[idx % len(PALETTE)]
                y_vals = [_clean_num(r.get(y_col)) for r in plot_rows]
                if chart_type == "line":
                    traces.append(
                        {
                            "type": "scatter",
                            "mode": "lines+markers",
                            "name": y_col,
                            "x": x_vals,
                            "y": y_vals,
                            "line": {"color": color, "width": 3, "shape": "spline"},
                            "marker": {"size": 6, "color": color},
                        }
                    )
                elif chart_type == "scatter":
                    traces.append(
                        {
                            "type": "scatter",
                            "mode": "markers",
                            "name": y_col,
                            "x": x_vals,
                            "y": y_vals,
                            "marker": {"size": 8, "color": color, "opacity": 0.8},
                        }
                    )
                else:
                    traces.append(
                        {
                            "type": "bar",
                            "name": y_col,
                            "x": x_vals,
                            "y": y_vals,
                            "marker": {"color": color, "cornerradius": 6},
                        }
                    )

    layout = {
        "title": {"text": config.title, "font": {"color": "#06303b", "size": 15}},
        "paper_bgcolor": "rgba(255,255,255,0.85)",
        "plot_bgcolor": "#f0f9ff",
        "font": {"color": "#0b4757", "family": "Plus Jakarta Sans, Inter, sans-serif"},
        "xaxis": {
            "title": config.x_label or x_key,
            "gridcolor": "#bae6fd",
            "zerolinecolor": "#7dd3fc",
        },
        "yaxis": {
            "title": config.y_label or (", ".join(y_keys) if y_keys else ""),
            "gridcolor": "#bae6fd",
            "zerolinecolor": "#7dd3fc",
        },
        "margin": {"l": 56, "r": 24, "t": 48, "b": 56},
        "hovermode": "closest",
        "legend": {"orientation": "h", "y": -0.2},
    }

    return {"data": traces, "layout": layout, "chart_type": chart_type}
