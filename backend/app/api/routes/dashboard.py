from uuid import UUID

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.postgres import get_db
from app.core.security.auth import get_optional_user, verify_session_access
from app.models.db.dataset import DatasetRecord
from app.models.db.user import User
from app.models.schemas.chat_schema import ChartConfigRequest
from app.models.schemas.dashboard_schema import DashboardResponse, KpiMetric
from app.services.analytics.chart_builder import build_plotly_spec

router = APIRouter(prefix="/api/sessions/{session_id}/dashboard", tags=["dashboard"])

PRIORITY_METRICS = ("revenue", "sales", "amount", "profit", "price", "total")
PRIORITY_DIMS = ("region", "category", "segment", "country", "department", "channel", "status")


def _is_currency_col(col: str) -> bool:
    low = col.lower()
    return any(k in low for k in ("revenue", "sales", "amount", "profit", "price", "cost"))


def _pick_primary_metric(num_cols: list[str]) -> str | None:
    if not num_cols:
        return None
    for kw in PRIORITY_METRICS:
        for col in num_cols:
            if kw in col.lower():
                return col
    return num_cols[0]


def _pick_primary_dimension(cat_cols: list[str]) -> str | None:
    if not cat_cols:
        return None
    non_id = [c for c in cat_cols if not c.lower().endswith("_id") and c.lower() != "id"]
    pool = non_id or cat_cols
    for kw in PRIORITY_DIMS:
        for col in pool:
            if kw in col.lower():
                return col
    return pool[0]


@router.get("", response_model=DashboardResponse)
async def get_executive_dashboard(
    session_id: UUID,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> DashboardResponse:
    """Auto-generate an Executive KPI Dashboard from uploaded session Parquet datasets."""
    await verify_session_access(session_id, user, db)
    res = await db.execute(select(DatasetRecord).where(DatasetRecord.session_id == session_id))
    datasets = res.scalars().all()
    if not datasets:
        raise HTTPException(status_code=404, detail="No datasets found for this session.")

    total_rows = sum(d.row_count for d in datasets)
    avg_health = round(
        sum(d.quality_report.get("health_score", 100) for d in datasets) / len(datasets), 1
    )

    kpis = [
        KpiMetric(label="Active Tables", value=str(len(datasets)), subtext="Parquet-backed DuckDB views"),
        KpiMetric(label="Total Records", value=f"{total_rows:,}", subtext="Across all uploaded CSVs"),
        KpiMetric(label="Data Health Score", value=f"{avg_health}/100", subtext="Automated quality audit"),
    ]

    charts: list[dict] = []
    insights: list[str] = []

    primary = max(datasets, key=lambda d: d.row_count)
    df = pd.read_parquet(primary.parquet_path)

    # Enrich primary table with dimension columns from related tables on shared *_id keys
    for other in datasets:
        if other.id == primary.id:
            continue
        try:
            odf = pd.read_parquet(other.parquet_path)
            shared_keys = [
                c for c in df.columns
                if c in odf.columns and (c.endswith("_id") or c == "id")
            ]
            if shared_keys:
                key = shared_keys[0]
                new_cols = [c for c in odf.columns if c not in df.columns]
                if new_cols:
                    df = df.merge(odf[[key, *new_cols]].drop_duplicates(subset=[key]), on=key, how="left")
        except Exception:
            continue

    num_cols = [
        c for c in df.select_dtypes(include="number").columns
        if not c.endswith("_id") and c != "id"
    ]
    cat_cols = [
        c for c in df.select_dtypes(include=["object", "string", "category"]).columns
        if 2 <= df[c].nunique(dropna=True) <= 20
    ]
    dt_cols = list(df.select_dtypes(include=["datetime64[ns]", "datetimetz"]).columns)

    main_num = _pick_primary_metric(num_cols)
    main_dim = _pick_primary_dimension(cat_cols)

    if main_num:
        total_val = float(df[main_num].sum())
        mean_val = float(df[main_num].mean())
        prefix = "$" if _is_currency_col(main_num) else ""
        kpis.append(
            KpiMetric(
                label=f"Total {main_num.replace('_', ' ').title()}",
                value=f"{prefix}{total_val:,.2f}",
                subtext=f"From {primary.table_name}",
            )
        )
        insights.append(
            f"Primary metric **{main_num}** in `{primary.table_name}` totals **{prefix}{total_val:,.2f}** (mean {prefix}{mean_val:,.2f})."
        )

    if main_dim and main_num:
        grp = (
            df.groupby(main_dim, dropna=False)[main_num]
            .sum()
            .reset_index()
            .sort_values(main_num, ascending=False)
            .head(10)
        )
        top_row = grp.iloc[0]
        prefix = "$" if _is_currency_col(main_num) else ""
        insights.append(
            f"Top **{main_dim}** by **{main_num}**: **{top_row[main_dim]}** ({prefix}{float(top_row[main_num]):,.2f})."
        )

        spec = build_plotly_spec(
            rows=grp.to_dict(orient="records"),
            columns=list(grp.columns),
            config=ChartConfigRequest(
                should_render=True,
                chart_type="bar",
                x_key=main_dim,
                y_keys=[main_num],
                title=f"{main_num.replace('_', ' ').title()} by {main_dim.replace('_', ' ').title()}",
            ),
        )
        if spec:
            charts.append(spec)

        pie_spec = build_plotly_spec(
            rows=grp.to_dict(orient="records"),
            columns=list(grp.columns),
            config=ChartConfigRequest(
                should_render=True,
                chart_type="pie",
                x_key=main_dim,
                y_keys=[main_num],
                title=f"Share of {main_num.replace('_', ' ').title()} by {main_dim.replace('_', ' ').title()}",
            ),
        )
        if pie_spec:
            charts.append(pie_spec)

    if dt_cols and main_num:
        ts = df.copy()
        ts["_month"] = pd.to_datetime(ts[dt_cols[0]]).dt.to_period("M").astype(str)
        trend = ts.groupby("_month")[main_num].sum().reset_index().sort_values("_month")
        line_spec = build_plotly_spec(
            rows=trend.to_dict(orient="records"),
            columns=list(trend.columns),
            config=ChartConfigRequest(
                should_render=True,
                chart_type="line",
                x_key="_month",
                y_keys=[main_num],
                title=f"Monthly {main_num.replace('_', ' ').title()} Trend",
                x_label="Month",
            ),
        )
        if line_spec:
            charts.append(line_spec)

    return DashboardResponse(
        session_id=str(session_id),
        kpis=kpis,
        charts=charts,
        summary_insights=insights,
    )
