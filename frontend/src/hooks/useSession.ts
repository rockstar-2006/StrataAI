"use client";

import { useCallback, useEffect, useState } from "react";
import { UploadResponse, TableSchema } from "@/types/index";

const SESSION_KEY = "analyst_session_id";
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function generateUUID(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return generateUUID();
  const stored = localStorage.getItem(SESSION_KEY);
  if (stored) return stored;
  const fresh = generateUUID();
  localStorage.setItem(SESSION_KEY, fresh);
  return fresh;
}

export interface UploadedTable {
  table_name: string;
  original_filename: string;
  row_count: number;
  column_count: number;
  dataset_id: string;
}

export interface UseSessionReturn {
  sessionId: string;
  uploadedTables: UploadedTable[];
  isLoading: boolean;
  error: string | null;
  uploadFiles: (files: File[]) => Promise<UploadResponse[]>;
  clearSession: () => void;
}

export function useSession(): UseSessionReturn {
  const [sessionId, setSessionId] = useState<string>(() => getOrCreateSessionId());
  const [uploadedTables, setUploadedTables] = useState<UploadedTable[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // On mount, try to reconcile with backend session
  useEffect(() => {
    if (!sessionId) return;
    // Attempt to load existing datasets from backend for this session
    fetch(`${API_BASE}/api/sessions/${sessionId}/datasets`, {
      headers: { "Content-Type": "application/json" },
    })
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as { datasets?: UploadResponse[] };
        const datasets = json.datasets || [];
        setUploadedTables(
          datasets.map((d) => ({
            table_name: d.table_name,
            original_filename: d.original_filename,
            row_count: d.row_count,
            column_count: d.column_count,
            dataset_id: d.id,
          }))
        );
      })
      .catch(() => {
        // Backend might not be available yet; non-fatal
      });
  }, [sessionId]);

  const uploadFiles = useCallback(
    async (files: File[]): Promise<UploadResponse[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const form = new FormData();
        files.forEach((f) => form.append("files", f));

        const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/datasets`, {
          method: "POST",
          body: form,
        });

        if (!res.ok) {
          const err = (await res.json().catch(() => ({ detail: "Upload failed." }))) as {
            detail?: string;
          };
          throw new Error(err.detail || "Upload failed.");
        }

        const json = (await res.json()) as { datasets: UploadResponse[] };
        const uploaded = json.datasets;

        setUploadedTables((prev) => {
          const existing = new Set(prev.map((t) => t.table_name));
          const next = uploaded
            .filter((d) => !existing.has(d.table_name))
            .map((d) => ({
              table_name: d.table_name,
              original_filename: d.original_filename,
              row_count: d.row_count,
              column_count: d.column_count,
              dataset_id: d.id,
            }));
          return [...prev, ...next];
        });

        return uploaded;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Upload failed.";
        setError(msg);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [sessionId]
  );

  const clearSession = useCallback(() => {
    const fresh = generateUUID();
    localStorage.setItem(SESSION_KEY, fresh);
    setSessionId(fresh);
    setUploadedTables([]);
    setError(null);
  }, []);

  return { sessionId, uploadedTables, isLoading, error, uploadFiles, clearSession };
}

export async function fetchTableSchemas(sessionId: string): Promise<TableSchema[]> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/datasets`);
  if (!res.ok) throw new Error("Failed to load table schemas.");
  const json = (await res.json()) as { datasets?: UploadResponse[] };
  const datasets = json.datasets || [];
  return datasets.map((d) => ({
    table_name: d.table_name,
    row_count: d.row_count,
    column_count: d.column_count,
    columns: (d.quality_report?.columns || []).map((c) => ({
      name: c.name,
      dtype: c.dtype,
      null_count: c.null_count,
      null_pct: c.null_pct,
      distinct_count: c.distinct_count,
      sample_values: c.sample_values,
    })),
  }));
}
