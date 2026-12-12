import csv
import io
from dataclasses import dataclass

import chardet
import pandas as pd


@dataclass
class CsvReadResult:
    dataframe: pd.DataFrame
    encoding: str
    delimiter: str


def detect_encoding(raw_bytes: bytes) -> str:
    """Detect text encoding with utf-8-sig preference for BOM-prefixed CSVs."""
    if raw_bytes.startswith(b"\xef\xbb\xbf"):
        return "utf-8-sig"
    sample = raw_bytes[:65536]
    detected = chardet.detect(sample)
    encoding = detected.get("encoding") or "utf-8"
    if encoding.lower() == "ascii":
        return "utf-8"
    return encoding


def detect_delimiter(sample_text: str) -> str:
    """Sniff CSV delimiter from common separators."""
    try:
        dialect = csv.Sniffer().sniff(sample_text[:8192], delimiters=",;\t|")
        return dialect.delimiter
    except csv.Error:
        return ","


def read_csv_bytes(raw_bytes: bytes, filename: str) -> CsvReadResult:
    """Safely parse raw CSV bytes into a Pandas DataFrame with encoding & delimiter detection."""
    if not raw_bytes or not raw_bytes.strip():
        raise ValueError(f"File '{filename}' is empty.")

    encoding = detect_encoding(raw_bytes)
    try:
        text = raw_bytes.decode(encoding)
    except UnicodeDecodeError:
        encoding = "latin-1"
        text = raw_bytes.decode(encoding, errors="replace")

    delimiter = detect_delimiter(text)
    df = pd.read_csv(
        io.StringIO(text),
        sep=delimiter,
        on_bad_lines="warn",
        low_memory=False,
    )

    if df.empty or len(df.columns) == 0:
        raise ValueError(f"File '{filename}' contains no tabular columns or rows.")

    return CsvReadResult(dataframe=df, encoding=encoding, delimiter=delimiter)
