import pytest

from app.services.security.sql_guard import SQLSecurityError, validate_and_sanitize_sql


def test_allows_valid_select_and_adds_limit():
    sql = "SELECT region, SUM(revenue) AS total FROM orders GROUP BY region"
    out = validate_and_sanitize_sql(sql, allowed_tables={"orders"}, max_rows=250)
    assert "LIMIT 250" in out.upper()


@pytest.mark.parametrize(
    "malicious_sql",
    [
        "DROP TABLE orders",
        "DELETE FROM orders WHERE 1=1",
        "SELECT * FROM read_csv('/etc/passwd')",
        "SELECT * FROM read_parquet('/data/secret.parquet')",
        "ATTACH '/tmp/evil.db' AS evil",
        "SELECT * FROM unknown_table",
        "SELECT 1; DROP TABLE orders",
    ],
)
def test_blocks_unsafe_sql(malicious_sql: str):
    with pytest.raises(SQLSecurityError):
        validate_and_sanitize_sql(malicious_sql, allowed_tables={"orders"})
