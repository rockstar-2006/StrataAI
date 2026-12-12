import pandas as pd

from app.services.analytics.anomaly_detector import detect_anomalies


def test_detects_planted_anomaly(tmp_path):
    df = pd.DataFrame(
        {
            "order_id": [f"ORD-{i}" for i in range(15)],
            "quantity": [2, 3, 2, 4, 3, 2, 3, 4, 2, 3, 3, 2, 4, 3, 500],
            "revenue": [200.0, 300.0, 210.0, 400.0, 310.0, 220.0, 290.0, 390.0, 205.0, 305.0, 315.0, 195.0, 410.0, 295.0, 48500.0],
        }
    )
    parquet_file = tmp_path / "orders.parquet"
    df.to_parquet(parquet_file, index=False)

    report = detect_anomalies(str(parquet_file), "orders", top_k=5)
    assert report["anomalies_found"] >= 1
    top_flagged = report["flagged_records"][0]
    assert top_flagged["record"]["order_id"] == "ORD-14"
