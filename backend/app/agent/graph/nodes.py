import json
import time
from typing import Any, Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.agent.llm.provider import get_llm
from app.agent.prompts.templates import (
    PANDAS_GENERATOR_SYSTEM_PROMPT,
    SQL_GENERATOR_SYSTEM_PROMPT,
    SYNTHESIZER_SYSTEM_PROMPT,
)
from app.agent.state.agent_state import AgentState
from app.core.config.settings import get_settings
from app.core.logging.logger import get_logger
from app.models.schemas.chat_schema import ChartConfigRequest
from app.services.analytics.anomaly_detector import detect_anomalies
from app.services.analytics.chart_builder import build_plotly_spec
from app.services.analytics.forecaster import generate_forecast
from app.services.execution.duckdb_runner import run_duckdb_query
from app.services.execution.python_sandbox import run_python_sandbox

logger = get_logger(__name__)

PLANNER_SYSTEM_PROMPT = """You are a senior AI Data Analyst & DuckDB SQL engineer.
Given the Schema Cards, Suggested Joins, Conversation History, and User Question:
1. Classify `intent` as ONE of:
   - ANALYTICAL_SQL: Aggregations, rankings, trends, filtering, joins, charts, or SQL requests.
   - PANDAS_STATS: Complex statistics, correlations, or explicit Pandas/Python requests.
   - ANOMALY_DETECTION: Finding outliers, spikes, drops, or unusual records.
   - FORECASTING: Predicting or forecasting future months/trends.
   - CONVERSATIONAL: General schema questions, greetings, or explaining prior results.
2. If intent is ANALYTICAL_SQL, ALSO output a valid DuckDB SELECT (or WITH ... SELECT) query in `sql` (and optional `pandas_equivalent`).
   - Use ONLY exact table & column names from Schema Cards.
   - NEVER use read_csv, read_parquet, DROP, DELETE, INSERT, UPDATE, ALTER, or ATTACH.
   - Use NULLIF(denominator, 0) for divisions.
   - For "highest", "lowest", "best", or "which X" comparison questions (unless a specific N like "top 5" is requested), return ALL groups ordered DESC/ASC rather than using LIMIT 1, so the user gets both the winner and full comparative breakdown & chart.
   - For string filters on user-provided names/regions/categories (e.g. "Asia" when the column has "Asia-Pacific"), prefer case-insensitive `ILIKE '%value%'` or exact values from the Schema Card's sample values.
3. If intent is PANDAS_STATS, output clean Pandas code in `pandas_code` storing the final output in `result`."""


class PlannerOutput(BaseModel):
    intent: Literal["ANALYTICAL_SQL", "PANDAS_STATS", "ANOMALY_DETECTION", "FORECASTING", "CONVERSATIONAL"]
    rationale: str
    sql: str | None = None
    pandas_code: str | None = None
    pandas_equivalent: str | None = None


class SQLGenOutput(BaseModel):
    sql: str
    pandas_equivalent: str | None = None


class PandasGenOutput(BaseModel):
    code: str


class SynthesizerOutput(BaseModel):
    answer_markdown: str
    reasoning_steps: list[str] = Field(default_factory=list)
    chart_config: ChartConfigRequest = Field(default_factory=ChartConfigRequest)


def _format_context(state: AgentState) -> str:
    schema_str = json.dumps(state.get("schema_cards", []), indent=2)
    joins_raw = [
        j.model_dump() if hasattr(j, "model_dump") else j
        for j in state.get("suggested_joins", [])
    ]
    joins_str = json.dumps(joins_raw, indent=2, default=str)
    history_lines = [
        f"{m['role'].upper()}: {m['content'][:300]}"
        for m in state.get("history", [])[-6:]
    ]
    last_sql = state.get("last_sql") or "None"
    return (
        f"### SCHEMA CARDS\n{schema_str}\n\n"
        f"### SUGGESTED JOINS\n{joins_str}\n\n"
        f"### PREVIOUS SQL\n{last_sql}\n\n"
        f"### RECENT CONVERSATION\n" + ("\n".join(history_lines) or "None")
    )


async def plan_and_execute(state: AgentState) -> AgentState:
    """Single-step Intent Router + SQL/Pandas Generator + Deterministic Executor."""
    llm = get_llm(temperature=0.0, override=state.get("llm_override")).with_structured_output(PlannerOutput)
    context = _format_context(state)
    res: PlannerOutput = await llm.ainvoke(
        [
            SystemMessage(content=PLANNER_SYSTEM_PROMPT),
            HumanMessage(content=f"{context}\n\nUSER QUESTION: {state['prompt']}"),
        ]
    )

    steps = [f"Planned `{res.intent}`: {res.rationale}"]

    if res.intent == "ANALYTICAL_SQL" and res.sql:
        try:
            db_res = run_duckdb_query(res.sql, state.get("table_paths", {}))
            return {
                "intent": res.intent,
                "retry_count": 0,
                "reasoning_steps": steps,
                "generated_sql": db_res.sql,
                "generated_pandas": res.pandas_equivalent,
                "execution_result": {
                    "columns": db_res.columns,
                    "rows": db_res.rows[:50],
                    "total_rows": db_res.row_count,
                },
                "execution_error": None,
            }
        except Exception as exc:
            logger.warning("sql_execution_failed", error=str(exc))
            return {
                "intent": res.intent,
                "retry_count": 1,
                "reasoning_steps": steps,
                "generated_sql": res.sql,
                "generated_pandas": res.pandas_equivalent,
                "execution_error": str(exc),
            }

    if res.intent == "PANDAS_STATS" and res.pandas_code:
        try:
            py_res = run_python_sandbox(res.pandas_code, state.get("table_paths", {}))
            exec_payload = (
                py_res
                if py_res.get("type") == "dataframe"
                else {"columns": ["result"], "rows": [{"result": py_res.get("data")}], "total_rows": 1}
            )
            return {
                "intent": res.intent,
                "retry_count": 0,
                "reasoning_steps": steps,
                "generated_pandas": res.pandas_code,
                "execution_result": exec_payload,
                "execution_error": None,
            }
        except Exception as exc:
            logger.warning("pandas_execution_failed", error=str(exc))
            return {
                "intent": res.intent,
                "retry_count": 1,
                "reasoning_steps": steps,
                "generated_pandas": res.pandas_code,
                "execution_error": str(exc),
            }

    return {
        "intent": res.intent,
        "retry_count": 0,
        "reasoning_steps": steps,
        "execution_error": None,
    }


async def generate_and_run_sql(state: AgentState) -> AgentState:
    llm = get_llm(temperature=0.0, override=state.get("llm_override")).with_structured_output(SQLGenOutput)
    context = _format_context(state)
    error_feedback = (
        f"\n\nPREVIOUS SQL FAILED:\nSQL: {state.get('generated_sql')}\n"
        f"ERROR: {state.get('execution_error')}\nFix the SQL query."
    )

    res: SQLGenOutput = await llm.ainvoke(
        [
            SystemMessage(content=SQL_GENERATOR_SYSTEM_PROMPT),
            HumanMessage(content=f"{context}\n\nUSER QUESTION: {state['prompt']}{error_feedback}"),
        ]
    )

    try:
        db_res = run_duckdb_query(res.sql, state.get("table_paths", {}))
        return {
            "generated_sql": db_res.sql,
            "generated_pandas": res.pandas_equivalent,
            "execution_result": {
                "columns": db_res.columns,
                "rows": db_res.rows[:50],
                "total_rows": db_res.row_count,
            },
            "execution_error": None,
        }
    except Exception as exc:
        logger.warning("sql_retry_failed", error=str(exc), retry=state.get("retry_count", 0))
        return {
            "generated_sql": res.sql,
            "generated_pandas": res.pandas_equivalent,
            "execution_error": str(exc),
            "retry_count": state.get("retry_count", 0) + 1,
        }


async def generate_and_run_pandas(state: AgentState) -> AgentState:
    llm = get_llm(temperature=0.0, override=state.get("llm_override")).with_structured_output(PandasGenOutput)
    context = _format_context(state)
    error_feedback = f"\n\nPREVIOUS CODE FAILED:\n{state.get('generated_pandas')}\nERROR: {state.get('execution_error')}\nFix the code."

    res: PandasGenOutput = await llm.ainvoke(
        [
            SystemMessage(content=PANDAS_GENERATOR_SYSTEM_PROMPT),
            HumanMessage(content=f"{context}\n\nUSER QUESTION: {state['prompt']}{error_feedback}"),
        ]
    )

    try:
        py_res = run_python_sandbox(res.code, state.get("table_paths", {}))
        exec_payload = (
            py_res
            if py_res.get("type") == "dataframe"
            else {"columns": ["result"], "rows": [{"result": py_res.get("data")}], "total_rows": 1}
        )
        return {
            "generated_pandas": res.code,
            "execution_result": exec_payload,
            "execution_error": None,
        }
    except Exception as exc:
        logger.warning("pandas_retry_failed", error=str(exc), retry=state.get("retry_count", 0))
        return {
            "generated_pandas": res.code,
            "execution_error": str(exc),
            "retry_count": state.get("retry_count", 0) + 1,
        }


def _compute_result_metrics(exec_res: dict[str, Any]) -> dict[str, Any]:
    """Compute exact deterministic summary statistics over execution_result rows so the LLM never does mental math."""
    rows = exec_res.get("rows") or []
    cols = exec_res.get("columns") or []
    if not rows or not cols:
        return {}

    label_col = next((c for c in cols if not isinstance(rows[0].get(c), (int, float)) or isinstance(rows[0].get(c), bool)), cols[0])
    numeric_metrics: dict[str, Any] = {}

    for col in cols:
        vals: list[tuple[Any, float]] = []
        for r in rows:
            v = r.get(col)
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                vals.append((r.get(label_col), float(v)))
        if not vals:
            continue

        nums = [v for _, v in vals]
        total = sum(nums)
        mean_val = total / len(nums)
        max_label, max_val = max(vals, key=lambda x: x[1])
        min_label, min_val = min(vals, key=lambda x: x[1])

        metric_entry: dict[str, Any] = {
            "sum": round(total, 2),
            "mean": round(mean_val, 2),
            "min": {"label": min_label, "value": round(min_val, 2)},
            "max": {"label": max_label, "value": round(max_val, 2)},
        }
        if total != 0:
            metric_entry["max_share_pct"] = round((max_val / total) * 100, 2)

        if len(nums) >= 2:
            rest = [v for _, v in vals if v != max_val]
            if len(rest) == len(nums) - 1 and rest:
                rest_mean = sum(rest) / len(rest)
                if rest_mean != 0:
                    metric_entry["max_vs_rest_mean_ratio"] = round(max_val / rest_mean, 2)

        if 2 <= len(vals) <= 24:
            pct_changes = []
            for i in range(1, len(vals)):
                prev_lbl, prev_v = vals[i - 1]
                curr_lbl, curr_v = vals[i]
                if prev_v != 0:
                    pct_changes.append(
                        {
                            "from": prev_lbl,
                            "to": curr_lbl,
                            "pct_change": round(((curr_v - prev_v) / abs(prev_v)) * 100, 2),
                        }
                    )
            if pct_changes:
                metric_entry["sequential_pct_changes"] = pct_changes

        numeric_metrics[col] = metric_entry

    return {
        "returned_row_count": len(rows),
        "total_rows": exec_res.get("total_rows", len(rows)),
        "numeric_columns": numeric_metrics,
    }


async def run_anomaly_pipeline(state: AgentState) -> AgentState:
    table_paths = state.get("table_paths", {})
    reports = [detect_anomalies(parquet_path, table_name, top_k=25) for table_name, parquet_path in table_paths.items()]

    combined_rows = []
    for rep in reports:
        for rec in rep.get("flagged_records", []):
            record_data = rec.get("record") or {}
            record_id = next(
                (v for k, v in record_data.items() if k.endswith("_id") or k == "id"),
                rec.get("row_index"),
            )
            fc_list = rec.get("flagged_columns") or []
            flagged_summary = ", ".join(f"{fc['column']}={fc['value']}" for fc in fc_list) or f"{rec['primary_driver']}={rec['observed_value']}"
            combined_rows.append(
                {
                    "table": rep["table_name"],
                    "record_id": record_id,
                    "driver_column": rec["primary_driver"],
                    "observed_value": rec["observed_value"],
                    "median": rec["column_median"],
                    "z_score": rec["modified_z_score"],
                    "flagged_columns": flagged_summary,
                    "methods": ", ".join(rec.get("methods_triggered") or []),
                }
            )

    return {
        "anomaly_report": {"tables": reports},
        "execution_result": {
            "columns": ["table", "record_id", "driver_column", "observed_value", "median", "z_score", "flagged_columns", "methods"],
            "rows": combined_rows,
            "total_rows": len(combined_rows),
        },
        "execution_error": None,
    }


async def run_forecast_pipeline(state: AgentState) -> AgentState:
    try:
        fc = generate_forecast(
            state.get("table_paths", {}),
            horizon_months=3,
            target_hint=state.get("prompt"),
        )
        return {
            "execution_result": {
                "columns": ["month", "type", "value", "lower_95", "upper_95"],
                "rows": fc["rows"],
                "total_rows": len(fc["rows"]),
                "slope_per_month": fc["slope_per_month"],
                "r2_score": fc["r2_score"],
            },
            "chart_spec": fc["chart_spec"],
            "execution_error": None,
        }
    except Exception as exc:
        return {"execution_error": str(exc)}


async def synthesize_response(state: AgentState) -> AgentState:
    start = time.perf_counter()
    intent = state.get("intent", "CONVERSATIONAL")
    exec_res = state.get("execution_result") or {}
    anomaly_rep = state.get("anomaly_report")
    err = state.get("execution_error")
    prior_steps = state.get("reasoning_steps", [])

    # Strict zero-hallucination guard: never let the LLM invent insights if no data was queried
    if intent in ("ANALYTICAL_SQL", "PANDAS_STATS") and not exec_res.get("rows"):
        if err:
            msg = f"I could not complete this analysis because the query failed after retries:\n\n`{err}`"
        elif not state.get("generated_sql") and not state.get("generated_pandas"):
            uploaded = [c.get("table_name") for c in state.get("schema_cards", [])]
            msg = (
                f"I cannot answer this question with the currently uploaded table(s): **{', '.join(uploaded) or 'none'}**.\n\n"
                f"{prior_steps[0] if prior_steps else 'Required columns are missing.'}\n\n"
                "Please upload the additional CSV file(s) (e.g. `orders.csv` + `customers.csv` + `products.csv`) in **Data & Quality** and try again."
            )
        else:
            msg = "The query executed successfully, but returned **0 matching rows** for that filter."

        return {
            "answer_markdown": msg,
            "reasoning_steps": prior_steps,
            "chart_spec": None,
            "trace_meta": {
                "trace_id": state.get("trace_id"),
                "intent": intent,
                "retries": state.get("retry_count", 0),
                "synthesis_ms": round((time.perf_counter() - start) * 1000, 1),
            },
        }

    llm = get_llm(temperature=0.1, override=state.get("llm_override")).with_structured_output(SynthesizerOutput)

    payload_parts = [f"USER QUESTION: {state['prompt']}", f"INTENT: {state.get('intent')}"]
    if err:
        payload_parts.append(f"EXECUTION ERROR AFTER RETRIES: {err}")
    if exec_res:
        payload_parts.append(f"EXECUTION RESULT (verified):\n{json.dumps(exec_res, default=str)[:8000]}")
        computed = _compute_result_metrics(exec_res)
        if computed:
            payload_parts.append(f"COMPUTED METRICS (deterministic, exact):\n{json.dumps(computed, default=str)[:4000]}")
    if anomaly_rep:
        payload_parts.append(f"ANOMALY REPORT (verified):\n{json.dumps(anomaly_rep, default=str)[:8000]}")
    if state.get("intent") == "CONVERSATIONAL":
        payload_parts.append(_format_context(state))

    res: SynthesizerOutput = await llm.ainvoke(
        [
            SystemMessage(content=SYNTHESIZER_SYSTEM_PROMPT),
            HumanMessage(content="\n\n".join(payload_parts)),
        ]
    )

    chart_spec = state.get("chart_spec")
    rows = exec_res.get("rows", [])
    cols = exec_res.get("columns", [])
    if not chart_spec and res.chart_config.should_render and rows and cols:
        chart_spec = build_plotly_spec(rows=rows, columns=cols, config=res.chart_config)

    return {
        "answer_markdown": res.answer_markdown,
        "reasoning_steps": prior_steps + res.reasoning_steps,
        "chart_spec": chart_spec,
        "trace_meta": {
            "trace_id": state.get("trace_id"),
            "intent": state.get("intent"),
            "retries": state.get("retry_count", 0),
            "synthesis_ms": round((time.perf_counter() - start) * 1000, 1),
            "preview_table": {
                "columns": cols,
                "rows": rows[:25],
            }
            if rows and cols
            else None,
        },
    }


def route_after_planner(state: AgentState) -> str:
    max_retries = get_settings().MAX_AGENT_RETRIES
    intent = state.get("intent", "CONVERSATIONAL")
    if intent == "ANOMALY_DETECTION":
        return "anomaly_node"
    if intent == "FORECASTING":
        return "forecast_node"
    if state.get("execution_error") and state.get("retry_count", 0) <= max_retries:
        return "sql_node" if intent == "ANALYTICAL_SQL" else "pandas_node"
    return "synthesize_node"


def should_retry_sql(state: AgentState) -> str:
    max_retries = get_settings().MAX_AGENT_RETRIES
    if state.get("execution_error") and state.get("retry_count", 0) <= max_retries:
        return "retry_sql"
    return "synthesize"


def should_retry_pandas(state: AgentState) -> str:
    max_retries = get_settings().MAX_AGENT_RETRIES
    if state.get("execution_error") and state.get("retry_count", 0) <= max_retries:
        return "retry_pandas"
    return "synthesize"
