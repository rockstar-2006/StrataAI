from datetime import datetime, timezone
from typing import Any


def generate_markdown_report(
    session_title: str,
    datasets: list[dict[str, Any]],
    messages: list[dict[str, Any]],
) -> str:
    """Generate a clean, shareable Markdown analysis report for the entire session."""
    lines: list[str] = [
        f"# AI Data Analyst Report — {session_title}",
        f"*Generated on {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}*",
        "",
        "## 1. Datasets & Data Quality",
    ]

    for ds in datasets:
        qr = ds.get("quality_report", {})
        lines.append(
            f"- **{ds['table_name']}** (`{ds['original_filename']}`): "
            f"{ds['row_count']} rows × {ds['column_count']} cols | "
            f"Health Score: **{qr.get('health_score', 'N/A')}/100** | "
            f"Missing: {qr.get('missing_cells_pct', 0)}%"
        )

    lines.extend(["", "## 2. Analysis & Insights"])
    for msg in messages:
        role = msg.get("role", "user").upper()
        lines.append(f"### {role}")
        lines.append(msg.get("content", ""))
        if msg.get("generated_sql"):
            lines.extend(["", "**Executed SQL:**", "```sql", msg["generated_sql"], "```"])
        if msg.get("generated_pandas"):
            lines.extend(["", "**Pandas Snippet:**", "```python", msg["generated_pandas"], "```"])
        lines.append("")

    return "\n".join(lines)
