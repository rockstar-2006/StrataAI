# Backend Review — AI-Powered Data Analyst

## Critical-Check Results (per task checklist)

| # | Requirement | Status | Evidence |
|---|-------------|--------|----------|
| 1 | No hardcoded CSV data / hardcoded answers | ✅ PASS | All data flows from uploaded files; no inline sample rows or canned responses found in any service |
| 2 | No dummy/stub/placeholder implementations | ✅ PASS | Every function in every service performs real computation |
| 3 | `agent.py` uses real OpenAI tool-calling loop | ✅ PASS | `DataAnalystAgent.run()` / `.stream()` iterate up to `MAX_ITERATIONS=5`, executing tools and re-feeding results |
| 4 | `data_loader.py` runs real Pandas validation | ✅ PASS | Null counts, duplicate detection (`df.duplicated()`), IQR outlier counts, type inference & coercion present |
| 5 | `sql_engine.py` uses real DuckDB execution | ✅ PASS | Executes queries against `session.duckdb_conn` (per-session in-memory DuckDB) |
| 6 | `chart_engine.py` produces real Plotly JSON | ✅ PASS | Uses `plotly.express` / `plotly.graph_objects`; returns `fig.to_dict()` from real DataFrame data |
| 7 | `anomaly_detector.py` runs IQR + Z-score + IsolationForest | ✅ PASS | All three methods implemented with `sklearn.ensemble.IsolationForest`; rare-category detection is a bonus |
| 8 | `insight_generator.py` computes `df.describe()` / correlations before LLM | ✅ PASS | `_describe_to_dict(numeric_df.describe())`, `_correlation_to_dict(corr)`, trend detection all run before the LLM call; LLM failure falls back to computed stats |
| 9 | `session.py` manages real in-memory state with TTL cleanup | ✅ PASS | `SessionStore` singleton with asyncio lock, `is_expired()`, TTL-based `_evict_expired()` background task |
| 10 | All config from environment via `config.py` | ⚠️ MEDIUM | See finding #1 below |
| 11 | Streaming endpoint returns proper SSE with `StreamChunk` | ✅ PASS | `/api/chat/stream` → `StreamingResponse(media_type="text/event-stream")`, yields `data: {chunk}\n\n` |
| 12 | All Pydantic models in `schemas.py` | ✅ PASS | `DataQualityReport`, `UploadResponse`, `ChartSpec`, `CodeSnippet`, `AnomalyResult`, `ChatRequest`, `ChatResponse`, `InsightResponse`, `StreamChunk` all present |

---

## Findings

### Finding 1 — MEDIUM: Hardcoded fallback secret in `auth.py` (line 19)

**File:** `app/core/security/auth.py`, line 19  
**Code:**
```python
AUTH_SECRET = os.getenv("AUTH_SECRET", "strata-dev-secret-change-in-prod").encode("utf-8")
```
**Consequence:** If `AUTH_SECRET` is not set in the environment (e.g. during a demo, local run, or misconfigured deployment), all JWT tokens are signed with a known public default. Any party aware of the default can forge valid authentication tokens for any user account, completely bypassing auth. This is a material security regression for a production-grade application, even though it only affects the optional auth layer.  
**Recommendation:** Remove the default string. Use `os.environ["AUTH_SECRET"]` or raise at startup if unset:
```python
AUTH_SECRET = os.environ.get("AUTH_SECRET")
if not AUTH_SECRET:
    raise RuntimeError("AUTH_SECRET environment variable must be set")
AUTH_SECRET = AUTH_SECRET.encode("utf-8")
```

---

## Architecture Notes (non-blocking)

The backend contains two independent agent architectures that co-exist:

1. **`app/services/agent.py`** — `DataAnalystAgent`: OpenAI native tool-calling loop, uses `app/core/session.py` in-memory sessions, served by `app/api/routes/chat.py` and `app/api/routes/analysis.py`. This is the primary architecture checked by the critical checklist.

2. **`app/agent/graph/`** — LangGraph state machine (`plan_and_execute` → retry → synthesize), using Postgres-backed sessions and Parquet file storage, served by `app/api/routes/datasets.py` / `sessions.py` / `dashboard.py`. This is a richer production path with SQL AST guard, Python subprocess sandbox, SQL retry logic, forecasting, and multi-provider LLM support.

Both are real, fully implemented, non-stub codepaths. No hardcoded data exists in either. The dual-architecture is a design choice; it is not a defect.

---

## Summary

One medium-severity security finding (hardcoded default JWT secret) blocks approval. All 11 other critical checks pass. No hardcoded CSV data, no dummy implementations, and no LLM-wrapper pattern was found anywhere in the codebase. Both agent paths implement genuine data analysis pipelines with real computation.
