from typing import Any, Literal, TypedDict


class AgentState(TypedDict, total=False):
    session_id: str
    trace_id: str
    prompt: str
    schema_cards: list[dict[str, Any]]
    suggested_joins: list[dict[str, Any]]
    table_paths: dict[str, str]
    history: list[dict[str, Any]]
    last_sql: str | None
    llm_override: dict[str, Any] | None

    # Routing & execution
    intent: Literal["ANALYTICAL_SQL", "PANDAS_STATS", "ANOMALY_DETECTION", "FORECASTING", "CONVERSATIONAL"]
    generated_sql: str | None
    generated_pandas: str | None
    execution_result: dict[str, Any] | None
    execution_error: str | None
    retry_count: int
    anomaly_report: dict[str, Any] | None

    # Final output
    answer_markdown: str
    reasoning_steps: list[str]
    chart_spec: dict[str, Any] | None
    trace_meta: dict[str, Any]
    events: list[dict[str, Any]]
