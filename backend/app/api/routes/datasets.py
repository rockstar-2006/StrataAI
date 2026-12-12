from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config.settings import get_settings
from app.core.database.postgres import get_db
from app.core.security.auth import get_optional_user, verify_session_access
from app.models.db.dataset import DatasetRecord
from app.models.db.user import User
from app.models.schemas.dataset_schema import DatasetOut, DatasetUploadResponse
from app.services.ingestion.csv_reader import read_csv_bytes
from app.services.ingestion.db_connector import extract_database_tables
from app.services.ingestion.normalizer import normalize_dataframe, sanitize_table_name
from app.services.ingestion.parquet_writer import write_session_parquet
from app.services.profiling.join_detector import detect_join_keys
from app.services.profiling.quality_profiler import profile_dataframe
from app.services.profiling.schema_card import build_schema_card

router = APIRouter(prefix="/api/sessions/{session_id}/datasets", tags=["datasets"])


@router.post("", response_model=DatasetUploadResponse)
async def upload_datasets(
    session_id: UUID,
    files: list[UploadFile] = File(...),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> DatasetUploadResponse:
    """Upload, validate, normalize, profile, and store one or more CSV files as Parquet."""
    settings = get_settings()
    await verify_session_access(session_id, user, db)

    existing_res = await db.execute(
        select(DatasetRecord).where(DatasetRecord.session_id == session_id)
    )
    existing_records = existing_res.scalars().all()
    existing_tables = {d.table_name for d in existing_records}
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    created_records: list[DatasetRecord] = []
    for upload in files:
        filename = upload.filename or "dataset.csv"
        if not filename.lower().endswith(".csv"):
            raise HTTPException(status_code=400, detail=f"Only CSV files are supported (got '{filename}').")

        raw_bytes = await upload.read()
        if len(raw_bytes) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File '{filename}' exceeds {settings.MAX_UPLOAD_SIZE_MB}MB upload limit.",
            )

        try:
            read_res = read_csv_bytes(raw_bytes, filename)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        norm_res = normalize_dataframe(read_res.dataframe)
        table_name = sanitize_table_name(filename, existing_tables)
        existing_tables.add(table_name)

        parquet_path = write_session_parquet(
            df=norm_res.dataframe,
            data_dir=settings.DATA_DIR,
            session_id=session_id,
            table_name=table_name,
        )
        quality_report = profile_dataframe(norm_res.dataframe, norm_res.warnings)
        schema_card = build_schema_card(table_name, quality_report)

        record = DatasetRecord(
            session_id=session_id,
            table_name=table_name,
            original_filename=filename,
            parquet_path=str(parquet_path),
            row_count=quality_report.row_count,
            column_count=quality_report.column_count,
            quality_report=quality_report.model_dump(),
            schema_card=schema_card,
        )
        db.add(record)
        created_records.append(record)

    await db.commit()
    for rec in created_records:
        await db.refresh(rec)

    all_cards = [d.schema_card for d in existing_records] + [d.schema_card for d in created_records]
    joins = detect_join_keys(all_cards)

    return DatasetUploadResponse(
        datasets=[DatasetOut.model_validate(d, from_attributes=True) for d in created_records],
        suggested_joins=joins,
    )


@router.get("", response_model=DatasetUploadResponse)
async def list_datasets(
    session_id: UUID,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> DatasetUploadResponse:
    """List all uploaded datasets and suggested joins for a session."""
    await verify_session_access(session_id, user, db)
    res = await db.execute(
        select(DatasetRecord).where(DatasetRecord.session_id == session_id).order_by(DatasetRecord.created_at)
    )
    records = res.scalars().all()
    all_cards = [d.schema_card for d in records]
    return DatasetUploadResponse(
        datasets=[DatasetOut.model_validate(d, from_attributes=True) for d in records],
        suggested_joins=detect_join_keys(all_cards),
    )


@router.get("/{dataset_id}/preview")
async def preview_dataset(
    session_id: UUID,
    dataset_id: UUID,
    limit: int = 50,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return the first N (default 50) rows of an uploaded dataset from Parquet."""
    import pandas as pd

    await verify_session_access(session_id, user, db)

    res = await db.execute(
        select(DatasetRecord).where(
            DatasetRecord.id == dataset_id,
            DatasetRecord.session_id == session_id,
        )
    )
    ds = res.scalar_one_or_none()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    df = pd.read_parquet(ds.parquet_path).head(min(limit, 100))
    df_clean = df.where(pd.notna(df), None)
    return {
        "table_name": ds.table_name,
        "columns": list(df_clean.columns),
        "rows": df_clean.to_dict(orient="records"),
    }


class DatabaseConnectRequest(BaseModel):
    connection_url: str = Field(..., min_length=8)
    tables: list[str] | None = None


@router.post("/connect-db", response_model=DatasetUploadResponse)
async def connect_external_database(
    session_id: UUID,
    payload: DatabaseConnectRequest,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> DatasetUploadResponse:
    """Connect a read-only PostgreSQL or SQLite database, profile its tables, and mount into DuckDB."""
    settings = get_settings()
    await verify_session_access(session_id, user, db)

    try:
        extracted = extract_database_tables(payload.connection_url, payload.tables)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Database connection failed: {exc}") from exc

    existing_res = await db.execute(select(DatasetRecord).where(DatasetRecord.session_id == session_id))
    existing_records = existing_res.scalars().all()
    existing_tables = {d.table_name for d in existing_records}

    created_records: list[DatasetRecord] = []
    for item in extracted:
        norm_res = normalize_dataframe(item.dataframe)
        table_name = sanitize_table_name(item.table_name, existing_tables)
        existing_tables.add(table_name)

        parquet_path = write_session_parquet(
            df=norm_res.dataframe,
            data_dir=settings.DATA_DIR,
            session_id=session_id,
            table_name=table_name,
        )
        quality_report = profile_dataframe(norm_res.dataframe, norm_res.warnings)
        schema_card = build_schema_card(table_name, quality_report)

        record = DatasetRecord(
            session_id=session_id,
            table_name=table_name,
            original_filename=f"db:{item.table_name}",
            parquet_path=str(parquet_path),
            row_count=quality_report.row_count,
            column_count=quality_report.column_count,
            quality_report=quality_report.model_dump(),
            schema_card=schema_card,
        )
        db.add(record)
        created_records.append(record)

    await db.commit()
    for rec in created_records:
        await db.refresh(rec)

    all_cards = [d.schema_card for d in existing_records] + [d.schema_card for d in created_records]
    return DatasetUploadResponse(
        datasets=[DatasetOut.model_validate(d, from_attributes=True) for d in created_records],
        suggested_joins=detect_join_keys(all_cards),
    )
