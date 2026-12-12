"""Golden Evaluation Suite verifying DuckDB SQL & Anomaly Detection against datasets/."""
from pathlib import Path

from app.services.analytics.anomaly_detector import detect_anomalies
from app.services.execution.duckdb_runner import run_duckdb_query
from app.services.ingestion.csv_reader import read_csv_bytes
from app.services.ingestion.normalizer import normalize_dataframe


def test_golden_multi_csv_queries(tmp_path):
    root = Path(__file__).resolve().parents[2] / "datasets"
    table_paths = {}

    for name in ("orders", "customers", "products"):
        raw = (root / f"{name}.csv").read_bytes()
        df = normalize_dataframe(read_csv_bytes(raw, f"{name}.csv").dataframe).dataframe
        pq = tmp_path / f"{name}.parquet"
        df.to_parquet(pq, index=False)
        table_paths[name] = str(pq)

    # 1. Highest revenue region
    res_region = run_duckdb_query(
        """
        SELECT c.region, SUM(o.revenue) AS total_revenue
        FROM orders o
        JOIN customers c ON o.customer_id = c.customer_id
        GROUP BY c.region
        ORDER BY total_revenue DESC
        """,
        table_paths,
    )
    assert res_region.row_count >= 3
    assert res_region.rows[0]["region"] in {"Asia-Pacific", "North America"}

    # 2. Top 5 customers
    res_cust = run_duckdb_query(
        """
        SELECT c.customer_name, SUM(o.revenue) AS spend
        FROM orders o
        JOIN customers c ON o.customer_id = c.customer_id
        GROUP BY c.customer_name
        ORDER BY spend DESC
        LIMIT 5
        """,
        table_paths,
    )
    assert res_cust.row_count == 5

    # 3. Planted anomaly detection
    anom = detect_anomalies(table_paths["orders"], "orders", top_k=5)
    flagged_ids = {r["record"]["order_id"] for r in anom["flagged_records"]}
    assert "ORD-1018" in flagged_ids
