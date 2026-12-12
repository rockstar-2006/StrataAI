"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowRight, CheckCircle2, Eye, FileUp, Loader2, Sparkles, X } from "lucide-react";
import { useAnalystStore } from "@/store/useAnalystStore";
import { getDatasetPreview } from "@/lib/api";

interface DatasetUploadModalProps {
  open: boolean;
  onClose: () => void;
  onUpload: (files: File[]) => Promise<void>;
  isUploading: boolean;
}

const PARTICLES = Array.from({ length: 24 }, (_, i) => {
  const angle = (i / 24) * Math.PI * 2;
  const dist = 220 + (i % 4) * 55;
  return {
    id: i,
    sx: Math.cos(angle) * dist,
    sy: Math.sin(angle) * dist,
    ex: Math.cos(angle + 0.4) * 30,
    ey: Math.sin(angle + 0.4) * 20,
    size: 5 + (i % 4) * 3,
  };
});

export function DatasetUploadModal({
  open,
  onClose,
  onUpload,
  isUploading,
}: DatasetUploadModalProps) {
  const { datasets, sessionId } = useAnalystStore();
  const [preview, setPreview] = useState<{
    table: string;
    columns: string[];
    rows: Record<string, unknown>[];
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [justUploaded, setJustUploaded] = useState<string | null>(null);

  const overlayRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setJustUploaded(null);
      return;
    }

    const ctx = gsap.context(() => {
      // Particles start scattered outward, swirl inward and join into the modal
      gsap.fromTo(
        ".gsap-join-particle",
        {
          x: (i) => PARTICLES[i]?.sx ?? 0,
          y: (i) => PARTICLES[i]?.sy ?? 0,
          scale: 0.4,
          opacity: 0.95,
        },
        {
          x: (i) => PARTICLES[i]?.ex ?? 0,
          y: (i) => PARTICLES[i]?.ey ?? 0,
          scale: 1.2,
          opacity: 0,
          duration: 0.65,
          stagger: 0.012,
          ease: "power3.inOut",
        }
      );

      // Modal materializes right as the particles join
      if (cardRef.current) {
        gsap.fromTo(
          cardRef.current,
          { scale: 0.84, opacity: 0, y: 18 },
          {
            scale: 1,
            opacity: 1,
            y: 0,
            duration: 0.55,
            delay: 0.12,
            ease: "back.out(1.4)",
          }
        );
      }
    }, overlayRef);

    return () => ctx.revert();
  }, [open]);

  const handleFileChange = async (files: File[]) => {
    if (files.length === 0) return;
    setJustUploaded(null);
    await onUpload(files);
    setJustUploaded(`Uploaded ${files.map((f) => f.name).join(", ")} — Ready to analyze!`);
  };

  const handleLoadPreview = async (dsId: string, tableName: string) => {
    if (!sessionId) return;
    setLoadingPreview(true);
    try {
      const res = await getDatasetPreview(sessionId, dsId);
      setPreview({ table: tableName, columns: res.columns, rows: res.rows });
    } finally {
      setLoadingPreview(false);
    }
  };

  if (!open) return null;

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#3ea8be]/35 backdrop-blur-[6px] p-4"
    >
      {/* GSAP Converging / Joining Dust Particles */}
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden">
        {PARTICLES.map((p) => (
          <span
            key={p.id}
            style={{ width: p.size, height: p.size }}
            className="gsap-join-particle absolute rounded-full bg-white/90 shadow-[0_0_14px_rgba(255,255,255,0.95)]"
          />
        ))}
      </div>

      {/* Pure Transparent Glassmorphism Modal */}
      <div
        ref={cardRef}
        className="relative w-full max-w-3xl rounded-[28px] border border-white/70 bg-white/45 backdrop-blur-xl p-6 max-h-[86vh] flex flex-col shadow-[0_24px_70px_rgba(6,48,59,0.28),inset_0_1px_0_rgba(255,255,255,0.85)] overflow-hidden"
      >
        {/* Header */}
        <div className="relative z-10 flex items-center justify-between pb-4 border-b border-white/35">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl accent-gradient text-white shadow-sm">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#04242e]">Upload &amp; Inspect CSV Datasets</h3>
              <p className="text-[11px] font-medium text-[#04242e]/80">
                Auto-validates schema, normalizes currency/dates &amp; mounts to DuckDB
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full border border-white/60 bg-white/30 flex items-center justify-center text-[#04242e] hover:bg-white/55 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative z-10 mt-4 flex-1 overflow-y-auto space-y-4 pr-1">
          {/* Transparent Dropzone */}
          <label className="cursor-pointer block rounded-[22px] border-2 border-dashed border-white/75 bg-white/30 p-6 text-center hover:border-white hover:bg-white/45 transition">
            <input
              type="file"
              accept=".csv"
              multiple
              className="hidden"
              onChange={async (e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                await handleFileChange(files);
              }}
            />
            <div className="mx-auto h-11 w-11 rounded-2xl accent-gradient text-white flex items-center justify-center shadow-md">
              {isUploading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <FileUp className="h-5 w-5" />
              )}
            </div>
            <p className="mt-2.5 text-xs font-bold text-[#04242e]">
              {isUploading
                ? "Validating, Cleaning & Profiling CSVs..."
                : "Drag & drop or click to upload CSV files"}
            </p>
            {isUploading && (
              <div className="mt-3 mx-auto max-w-xs h-1.5 rounded-full bg-white/40 overflow-hidden">
                <div className="h-full w-1/2 rounded-full accent-gradient animate-pulse" />
              </div>
            )}
          </label>

          {/* Upload Confirmation Banner */}
          {justUploaded && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/60 bg-emerald-50/75 backdrop-blur-sm px-4 py-2.5 text-xs text-emerald-950 shadow-sm">
              <span className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                {justUploaded}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 rounded-full accent-gradient px-3 py-1 text-[11px] font-semibold text-white shrink-0"
              >
                Start Asking <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Active Session Datasets */}
          {datasets.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#04242e]">
                  Uploaded Datasets ({datasets.length} Ready)
                </p>
              </div>

              {datasets.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-2xl border border-white/65 bg-white/40 backdrop-blur-sm px-4 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="h-7 w-7 rounded-xl bg-emerald-500/15 text-emerald-700 flex items-center justify-center">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <span className="font-bold text-[#04242e]">{d.table_name}</span>
                      <span className="ml-2 text-[#04242e]/85">
                        {d.row_count} rows • {d.column_count} cols • Health{" "}
                        <strong className="text-emerald-800">
                          {d.quality_report.health_score}/100
                        </strong>
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLoadPreview(d.id, d.table_name)}
                    className="inline-flex items-center gap-1 rounded-full accent-gradient px-3 py-1 text-[11px] font-semibold text-white shadow-xs hover:brightness-110 transition"
                  >
                    <Eye className="h-3 w-3" /> Preview 50 Rows
                  </button>
                </div>
              ))}
            </div>
          )}

          {loadingPreview && <div className="h-36 rounded-2xl skeleton-shimmer" />}

          {preview && !loadingPreview && (
            <div className="rounded-2xl border border-white/60 bg-white/35 backdrop-blur-md overflow-x-auto max-h-60">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-white/45 border-b border-white/50 text-[#04242e] sticky top-0">
                  <tr>
                    {preview.columns.map((c) => (
                      <th key={c} className="px-3 py-2 font-bold">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/30">
                  {preview.rows.map((r, i) => (
                    <tr key={i} className="hover:bg-white/30">
                      {preview.columns.map((c) => (
                        <td key={c} className="px-3 py-1.5 font-mono text-[#04242e]">
                          {String(r[c] ?? "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
