# AI Data Analyst — Technical Architecture

> **Stack locked.** All decisions below are final for implementation.  
> Last updated: 2025 · Source of truth for the `d:\Bank Assesment` repository.

---

## 1. Overview

This application is a production-grade AI Data Analyst, not an LLM wrapper. Every answer the system returns is backed by a verifiable, executed query or statistical computation. The LLM never invents numbers: it classifies intent, generates code, and narrates results that come from real Pandas or DuckDB executions against user-uploaded CSVs stored as Parquet files.

The backend is a **FastAPI** async Python application. Uploaded CSV files are parsed with Pandas, normalised, written to Parquet on disk, and then registered as ephemeral in-memory DuckDB tables for each query. A **LangGraph** state machine (the "agent graph") receives the user prompt plus a compact schema card and orchestrates a plan-then-execute loop: classify intent → generate & run code → retry on failure → synthesise grounded narrative. A **Next.js / TypeScript** frontend streams the agentic progress via Server-Sent Events (SSE) and renders Plotly charts, SQL/Pandas code, anomaly reports, and reasoning steps in a glass-morphism workspace.

Persistence uses **PostgreSQL** (or SQLite in local dev) for sessions, datasets, and messages. **Redis** caches deterministic query results for 15 minutes. Everything runs under **Docker Compose** with four services: `postgres`, `redis`, `backend`, `frontend`.

---

## 2. Architecture Diagram

```
Browser (Next.js/TypeScript)
  │
  │  REST + SSE  (HTTP/1.1, text/event-stream)
  │
FastAPI Application  (backend · port 8000)
  ├── POST /api/sessions/{id}/chat/stream      ← SSE streaming endpoint
  ├── POST /api/sessions/{id}/datasets         ← CSV upload & validation
  ├── GET  /api/sessions/{id}/dashboard        ← auto-KPI dashboard
  ├── POST /api/sessions/{id}/execute-sql      ← live SQL playground
  └── ...  (auth, sessions, export)
        │
   LangGraph Analyst Graph (async state machine)
        │
   ┌────┴──────────────────────────────────────┐
   │  planner node  (intent + first-pass SQL)  │
   └──┬─────┬──────┬──────┬────────────────────┘
      │     │      │      │
  sql_node  │  anomaly  forecast        (retry loops on sql_node / pandas_node)
      │  pandas  _node    _node
      │  _node     │        │
      └─────┴──────┴────────┘
                   │
           synthesize_node
                   │
        ┌──────────┴──────────────┐
     DuckDB Runner           Python Sandbox
     (ephemeral :memory:)    (subprocess isolation)
        │                        │
     Parquet files on disk   Parquet files on disk
     (DATA_DIR/sessions/…)   (same path)

Persistence layer
  ├── PostgreSQL  — users, sessions, datasets, messages
  └── Redis       — 15-minute deterministic query cache

Infra
  └── docker-compose.yml  (postgres · redis · backend · frontend)
```

---

## 3. Technology Stack

| Layer | Technology | Version / Notes |
|-------|-----------|-----------------|
| Backend framework | FastAPI + Uvicorn | async, Python 3.11+ |
| Agent orchestration | LangGraph + LangChain | `StateGraph`, structured output |
| LLM providers | OpenAI, Gemini, Anthropic, Groq | selectable per-request via headers |
| SQL engine | DuckDB in-process | `:memory:`, ephemeral per query |
| Data processing | Pandas + NumPy | normalisation, profiling |
| Anomaly detection | scikit-learn (`IsolationForest`) + Modified Z-Score (MAD) + IQR (1.5×IQR fence) | deterministic |
| Forecasting | scikit-learn `LinearRegression` | monthly aggregation |
| Charts | Plotly JSON spec | rendered in frontend by Plotly.js |
| ORM / DB | SQLAlchemy async + asyncpg / aiosqlite | SQLite for local dev |
| Caching | Redis (aioredis) | TTL 900 s |
| Validation | Pydantic v2, pydantic-settings | |
| SQL security | sqlglot AST parse + allow-list | |
| Python security | AST-based import/call guard | subprocess isolation |
| Structured logging | structlog (JSON) | |
| Backend tests | pytest + pytest-asyncio | |
| Frontend framework | Next.js 14 (App Router) + TypeScript | |
| Styling | Tailwind CSS | |
| State management | Zustand | |
| Charts (frontend) | Plotly.js (react-plotly.js) | |
| File upload | react-dropzone | |
| Animation | GSAP | |
| Containerisation | Docker + docker-compose | four services |
| File storage | Parquet on volume mount (`session_data`) | |

---

## 4. API Contract

All endpoints are prefixed `/api`. Requests that require authentication pass `Authorization: Bearer <jwt>`. Guest sessions (unauthenticated) are supported but scoped by `user_id IS NULL`.

### 4.1 Health

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Returns `{"status":"ok"}` with 200. Used by Docker healthcheck. |

### 4.2 Auth

| Method | Path | Request body | Response |
|--------|------|-------------|----------|
| `POST` | `/api/auth/register` | `{email, full_name, password}` | `{access_token, user}` |
| `POST` | `/api/auth/login` | `{email, password}` | `{access_token, user}` |
| `GET` | `/api/auth/me` | — (Bearer token) | `UserProfile` |

### 4.3 LLM

| Method | Path | Request body | Response |
|--------|------|-------------|----------|
| `POST` | `/api/llm/test` | `{provider, model, api_key}` | `{ok, latency_ms, reply?, error?}` |

Sends a minimal ping prompt to the specified LLM and measures round-trip latency. Used by the UI's LLM configuration panel.

### 4.4 Sessions

| Method | Path | Request body | Response |
|--------|------|-------------|----------|
| `GET` | `/api/sessions` | — | `SessionSummary[]` |
| `POST` | `/api/sessions` | `{title}` | `SessionOut {id, title, created_at}` |
| `GET` | `/api/sessions/{id}` | — | `SessionOut` |
| `PATCH` | `/api/sessions/{id}` | `{title}` | `SessionOut` |
| `DELETE` | `/api/sessions/{id}` | — | `{status:"deleted"}` |
| `POST` | `/api/sessions/{id}/execute-sql` | `{sql}` | `{sql, columns, rows[], row_count, latency_ms}` |

`execute-sql` validates the SQL through the AST guard and runs it against the session's registered tables. Returns up to `MAX_QUERY_ROWS` rows (default 500).

### 4.5 Datasets

| Method | Path | Request body | Response |
|--------|------|-------------|----------|
| `POST` | `/api/sessions/{id}/datasets` | `multipart/form-data files[]` | `DatasetUploadResponse` |
| `GET` | `/api/sessions/{id}/datasets` | — | `DatasetUploadResponse` |
| `GET` | `/api/sessions/{id}/datasets/{dataset_id}/preview` | `?limit=50` | `{table_name, columns, rows[]}` |
| `POST` | `/api/sessions/{id}/datasets/connect-db` | `{connection_url, tables?}` | `DatasetUploadResponse` |

`DatasetUploadResponse`:
```json
{
  "datasets": [DatasetOut],
  "suggested_joins": [
    {"left_table":"orders","left_column":"customer_id",
     "right_table":"customers","right_column":"id","confidence":0.95}
  ]
}
```

`DatasetOut` includes the full `quality_report` (health score 0-100, per-column null %, duplicate count, warnings) and a compact `schema_card` used as LLM context.

### 4.6 Chat (Streaming)

| Method | Path | Headers | Body | Response |
|--------|------|---------|------|----------|
| `POST` | `/api/sessions/{id}/chat/stream` | `X-LLM-Provider`, `X-LLM-Model`, `X-LLM-API-Key` (optional override) | `{prompt, active_dataset_id?}` | `text/event-stream` |

**SSE event types:**

| Event | Payload |
|-------|---------|
| `status` | `{step: string, message: string}` — one per agent node |
| `result` | Full `MessageOut` (see below) |
| `error` | `{message: string}` |
| `done` | `{trace_id, total_ms}` |

`MessageOut`:
```json
{
  "id": "uuid",
  "session_id": "uuid",
  "role": "assistant",
  "content": "markdown narrative",
  "intent": "ANALYTICAL_SQL",
  "reasoning_steps": ["Planned ANALYTICAL_SQL: ...", "Synthesized from 42 rows"],
  "generated_sql": "SELECT region, SUM(revenue) ...",
  "generated_pandas": null,
  "chart_spec": { "data": [...], "layout": {...}, "chart_type": "bar" },
  "anomaly_report": null,
  "trace_meta": {
    "trace_id": "a1b2c3d4",
    "intent": "ANALYTICAL_SQL",
    "retries": 0,
    "synthesis_ms": 312,
    "total_ms": 2140,
    "preview_table": {"columns": [...], "rows": [...]}
  },
  "created_at": "2025-01-15T10:30:00Z"
}
```

### 4.7 Messages & Feedback

| Method | Path | Body | Response |
|--------|------|------|----------|
| `GET` | `/api/sessions/{id}/messages` | — | `MessageOut[]` |
| `POST` | `/api/sessions/{id}/messages/{msg_id}/feedback` | `{rating:"up"\|"down"}` | `{status, rating}` |

### 4.8 Dashboard

| Method | Path | Response |
|--------|------|----------|
| `GET` | `/api/sessions/{id}/dashboard` | `DashboardResponse` |

```json
{
  "session_id": "uuid",
  "kpis": [{"label":"Total Revenue","value":"$1,234,567","subtext":"From sales_orders"}],
  "charts": [PlotlySpec, ...],
  "summary_insights": ["Primary metric revenue totals $1.23M..."]
}
```

Dashboard generation is fully deterministic: it reads Parquet files directly, computes aggregations with Pandas, and builds Plotly specs via `build_plotly_spec`. No LLM call is made.

### 4.9 Export

| Method | Path | Response |
|--------|------|----------|
| `GET` | `/api/sessions/{id}/export/markdown` | `text/plain` Markdown file download |

---

## 5. Agent Graph Design

The agent is implemented as a **LangGraph `StateGraph`** compiled once at startup (`analyst_graph = build_analyst_graph()`). It is stateless between requests — all context is passed in `AgentState`.

### 5.1 State Shape (`AgentState`)

```python
class AgentState(TypedDict, total=False):
    # Inputs (set by API layer before graph invocation)
    session_id: str
    trace_id: str
    prompt: str
    schema_cards: list[dict]      # compact column stats, no raw data
    suggested_joins: list[dict]
    table_paths: dict[str, str]   # table_name -> parquet_path
    history: list[dict]           # last 6 conversation turns
    last_sql: str | None
    llm_override: dict | None     # per-request LLM config from UI headers

    # Routing & execution (set by nodes)
    intent: Literal["ANALYTICAL_SQL","PANDAS_STATS","ANOMALY_DETECTION","FORECASTING","CONVERSATIONAL"]
    generated_sql: str | None
    generated_pandas: str | None
    execution_result: dict | None   # {columns, rows, total_rows}
                                    # rows is sliced to [:50] for LLM context efficiency.
                                    # total_rows reflects the SQL result count before slicing (up to MAX_QUERY_ROWS=500).
    execution_error: str | None
    retry_count: int
    anomaly_report: dict | None

    # Final outputs (set by synthesize_node)
    answer_markdown: str
    reasoning_steps: list[str]
    chart_spec: dict | None
    trace_meta: dict
```

### 5.2 Graph Topology

```
START
  │
  ▼
planner  ──── intent=ANOMALY_DETECTION ──► anomaly_node ──┐
  │                                                        │
  ├── intent=FORECASTING ────────────────► forecast_node ──┤
  │                                                        │
  ├── execution_error AND retry<MAX ──────► sql_node ────┐  │
  │                                     (or pandas_node) │  │
  │                                           │           │  │
  │                                     retry loop       │  │
  │                                  (up to MAX_AGENT_RETRIES=2 times)  │  │
  │                                           │           │  │
  └── success or max retries ────────────────►synthesize_node◄┘
                                                   │
                                                  END
```

The `planner` node (node name: `"planner"`) performs both intent classification and first-pass SQL/Pandas generation in a single LLM call using structured output (`PlannerOutput`). This eliminates a redundant round-trip compared to a separate router node. If the first-pass execution succeeds, the graph goes directly to `synthesize_node`. If it fails, the graph routes to `sql_node` or `pandas_node` for repair. The guard condition `retry_count <= MAX_AGENT_RETRIES` (default 2) allows `sql_node` / `pandas_node` to execute up to `MAX_AGENT_RETRIES` times. The total LLM call budget for a fully failing query is: 1 (planner) + 2 (repair attempts) = 3.

### 5.3 Node Responsibilities

**`planner` (`plan_and_execute`)**  
Receives schema cards, join suggestions, conversation history, and the user prompt. Calls the LLM with structured output locked to `PlannerOutput` (temperature 0.0). If the intent is `ANALYTICAL_SQL` or `PANDAS_STATS`, immediately attempts execution. Returns `execution_result` on success or `execution_error` on failure, plus `intent` and `reasoning_steps`.

**`sql_node` (`generate_and_run_sql`)**  
Called when the planner's first-pass SQL failed. Re-invokes the LLM with the failing SQL and error message appended to the prompt. The LLM produces a repaired `SQLGenOutput`. Passes the new SQL through `run_duckdb_query`. Increments `retry_count` on continued failure.

**`pandas_node` (`generate_and_run_pandas`)**  
Same pattern as `sql_node` but for `PANDAS_STATS` intents. Produces `PandasGenOutput`, executes in `run_python_sandbox`.

**`anomaly_node` (`run_anomaly_pipeline`)**  
Calls `detect_anomalies` for every table in `table_paths`. Combines results into `anomaly_report` and `execution_result`. No LLM call.

**`forecast_node` (`run_forecast_pipeline`)**  
Calls `generate_forecast` with a 3-month horizon. Produces `execution_result` rows and a pre-built Plotly `chart_spec`. No LLM call.

**`synthesize_node` (`synthesize_response`)**  
The only node that produces the user-visible `answer_markdown`. Uses `SynthesizerOutput` structured output (temperature 0.1). **Zero-hallucination guard**: if `execution_result.rows` is empty and there was no execution error, the node returns a canned "query returned 0 rows" message without calling the LLM. The synthesiser is explicitly instructed never to invent numbers — it may only reference values present in `execution_result` or `anomaly_report`. After synthesis, `build_plotly_spec` is called if `chart_config.should_render` is true and rows exist.

### 5.4 LLM Tool / Function Calling Approach

The system uses LangChain's `.with_structured_output()` rather than OpenAI function-calling JSON schema definitions. This provides:
- Provider portability (OpenAI, Gemini, Anthropic, Groq all support structured output through LangChain)
- Pydantic validation of LLM outputs at the boundary
- Compile-time type safety in the graph nodes

The structured output models are `PlannerOutput`, `SQLGenOutput`, `PandasGenOutput`, and `SynthesizerOutput`. These are the agent's "tools" — the LLM fills a typed schema rather than making free-form text calls.

---

## 6. Data Ingestion Pipeline

### 6.1 CSV Upload Flow

```
Client uploads files[]  (multipart/form-data)
  │
  ├── Size check: > MAX_UPLOAD_SIZE_MB (50 MB) → HTTP 413
  ├── Extension check: not .csv → HTTP 400
  │
  ▼
csv_reader.read_csv_bytes(raw_bytes, filename)
  ├── detect_encoding()   chardet + UTF-8-BOM preference
  ├── detect_delimiter()  csv.Sniffer against ,;|\t
  └── pd.read_csv()       low_memory=False, on_bad_lines="warn"
        → CsvReadResult {dataframe, encoding, delimiter}

  ▼
normalizer.normalize_dataframe(df)
  ├── sanitize_identifier()  snake_case, max 64 chars, SQL-safe
  ├── _try_parse_numeric_strings()  currency ($1,200) and percent (12.5%)
  ├── _try_parse_dates()  format="mixed", ≥70% valid ratio
  └── NormalizationReport {dataframe, warnings, column_mapping}

  ▼
parquet_writer.write_session_parquet(df, DATA_DIR, session_id, table_name)
  → {DATA_DIR}/{session_id}/{table_name}.parquet  (gzip compressed)

  ▼
quality_profiler.profile_dataframe(df, warnings)
  ├── per-column: null_count, null_pct, distinct, min, max, mean, top-5 samples
  ├── health_score: 100 - penalties(null%, duplicates, high-null cols)
  └── DataQualityReport

  ▼
schema_card.build_schema_card(table_name, quality_report)
  → compact JSON (~500 tokens) for LLM context

  ▼
join_detector.detect_join_keys(all_schema_cards)
  → JoinSuggestion[] (column name similarity + dtype match)

  ▼
DatasetRecord written to PostgreSQL
  → {id, session_id, table_name, parquet_path, quality_report, schema_card}
```

**Failure modes:**
- Empty file or no tabular columns: `ValueError` → HTTP 400
- Encoding failure falls back to `latin-1` with `errors="replace"` (recoverable, logged)
- Parquet write failure: unrecoverable, HTTP 500 (file system issue)
- DB commit failure: unrecoverable, HTTP 500 (the uploaded file is on disk but not registered — orphaned files are acceptable for a session-scoped system)

### 6.2 External Database Connector

`POST /api/sessions/{id}/datasets/connect-db` accepts a `connection_url` (PostgreSQL or SQLite) and optional table list. `db_connector.extract_database_tables` connects read-only, enumerates tables, reads each into a Pandas DataFrame, and returns them. The same normalise→Parquet→profile pipeline runs thereafter. The `original_filename` is recorded as `"db:{source_table_name}"`.

### 6.3 DuckDB Query Execution

Each query runs in a **fresh ephemeral `:memory:` DuckDB connection** created inside a `ThreadPoolExecutor` with a `QUERY_TIMEOUT_SECONDS` (default 10 s) timeout:

```
run_duckdb_query(sql, table_paths)
  │
  ├── validate_and_sanitize_sql(sql, allowed_tables, max_rows)   ← AST guard
  │     ├── sqlglot.parse(sql, read="duckdb") → single statement
  │     ├── block: DROP/DELETE/INSERT/UPDATE/ALTER/CREATE/ATTACH
  │     ├── block: read_csv/read_parquet/read_json/glob/getenv
  │     ├── verify all table refs are in allowed_tables
  │     └── inject LIMIT max_rows if absent
  │
  └── _execute_sync(sanitized_sql, table_paths, memory_limit)
        ├── conn = duckdb.connect(":memory:")
        ├── SET memory_limit='512MB'; SET threads=2;
        ├── CREATE TABLE "{name}" AS SELECT * FROM read_parquet('{path}') per table
        ├── SET enable_external_access=false;   ← locked after tables are loaded
        └── conn.execute(sanitized_sql) → DuckDBResult
```

The query runs in a `ThreadPoolExecutor` thread with `future.result(timeout=QUERY_TIMEOUT_SECONDS)`. On timeout, `TimeoutError` propagates to the agent node, which records it as `execution_error` and triggers a retry or surfaces it to the user.

Result rows are capped at `MAX_QUERY_ROWS` (500) by the `LIMIT` injection. `NaN`/`Inf` float values are replaced with `None` before serialisation.

### 6.4 Python Sandbox Execution

Pandas code generated for `PANDAS_STATS` intent runs in a **separate subprocess**:

1. `validate_python_code(code)` performs an AST walk to block dangerous imports (`os`, `subprocess`, `sys`, `socket`, `shutil`, `importlib`, `builtins`, `__import__`) and calls (`open`, `exec`, `eval`, `compile`, `getattr` with dynamic names).
2. A runner harness script is written to a `tempfile.TemporaryDirectory`.
3. `subprocess.run([sys.executable, script_file, tables_file], timeout=QUERY_TIMEOUT_SECONDS)` executes it.
4. The harness exposes `dfs` (dict of DataFrames loaded from Parquet), `df` (first DataFrame if single-table), `pd`, and `np`. The user code must write its final output to `result`.
5. stdout is JSON-decoded: `{type:"dataframe"|"dict"|"scalar", ...}`.

**Failure:** `returncode != 0` raises `RuntimeError(stderr)`. Empty stdout returns `{type:"scalar", data:"Executed successfully with no output."}`.

---

## 7. Session Management

Sessions are **database-persisted** (PostgreSQL or SQLite), not in-memory, so they survive backend restarts. The `AnalysisSession` table holds `id`, `user_id` (nullable for guest), `title`, and `created_at`.

### 7.1 Session Contents (per row in related tables)

| Table | Per-session content |
|-------|---------------------|
| `datasets` | One row per uploaded CSV: `parquet_path`, `schema_card`, `quality_report` |
| `messages` | One row per conversation turn: `role`, `content`, `intent`, `reasoning_steps`, `generated_sql`, `generated_pandas`, `chart_spec`, `anomaly_report`, `trace_meta` |

Parquet files are stored at `{DATA_DIR}/{session_id}/{table_name}.parquet` on the `session_data` Docker volume, matched by `DatasetRecord.parquet_path`.

### 7.2 TTL and Cleanup

There is no automatic TTL on sessions — deletion is explicit via `DELETE /api/sessions/{id}`. The SQLAlchemy relationship uses `cascade="all, delete-orphan"`, so deleting a session deletes all its datasets and messages in one database operation. Orphaned Parquet files (from an interrupted upload) are not automatically removed; this is acceptable for the current scope.

### 7.3 Redis Cache

The chat endpoint computes a cache key:
```
"analyst:v1:{session_id}:{sha256(prompt + str(len(datasets)))}"
```
Before invoking the graph, it checks `cache_get_json(cache_key)`. On a hit (and only if `history_ctx` is empty, to avoid stale context), it skips the graph entirely. After a successful graph run, the final state is stored with `ttl_seconds=900` (15 minutes). Cache entries are skipped when conversation history is non-empty to ensure follow-up questions always re-run the graph with fresh context.

The module-level constant `CACHE_TTL_SECONDS = 900` is defined in `cache.py` and used as the default parameter of `cache_set_json`, keeping the function default and the `chat.py` explicit call site in sync at 15 minutes. Any call site that relies on the function default will also get 900 seconds.

**Known limitation:** Cached states include `table_paths` (absolute Parquet file paths). Cache entries become stale if the `session_data` volume is recreated or `DATA_DIR` changes. Future work should consider storing only the serialisable output fields (`answer_markdown`, `chart_spec`, etc.) rather than the full state to avoid stale-path replays.

---

## 8. Streaming Architecture

The chat endpoint returns a `StreamingResponse` with `media_type="text/event-stream"`. Events follow the [SSE specification](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events): each event is a `event: <type>\ndata: <json>\n\n` block.

**Server side (`chat.py`):**

```python
async def event_generator() -> AsyncGenerator[str, None]:
    yield _sse_event("status", {"step":"routing","message":"Analyzing question..."})
    # Cache check...
    async for event in analyst_graph.astream(initial_state):
        for node_name, node_out in event.items():
            final_state.update(node_out)
            yield _sse_event("status", {"step": node_name, "message": NODE_MESSAGES[node_name]})
    # Persist assistant message to DB
    yield _sse_event("result", MessageOut.model_dump())
    yield _sse_event("done", {"trace_id":..., "total_ms":...})
```

LangGraph's `astream()` yields `{node_name: state_delta}` after each node completes. The API layer translates each node completion into a `status` SSE event, so the frontend can show a live progress indicator.

**Client side (`api.ts → streamChat`):**

```typescript
const reader = res.body.getReader();
// Split on \n\n, parse event: and data: lines
// eventType → callbacks.onStatus | onResult | onError | onDone
```

The buffer-and-split approach handles partial chunk boundaries correctly. `onResult` is called exactly once with the complete `MessageOut` payload; `onStatus` is called once per agent node (typically 2–4 times).

**Choice: SSE over WebSocket.** SSE is unidirectional (server→client), which matches this workload exactly — the client sends one HTTP request per prompt and receives a stream of updates. SSE works over standard HTTP/1.1, requires no protocol upgrade, and is natively supported by `fetch` + `ReadableStream` without additional libraries.

---

## 9. Three-Algorithm Anomaly Detection (Modified Z-Score + IQR + IsolationForest)

`detect_anomalies(parquet_path, table_name, top_k=10)` runs three complementary algorithms on every numeric column in the dataset:

1. **Univariate Modified Z-Score (MAD-based):** For each numeric column `c`, computes `z = 0.6745 * (x - median) / MAD`. When `MAD < 1e-9` (constant column), falls back to standard Z-score. Rows where `max(|z|) ≥ 3.5` across all columns are flagged.

2. **Univariate IQR fence:** For each numeric column, `Q1 − 1.5×IQR` and `Q3 + 1.5×IQR` fences are computed (`Q1 = quantile(0.25)`, `Q3 = quantile(0.75)`). Any row exceeding a fence in any column is flagged. When `IQR < 1e-9` (constant column), no fence is applied for that column. `methods_triggered` will contain `"IQR Outlier (1.5×IQR)"` for rows flagged by this method.

3. **Multivariate IsolationForest:** `contamination = min(0.08, max(0.02, 5/n))` self-scales to dataset size. Requires `n ≥ 10` rows. Flags rows where `predict == -1`.

The combination logic is `is_anomaly = (max_abs_z >= 3.5) | iqr_any | iso_flags` — a row is flagged if any of the three algorithms flag it. Rows are ranked by `max_abs_z + 2 * iso_score` (IsolationForest score weighted 2×). The top `top_k` are returned with:
- `primary_driver`: the column with the highest Z-score contribution
- `observed_value`, `column_median`, `modified_z_score`
- `methods_triggered`: list of algorithm tags that fired — e.g. `["Modified Z-Score=4.1σ", "IQR Outlier (1.5×IQR)", "IsolationForest Multivariate Outlier"]`
- `record`: the full row dict (NaN/Inf replaced with `None`, timestamps ISO-formatted)

Columns ending in `_id` and `id` are excluded from analysis to avoid flagging synthetic integer keys. The anomaly node runs across all uploaded tables, then `synthesize_node` narrates the findings grounded in the report JSON.

---

## 10. Chart Generation

`build_plotly_spec(rows, columns, config: ChartConfigRequest)` returns a Plotly JSON spec (not a rendered image) built directly from query result rows. The spec is stored in `MessageRecord.chart_spec` and sent to the frontend, which renders it with `react-plotly.js`.

Supported `chart_type` values and their logic:

| Type | Logic |
|------|-------|
| `bar` | Multi-series if a categorical column is detected alongside `y_keys`; groups as separate traces |
| `line` | Same multi-series detection; uses `mode:"lines+markers"`, `shape:"spline"` |
| `pie` | Auto-buckets >8 slices into "Top 8 + Other" to prevent illegible pies |
| `scatter` | Down-samples to max 1500 points when `len(rows) > 1500` |
| `histogram` | Passes raw `x` values; binning is handled by Plotly |
| `box` | Up to 4 `y_keys` as separate box traces |

`heatmap` is not a supported `chart_type`; it is excluded from the `ChartConfigRequest` Literal. Requesting it is a validation error.

The synthesiser's `ChartConfigRequest` only specifies `chart_type`, `x_key`, `y_keys`, `title`, `x_label`, `y_label`. The actual data arrays are injected by `build_plotly_spec` from query results, ensuring no chart data is invented by the LLM.

---

## 11. Data Quality Profiling

`profile_dataframe(df, normalization_warnings)` runs synchronously during upload and produces `DataQualityReport`:

- **Row/column counts**, duplicate row count
- **Per-column stats**: `dtype`, `null_count`, `null_pct`, `distinct_count`, `min`, `max`, `mean`, top-5 `sample_values`
- **Health score (0–100)**: `100 - null_penalty - duplicate_penalty - high_null_col_penalty`
- **Warnings** with severity `info | warning | critical`; columns with >50% nulls get `critical`

The `schema_card` built from this report is what the LLM receives as context. It is designed to be ~500 tokens: column names, types, stats, and sample values. Raw CSV rows are never sent to the LLM.

---

## 12. Business Insights & Summaries

Statistical insight generation is split across two paths:

**Agent-driven (chat):** When the user asks for summaries, correlations, or distribution analyses, the planner classifies the intent as `PANDAS_STATS`. The LLM generates Pandas code (e.g., `df.describe()`, `df.corr()`, `df.groupby(...).agg(...)`), which runs in the Python sandbox. The sandbox result (a DataFrame or dict) is passed to `synthesize_node`, which writes the narrative.

**Deterministic (dashboard):** `GET /api/sessions/{id}/dashboard` reads Parquet files directly with Pandas, identifies primary numeric and categorical columns using keyword matching (`revenue`, `sales`, `region`, `category`, etc.), computes `groupby().sum()` aggregations and monthly trends with `DATE_TRUNC`, and builds KPI cards + Plotly specs. No LLM call is made. This guarantees the dashboard loads fast and produces consistent results.

---

## 13. Forecasting

`generate_forecast(table_paths, horizon_months=3, target_hint)` selects the first table that has both a datetime column and a numeric column. It aggregates the numeric column to monthly periods (`pd.to_period("M")`), fits `sklearn.linear_model.LinearRegression` on the period index, and projects `horizon_months` forward. Confidence bands are `±1.96 * residual_std`. Minimum 3 historical months required.

The forecast node is deterministic — no LLM call. The synthesiser explains the trend, slope, and R² score from the numeric outputs.

---

## 14. Frontend Component Hierarchy

```
app/layout.tsx                    — global font, theme class, Zustand hydration
app/page.tsx                      — landing page (hero + features)
app/auth/page.tsx                 — login / register form
app/workspace/page.tsx            — main application shell

WorkspacePage
  ├── TopBar                      — session title, LLM config modal, theme toggle, user menu
  ├── LeftSidebar                 — session list, new session, history
  │     └── HistoryItem           — per-session summary row
  └── Main content (activeView switch)
        ├── ChatPanel             — message feed + composer
        │     ├── ChatComposer    — textarea, send, upload, voice (future)
        │     └── MessageBubble (inline) — markdown, embedded chart, action buttons
        ├── DatasetPanel          — drag-drop upload, dataset cards, preview modal
        │     └── DatasetCard     — health score badge, column count, download
        ├── InsightsPanel         — auto-KPI dashboard (GET /dashboard)
        │     ├── KpiCard         — metric + subtext
        │     └── ChartRenderer   — Plotly.js chart, fullscreen toggle
        ├── AnalysisDrawer        — slide-over panel (tabs: chart|table|code|reasoning|anomalies)
        │     ├── ChartRenderer   — full Plotly chart
        │     ├── DataTable       — paginated result rows
        │     ├── CodeBlock       — SQL / Pandas with syntax highlight + copy + live execute
        │     ├── ReasoningTrace  — numbered reasoning_steps list
        │     └── AnomalyReport   — per-table flagged records
        └── HelpPanel             — example prompts, keyboard shortcuts
```

### 14.1 State Management (Zustand)

`useAnalystStore` is the single global store. It holds:

| Slice | Contents |
|-------|---------|
| `theme` | `"light" \| "dark"` |
| `user` | `UserProfile \| null` |
| `sessions` | `SessionSummary[]` |
| `sessionId` | active session UUID |
| `datasets` | `DatasetOut[]` for active session |
| `joins` | `JoinSuggestion[]` |
| `activeDatasetId` | focused dataset for chat context |
| `messages` | `ChatMessage[]` for active session |
| `drawerOpen / drawerTab / selectedMessage` | analysis drawer state |
| `activeView` | `"dashboard" \| "chat" \| "datasets" \| "reports" \| "insights" \| "help"` |

The workspace page coordinates async side effects (API calls, SSE reading) through React's `useEffect` and passes event handlers down to `ChatPanel` and `DatasetPanel`. The store is mutation-only via Zustand actions; no derived selectors — component-level `useMemo` for derived values.

### 14.2 LLM Configuration

The UI stores the user's chosen LLM provider, model, and API key in `localStorage` under `strata_llm_config`. On each chat request, these are passed as `X-LLM-Provider`, `X-LLM-Model`, `X-LLM-API-Key` headers. The backend's `get_llm()` checks these override headers first, then falls back to the server's `.env` configuration. This allows users to bring their own API key without server restarts.

---

## 15. Docker Compose Service Layout

```yaml
services:
  postgres:                         # postgres:16-alpine
    environment:
      POSTGRES_USER: analyst
      POSTGRES_PASSWORD: analyst_secret
      POSTGRES_DB: ai_analyst
    volumes: [postgres_data]
    healthcheck: pg_isready

  redis:                            # redis:7-alpine
    healthcheck: redis-cli ping

  backend:                          # built from ./backend/Dockerfile
    env_file: .env
    environment:
      DATABASE_URL: postgresql+asyncpg://analyst:analyst_secret@postgres:5432/ai_analyst
      REDIS_URL: redis://redis:6379/0
      DATA_DIR: /data/sessions
    volumes: [session_data:/data/sessions]
    depends_on: {postgres: healthy, redis: healthy}
    healthcheck: urllib.request GET /health

  frontend:                         # built from ./frontend/Dockerfile
    build_arg: NEXT_PUBLIC_API_URL=http://localhost:8000
    # runs: npm run start (standard Next.js server, .next/ copied into image)
    depends_on: {backend: healthy}

volumes:
  postgres_data:    # PostgreSQL WAL + tables
  session_data:     # Parquet files, one sub-dir per session UUID
```

**Backend Dockerfile:** Python 3.11-slim base, `pip install -r requirements.txt`, `uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2`.

**Frontend Dockerfile:** Node 20-alpine, `npm ci`, `npm run build`, `npm run start` (standard Next.js server, copies the full `.next` build output). The `next.config.ts` does not use `output: "standalone"`.

**Volume rationale:** `session_data` is a named volume (not a bind mount) so Parquet files persist across `docker-compose restart` without being tied to the host path. In a cloud deployment this volume would be replaced with an S3 bucket mount or EFS.

---

## 16. Environment Variables

All variables are loaded by `pydantic-settings` from `.env` (see `.env.example`).

| Variable | Default | Required in prod | Description |
|----------|---------|-----------------|-------------|
| `LLM_PROVIDER` | `openai` | yes | `openai \| gemini \| anthropic \| groq` |
| `LLM_MODEL` | `gpt-4o-mini` | yes | Model name matching provider |
| `OPENAI_API_KEY` | `""` | if provider=openai | OpenAI secret key |
| `GEMINI_API_KEY` | `""` | if provider=gemini | Google AI key |
| `ANTHROPIC_API_KEY` | `""` | if provider=anthropic | Anthropic key |
| `GROQ_API_KEY` | `""` | if provider=groq | Groq API key |
| `DATABASE_URL` | `sqlite+aiosqlite:///./local_analyst.db` | yes (prod) | Async SQLAlchemy DSN |
| `REDIS_URL` | `redis://localhost:6379/0` | yes (prod) | Redis connection string |
| `DATA_DIR` | `./data/sessions` | yes | Parquet file storage path |
| `MAX_UPLOAD_SIZE_MB` | `50` | no | Per-file upload cap |
| `QUERY_TIMEOUT_SECONDS` | `10` | no | DuckDB + Python sandbox timeout |
| `MAX_QUERY_ROWS` | `500` | no | Injected LIMIT for SQL queries |
| `MAX_AGENT_RETRIES` | `2` | no | Max SQL/Pandas repair attempts |
| `DUCKDB_MEMORY_LIMIT` | `512MB` | no | Per-query DuckDB memory cap |
| `BACKEND_CORS_ORIGINS` | `["http://localhost:3000"]` | yes (prod) | Comma-separated allowed origins |
| `LOG_LEVEL` | `INFO` | no | `DEBUG \| INFO \| WARNING \| ERROR` |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | yes | Frontend → backend base URL (build arg) |
| `AUTH_SECRET` | — | yes | JWT signing secret (HS256). Read by `os.getenv("AUTH_SECRET", "strata-dev-secret-change-in-prod")` in `auth.py`. Set in `.env.example` under `# JWT Authentication (required in production)` as `AUTH_SECRET=your-secret-here-change-in-prod`. |

---

## 17. Security Design

### SQL Security
Every LLM-generated SQL passes through `validate_and_sanitize_sql` before execution:
- `sqlglot.parse(sql, read="duckdb")` — AST parse, enforces single-statement rule
- Allowlist of statement types: only `exp.Select`, `exp.Union`, `exp.Subquery`
- Blocklist of statement types: `DROP`, `DELETE`, `INSERT`, `UPDATE`, `ALTER`, `CREATE`, `COPY`, `PRAGMA`, `ATTACH`
- Blocklist of functions: `read_csv`, `read_parquet`, `read_json`, `glob`, `getenv`, `duckdb_secrets`
- Table allowlist: only tables registered in the current session
- Fuzzy match suggestions on unknown table names (`difflib.get_close_matches`)
- `LIMIT` injection if absent

After tables are materialised from Parquet, `SET enable_external_access=false` prevents the DuckDB instance from reaching the filesystem or network.

### Python Security
Before subprocess execution:
- AST walk blocks dangerous modules: `os`, `subprocess`, `sys`, `socket`, `shutil`, `importlib`
- Blocks dangerous builtins: `open`, `exec`, `eval`, `compile`, `__import__`
- The harness runs as a separate OS process, so a crash or hang does not affect the main server
- `subprocess.run(timeout=QUERY_TIMEOUT_SECONDS)` enforces wall-clock timeout

### Authentication
JWT (HS256) with `AUTH_SECRET`. The secret is read by `os.getenv("AUTH_SECRET", "strata-dev-secret-change-in-prod")` in `auth.py`. Tokens are signed on registration/login and verified by `get_optional_user` (optional, not required — guest sessions work without auth).

### Upload Safety
- File extension enforced (`.csv` only)
- Size limited to `MAX_UPLOAD_SIZE_MB`
- Encoding errors handled gracefully (latin-1 fallback, never crashes the server)
- `on_bad_lines="warn"` in Pandas prevents malformed rows from aborting a valid file

---

## 18. Observability and Logging

`structlog` is configured to emit **structured JSON** to stdout. Every log call includes contextual key-value pairs:

```json
{"level":"warning","timestamp":"2025-01-15T10:30:01Z","event":"sql_execution_failed",
 "error":"Table 'revenue' is not in the current session. Did you mean: ['revenues']?"}
```

Key log events:
- `backend_started` — startup with `data_dir`
- `sql_execution_failed` — SQL error with the error string (warning level)
- `pandas_execution_failed` — Pandas error
- `sql_retry_failed` — after a repair attempt
- `agent_stream_failed` — unhandled exception in the SSE generator (exception level)

`trace_id` (8-char UUID prefix) is generated per request and stored in `trace_meta` on `MessageRecord`. This allows correlating frontend visible response with backend log lines.

The `trace_meta` JSON column on `MessageRecord` persists:
- `trace_id`, `intent`, `retries`, `synthesis_ms`, `total_ms`
- `preview_table` (up to 25 rows of query result for the analysis drawer table view)
- `feedback` (thumbs rating, appended by the feedback endpoint)

---

## 19. Test Strategy

### Unit Tests (pure functions, no I/O)

| Test file | What it covers |
|-----------|---------------|
| `tests/test_ingestion.py` | `read_csv_bytes` encoding/delimiter detection; `normalize_dataframe` currency+percent+date parsing; `sanitize_table_name` deduplication |
| `tests/test_sql_guard.py` | `validate_and_sanitize_sql` allows valid SELECT, adds LIMIT, blocks all 7 forbidden patterns |
| `tests/test_anomaly.py` | `detect_anomalies` flags a planted outlier (`qty=500`, `revenue=48500`) in a 15-row DataFrame |
| `tests/test_chart_builder.py` | `build_plotly_spec` produces correct trace types and handles empty/edge-case inputs |

### Integration Tests (`tests/eval_suite.py`)

End-to-end tests against an in-memory SQLite database and a temporary Parquet directory. These exercise the full upload→chat pipeline without a real LLM (uses a mock `get_llm` that returns a deterministic structured output).

### What is Unit-Testable vs Integration-Testable

**Unit-testable (no mocking needed):**
- `csv_reader`, `normalizer`, `parquet_writer` — pure data transformation
- `sql_guard`, `python_guard` — pure AST analysis
- `anomaly_detector`, `chart_builder`, `forecaster` — pure numerical computation
- `quality_profiler`, `schema_card`, `join_detector` — pure Pandas operations

**Integration-testable (requires DB, Parquet files):**
- Dataset upload endpoint (file parsing → DB record → Parquet file)
- Chat stream endpoint (requires patching `get_llm`)
- Dashboard endpoint (requires Parquet files for a session)
- SQL execution endpoint (requires registered datasets in a session)

**Not unit-testable (too many external dependencies):**
- LangGraph graph execution with real LLM — covered by manual QA and the eval suite with mocked LLM

**Testing philosophy:** The critical invariants — no SQL injection, no hallucinated numbers, correct anomaly detection, correct chart construction — are all in pure functions and are fully unit-testable. The LLM boundary is thin and confined to `nodes.py`; mocking it is straightforward.

---

## 20. Multi-File Analysis

When multiple CSVs are uploaded to the same session, all their `schema_cards` are included in the agent context. `detect_join_keys` finds candidate join columns by comparing column names (cosine similarity of name tokens) and dtype compatibility. The planner's system prompt includes `SUGGESTED JOINS` in its context, enabling the LLM to generate JOIN queries across tables.

The dashboard additionally performs an in-memory Pandas merge: for each secondary table, it looks for shared `*_id` columns with the primary (largest) table and left-joins dimension columns. This enriches the KPI breakdown without requiring a user question.

---

## 21. Critical Implementation Decisions

**Decision 1: LangGraph over direct OpenAI function calling.**  
LangGraph's `StateGraph` provides explicit retry loops (sql_node → synthesize_node conditional edges), clean separation of node responsibilities, and provider portability. OpenAI function calling would lock the agent to OpenAI and make retry logic implicit. The tradeoff is a heavier dependency (`langgraph`, `langchain-core`), which is accepted for the modularity gain.

**Decision 2: Parquet as the intermediate storage format.**  
CSV files are parsed once at upload and stored as Parquet. DuckDB reads Parquet natively and efficiently. This eliminates repeated CSV parsing on every query, enables columnar predicate pushdown, and provides compression (typically 3–5× smaller than CSV). The tradeoff is that the original CSV bytes are discarded — only the normalised DataFrame is preserved. This is acceptable because the original filename is recorded and re-upload is always possible.

**Decision 3: Ephemeral DuckDB connection per query.**  
Each query creates and destroys its own `:memory:` DuckDB connection. This provides query isolation (no cross-session data leakage), avoids lock contention, and simplifies cleanup. The tradeoff is the connection setup overhead (~10 ms), which is negligible compared to typical query execution time and the LLM round-trip.

**Decision 4: Zero-hallucination guard in synthesize_node.**  
The synthesiser explicitly checks whether `execution_result.rows` is populated before invoking the LLM. If the result is empty, it returns a canned message. This prevents the LLM from fabricating insights when a query returns nothing — a common failure mode in LLM data analyst wrappers.

**Decision 5: SQLite for local dev, PostgreSQL in Docker.**  
`DATABASE_URL` defaults to `sqlite+aiosqlite:///./local_analyst.db`. The SQLAlchemy async engine and `init_db()` auto-migration handle both. This means developers can run the backend with zero infrastructure setup (`python -m uvicorn app.main:app`) while production uses PostgreSQL with connection pooling (`pool_size=10, max_overflow=20`).

**Decision 6: Redis cache keyed by prompt hash, skipped when history is non-empty.**  
Caching is correct only for stateless questions (no prior conversation context). The cache key includes `len(datasets)` to invalidate when files are added to a session. The skip-on-history rule ensures follow-up questions like "filter that by Q4" always rerun the graph rather than returning a stale answer.

**Decision 7: LLM provider overridable per-request via HTTP headers.**  
`X-LLM-Provider`, `X-LLM-Model`, `X-LLM-API-Key` headers allow the UI to pass user-supplied credentials without server restarts. This is a usability feature for the assessment context. In a multi-tenant production system, API keys would be stored server-side per user record and never transmitted via headers.

---

## 22. File Map (Files to Modify / Create per Feature)

| Feature | Backend files | Frontend files |
|---------|--------------|----------------|
| CSV upload & validation | `services/ingestion/csv_reader.py`, `normalizer.py`, `parquet_writer.py`, `api/routes/datasets.py` | `components/datasets/DatasetPanel.tsx` |
| Data quality profiling | `services/profiling/quality_profiler.py`, `schema_card.py`, `join_detector.py` | `components/datasets/DatasetCard.tsx` |
| NL Q&A (agent) | `agent/graph/nodes.py`, `workflow.py`, `state/agent_state.py`, `agent/llm/provider.py`, `agent/prompts/templates.py` | `components/chat/ChatPanel.tsx`, `ChatComposer.tsx`, `lib/api.ts` |
| SQL execution | `services/execution/duckdb_runner.py`, `services/security/sql_guard.py`, `api/routes/sessions.py` | `components/workspace/CodeBlock.tsx` |
| Pandas execution | `services/execution/python_sandbox.py`, `services/security/python_guard.py` | (same CodeBlock) |
| Chart generation | `services/analytics/chart_builder.py` | `components/workspace/ChartRenderer.tsx` |
| Anomaly detection | `services/analytics/anomaly_detector.py` | `components/workspace/AnomalyReport.tsx` (in AnalysisDrawer) |
| Forecasting | `services/analytics/forecaster.py` | (ChartRenderer renders forecast spec) |
| Dashboard | `api/routes/dashboard.py`, `models/schemas/dashboard_schema.py` | `components/workspace/InsightsPanel.tsx`, `KpiCard.tsx` |
| Session management | `api/routes/sessions.py`, `models/db/session.py` | `components/shell/LeftSidebar.tsx`, `HistoryItem.tsx` |
| Auth | `api/routes/auth.py`, `core/security/auth.py`, `models/db/user.py` | `app/auth/page.tsx` |
| Export | `api/routes/export.py`, `services/export/report_exporter.py` | (download link in TopBar) |
| Streaming | `api/routes/chat.py` | `lib/api.ts (streamChat)` |
| Logging | `core/logging/logger.py` | — |
| Settings | `core/config/settings.py` | `.env.example` |
| Docker | `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml` | — |

---

*Document ends.*

---

## 23. Design Review Response (Revision 2)

All findings from the `design-review.json` reviews have been addressed. The table below records the disposition of each finding across both review rounds.

| # | Severity | Finding | Disposition |
|---|----------|---------|-------------|
| 1 | HIGH | `SECRET_KEY` documented but `AUTH_SECRET` used in code | **Addressed (Revision 1 + 2).** Section 16 env var row updated to `AUTH_SECRET` with correct description. `AUTH_SECRET=your-secret-here-change-in-prod` added to `.env.example` under `# JWT Authentication (required in production)` comment. Section 17 auth paragraph updated with correct `os.getenv` call. |
| 2 | HIGH | IQR claimed as third anomaly algorithm but not implemented (Revision 1); then IQR implemented but design not updated (Revision 2) | **Re-opened and Addressed (Revision 2).** IQR was implemented in `anomaly_detector.py` rather than removed. Section 9 heading updated to "Three-Algorithm Anomaly Detection (Modified Z-Score + IQR + IsolationForest)". IQR algorithm description added to Section 9. Section 3 anomaly row updated to include "+ IQR (1.5×IQR fence)". `methods_triggered` tag `"IQR Outlier (1.5×IQR)"` is now documented. |
| 3 | MEDIUM | `heatmap` accepted by schema but never rendered | **Addressed (Revision 2).** `"heatmap"` removed from `ChartConfigRequest` Literal in `chat_schema.py`. Section 10 continues to state `heatmap` is not a supported `chart_type`. |
| 4 | MEDIUM | "One repair attempt" incorrect — code allows two | **Addressed (Revision 1).** Section 5.2 prose and diagram label updated: `sql_node`/`pandas_node` can execute up to `MAX_AGENT_RETRIES` (default 2) times; total LLM call budget for a failing query documented as 1 + 2 = 3. |
| 5 | MEDIUM | 50-row `execution_result` slice undocumented | **Addressed (Revision 1).** Section 5.1 `AgentState` comment updated: `rows` is sliced to `[:50]` for LLM context; `total_rows` reflects the SQL result count before slicing (up to 500). |
| 6 | MEDIUM | Frontend Dockerfile uses `npm run start`, not `node server.js` / standalone | **Addressed (Revision 1).** Section 15 prose and docker-compose yaml comment updated to describe the actual deployment: `.next/` copied into image, runs `npm run start` via standard Next.js server; note that `output: "standalone"` is not set. |
| 7 | MEDIUM | `cache_set_json` default TTL (1800 s) inconsistent with documented TTL (900 s) | **Addressed (Revision 2).** `CACHE_TTL_SECONDS = 900` constant added to `cache.py`. `cache_set_json` default parameter changed to `ttl_seconds: int = CACHE_TTL_SECONDS`. Section 7.3 updated to describe the constant and its use in both the function default and the `chat.py` call site. |
| 8 | NIT | Diagram label "(up to 2 times)" vs narrative "one repair attempt" | **Addressed (Revision 1)** (subsumed by finding #4). Both the diagram annotation and narrative now consistently say "up to `MAX_AGENT_RETRIES=2` times". |
| 9 | NIT | `cache_set_json` stores full `final_state` including stale `table_paths` | **Addressed (Revision 1).** Section 7.3 "Known limitation" note added documenting the stale-path risk and the recommended mitigation. |
| 10 | NIT | Section 4.4 "up to 100 rows" does not match `MAX_QUERY_ROWS=500` | **Addressed (Revision 1).** Section 4.4 updated to "Returns up to `MAX_QUERY_ROWS` rows (default 500)". |
