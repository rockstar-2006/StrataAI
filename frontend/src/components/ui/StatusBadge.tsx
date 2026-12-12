"use client";

interface StatusBadgeProps {
  label: string;
  tone?: "sky" | "emerald" | "amber" | "rose" | "indigo";
}

const TONES = {
  sky: "bg-sky-50 text-sky-700 border-sky-200",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-700 border-amber-200",
  rose: "bg-rose-50 text-rose-700 border-rose-200",
  indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

export function StatusBadge({ label, tone = "emerald" }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${TONES[tone]}`}
    >
      {label}
    </span>
  );
}
