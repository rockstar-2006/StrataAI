"use client";

import { AlertTriangle } from "lucide-react";

export interface FlaggedAnomalyRecord {
  row_index?: number | string;
  primary_driver: string;
  observed_value: unknown;
  column_median: unknown;
  modified_z_score: number;
  methods_triggered: string[];
  record?: Record<string, unknown>;
}

export interface AnomalyTableReport {
  table_name: string;
  anomalies_found: number;
  flagged_records: FlaggedAnomalyRecord[];
}

interface AnomalySheetViewProps {
  anomalyReport: unknown;
  compact?: boolean;
}

export function AnomalySheetView({ anomalyReport, compact = false }: AnomalySheetViewProps) {
  const tables =
    (anomalyReport as { tables?: AnomalyTableReport[] } | null | undefined)?.tables?.filter(
      (t) => t.flagged_records && t.flagged_records.length > 0
    ) || [];

  if (tables.length === 0) return null;

  return (
    <div className="space-y-3">
      {tables.map((t) => {
        const firstRecord = t.flagged_records.find((r) => r.record)?.record;
        const columns = firstRecord ? Object.keys(firstRecord) : [];
        const driverCols = new Set(t.flagged_records.map((r) => r.primary_driver));

        return (
          <div
            key={t.table_name}
            className="rounded-2xl border border-white/60 bg-white/30 backdrop-blur-sm overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-white/40 border-b border-white/45 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#04242e]">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                <span>{t.table_name}.csv</span>
                <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                  {t.anomalies_found} flagged
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {Array.from(driverCols).map((col) => (
                  <span
                    key={col}
                    className="rounded-full border border-rose-300/80 bg-rose-50/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-800"
                  >
                    ⚠ {col}
                  </span>
                ))}
              </div>
            </div>

            {columns.length > 0 ? (
              <div className="overflow-x-auto max-h-64">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-white/45 border-b border-white/50 text-[#04242e] sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold text-[#0b4757]">#</th>
                      {columns.map((c) => {
                        const isDriver = driverCols.has(c);
                        return (
                          <th
                            key={c}
                            className={`px-2.5 py-2 font-semibold whitespace-nowrap ${
                              isDriver ? "bg-rose-500/10 text-rose-900" : ""
                            }`}
                          >
                            {isDriver ? `⚠ ${c}` : c}
                          </th>
                        );
                      })}
                      <th className="px-2.5 py-2 font-semibold whitespace-nowrap">
                        Detection Signal
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/35">
                    {(compact ? t.flagged_records.slice(0, 5) : t.flagged_records).map(
                      (rec, idx) => (
                        <tr key={idx} className="hover:bg-white/25 transition-colors">
                          <td className="px-2.5 py-2 font-mono text-[10px] text-[#0b4757]">
                            {String(rec.row_index ?? idx + 1)}
                          </td>
                          {columns.map((c) => {
                            const isCellAnomaly = c === rec.primary_driver;
                            const val = rec.record?.[c];
                            return (
                              <td
                                key={c}
                                className={`px-2.5 py-2 font-mono whitespace-nowrap ${
                                  isCellAnomaly ? "bg-rose-500/15" : "text-[#04242e]"
                                }`}
                              >
                                {isCellAnomaly ? (
                                  <div className="inline-flex flex-col">
                                    <span className="rounded bg-rose-600/90 px-1.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                                      {String(val ?? "—")}
                                    </span>
                                    <span className="text-[9px] font-semibold text-rose-800 mt-0.5">
                                      Med: {String(rec.column_median)} • Z: {rec.modified_z_score}σ
                                    </span>
                                  </div>
                                ) : (
                                  String(val ?? "—")
                                )}
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <div className="flex flex-wrap gap-1">
                              {rec.methods_triggered.map((m, mi) => (
                                <span
                                  key={mi}
                                  className="rounded-full bg-amber-500/20 border border-amber-400/60 px-2 py-0.5 text-[9px] font-semibold text-amber-950"
                                >
                                  {m}
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-3 text-xs text-[#04242e]">
                {t.flagged_records.map((rec, i) => (
                  <div key={i} className="py-1">
                    <strong>{rec.primary_driver}</strong>: {String(rec.observed_value)} (Median{" "}
                    {String(rec.column_median)}, Z = {rec.modified_z_score}σ)
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
