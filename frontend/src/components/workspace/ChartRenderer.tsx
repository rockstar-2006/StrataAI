"use client";

import { useEffect, useRef } from "react";
import { ChartSpec } from "@/types/analyst";
import { useAnalystStore } from "@/store/useAnalystStore";

interface ChartRendererProps {
  spec: ChartSpec;
  height?: number;
  variant?: "card" | "embedded";
}

const MODERN_PALETTE = [
  "#0b4757",
  "#0891b2",
  "#0d9488",
  "#38bdf8",
  "#6366f1",
  "#f59e0b",
  "#ec4899",
  "#14b8a6",
];

function detectMetricFormat(title: string, yLabel: string): { prefix: string; suffix: string } {
  const combined = `${title} ${yLabel}`.toLowerCase();
  if (/revenue|sales|amount|profit|price|cost|\$/.test(combined)) {
    return { prefix: "$", suffix: "" };
  }
  if (/pct|percent|rate|discount|%/.test(combined)) {
    return { prefix: "", suffix: "%" };
  }
  return { prefix: "", suffix: "" };
}

function formatCompactValue(v: unknown, prefix = "", suffix = ""): string {
  const num = Number(v);
  if (Number.isNaN(num)) return String(v ?? "");
  if (Math.abs(num) >= 1_000_000) return `${prefix}${(num / 1_000_000).toFixed(1)}M${suffix}`;
  if (Math.abs(num) >= 1_000) return `${prefix}${(num / 1_000).toFixed(1)}k${suffix}`;
  const core = Number.isInteger(num) ? String(num) : num.toFixed(1);
  return `${prefix}${core}${suffix}`;
}

export function ChartRenderer({ spec, height = 340, variant = "card" }: ChartRendererProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const theme = useAnalystStore((s) => s.theme);

  useEffect(() => {
    let active = true;
    const el = containerRef.current;
    if (!el || !spec?.data) return;

    const isDark = theme === "dark";
    const textPrimary = isDark ? "#f0f9ff" : "#04242e";
    const textMuted = isDark ? "#bae6fd" : "#0b4757";
    const gridColor = isDark ? "rgba(186, 230, 253, 0.14)" : "rgba(6, 48, 59, 0.08)";

    import("plotly.js-dist-min").then((Plotly) => {
      if (!active || !el) return;

      const baseLayout = (spec.layout || {}) as Record<string, unknown>;
      const titleObj = baseLayout.title as { text?: string } | string | undefined;
      const titleText = typeof titleObj === "string" ? titleObj : titleObj?.text || "";
      const yAxisObj = baseLayout.yaxis as { title?: string | { text?: string } } | undefined;
      const yLabel =
        typeof yAxisObj?.title === "string" ? yAxisObj.title : yAxisObj?.title?.text || "";
      const { prefix, suffix } = detectMetricFormat(titleText, yLabel);

      const traceCount = (spec.data as unknown[]).length;

      const enhancedTraces = (spec.data as Record<string, unknown>[]).map((trace, idx) => {
        const t = { ...trace };
        const color = MODERN_PALETTE[idx % MODERN_PALETTE.length];

        if (t.type === "pie") {
          t.hole = 0.64;
          t.textinfo = "percent";
          t.textposition = "inside";
          t.insidetextorientation = "radial";
          t.textfont = { color: "#ffffff", size: 11, family: "Plus Jakarta Sans, Inter, sans-serif" };
          t.hoverinfo = "label+value+percent";
          t.marker = {
            ...(typeof t.marker === "object" && t.marker ? t.marker : {}),
            colors: MODERN_PALETTE,
            line: { color: "rgba(255,255,255,0.65)", width: 2 },
          };
        } else if (t.type === "bar") {
          const yArr = Array.isArray(t.y) ? t.y : [];
          const barColors =
            traceCount === 1 && yArr.length > 1
              ? yArr.map((_, bi) => MODERN_PALETTE[bi % MODERN_PALETTE.length])
              : color;

          t.marker = {
            ...(typeof t.marker === "object" && t.marker ? t.marker : {}),
            color: barColors,
            cornerradius: 8,
            line: { color: "rgba(255,255,255,0.5)", width: 1 },
          };

          if (traceCount === 1 && yArr.length <= 12) {
            t.text = yArr.map((val) => formatCompactValue(val, prefix, suffix));
            t.textposition = "outside";
            t.cliponaxis = false;
            t.textfont = {
              color: textPrimary,
              size: 11,
              family: "Plus Jakarta Sans, Inter, sans-serif",
            };
          }
        } else if (t.type === "scatter" && String(t.mode || "").includes("lines")) {
          t.line = {
            ...(typeof t.line === "object" && t.line ? t.line : {}),
            color,
            width: 3,
            shape: "spline",
          };
          t.marker = {
            ...(typeof t.marker === "object" && t.marker ? t.marker : {}),
            color,
            size: 7,
            line: { color: "#ffffff", width: 1.5 },
          };
          if (traceCount === 1) {
            t.fill = "tozeroy";
            t.fillcolor = "rgba(8, 145, 178, 0.14)";
          }
        }
        return t;
      });

      const isPie = enhancedTraces.some((t) => t.type === "pie");

      const cleanLayout: Record<string, unknown> = {
        ...baseLayout,
        bargap: 0.42,
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: {
          color: textPrimary,
          size: 11,
          family: "Plus Jakarta Sans, Inter, sans-serif",
        },
        hoverlabel: {
          bgcolor: "rgba(4, 36, 46, 0.92)",
          bordercolor: "rgba(255, 255, 255, 0.25)",
          font: { color: "#ffffff", size: 12, family: "Plus Jakarta Sans, Inter, sans-serif" },
        },
        legend: isPie
          ? {
              orientation: "v",
              x: 1.02,
              y: 0.5,
              font: { color: textPrimary, size: 11 },
              bgcolor: isDark ? "rgba(10,32,48,0.35)" : "rgba(255,255,255,0.22)",
            }
          : {
              orientation: "h",
              y: -0.2,
              font: { color: textPrimary, size: 11 },
            },
        margin: isPie
          ? { l: 12, r: 100, t: 38, b: 12 }
          : variant === "embedded"
            ? { l: 46, r: 16, t: 42, b: 36 }
            : { l: 54, r: 20, t: 48, b: 56 },
        autosize: true,
        height,
      };

      if (titleText) {
        cleanLayout.title = {
          text: titleText,
          x: 0.01,
          xanchor: "left",
          font: {
            color: textPrimary,
            size: variant === "embedded" ? 13 : 14,
            weight: 700,
            family: "Plus Jakarta Sans, Inter, sans-serif",
          },
        };
      } else {
        delete cleanLayout.title;
      }

      if (isPie) {
        delete cleanLayout.xaxis;
        delete cleanLayout.yaxis;
      } else {
        const prevX =
          typeof baseLayout.xaxis === "object" && baseLayout.xaxis ? { ...baseLayout.xaxis } : {};
        if (variant === "embedded") {
          delete (prevX as Record<string, unknown>).title;
        }
        cleanLayout.xaxis = {
          ...prevX,
          showgrid: false,
          zeroline: false,
          tickfont: { color: textPrimary, size: 11 },
        };

        const prevY =
          typeof baseLayout.yaxis === "object" && baseLayout.yaxis ? { ...baseLayout.yaxis } : {};
        const nextY: Record<string, unknown> = {
          ...prevY,
          gridcolor: gridColor,
          zeroline: false,
          tickfont: { color: textMuted, size: 10 },
          titlefont: { color: textMuted, size: 11 },
          automargin: true,
        };
        if (prefix) nextY.tickprefix = prefix;
        if (suffix) nextY.ticksuffix = suffix;
        cleanLayout.yaxis = nextY;
      }

      Plotly.newPlot(
        el,
        enhancedTraces as Plotly.Data[],
        cleanLayout as Partial<Plotly.Layout>,
        {
          responsive: true,
          displaylogo: false,
          displayModeBar: variant !== "embedded",
          modeBarButtonsToRemove: ["lasso2d", "select2d"],
        }
      );
    }).catch(() => {
      if (active && el) {
        el.innerHTML =
          '<div class="flex items-center justify-center h-full text-xs text-[#0b4757] p-6">Chart renderer reloading — please refresh the page.</div>';
      }
    });

    return () => {
      active = false;
    };
  }, [spec, height, variant, theme]);

  return (
    <div
      className={
        variant === "embedded"
          ? "w-full rounded-2xl border border-white/50 bg-white/25 backdrop-blur-sm p-3 overflow-hidden"
          : "glass-panel w-full rounded-[24px] p-4 overflow-hidden transition-transform duration-300 hover:-translate-y-0.5"
      }
    >
      <div ref={containerRef} className="w-full" style={{ minHeight: height }} />
    </div>
  );
}
