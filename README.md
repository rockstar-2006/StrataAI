# StrataAI — AI-Powered Data Analyst

StrataAI is a full-stack AI Data Analyst where you upload one or more CSV files (or import tables from a read-only PostgreSQL/SQLite database), ask questions in plain English, and get grounded business insights, interactive charts, executable DuckDB SQL & Pandas code, anomaly detection, and baseline forecasting.

Instead of stuffing raw CSV rows into an LLM prompt, the backend normalizes each upload into immutable Parquet, validates generated SQL with `sqlglot` AST rules before running it in DuckDB, and runs deterministic statistical models before summarizing the results.

- **Live App (Vercel):** https://vision360ai.vercel.app
- **API Docs (Render):** https://strataai-hk0w.onrender.com/docs

---

## Key Features

### Core Capabilities
- **Multi-CSV Upload & Data Health Profiling:** Drag-and-drop multiple CSVs with automatic encoding (`utf-8-sig`, `chardet`, `latin-1`) and delimiter (`,`, `;`, `\t`, `|`) detection, header deduplication, currency/percentage parsing (`$1,250.50`, `10%`), a 50-row preview, and an automated **Data Health Score**.
- **Natural-Language Q&A with Session Memory:** Multi-turn conversation history saved per workspace session (`History Chat`) so follow-up questions keep context, plus inline **Edit & Re-run** on any user prompt.
- **Executive & Prescriptive Insights:** Responses include an Executive Summary, Key Insights, and **Recommended Actions** grounded in the actual query numbers, alongside step-by-step reasoning traces in the **Analysis Inspector**.
- **Interactive Charts:** Auto-generates **Bar, Line, Donut/Pie, Scatter, and Histogram** charts inline in chat and in the inspector, with 1-click chart-type switching.
- **SQL & Pandas Generation + Live Sandbox:** Generates DuckDB SQL and Pandas equivalents and includes an editable **DuckDB Live Code Sandbox** (`Run SQL`) to tweak and re-run queries directly against your uploaded tables.
- **Statistical Anomaly Detection:** Flags univariate and multivariate outliers across all numeric columns on a record (`flagged_columns`), tags which detection method(s) triggered each row (`Modified Z-Score`, `IQR 1.5x`, `IsolationForest`), classifies findings as unusual observations requiring investigation, and highlights offending rows/cells in an Excel-style **Anomaly Sheet** alongside a comparison chart.

### Production & Platform Features
- **Deterministic Metric Grounding:** Pre-computes exact column sums, averages, shares (%), period-over-period % changes, and peak-vs-average ratios in Python before LLM synthesis so narrative numbers always match query results.
- **Large CSV Upload Support:** Files ≤ 4 MB use the same-origin `/api` proxy, while larger CSVs (> 4 MB, up to 50 MB) upload directly to the FastAPI backend.
- **Multi-Table Joins & External DB Import:** Automatically detects join keys across related tables (for example `orders.csv`, `customers.csv`, `products.csv`) and supports importing tables from read-only PostgreSQL/SQLite connections.
- **Executive Dashboard:** Auto-generates KPI cards, summary insights, and multi-table revenue/trend charts.
- **Baseline Forecasting:** 3-month linear trend projection with 95% confidence bounds.
- **Self-Healing LangGraph Agent:** Routes each question by intent (`ANALYTICAL_SQL`, `PANDAS_STATS`, `ANOMALY_DETECTION`, `FORECASTING`, `CONVERSATIONAL`) and automatically feeds DuckDB/Python errors back for query repair (up to 2 retries).
- **Google OAuth2 + Credit Metering:** Sign in with Google (automatically creates an account on first login) or email/password, enforced via JWT authentication with per-user session ownership and **250 initial free credits**.
- **Same-Origin Proxy, Caching & Export:** Next.js `/api/[...path]` proxy avoids cross-origin cookie/browser issues, Upstash Redis caches repeated analytical queries (with graceful fallback when offline), and sessions export to Markdown or CSV.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 15 (App Router), React, TypeScript, Tailwind CSS, Plotly.js |
| **Backend API** | FastAPI, Uvicorn, Pydantic v2, `structlog` |
| **AI & Orchestration** | LangGraph, LangChain (Groq `openai/gpt-oss-120b` default, OpenAI, Gemini, Anthropic) |
| **Query & Analytics** | DuckDB, `sqlglot` AST Guard, Pandas, NumPy, PyArrow/Parquet, `scikit-learn` |
| **Database & Cache** | PostgreSQL (Supabase Session Pooler) / SQLite (`aiosqlite`), Redis TLS (Upstash) |
| **Auth & Security** | Google OAuth2, JWT (`HS256`), PBKDF2/bcrypt password hashing, sandboxed Python runner |
| **Deployment** | Vercel (Frontend), Render + Docker (Backend), GitHub Actions keep-alive |

---

## System Architecture

```mermaid
flowchart LR
    UI["Next.js 15 Frontend (Vercel)"] -->|Same-Origin /api Proxy| PX["Next.js API Route Proxy"]
    PX -->|REST + SSE| API["FastAPI Backend (Render)"]
    API -->|Auth, Sessions & Credits| PG["PostgreSQL (Supabase) / SQLite"]
    API -->|Query Cache| RED["Redis TLS (Upstash)"]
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
  - **Modified Z-Score (MAD):** `M_i = 0.6745 * (x_i - median) / MAD` (flagged if `|M_i| >= 3.5`; falls back to standard Z-score when `MAD <= 1e-9`).
  - **IQR Fence:** `IQR = Q3 - Q1`; flagged outside `[Q1 - 1.5 * IQR, Q3 + 1.5 * IQR]`.
  - **IsolationForest:** Multivariate outlier detection (`contamination = min(0.08, max(0.02, 5 / N))` for `N >= 10`), ranked by `max(|M_i|) + 2.0 * (-decision_function)`.
- **Baseline Forecasting** (`forecaster.py`):
  - Monthly OLS `LinearRegression`: `y_hat = max(0, beta_0 + beta_1 * t)` with 95% confidence bounds `y_hat ± 1.96 * residual_std`.

---

## Quick-Start Tutorial (How to Use StrataAI)

1. **Sign In:** Open [https://vision360ai.vercel.app](https://vision360ai.vercel.app) and click **Continue with Google** (or create an email/password account on `/auth`). New accounts automatically start with **250 credits**.
2. **Upload Sample Data:** In `/workspace`, drag and drop the three sample CSVs from the `datasets/` folder (`orders.csv`, `customers.csv`, and `products.csv`) together. StrataAI profiles each file, computes its Data Health Score, and detects join keys (`customer_id`, `product_id`).
3. **Ask a Business Question:** Try clicking a starter prompt or typing:
   - *"Which region generated the highest revenue?"* — joins `orders` and `customers`, renders a bar chart, and returns Executive Summary, Key Insights, and Recommended Actions.
   - *"Show monthly sales trends and forecast next 3 months."* — runs time-series aggregation and linear trend projection.
   - *"Detect anomalies in the dataset."* — highlights unusual orders and product costs in the **Anomaly Sheet**.
4. **Inspect & Tweak SQL:** Open the **Analysis Inspector** on the right to view the reasoning steps, switch chart types, or edit the generated DuckDB query in the live sandbox and click **Run SQL**.
5. **Edit or Export:** Hover over any of your sent prompts to edit and re-run it, or export results to Markdown / CSV.
6. **Optional Custom LLM Key:** Click the key icon in the top navbar to switch providers (`Groq`, `OpenAI`, `Gemini`, `Anthropic`) or supply your own API key.

---

## Running Locally

### Option 1: Docker Compose (Recommended for Local Full Stack)
Docker Compose starts **PostgreSQL 16**, **Redis 7**, **FastAPI**, and **Next.js 15** together:

1. Copy `.env.example` to `.env` and fill in your `AUTH_SECRET`, LLM key (`GROQ_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, or `ANTHROPIC_API_KEY`), and optional Google OAuth keys:
   ```powershell
   cp .env.example .env
   ```
2. Build and start all containers:
   ```powershell
   docker compose up --build
   ```
3. Open the local app:
   - **Frontend:** `http://localhost:3000`
   - **Sign In:** `http://localhost:3000/auth`
   - **Backend API Docs:** `http://localhost:8000/docs`
   - **Health Check:** `http://localhost:8000/health`

### Option 2: Local Development (Without Docker)
Without Docker, the backend automatically uses local SQLite (`backend/local_analyst.db`) and skips Redis caching gracefully if no local Redis server is running.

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

## Cloud Production Architecture (Vercel + Render + Supabase + Upstash)

If you want to host your own fork in production:

1. **Database (Supabase PostgreSQL):** Create a Supabase project and copy the **Session Pooler** connection string (`postgresql://postgres.<project-ref>:<url-encoded-password>@aws-0-<region>.pooler.supabase.com:5432/postgres`). The backend auto-creates all tables (`users`, `sessions`, `datasets`, `messages`) on startup via `init_db()`.
2. **Cache (Upstash Redis):** Create an Upstash Redis database and copy its TLS URL (`rediss://default:<token>@<endpoint>.upstash.io:6379`).
3. **Backend (Render Web Service):** Deploy the `backend/` directory using `backend/Dockerfile` and set:
   - `DATABASE_URL`, `REDIS_URL`, `AUTH_SECRET`
   - `LLM_PROVIDER` (default `groq`), `LLM_MODEL` (default `openai/gpt-oss-120b`), `GROQ_API_KEY`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=https://<your-frontend-domain>/api/auth/google/callback`
   - `FRONTEND_URL=https://<your-frontend-domain>`, `BACKEND_CORS_ORIGINS=["https://<your-frontend-domain>"]`
   - `INITIAL_USER_CREDITS=250`
   - Keep-alive workflow in `.github/workflows/keep-alive.yml` pings `/health` every 10 minutes.
4. **Frontend (Vercel):** Deploy the `frontend/` directory and set `NEXT_PUBLIC_API_URL=https://<your-render-backend>.onrender.com`.

---

## Sample Datasets (`datasets/`)

### Multi-Table Relational Dataset (`orders.csv`, `customers.csv`, `products.csv`)
Upload all three files together to test:
- *"Which region generated the highest revenue?"* (multi-table join across `orders` and `customers`)
- *"Show monthly sales trends."* (time-series aggregation + spline chart)
- *"Which products are underperforming?"* (multi-table join across `orders` and `products`)
- *"What are the top five customers?"* (ranking & aggregation)
- *"Generate SQL for this analysis."* (AST-validated DuckDB SQL + live sandbox execution)
- *"Detect anomalies in the dataset."* (flags `ORD-1018`, `ORD-1026`, `ORD-1015`, and `PROD-102` across `quantity`, `discount_pct`, and `unit_cost` with exact detection methods)

### Standalone 18-Month Forecast Dataset (`retail_sales_forecast.csv`)
Upload `datasets/retail_sales_forecast.csv` on its own to test single-file forecasting (`2025-07` to `2026-12`), regional breakdowns, and anomaly detection (`RS-2023`).

---

## Testing & Verification

**Backend Tests & Lint:**
```powershell
cd backend
ruff check app tests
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

- **Live App (Vercel):** https://vision360ai.vercel.app
- **Backend API Docs (Render):** https://strataai-hk0w.onrender.com/docs
- **Demo Video (10–30s):** *(Add link to your 10–30 second demo video here)*
- **Screenshots:** *(Add screenshots of the Landing Page, AI Chat with inline charts, Anomaly Sheet & Chart inspector, and Executive Dashboard here)*

---

## Assumptions & Implementation Notes
- **LLM Provider & Data Flow:** Configurable via `LLM_PROVIDER` (`groq`, `openai`, `gemini`, `anthropic`) in `.env` or per-request in the UI settings modal. Schema metadata (including sample values) and aggregated query results are sent to the configured LLM provider for SQL planning and summary synthesis.
- **SQL & Execution Guardrails:** `sqlglot` strictly enforces read-only `SELECT` / `WITH ... SELECT` queries, clamps `LIMIT` to `MAX_QUERY_ROWS` (500), blocks file-snooping functions (`read_csv`, `read_parquet`, `glob`, `getenv`), and runs DuckDB in-memory with memory (`512MB`) and timeout (`10s`) limits.
- **Forecasting Scope:** The built-in forecaster is a baseline univariate linear trend model over monthly aggregates; it does not model multi-period seasonality.
- **Security:** Always set strong `AUTH_SECRET`, database credentials, and OAuth secrets in environment variables (never commit `.env` to Git).
