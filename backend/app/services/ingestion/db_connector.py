from dataclasses import dataclass
from urllib.parse import urlparse

import pandas as pd
from sqlalchemy import create_engine, inspect, text


@dataclass
class ExtractedTable:
    table_name: str
    dataframe: pd.DataFrame


SUPPORTED_SCHEMES = {"postgresql", "postgresql+psycopg2", "sqlite"}


def _normalize_sync_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if url.startswith("postgresql+asyncpg://"):
        url = "postgresql://" + url[len("postgresql+asyncpg://") :]
    if url.startswith("sqlite+aiosqlite://"):
        url = "sqlite://" + url[len("sqlite+aiosqlite://") :]

    parsed = urlparse(url)
    if parsed.scheme not in SUPPORTED_SCHEMES:
        raise ValueError(
            f"Unsupported database scheme '{parsed.scheme}'. Use postgresql:// or sqlite:///."
        )
    return url


def extract_database_tables(
    connection_url: str,
    selected_tables: list[str] | None = None,
    max_rows_per_table: int = 50_000,
) -> list[ExtractedTable]:
    """Connect to an external PostgreSQL or SQLite database in read-only mode and extract tables."""
    sync_url = _normalize_sync_url(connection_url)
    engine = create_engine(sync_url, pool_pre_ping=True)

    try:
        inspector = inspect(engine)
        available_tables = inspector.get_table_names()
        if not available_tables:
            raise ValueError("No tables found in the connected database.")

        target_tables = (
            [t for t in selected_tables if t in available_tables]
            if selected_tables
            else available_tables[:10]
        )
        if not target_tables:
            raise ValueError(f"None of the requested tables were found. Available: {available_tables}")

        extracted: list[ExtractedTable] = []
        with engine.connect() as conn:
            for tbl in target_tables:
                safe_tbl = tbl.replace('"', '""')
                df = pd.read_sql_query(
                    text(f'SELECT * FROM "{safe_tbl}" LIMIT :lim'),
                    conn,
                    params={"lim": max_rows_per_table},
                )
                if not df.empty:
                    extracted.append(ExtractedTable(table_name=tbl, dataframe=df))

        if not extracted:
            raise ValueError("All selected tables in the database are empty.")
        return extracted
    finally:
        engine.dispose()
