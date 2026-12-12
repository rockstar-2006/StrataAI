import {
  ChatMessage,
  DashboardResponse,
  DatasetUploadResponse,
  SessionSummary,
  UserProfile,
} from "@/types/analyst";

const API_BASE =
  typeof window === "undefined"
    ? process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
    : process.env.NEXT_PUBLIC_VERCEL_ENV
      ? ""
      : process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const TOKEN_KEY = "strata_access_token";
const LLM_CONFIG_KEY = "strata_llm_config";

export interface LlmConfig {
  provider: "groq" | "openai" | "gemini" | "anthropic";
  model: string;
  apiKey: string;
}

export function getStoredLlmConfig(): LlmConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LLM_CONFIG_KEY);
    return raw ? (JSON.parse(raw) as LlmConfig) : null;
  } catch {
    return null;
  }
}

export function setStoredLlmConfig(cfg: LlmConfig | null): void {
  if (typeof window === "undefined") return;
  if (cfg) localStorage.setItem(LLM_CONFIG_KEY, JSON.stringify(cfg));
  else localStorage.removeItem(LLM_CONFIG_KEY);
}

export async function testLlmConnection(
  cfg: LlmConfig
): Promise<{ ok: boolean; latency_ms?: number; reply?: string; error?: string }> {
  const res = await fetch(`${API_BASE}/api/llm/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: cfg.provider,
      model: cfg.model,
      api_key: cfg.apiKey,
    }),
  });
  return res.json();
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getStoredToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

export async function registerUser(
  email: string,
  full_name: string,
  password: string
): Promise<{ access_token: string; user: UserProfile }> {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, full_name, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Registration failed." }));
    throw new Error(err.detail || "Registration failed.");
  }
  return res.json();
}

export async function loginUser(
  email: string,
  password: string
): Promise<{ access_token: string; user: UserProfile }> {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Invalid credentials." }));
    throw new Error(err.detail || "Invalid credentials.");
  }
  return res.json();
}

export async function fetchCurrentUser(): Promise<UserProfile | null> {
  const token = getStoredToken();
  if (!token) return null;
  const res = await fetch(`${API_BASE}/api/auth/me`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    setStoredToken(null);
    return null;
  }
  return res.json();
}

export async function listSessions(): Promise<SessionSummary[]> {
  const res = await fetch(`${API_BASE}/api/sessions`, { headers: authHeaders() });
  if (!res.ok) return [];
  return res.json();
}

export async function createSession(title = "New Data Analysis"): Promise<{ id: string; title: string }> {
  const res = await fetch(`${API_BASE}/api/sessions`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error("Failed to create analysis session.");
  return res.json();
}

export async function renameSession(sessionId: string, title: string): Promise<void> {
  await fetch(`${API_BASE}/api/sessions/${sessionId}`, {
    method: "PATCH",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ title }),
  });
}

export async function deleteSession(sessionId: string): Promise<void> {
  await fetch(`${API_BASE}/api/sessions/${sessionId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
}

export async function uploadDatasets(sessionId: string, files: File[]): Promise<DatasetUploadResponse> {
  const form = new FormData();
  files.forEach((file) => form.append("files", file));
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  // Vercel Serverless Functions cap request bodies at 4.5 MB; route larger uploads directly to the backend.
  const directBackend = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
  const uploadBase = totalBytes > 4 * 1024 * 1024 && directBackend ? directBackend : API_BASE;

  const res = await fetch(`${uploadBase}/api/sessions/${sessionId}/datasets`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  if (!res.ok) {
    if (res.status === 413) {
      throw new Error("File exceeds the 50 MB upload limit.");
    }
    const err = await res.json().catch(() => ({ detail: "Upload failed." }));
    throw new Error(err.detail || "Upload failed.");
  }
  return res.json();
}

export async function connectExternalDatabase(
  sessionId: string,
  connectionUrl: string,
  tables?: string[]
): Promise<DatasetUploadResponse> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/datasets/connect-db`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ connection_url: connectionUrl, tables: tables || null }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Database connection failed." }));
    throw new Error(err.detail || "Database connection failed.");
  }
  return res.json();
}

export async function listDatasets(sessionId: string): Promise<DatasetUploadResponse> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/datasets`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error("Failed to load datasets.");
  return res.json();
}

export async function getDatasetPreview(
  sessionId: string,
  datasetId: string
): Promise<{ table_name: string; columns: string[]; rows: Record<string, unknown>[] }> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/datasets/${datasetId}/preview`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error("Failed to load dataset preview.");
  return res.json();
}

export async function sendMessageFeedback(
  sessionId: string,
  messageId: string,
  rating: "up" | "down"
): Promise<void> {
  await fetch(`${API_BASE}/api/sessions/${sessionId}/messages/${messageId}/feedback`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ rating }),
  });
}

export async function getMessages(sessionId: string): Promise<ChatMessage[]> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/messages`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error("Failed to fetch conversation history.");
  return res.json();
}

export async function getDashboard(sessionId: string): Promise<DashboardResponse> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/dashboard`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error("Failed to generate dashboard.");
  return res.json();
}

export function getExportMarkdownUrl(sessionId: string): string {
  return `${API_BASE}/api/sessions/${sessionId}/export/markdown`;
}

export async function getGoogleAuthStatus(): Promise<{ configured: boolean }> {
  const res = await fetch(`${API_BASE}/api/auth/google/status`);
  if (!res.ok) return { configured: false };
  return res.json();
}

export function getGoogleLoginUrl(): string {
  return `${API_BASE}/api/auth/google/login`;
}

export async function executeSessionSql(
  sessionId: string,
  sql: string
): Promise<{
  sql: string;
  columns: string[];
  rows: Record<string, unknown>[];
  row_count: number;
  latency_ms: number;
}> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/execute-sql`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ sql }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "SQL execution failed.");
  }
  return res.json();
}

export interface StreamCallbacks {
  onStatus: (step: string, message: string) => void;
  onResult: (message: ChatMessage) => void;
  onError: (error: string) => void;
  onDone: () => void;
}

export async function streamChat(
  sessionId: string,
  prompt: string,
  callbacks: StreamCallbacks,
  activeDatasetId?: string | null
): Promise<void> {
  const llmCfg = getStoredLlmConfig();
  const extraHeaders: Record<string, string> = { "Content-Type": "application/json" };
  if (llmCfg?.provider) extraHeaders["X-LLM-Provider"] = llmCfg.provider;
  if (llmCfg?.model) extraHeaders["X-LLM-Model"] = llmCfg.model;
  if (llmCfg?.apiKey) extraHeaders["X-LLM-API-Key"] = llmCfg.apiKey;

  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/chat/stream`, {
    method: "POST",
    headers: authHeaders(extraHeaders),
    body: JSON.stringify({ prompt, active_dataset_id: activeDatasetId || null }),
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ detail: "Streaming request failed." }));
    callbacks.onError(err.detail || "Streaming request failed.");
    callbacks.onDone();
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      const lines = chunk.split("\n");
      let eventType = "message";
      let dataStr = "";

      for (const line of lines) {
        if (line.startsWith("event:")) eventType = line.slice(6).trim();
        if (line.startsWith("data:")) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;

      const parsed = JSON.parse(dataStr);
      if (eventType === "status") callbacks.onStatus(parsed.step, parsed.message);
      else if (eventType === "result") callbacks.onResult(parsed);
      else if (eventType === "error") {
        callbacks.onError(parsed.message);
        callbacks.onDone();
      } else if (eventType === "done") callbacks.onDone();
    }
  }
  callbacks.onDone();
}
