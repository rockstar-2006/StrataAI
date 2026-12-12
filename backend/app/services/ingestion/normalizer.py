import re
from dataclasses import dataclass, field

import pandas as pd

CURRENCY_RE = re.compile(r"^\s*[\$\€\£\¥\₹]?\s*-?\s*[\d,]+(\.\d+)?\s*$")
PERCENT_RE = re.compile(r"^\s*-?\d+(\.\d+)?\s*%\s*$")


@dataclass
class NormalizationReport:
    dataframe: pd.DataFrame
    warnings: list[str] = field(default_factory=list)
    column_mapping: dict[str, str] = field(default_factory=dict)


def sanitize_identifier(name: str, fallback: str = "col") -> str:
    """Convert arbitrary filenames or headers into clean SQL-safe snake_case identifiers."""
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", str(name).strip().lower()).strip("_")
    if not cleaned:
        cleaned = fallback
    if cleaned[0].isdigit():
        cleaned = f"c_{cleaned}"
    return cleaned[:64]


def sanitize_table_name(filename: str, existing_tables: set[str] | None = None) -> str:
    """Convert a CSV filename into a unique SQL-safe table name."""
    stem = filename.rsplit(".", 1)[0]
    base = sanitize_identifier(stem, fallback="dataset")
    existing = existing_tables or set()
    candidate = base
    idx = 2
    while candidate in existing:
        candidate = f"{base}_{idx}"
        idx += 1
    return candidate


def _is_text_series(series: pd.Series) -> bool:
    return bool(pd.api.types.is_object_dtype(series) or pd.api.types.is_string_dtype(series))


def _try_parse_numeric_strings(series: pd.Series) -> tuple[pd.Series, bool]:
    """Convert currency ('$1,200.50') or percentage ('12.5%') string columns into floats."""
    if not _is_text_series(series):
        return series, False

    non_null = series.dropna().astype(str).str.strip()
    if non_null.empty:
        return series, False

    sample = non_null.head(100)
    currency_hits = sample.str.match(CURRENCY_RE).mean()
    percent_hits = sample.str.match(PERCENT_RE).mean()

    if currency_hits >= 0.8:
        cleaned = (
            series.astype(str)
            .str.replace(r"[\$\€\£\¥\₹,\s]", "", regex=True)
            .replace({"nan": None, "None": None, "": None})
        )
        numeric = pd.to_numeric(cleaned, errors="coerce")
        if numeric.notna().sum() > 0:
            return numeric, True

    if percent_hits >= 0.8:
        cleaned = (
            series.astype(str)
            .str.replace("%", "", regex=False)
            .str.strip()
            .replace({"nan": None, "None": None, "": None})
        )
        numeric = pd.to_numeric(cleaned, errors="coerce") / 100.0
        if numeric.notna().sum() > 0:
            return numeric, True

    return series, False


def _try_parse_dates(series: pd.Series, col_name: str) -> tuple[pd.Series, bool]:
    """Parse string columns that look like dates into datetime64."""
    if not _is_text_series(series):
        return series, False

    date_hint = any(tok in col_name for tok in ("date", "time", "created", "updated", "month", "day"))
    non_null = series.dropna().astype(str).str.strip()
    if non_null.empty:
        return series, False

    # Avoid parsing pure numeric strings as epoch timestamps
    if non_null.head(20).str.fullmatch(r"\d+(\.\d+)?").mean() > 0.8:
        return series, False

    parsed = pd.to_datetime(series, errors="coerce", format="mixed")
    valid_ratio = parsed.notna().sum() / max(len(non_null), 1)
    threshold = 0.7 if date_hint else 0.9
    if valid_ratio >= threshold and parsed.notna().sum() > 0:
        return parsed, True

    return series, False


def normalize_dataframe(df: pd.DataFrame) -> NormalizationReport:
    """Normalize column names, strip whitespace, clean currency/percent/date columns."""
    df = df.copy()
    warnings: list[str] = []
    column_mapping: dict[str, str] = {}
    seen: set[str] = set()
    new_cols: list[str] = []

    for idx, raw_col in enumerate(df.columns):
        clean = sanitize_identifier(str(raw_col), fallback=f"col_{idx}")
        candidate = clean
        suffix = 2
        while candidate in seen:
            candidate = f"{clean}_{suffix}"
            suffix += 1
        seen.add(candidate)
        new_cols.append(candidate)
        column_mapping[str(raw_col)] = candidate

    df.columns = new_cols

    for col in df.columns:
        if _is_text_series(df[col]):
            df[col] = df[col].apply(lambda v: v.strip() if isinstance(v, str) else v)
            df[col] = df[col].replace({"": None, "NULL": None, "null": None, "N/A": None, "NA": None})

        converted_num, was_num = _try_parse_numeric_strings(df[col])
        if was_num:
            df[col] = converted_num
            warnings.append(f"Normalized formatted numeric/currency column '{col}' to float.")
            continue

        converted_dt, was_dt = _try_parse_dates(df[col], col)
        if was_dt:
            df[col] = converted_dt
            warnings.append(f"Parsed date strings in column '{col}' to datetime.")

    return NormalizationReport(dataframe=df, warnings=warnings, column_mapping=column_mapping)
