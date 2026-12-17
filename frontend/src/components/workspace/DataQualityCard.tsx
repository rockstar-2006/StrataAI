"use client";

import { AlertCircle, CheckCircle2, Database, GitMerge } from "lucide-react";
import { DatasetOut, JoinSuggestion } from "@/types/analyst";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface DataQualityCardProps {
  datasets: DatasetOut[];
  joins: JoinSuggestion[];
}

export function DataQualityCard({ datasets, joins }: DataQualityCardProps) {
  if (!datasets.length) return null;

  return (
    <div className="space-y-4">
      {joins.length > 0 && (
        <div className="glass-panel rounded-3xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#06303b] mb-2">
            <GitMerge className="h-4 w-4 text-[#0e7490]" />
            Detected Multi-Table Join Keys
          </div>
          <div className="flex flex-wrap gap-2">
            {joins.map((j, idx) => (
              <span
                key={idx}
                className="rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-medium text-[#0b4757]"
              >
                {j.left_table}.{j.left_column} ↔ {j.right_table}.{j.right_column} ({Math.round(j.confidence * 100)}%)
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {datasets.map((ds) => {
          const qr = ds.quality_report;
          const scoreTone =
            qr.health_score >= 85 ? "emerald" : qr.health_score >= 65 ? "amber" : "rose";
          const missingPenalty = Math.min(40, Math.floor(qr.missing_cells_pct * 1.2));
          const dupPenalty = qr.duplicate_rows > 0 ? 10 : 0;
          const highNullCols = qr.columns.filter((c) => c.null_pct > 20).length;
          const highNullPenalty = Math.min(20, highNullCols * 5);

          return (
            <div key={ds.id} className="glass-panel rounded-3xl p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-[#0e7490]" />
                    <h3 className="font-bold text-[#06303b]">{ds.table_name}</h3>
                  </div>
                  <p className="text-xs text-[#3b6f7e] mt-0.5">{ds.original_filename}</p>
                </div>
                <StatusBadge label={`Health ${qr.health_score}/100`} tone={scoreTone} />
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center rounded-2xl bg-sky-50/70 p-3 border border-cyan-100">
                <div>
                  <p className="text-[11px] text-[#3b6f7e]">Rows</p>
                  <p className="text-sm font-bold text-[#06303b]">{qr.row_count.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#3b6f7e]">Columns</p>
                  <p className="text-sm font-bold text-[#06303b]">{qr.column_count}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#3b6f7e]">Missing</p>
                  <p className="text-sm font-bold text-[#06303b]">{qr.missing_cells_pct}%</p>
                </div>
              </div>

              <div className="mt-3 rounded-2xl bg-white/75 px-3.5 py-2.5 border border-cyan-100/80 text-[11px] text-[#0b4757]">
                <p className="font-semibold text-[#06303b] mb-1">
                  Health Formula: 100 − {missingPenalty} (missing) − {dupPenalty} (duplicates) − {highNullPenalty} (sparse cols) ={" "}
                  <span className="font-bold">{qr.health_score}/100</span>
                </p>
                <p className="text-[#3b6f7e]">
                  min(40, ⌊{qr.missing_cells_pct}% × 1.2⌋) + {qr.duplicate_rows > 0 ? "10 (dup rows)" : "0 (no dups)"} + min(20, {highNullCols} cols &gt;20% null × 5)
                </p>
              </div>

              {qr.warnings.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {qr.warnings.slice(0, 3).map((w, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-[#06303b]">
                      {w.severity === "info" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                      )}
                      <span>{w.message}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-4">
                <p className="text-xs font-medium text-[#3b6f7e] mb-2">Schema Preview</p>
                <div className="flex flex-wrap gap-1.5">
                  {qr.columns.map((col) => (
                    <span
                      key={col.name}
                      className="rounded-lg bg-white/80 px-2 py-1 text-[11px] border border-slate-200/70 text-[#06303b]"
                    >
                      {col.name}{" "}
                      <span className="text-[#3b6f7e]">({col.dtype.replace("64", "")})</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
