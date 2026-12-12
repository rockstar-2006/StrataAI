export interface QualityWarning {
  severity: "info" | "warning" | "critical";
  column?: string | null;
  message: string;
}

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

export interface DataQualityReport {
  row_count: number;
  column_count: number;
  duplicate_rows: number;
  missing_cells_pct: number;
  health_score: number;
  warnings: QualityWarning[];
  columns: ColumnProfile[];
}

export interface JoinSuggestion {
  left_table: string;
  left_column: string;
  right_table: string;
  right_column: string;
  confidence: number;
}

export interface DatasetOut {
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

export interface DatasetUploadResponse {
  datasets: DatasetOut[];
  suggested_joins: JoinSuggestion[];
}

export interface ChartSpec {
  data: Record<string, unknown>[];
  layout: Record<string, unknown>;
  chart_type: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  intent?: string | null;
  reasoning_steps: string[];
  generated_sql?: string | null;
  generated_pandas?: string | null;
  chart_spec?: ChartSpec | null;
  anomaly_report?: Record<string, unknown> | null;
  trace_meta?: Record<string, unknown>;
  created_at: string;
}

export interface KpiMetric {
  label: string;
  value: string;
  subtext?: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  credits?: number;
  auth_provider?: string;
  avatar_url?: string | null;
  created_at?: string | null;
}

export interface SessionSummary {
  id: string;
  title: string;
  created_at: string;
  dataset_count: number;
  message_count: number;
}

export interface DashboardResponse {
  session_id: string;
  kpis: KpiMetric[];
  charts: ChartSpec[];
  summary_insights: string[];
}
