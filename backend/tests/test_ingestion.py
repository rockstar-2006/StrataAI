from app.services.ingestion.csv_reader import read_csv_bytes
from app.services.ingestion.normalizer import normalize_dataframe, sanitize_table_name


def test_dirty_csv_normalization():
    raw = (
        b"\xef\xbb\xbfOrder ID;Order Date;Total Revenue ($);Discount %\n"
        b"1;2026-01-05;$1,250.50;10%\n"
        b"2;2026-01-06;$2,400.00;5%\n"
    )
    read_res = read_csv_bytes(raw, "Monthly Sales (2026).csv")
    assert read_res.delimiter == ";"

    norm = normalize_dataframe(read_res.dataframe)
    df = norm.dataframe
    assert "total_revenue" in df.columns
    assert "discount" in df.columns
    assert float(df["total_revenue"].iloc[0]) == 1250.50
    assert abs(float(df["discount"].iloc[0]) - 0.10) < 1e-6


def test_table_name_sanitization():
    assert sanitize_table_name("2026 Sales Data!.csv") == "c_2026_sales_data"
    assert sanitize_table_name("orders.csv", {"orders"}) == "orders_2"
