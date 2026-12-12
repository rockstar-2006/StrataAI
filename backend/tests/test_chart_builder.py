import math

from app.models.schemas.chat_schema import ChartConfigRequest
from app.services.analytics.chart_builder import build_plotly_spec


def test_pie_chart_auto_buckets_other():
    rows = [{"category": f"Cat-{i}", "revenue": (20 - i) * 10} for i in range(12)]
    spec = build_plotly_spec(
        rows=rows,
        columns=["category", "revenue"],
        config=ChartConfigRequest(
            should_render=True,
            chart_type="pie",
            x_key="category",
            y_keys=["revenue"],
            title="Category Share",
        ),
    )
    assert spec is not None
    labels = spec["data"][0]["labels"]
    assert len(labels) == 9
    assert labels[-1] == "Other"


def test_bar_chart_sanitizes_nan():
    rows = [{"region": "North", "revenue": 100.0}, {"region": "South", "revenue": math.nan}]
    spec = build_plotly_spec(
        rows=rows,
        columns=["region", "revenue"],
        config=ChartConfigRequest(
            should_render=True,
            chart_type="bar",
            x_key="region",
            y_keys=["revenue"],
            title="Revenue",
        ),
    )
    assert spec is not None
    assert spec["data"][0]["y"] == [100.0, None]
