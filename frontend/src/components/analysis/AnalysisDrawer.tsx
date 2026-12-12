"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  Check,
  Code2,
  Copy,
  Download,
  Lightbulb,
  Loader2,
  Play,
  Table2,
  X,
} from "lucide-react";
import { AnalysisTab, useAnalystStore } from "@/store/useAnalystStore";
import { ChartRenderer } from "@/components/workspace/ChartRenderer";
import { AnomalySheetView } from "@/components/analysis/AnomalySheetView";
import { executeSessionSql } from "@/lib/api";
import { ChartSpec } from "@/types/analyst";

const CHART_TYPES = ["bar", "line", "pie", "scatter", "histogram"] as const;

export function AnalysisDrawer() {
  const { drawerOpen, setDrawerOpen, drawerTab, setDrawerTab, selectedMessage, sessionId } =
    useAnalystStore();
  const [overrideType, setOverrideType] = useState<string | null>(null);
  const [copied, setCopied] = useState<"sql" | "pandas" | null>(null);
  const [editableSql, setEditableSql] = useState("");
  const [runningSql, setRunningSql] = useState(false);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [liveExecResult, setLiveExecResult] = useState<{
    columns: string[];
    rows: Record<string, unknown>[];
    row_count: number;
    latency_ms: number;
  } | null>(null);

  useEffect(() => {
    setEditableSql(selectedMessage?.generated_sql || "");
    setLiveExecResult(null);
    setSqlError(null);
  }, [selectedMessage?.id, selectedMessage?.generated_sql]);

  const handleRunSql = async () => {
    if (!sessionId || !editableSql.trim()) return;
    setRunningSql(true);
    setSqlError(null);
    try {
      const res = await executeSessionSql(sessionId, editableSql);
      setLiveExecResult(res);
    } catch (err) {
      setSqlError(err instanceof Error ? err.message : "SQL execution failed.");
    } finally {
      setRunningSql(false);
    }
  };

  const previewTable = (
    selectedMessage?.trace_meta as {
      preview_table?: { columns: string[]; rows: Record<string, unknown>[] };
    }
  )?.preview_table;

  const activeSpec: ChartSpec | null = useMemo(() => {
    const base = selectedMessage?.chart_spec;
    if (!base) return null;
    if (!overrideType || overrideType === base.chart_type || !previewTable?.rows?.length) {
      return base;
    }
    const cols = previewTable.columns;
    const rows = previewTable.rows;
    const xKey = cols[0];
    const yKey = cols[1] || cols[0];
    const xVals = rows.map((r) => r[xKey]);
    const yVals = rows.map((r) => Number(r[yKey] ?? 0));

    let trace: Record<string, unknown>;
    if (overrideType === "pie") {
      trace = { type: "pie", labels: xVals.map(String), values: yVals, hole: 0.4 };
    } else if (overrideType === "line") {
      trace = {
        type: "scatter",
        mode: "lines+markers",
        x: xVals,
        y: yVals,
        line: { color: "#0b4757", width: 3 },
      };
    } else if (overrideType === "scatter") {
      trace = {
        type: "scatter",
        mode: "markers",
        x: xVals,
        y: yVals,
        marker: { color: "#0284c7", size: 9 },
      };
    } else if (overrideType === "histogram") {
      trace = { type: "histogram", x: yVals, marker: { color: "#0b4757" } };
    } else {
      trace = { type: "bar", x: xVals, y: yVals, marker: { color: "#0b4757" } };
    }

    return {
      ...base,
      chart_type: overrideType,
      data: [trace],
    };
  }, [selectedMessage, overrideType, previewTable]);

  const handleCopy = (kind: "sql" | "pandas", text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1500);
  };

  const downloadCsv = () => {
    if (!previewTable) return;
    const header = previewTable.columns.join(",");
    const body = previewTable.rows
      .map((r) =>
        previewTable.columns
          .map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");
    const blob = new Blob([`${header}\n${body}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "analysis_result.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: { id: AnalysisTab; label: string; icon: typeof BarChart3 }[] = [
    { id: "code", label: "Code & Execution", icon: Code2 },
    { id: "chart", label: "Chart", icon: BarChart3 },
    { id: "table", label: "Data Table", icon: Table2 },
    { id: "reasoning", label: "Reasoning", icon: Lightbulb },
    { id: "anomalies", label: "Anomalies", icon: Activity },
  ];

  const anomalyTables =
    (
      selectedMessage?.anomaly_report as {
        tables?: {
          table_name: string;
          anomalies_found: number;
          flagged_records: {
            primary_driver: string;
            observed_value: unknown;
            column_median: unknown;
            modified_z_score: number;
            methods_triggered: string[];
          }[];
        }[];
      }
    )?.tables || [];

  return (
    <AnimatePresence>
      {drawerOpen && selectedMessage && (
        <motion.aside
          initial={{ x: 460, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 460, opacity: 0 }}
          transition={{ type: "spring", stiffness: 280, damping: 28 }}
          aria-label="Analysis Side Drawer"
          className="fixed top-16 right-4 bottom-4 w-[540px] max-w-[94vw] rounded-[26px] border border-white/65 bg-white/25 backdrop-blur-xl shadow-[0_24px_70px_rgba(6,48,59,0.22),inset_0_1px_0_rgba(255,255,255,0.75)] z-50 flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/40">
            <h3 className="text-sm font-bold text-[#04242e]">Analysis Inspector</h3>
            <button
              type="button"
              aria-label="Close Analysis Drawer"
              onClick={() => setDrawerOpen(false)}
              className="h-7 w-7 rounded-full border border-white/60 bg-white/45 flex items-center justify-center text-[#04242e] hover:bg-white/75 transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 px-4 py-2 border-b border-white/35 overflow-x-auto">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = drawerTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDrawerTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap transition ${
                    active
                      ? "accent-gradient text-white shadow-sm"
                      : "text-[#04242e]/85 hover:text-[#04242e] hover:bg-white/30"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {drawerTab === "chart" && (
              <div className="space-y-4">
                {activeSpec ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#3b6f7e]">Switch Chart Type:</span>
                      <div className="flex flex-wrap gap-1">
                        {CHART_TYPES.map((ct) => (
                          <button
                            key={ct}
                            type="button"
                            onClick={() => setOverrideType(ct)}
                            className={`rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize border transition ${
                              (overrideType || activeSpec.chart_type) === ct
                                ? "accent-gradient text-white border-transparent"
                                : "border-slate-200 bg-white text-[#3b6f7e] hover:text-[#06303b]"
                            }`}
                          >
                            {ct}
                          </button>
                        ))}
                      </div>
                    </div>
                    <ChartRenderer spec={activeSpec} height={360} />
                  </>
                ) : (
                  <p className="text-xs text-[#3b6f7e]">No chart generated for this message.</p>
                )}
              </div>
            )}

            {drawerTab === "table" && (
              <div className="space-y-3">
                {previewTable?.rows?.length ? (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#3b6f7e]">
                        {previewTable.rows.length} rows returned
                      </span>
                      <button
                        type="button"
                        onClick={downloadCsv}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-[#0b4757] hover:border-cyan-400"
                      >
                        <Download className="h-3 w-3" /> Export CSV
                      </button>
                    </div>
                    <div className="rounded-2xl border border-white/60 bg-white/35 backdrop-blur-sm overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-white/45 border-b border-white/50 text-[#04242e]">
                          <tr>
                            {previewTable.columns.map((c) => (
                              <th key={c} className="px-3 py-2 font-semibold capitalize">
                                {c.replace(/_/g, " ")}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {previewTable.rows.map((r, i) => (
                            <tr key={i} className="hover:bg-sky-50/50">
                              {previewTable.columns.map((c) => (
                                <td key={c} className="px-3 py-2 font-mono text-[11px] text-[#06303b]">
                                  {String(r[c] ?? "—")}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-[#3b6f7e]">No tabular data attached to this message.</p>
                )}
              </div>
            )}

            {drawerTab === "code" && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-white/60 bg-white/35 backdrop-blur-sm px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-[#04242e]">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    DuckDB Live Code Sandbox
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#04242e]/80 font-mono">
                    {liveExecResult ? (
                      <span>
                        {liveExecResult.row_count} rows • {liveExecResult.latency_ms}ms
                      </span>
                    ) : previewTable?.rows ? (
                      <span>{previewTable.rows.length} rows</span>
                    ) : null}
                  </div>
                </div>

                {(selectedMessage.generated_sql || editableSql) && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-[#04242e]">
                        DuckDB SQL (Editable & Executable)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleRunSql}
                          disabled={runningSql}
                          className="inline-flex items-center gap-1 rounded-full accent-gradient px-3 py-1 text-[10px] font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-60 transition"
                        >
                          {runningSql ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Play className="h-3 w-3" />
                          )}
                          {runningSql ? "Running..." : "Run SQL"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy("sql", editableSql)}
                          className="inline-flex items-center gap-1 rounded-full border border-white/60 bg-white/45 px-2.5 py-1 text-[10px] font-semibold text-[#04242e]"
                        >
                          {copied === "sql" ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copied === "sql" ? "Copied" : "Copy"}
                        </button>
                      </div>
                    </div>
                    <textarea
                      value={editableSql}
                      onChange={(e) => setEditableSql(e.target.value)}
                      rows={6}
                      spellCheck={false}
                      aria-label="Editable DuckDB SQL"
                      className="w-full rounded-xl bg-[#04242e]/95 border border-white/25 p-3.5 text-[11px] font-mono text-cyan-100 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    />
                  </div>
                )}

                {sqlError && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50/85 px-3.5 py-2 text-xs text-rose-800">
                    {sqlError}
                  </div>
                )}

                {(liveExecResult || previewTable?.rows?.length) && (
                  <div>
                    <p className="text-xs font-bold text-[#04242e] mb-1.5">
                      {liveExecResult ? "Live Execution Output" : "Executed Query Output"}
                    </p>
                    <div className="rounded-2xl border border-white/60 bg-white/35 backdrop-blur-sm overflow-x-auto max-h-56">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-white/50 border-b border-white/50 text-[#04242e]">
                          <tr>
                            {(liveExecResult?.columns || previewTable?.columns || []).map((c) => (
                              <th key={c} className="px-3 py-2 font-semibold capitalize">
                                {c.replace(/_/g, " ")}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/35">
                          {(liveExecResult?.rows || previewTable?.rows || [])
                            .slice(0, 20)
                            .map((r, i) => (
                              <tr key={i} className="hover:bg-white/30">
                                {(liveExecResult?.columns || previewTable?.columns || []).map(
                                  (c) => (
                                    <td
                                      key={c}
                                      className="px-3 py-1.5 font-mono text-[11px] text-[#04242e]"
                                    >
                                      {String(r[c] ?? "—")}
                                    </td>
                                  )
                                )}
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {selectedMessage.generated_pandas && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-[#0b4757]">Pandas Code</span>
                      <button
                        type="button"
                        onClick={() => handleCopy("pandas", selectedMessage.generated_pandas!)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#0b4757]"
                      >
                        {copied === "pandas" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        {copied === "pandas" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="rounded-xl bg-[#06303b] p-3.5 text-[11px] font-mono text-emerald-300 overflow-x-auto">
                      {selectedMessage.generated_pandas}
                    </pre>
                  </div>
                )}

                {!selectedMessage.generated_sql && !selectedMessage.generated_pandas && (
                  <p className="text-xs text-[#3b6f7e]">No code generated for this response.</p>
                )}
              </div>
            )}

            {drawerTab === "reasoning" && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between rounded-2xl border border-cyan-200 bg-cyan-50 px-3.5 py-2">
                  <span className="font-bold text-[#0b4757]">How I Got This Answer</span>
                  <span className="font-mono text-[10px] text-[#0e7490]">
                    Confidence: High (Verified)
                  </span>
                </div>
                <ol className="list-decimal list-inside space-y-2 text-[#06303b]">
                  {(selectedMessage.reasoning_steps || []).map((step, i) => (
                    <li key={i} className="leading-relaxed">
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {drawerTab === "anomalies" && (
              <div className="space-y-4 text-xs">
                {activeSpec && (
                  <ChartRenderer spec={activeSpec} height={250} variant="embedded" />
                )}
                {anomalyTables.length > 0 ? (
                  <AnomalySheetView anomalyReport={selectedMessage.anomaly_report} />
                ) : (
                  <p className="text-[#04242e]/80">
                    Ask &ldquo;Detect anomalies in the dataset&rdquo; to inspect statistical outliers here.
                  </p>
                )}
              </div>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
