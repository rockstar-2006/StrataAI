# StrataAI — AI-Powered Data Analyst

StrataAI is a full-stack AI Data Analyst application where users upload one or more CSV files (or connect a read-only PostgreSQL/SQLite database), ask questions in natural language, and receive grounded business insights, interactive visualizations, executable SQL/Pandas code, and statistical anomaly explanations.

Rather than passing raw CSV rows into an LLM prompt, the backend normalizes uploaded files into immutable Parquet, executes read-only DuckDB queries validated by `sqlglot`, and runs deterministic statistical models before synthesizing explanations.

---

## Key Features

### Core Features
- **Multi-CSV Upload & Validation**: Drag-and-drop multi-file upload with encoding (`utf-8-sig`, `chardet`, `latin-1`) and delimiter (`,`, `;`, `\t`, `|`) detection, header sanitization/deduplication, currency/percentage parsing, 50-row preview, and an automated **Data Health Score**.
- **Natural-Language Q&A with Context**: Multi-turn conversation memory persisted per session (`History Chat`) for follow-up questions.
- **Business Insights & Reasoning**: Structured summaries paired with step-by-step reasoning traces in the **Analysis Inspector**.
- **Interactive Charts**: Auto-generated **Bar, Line, Donut/Pie, Scatter, and Histogram** charts rendered both inline inside chat and in the inspector, with 1-click chart-type switching.
- **SQL & Pandas Generation + Live Sandbox**: Generates DuckDB SQL and Pandas equivalents, and provides an editable **DuckDB Live Code Sandbox** (`Run SQL`) to re-execute queries directly against uploaded tables.
- **Anomaly Detection**: Flags univariate and multivariate outliers with statistical scores and highlights offending rows/cells in an Excel-style **Anomaly Sheet** alongside a comparison chart.

### Additional Implemented Features
- **Multi-Table Joins & External DB Connector**: Automatic join-key detection across `orders.csv`, `customers.csv`, and `products.csv`, plus read-only PostgreSQL/SQLite import.
- **Executive Dashboard**: Auto-generates KPI cards, summary insights, and multi-table revenue/trend charts.
- **Baseline Forecasting**: 3-month linear trend projection with 95% confidence intervals.
- **Agentic Workflow & Self-Healing Retries**: LangGraph routes intent (`ANALYTICAL_SQL`, `PANDAS_STATS`, `ANOMALY_DETECTION`, `FORECASTING`, `CONVERSATIONAL`) and feeds DuckDB/Python runtime errors back for automatic query repair (up to 2 retries).
- **Authentication & Credit Metering**: Google OAuth2 (with automatic account creation) and Email/Password JWT authentication, per-user session ownership enforcement, and **250 initial free credits** per account.
- **Streaming, Caching, Export & Logging**: SSE streaming status updates, Redis query caching (with graceful local fallback), Markdown & CSV export, and structured JSON logging (`structlog`).

---

## System Architecture

```mermaid
flowchart LR
    UI["Next.js 15 Frontend"] -->|REST + SSE| API["FastAPI Gateway"]
    API -->|Auth, Sessions & Credits| PG["PostgreSQL 16 / SQLite"]
    API -->|Query Cache| RED["Redis 7"]
    API -->|Normalize & Profile| ING["CSV -> Parquet + Health Scorecard"]
    API -->|Orchestrate| LG["LangGraph State Machine"]
    LG -->|SQL Intent| SQL["sqlglot AST Guard -> DuckDB"]
    LG -->|Stats Intent| PY["Sandboxed Pandas Runner"]
    LG -->|Outlier Intent| ANOM["MAD + IQR + IsolationForest"]
    LG -->|Trend Intent| FC["Linear Regression Forecaster"]
    SQL -->|Error Feedback| LG
```

---

## Statistical & Scoring Formulas

- **Data Health Score** (`quality_profiler.py`):
  - `missing_cells_pct = (total_nulls / max(row_count * col_count, 1)) * 100`
  - `penalty = min(40, int(missing_cells_pct * 1.2)) + (10 if duplicate_rows > 0 else 0) + min(20, high_null_cols * 5)`
  - `health_score = max(10, 100 - penalty)`
- **Anomaly Detection** (`anomaly_detector.py`):
  - **Modified Z-Score (MAD)**: `M_i = 0.6745 * (x_i - median) / MAD` (flagged if `|M_i| >= 3.5`; falls back to standard Z-score when `MAD <= 1e-9`).
  - **IQR Fence**: `IQR = Q3 - Q1`; flagged outside `[Q1 - 1.5 * IQR, Q3 + 1.5 * IQR]`.
  - **IsolationForest**: Multivariate outlier detection (`contamination = min(0.08, max(0.02, 5 / N))` for `N >= 10`), ranked by `max(|M_i|) + 2.0 * (-decision_function)`.
- **Baseline Forecasting** (`forecaster.py`):
  - Monthly OLS `LinearRegression`: `y_hat = max(0, beta_0 + beta_1 * t)` with 95% confidence bounds `y_hat ± 1.96 * residual_std`.

---

## Setup Instructions

### Option 1: Docker Compose (Recommended)
Docker Compose starts **PostgreSQL 16**, **Redis 7**, **FastAPI**, and **Next.js 15** together:

1. Create `.env` from `.env.example` and add your LLM API key (`GROQ_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, or `ANTHROPIC_API_KEY`) and `AUTH_SECRET`:
   ```powershell
   cp .env.example .env
   ```
2. Build and start all services:
   ```powershell
   docker compose up --build
   ```
3. Open the application:
   - **Frontend**: `http://localhost:3000`
   - **Sign In**: `http://localhost:3000/auth`
   - **Backend API Docs (Swagger)**: `http://localhost:8000/docs`
   - **Health Check**: `http://localhost:8000/health`

### Option 2: Local Development (Without Docker)
Outside Docker, the backend automatically uses local SQLite (`local_analyst.db`) and skips Redis gracefully if no local Redis server is running.

**Terminal 1 — Backend:**
```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8000
```

**Terminal 2 — Frontend:**
```powershell
cd frontend
npm install
npm run dev
```

---

## Sample Dataset (`/datasets`)

Upload `datasets/orders.csv`, `datasets/customers.csv`, and `datasets/products.csv` together to test:
- *"Which region generated the highest revenue?"* (multi-table join across `orders` and `customers`)
- *"Show monthly sales trends."* (time-series aggregation + spline chart)
- *"Which products are underperforming?"* (multi-table join across `orders` and `products`)
- *"What are the top five customers?"* (ranking & aggregation)
- *"Generate SQL for this analysis."* (AST-validated DuckDB SQL + live sandbox execution)
- *"Detect anomalies in the dataset."* (flags `ORD-1018` univariate quantity spike, `ORD-1026` multivariate quantity/discount outlier, and `PROD-102` unit cost)

---

## Testing & Verification

**Backend Tests:**
```powershell
cd backend
pytest -v
```

**Frontend Lint & Production Build:**
```powershell
cd frontend
npm run lint
npm run build
```

---

## Live Demo, Screenshots & Demo Video

- **Live App (Vercel)**: https://vision360ai.vercel.app
- **Backend API Docs (Render)**: https://strataai-hk0w.onrender.com/docs
- **Demo Video (10–30s)**: *(Add link to your 10–30 second demo video here)*
- **Screenshots**: *(Add screenshots of the Landing Page, AI Chat with inline charts, Anomaly Sheet & Chart inspector, and Executive Dashboard here)*

---

## Assumptions & Implementation Notes
- **LLM Provider & Data Flow**: Configurable via `LLM_PROVIDER` (`openai`, `gemini`, `anthropic`, or `groq`) in `.env` or per-request in the UI settings modal. Schema metadata (including sample values) and aggregated query results are sent to the configured LLM provider for SQL planning and summary synthesis.
- **SQL & Execution Guardrails**: `sqlglot` strictly enforces read-only `SELECT` / `WITH ... SELECT` queries, clamps `LIMIT` to `MAX_QUERY_ROWS` (500), blocks file-snooping functions (`read_csv`, `read_parquet`, `glob`, `getenv`), and runs DuckDB in-memory with memory (`512MB`) and timeout (`10s`) limits.
- **Forecasting Scope**: The built-in forecaster is a baseline univariate linear trend model over monthly aggregates; it does not model multi-period seasonality.
- **Security**: Always set a strong `AUTH_SECRET`, database credentials, and OAuth secrets in `.env` (never commit `.env` to Git).
