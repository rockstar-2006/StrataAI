/**
 * Canonical TypeScript interfaces matching backend Pydantic models.
 * All data comes from API calls — no hardcoded values.
 */

// ─── Upload & Quality ────────────────────────────────────────────────────────

export interface ColumnProfile {
  name: string;
  dtype: string;
  null_count: number;
  null_pct: number;
  distinct_count: number;
  min_value?: unknown;
  max_value?: unknown;
  mean_value?: number | null;
  sample_values: unknown[];
}

export interface QualityWarning {
  severity: "info" | "warning" | "critical";
  column?: string | null;
  message: string;
}

export interface DataQualityReport {
  row_count: number;
  column_count: number;
  duplicate_rows: number;
  missing_cells_pct: number;
  health_score: number;
  warnings: QualityWarning[];
  columns: ColumnProfile[];
}

export interface UploadResponse {
  id: string;
  session_id: string;
  table_name: string;
  original_filename: string;
  row_count: number;
  column_count: number;
  quality_report: DataQualityReport;
  schema_card: Record<string, unknown>;
  created_at: string;
}

// ─── Chat ─────────────────────────────────────────────────────────────────────

export interface ChartSpec {
  data: Record<string, unknown>[];
  layout: Record<string, unknown>;
  chart_type: string;
}

export interface CodeSnippet {
  language: "python" | "sql";
  code: string;
  result?: string;
}

export interface AnomalyRecord {
  row_index?: number | string;
  primary_driver: string;
  observed_value: unknown;
  column_median: unknown;
  modified_z_score: number;
  methods_triggered: string[];
  record?: Record<string, unknown>;
}

export interface AnomalyResult {
  table_name: string;
  anomalies_found: number;
  flagged_records: AnomalyRecord[];
}

export interface ChatRequest {
  session_id: string;
  prompt: string;
  active_dataset_id?: string | null;
}

export interface ChatResponse {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  intent?: string | null;
  reasoning_steps: string[];
  generated_sql?: string | null;
  generated_pandas?: string | null;
  chart_spec?: ChartSpec | null;
  anomaly_report?: { tables?: AnomalyResult[] } | null;
  trace_meta?: Record<string, unknown>;
  created_at: string;
}

export interface StreamChunk {
  type: "status" | "result" | "error" | "done";
  step?: string;
  message?: string;
  data?: ChatResponse;
}

// ─── Insights ─────────────────────────────────────────────────────────────────

export interface InsightResponse {
  session_id: string;
  kpis: Array<{ label: string; value: string; subtext?: string | null }>;
  charts: ChartSpec[];
  summary_insights: string[];
}

// ─── Schema ───────────────────────────────────────────────────────────────────

export interface TableColumn {
  name: string;
  dtype: string;
  null_count: number;
  null_pct: number;
  distinct_count: number;
  sample_values: unknown[];
}

export interface TableSchema {
  table_name: string;
  row_count: number;
  column_count: number;
  columns: TableColumn[];
}

// ─── Session ──────────────────────────────────────────────────────────────────

export interface Session {
  id: string;
  title: string;
  created_at: string;
  dataset_count: number;
  message_count: number;
}
