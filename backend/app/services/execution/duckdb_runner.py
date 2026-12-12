import concurrent.futures
import math
from dataclasses import dataclass
from typing import Any

import duckdb

from app.core.config.settings import get_settings
from app.services.security.sql_guard import validate_and_sanitize_sql


@dataclass
class DuckDBResult:
    sql: str
    columns: list[str]
    rows: list[dict[str, Any]]
    row_count: int


def _sanitize_value(val: Any) -> Any:
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return None
    if hasattr(val, "isoformat"):
        return val.isoformat()
    return val


def _execute_sync(
    sanitized_sql: str,
    table_paths: dict[str, str],
    memory_limit: str,
) -> DuckDBResult:
    conn = duckdb.connect(database=":memory:")
    try:
        conn.execute(f"SET memory_limit='{memory_limit}';")
        conn.execute("SET threads=2;")
        for table_name, parquet_path in table_paths.items():
            escaped_path = parquet_path.replace("'", "''")
            conn.execute(f'CREATE OR REPLACE TABLE "{table_name}" AS SELECT * FROM read_parquet(\'{escaped_path}\');')

        # Lock down external access after tables are materialized in memory
        conn.execute("SET enable_external_access=false;")

        cursor = conn.execute(sanitized_sql)
        columns = [desc[0] for desc in cursor.description] if cursor.description else []
        raw_rows = cursor.fetchall()
        rows = [
            {col: _sanitize_value(val) for col, val in zip(columns, row, strict=True)}
            for row in raw_rows
        ]
        return DuckDBResult(sql=sanitized_sql, columns=columns, rows=rows, row_count=len(rows))
    finally:
        conn.close()


def run_duckdb_query(sql: str, table_paths: dict[str, str]) -> DuckDBResult:
    """Validate SQL via AST guard and execute in an ephemeral in-memory DuckDB instance with timeout."""
    settings = get_settings()
    sanitized_sql = validate_and_sanitize_sql(
        sql=sql,
        allowed_tables=set(table_paths.keys()),
        max_rows=settings.MAX_QUERY_ROWS,
    )

    pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    future = pool.submit(
        _execute_sync,
        sanitized_sql,
        table_paths,
        settings.DUCKDB_MEMORY_LIMIT,
    )
    try:
        return future.result(timeout=settings.QUERY_TIMEOUT_SECONDS)
    except concurrent.futures.TimeoutError as exc:
        raise TimeoutError(
            f"Query exceeded {settings.QUERY_TIMEOUT_SECONDS}s execution timeout."
        ) from exc
    finally:
        pool.shutdown(wait=False, cancel_futures=True)
