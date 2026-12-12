"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Activity, Database, Layers, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import { DashboardResponse } from "@/types/analyst";
import { getDashboard } from "@/lib/api";
import { ChartRenderer } from "./ChartRenderer";

interface ExecutiveDashboardProps {
  sessionId: string;
  hasDatasets: boolean;
}

const KPI_ICONS = [Database, Layers, ShieldCheck, TrendingUp];

function formatFormattedInsight(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-bold text-[#04242e]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded-md bg-white/45 border border-white/60 px-1.5 py-0.5 font-mono text-[12px] text-[#0b4757]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function AnimatedKpiValue({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const match = value.match(/^([^\d.-]*)([\d,.]+)(.*)$/);
    if (!match) {
      el.textContent = value;
      return;
    }

    const [, prefix, numStr, suffix] = match;
    const target = parseFloat(numStr.replace(/,/g, ""));
    if (Number.isNaN(target)) {
      el.textContent = value;
      return;
    }

    const decimals = numStr.includes(".") ? numStr.split(".")[1].length : 0;
    const counter = { val: 0 };
    const tween = gsap.to(counter, {
      val: target,
      duration: 0.9,
      ease: "power2.out",
      onUpdate: () => {
        const formatted = counter.val.toLocaleString(undefined, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        });
        el.textContent = `${prefix}${formatted}${suffix}`;
      },
    });

    return () => {
      tween.kill();
    };
  }, [value]);

  return <span ref={ref}>{value}</span>;
}

export function ExecutiveDashboard({ sessionId, hasDatasets }: ExecutiveDashboardProps) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasDatasets || !sessionId) return;
    setLoading(true);
    getDashboard(sessionId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [sessionId, hasDatasets]);

  useEffect(() => {
    if (!data || loading || !rootRef.current) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".dash-kpi-card",
        { y: 22, opacity: 0, scale: 0.95 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          duration: 0.55,
          stagger: 0.08,
          ease: "power3.out",
        }
      );

      gsap.fromTo(
        ".dash-summary-card",
        { y: 18, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.55,
          delay: 0.25,
          ease: "power3.out",
        }
      );

      gsap.fromTo(
        ".dash-chart-card",
        { y: 28, opacity: 0, scale: 0.97 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          duration: 0.65,
          stagger: 0.12,
          delay: 0.32,
          ease: "power3.out",
        }
      );
    }, rootRef);

    return () => ctx.revert();
  }, [data, loading]);

  if (!hasDatasets) {
    return (
      <div className="glass-panel rounded-[24px] p-10 text-center text-sm text-[#04242e]">
        <Activity className="h-7 w-7 mx-auto mb-2 text-[#0b4757]" />
        Upload at least one CSV dataset to auto-generate your animated Executive Dashboard.
      </div>
    );
  }

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-panel h-24 rounded-[22px] p-5 space-y-2.5">
              <div className="h-3 w-24 rounded skeleton-shimmer" />
              <div className="h-7 w-32 rounded skeleton-shimmer" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[1, 2].map((i) => (
            <div key={i} className="glass-panel h-80 rounded-[22px] skeleton-shimmer" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {data.kpis.map((kpi, idx) => {
          const Icon = KPI_ICONS[idx % KPI_ICONS.length];
          return (
            <div
              key={kpi.label}
              className="dash-kpi-card glass-panel rounded-[22px] p-5 transition-transform duration-300 hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#0b4757]/85">{kpi.label}</p>
                <span className="h-7 w-7 rounded-xl bg-white/45 border border-white/60 flex items-center justify-center text-[#0b4757]">
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold tracking-tight text-[#04242e]">
                <AnimatedKpiValue value={kpi.value} />
              </p>
              {kpi.subtext && (
                <p className="mt-1 text-[11px] font-semibold text-[#0b4757]/80">{kpi.subtext}</p>
              )}
            </div>
          );
        })}
      </div>

      {data.summary_insights.length > 0 && (
        <div className="dash-summary-card glass-panel rounded-[22px] p-5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#04242e] mb-2">
            <Sparkles className="h-4 w-4 text-[#0b4757]" /> Automated Executive Summary
          </div>
          <ul className="space-y-1.5 text-sm text-[#04242e]/90">
            {data.summary_insights.map((ins, i) => (
              <li key={i} className="leading-relaxed">
                • {formatFormattedInsight(ins)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {data.charts.map((spec, idx) => (
          <div key={idx} className="dash-chart-card">
            <ChartRenderer spec={spec} height={330} />
          </div>
        ))}
      </div>
    </div>
  );
}
