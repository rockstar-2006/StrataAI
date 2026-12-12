from pathlib import Path
from uuid import UUID

import pandas as pd


def write_session_parquet(
    df: pd.DataFrame,
    data_dir: Path,
    session_id: UUID,
    table_name: str,
) -> Path:
    """Persist normalized DataFrame as an immutable Parquet file for lock-free DuckDB queries."""
    session_dir = data_dir / str(session_id)
    session_dir.mkdir(parents=True, exist_ok=True)
    parquet_path = session_dir / f"{table_name}.parquet"
    df.to_parquet(parquet_path, index=False, engine="pyarrow")
    return parquet_path
