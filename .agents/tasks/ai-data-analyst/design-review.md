# Design Review — AI-Powered Data Analyst (Revision 2 Re-review)
**Document reviewed:** `docs/architecture.md` (revision with Section 23 Revision 2 disposition table)  
**Prior review:** this file (Revision 1 findings 1–4 open, NITs 5)  
**Source verified:** All implementation claims re-checked against actual source files.  
**Verdict:** APPROVED

---

## Prior Finding Status

| # | Rev 1 Severity | Finding Summary | Status |
|---|---|---|---|
| 1 | HIGH | `AUTH_SECRET` missing from `.env.example`; hardcoded dev secret ships by default | **CLOSED** — `.env.example` now contains `AUTH_SECRET=your-secret-here-change-in-prod` ✓ |
| 2 | HIGH | IQR implemented in code but design said "Two-Algorithm" | **CLOSED** — Section 9 heading, Section 3 stack table, and `methods_triggered` documentation all updated to three algorithms ✓ |
| 3 | MEDIUM | `heatmap` still in `ChartConfigRequest` Literal despite no rendering branch | **CLOSED** — `chat_schema.py` Literal is now `["bar","line","pie","scatter","box","histogram"]`; `heatmap` removed ✓ |
| 4 | MEDIUM | `cache_set_json` default TTL 1800 s; design documented 900 s | **CLOSED** — `CACHE_TTL_SECONDS = 900` constant added to `cache.py`; function default updated to `= CACHE_TTL_SECONDS` ✓ |
| 5 | NIT | Section 23 disposition for Finding 2 was factually wrong (said "IQR removed") | **CLOSED** — Section 23 Revision 2 row for Finding 2 now correctly records that IQR was implemented and design updated to match ✓ |

---

## Findings

### HIGH Severity

_None._

### MEDIUM Severity

_None._

### NIT Severity

**1. `events` field in `AgentState` not documented in Section 5.1**

`agent_state.py` defines `events: list[dict[str, Any]]` as a typed key on `AgentState`. Section 5.1's state-shape table omits it. Any reader cross-referencing the design against the code will find an undocumented field.

**Fix:** Add a row to the Section 5.1 table:
```
events: list[dict] | None — reserved for LangGraph internal streaming events; not consumed by node logic
```

---

**2. `anomaly_node` status message in `chat.py` omits IQR**

The `step_msg` dict in `chat.py` for `anomaly_node` reads:
```python
"anomaly_node": "Completed Modified Z-Score & IsolationForest scan",
```
IQR is now a full co-equal third algorithm but is absent from this user-visible progress message. This is inconsistent with Section 9's three-algorithm description.

**Fix:**
```python
"anomaly_node": "Completed Modified Z-Score, IQR fence & IsolationForest scan",
```

---

## Verified Assumptions (Revision 2)

All prior-review open items verified against source:

- **`AUTH_SECRET` in `.env.example`** — present under `# JWT Authentication (required in production)` comment. `auth.py` reads `os.getenv("AUTH_SECRET", "strata-dev-secret-change-in-prod")`. Section 16 and Section 17 match. ✓
- **Three-algorithm anomaly detection** — `anomaly_detector.py` implements Z-Score, IQR (quantile fences), and IsolationForest. Combination logic `is_anomaly = (max_abs_z >= 3.5) | iqr_any | iso_flags` present. `methods_triggered` emits `"IQR Outlier (1.5×IQR)"`. Section 9 and Section 3 stack table now document all three. ✓
- **`heatmap` removed from `ChartConfigRequest`** — `chat_schema.py` Literal confirmed as `["bar","line","pie","scatter","box","histogram"]`. `build_plotly_spec` has no heatmap branch; absence is now correct. ✓
- **`CACHE_TTL_SECONDS = 900` in `cache.py`** — constant present, `cache_set_json` default is `ttl_seconds: int = CACHE_TTL_SECONDS`. `chat.py` also passes `ttl_seconds=900` explicitly. All three reference points agree. ✓
- **`rows[:50]` slice and `total_rows`** — both `plan_and_execute` and `generate_and_run_sql` write `"rows": db_res.rows[:50], "total_rows": db_res.row_count`. Section 5.1 comment matches. ✓
- **`MAX_AGENT_RETRIES=2` guard** — `route_after_planner` checks `retry_count <= max_retries`; `should_retry_sql` / `should_retry_pandas` same condition. Total LLM calls for a fully-failing query: 1 (planner) + up to 2 (repair) = 3. ✓
- **Zero-hallucination guard** — `synthesize_response` checks `not exec_res.get("rows")` before invoking LLM for `ANALYTICAL_SQL` / `PANDAS_STATS` intents; returns canned message on empty result. ✓

## Unverified / Wrong Assumptions (Revision 2)

_None._
