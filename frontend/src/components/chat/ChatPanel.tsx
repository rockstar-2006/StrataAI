"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import gsap from "gsap";
import {
  AlertTriangle,
  BarChart2,
  Check,
  Code2,
  Copy,
  Download,
  MoreVertical,
  Pencil,
  RefreshCw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { ChatMessage } from "@/types/analyst";
import { useAnalystStore } from "@/store/useAnalystStore";
import { ChartRenderer } from "@/components/workspace/ChartRenderer";
import { ChatComposer } from "./ChatComposer";

function normalizeMarkdown(text: string): string {
  return text
    .replace(/\\n/g, "\n")
    .replace(
      /\*{0,2}\s*#{0,3}\s*(Executive Summary|Key Insights|Recommended Actions)\s*:?\s*\*{0,2}/gi,
      "\n\n### $1\n\n"
    )
    .replace(/^\s*\*{2}\s*$/gm, "")
    .trim();
}

interface ChatPanelProps {
  isStreaming: boolean;
  liveStep: string | null;
  onSend: (prompt: string) => void;
  onRegenerate: (msg: ChatMessage) => void;
  onFeedback: (msgId: string, rating: "up" | "down") => void;
  onUploadCsvs: (files: File[]) => void;
  onOpenUploadModal: () => void;
}

const STARTERS = [
  "Which region generated the highest revenue?",
  "Show monthly sales trends.",
  "Which products are underperforming?",
  "Detect anomalies in the dataset.",
  "Forecast revenue for the next 3 months.",
];

export function ChatPanel({
  isStreaming,
  liveStep,
  onSend,
  onRegenerate,
  onFeedback,
  onUploadCsvs,
  onOpenUploadModal,
}: ChatPanelProps) {
  const { messages, datasets, user, openAnalysisFor } = useAnalystStore();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [rated, setRated] = useState<Record<string, "up" | "down">>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".gsap-hero-word",
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.45, stagger: 0.05, ease: "power3.out" }
      );
      gsap.to(".gsap-float-cta", {
        y: -5,
        duration: 2.0,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });

      if (feedRef.current && messages.length > 0) {
        const bubbles = feedRef.current.querySelectorAll(".gsap-msg-item");
        const last = bubbles[bubbles.length - 1];
        if (last) {
          gsap.fromTo(
            last,
            { opacity: 0, y: 18, scale: 0.98 },
            { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: "power3.out" }
          );
          const textLines = last.querySelectorAll(".gsap-text-reveal h4, .gsap-text-reveal p, .gsap-text-reveal li");
          if (textLines.length) {
            gsap.fromTo(
              textLines,
              { opacity: 0, y: 10 },
              { opacity: 1, y: 0, duration: 0.42, stagger: 0.045, ease: "power3.out" }
            );
          }
          const chartBox = last.querySelector(".gsap-chart-reveal");
          if (chartBox) {
            gsap.fromTo(
              chartBox,
              { opacity: 0, y: 16, scale: 0.96 },
              { opacity: 1, y: 0, scale: 1, duration: 0.55, delay: 0.2, ease: "power3.out" }
            );
          }
          const actions = last.querySelectorAll(".gsap-action-btn");
          if (actions.length) {
            gsap.fromTo(
              actions,
              { opacity: 0, y: 6 },
              { opacity: 1, y: 0, duration: 0.25, stagger: 0.04, delay: 0.18, ease: "power2.out" }
            );
          }
        }
      }
      if (isStreaming) {
        gsap.fromTo(
          ".gsap-thinking-dot",
          { scale: 0.7, opacity: 0.4 },
          {
            scale: 1.25,
            opacity: 1,
            duration: 0.55,
            stagger: { each: 0.14, repeat: -1, yoyo: true },
            ease: "sine.inOut",
          }
        );
        gsap.fromTo(
          ".gsap-thinking-sweep",
          { xPercent: -100 },
          { xPercent: 220, duration: 1.4, repeat: -1, ease: "power1.inOut" }
        );
      }
    });
    return () => ctx.revert();
  }, [messages.length, isStreaming]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleDownloadBubble = (msg: ChatMessage) => {
    const blob = new Blob([msg.content], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `insight_${msg.id.slice(0, 6)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-label="AI Chat"
      className="flex-1 flex flex-col chat-panel-glow rounded-[26px] p-5 h-full min-h-0 overflow-hidden min-w-0"
    >
      {/* Panel Header */}
      <div className="shrink-0 flex items-center justify-between pb-3 border-b border-white/30">
        <div className="flex items-center gap-2.5">
          <h1 className="text-[15px] font-semibold text-[#06303b]">AI Chat</h1>
          {datasets.length > 0 && (
            <span className="rounded-full border border-white/60 bg-white/25 backdrop-blur-sm px-2.5 py-0.5 text-[10px] font-semibold text-[#06303b]">
              {datasets.length} dataset{datasets.length > 1 ? "s" : ""} active
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenUploadModal}
          aria-label="Dataset Options"
          className="h-8 w-8 rounded-full border border-white/50 bg-white/20 backdrop-blur-sm flex items-center justify-center text-[#06303b] hover:bg-white/40 transition"
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </div>

      {/* Messages / Floating Glass Hero inside Full-Screen Aquarium */}
      <div ref={feedRef} className="flex-1 min-h-0 overflow-y-auto py-4 space-y-5 pr-1">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <h2 className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#04242e] [text-shadow:0_1px_2px_rgba(255,255,255,.85)] flex flex-wrap justify-center gap-x-2">
              {"Ask StrataAI anything about your data".split(" ").map((word, idx) => (
                <span key={idx} className="gsap-hero-word inline-block">
                  {word}
                </span>
              ))}
            </h2>
            <p className="mt-3 rounded-full bg-white/45 backdrop-blur-md border border-white/60 px-4 py-1 text-xs font-medium text-[#04242e] max-w-md shadow-xs">
              {datasets.length > 0
                ? `${datasets.length} CSV dataset(s) active. Type a question below or pick a prompt.`
                : "Click + to upload CSVs or connect a database, then ask anything."}
            </p>

            {datasets.length > 0 ? (
              <div className="mt-5 flex flex-wrap justify-center gap-2 max-w-xl">
                {STARTERS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onSend(q)}
                    className="rounded-full border border-white/75 bg-white/40 backdrop-blur-md px-4 py-1.5 text-xs font-semibold text-[#04242e] shadow-sm hover:bg-white/65 transition"
                  >
                    {q}
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenUploadModal}
                className="gsap-float-cta mt-5 rounded-full accent-gradient px-6 py-2.5 text-xs font-semibold text-white shadow-lg hover:brightness-110 transition"
              >
                + Upload CSVs or Connect Database
              </button>
            )}
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === "user";
          const hasAnalysis = Boolean(
            msg.chart_spec ||
              msg.generated_sql ||
              msg.generated_pandas ||
              msg.anomaly_report ||
              (msg.trace_meta as { preview_table?: unknown })?.preview_table
          );

          return (
            <div
              key={msg.id}
              className={`group gsap-msg-item flex items-start gap-3 ${isUser ? "justify-end" : "justify-start"}`}
            >
              {!isUser && (
                <div className="h-8 w-8 rounded-full accent-gradient flex items-center justify-center text-white shadow-sm shrink-0 mt-0.5">
                  <Sparkles className="h-4 w-4" />
                </div>
              )}

              {isUser && editingMsgId !== msg.id && (
                <button
                  type="button"
                  aria-label="Edit prompt"
                  title="Edit & re-run prompt"
                  onClick={() => {
                    setEditingMsgId(msg.id);
                    setEditDraft(msg.content);
                  }}
                  className="opacity-0 group-hover:opacity-100 mt-2 h-7 w-7 rounded-full border border-white/50 bg-white/30 backdrop-blur-sm flex items-center justify-center text-[#04242e] hover:bg-white/60 transition shrink-0"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}

              <div className={`max-w-[82%] ${isUser ? "items-end" : "items-start"} flex flex-col`}>
                {isUser && editingMsgId === msg.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const next = editDraft.trim();
                      setEditingMsgId(null);
                      if (next) onSend(next);
                    }}
                    className="rounded-[20px] border border-white/70 bg-white/50 backdrop-blur-md p-3 shadow-md min-w-[260px] sm:min-w-[360px] space-y-2"
                  >
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      rows={2}
                      autoFocus
                      className="w-full rounded-xl border border-white/60 bg-white/60 px-3 py-2 text-xs text-[#04242e] focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingMsgId(null)}
                        className="rounded-full border border-white/60 bg-white/45 px-3 py-1 text-[11px] font-semibold text-[#04242e]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-full accent-gradient px-3.5 py-1 text-[11px] font-semibold text-white shadow-sm hover:brightness-110 transition"
                      >
                        Save & Run
                      </button>
                    </div>
                  </form>
                ) : (
                <div
                  className={`rounded-[20px] px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? "accent-gradient text-white shadow-md"
                      : "border border-white/65 bg-white/40 backdrop-blur-md text-[#06303b] shadow-sm"
                  }`}
                >
                  <div
                    className={`gsap-text-reveal max-w-none space-y-2 ${
                      isUser ? "text-white" : "text-[#04242e]"
                    }`}
                  >
                    <ReactMarkdown
                      components={{
                        h1: ({ children }) => (
                          <h3 className="text-sm font-bold tracking-tight text-[#04242e] mt-1 mb-1">
                            {children}
                          </h3>
                        ),
                        h2: ({ children }) => (
                          <h3 className="text-sm font-bold tracking-tight text-[#04242e] mt-2 mb-1">
                            {children}
                          </h3>
                        ),
                        h3: ({ children }) => (
                          <h4 className="text-[13px] font-bold uppercase tracking-wider text-[#0b4757] mt-2.5 mb-1">
                            {children}
                          </h4>
                        ),
                        p: ({ children }) => (
                          <p className="text-[13.5px] leading-relaxed mb-1.5 last:mb-0">{children}</p>
                        ),
                        ul: ({ children }) => (
                          <ul className="list-disc pl-5 space-y-1.5 my-1.5 text-[13.5px] leading-relaxed">
                            {children}
                          </ul>
                        ),
                        ol: ({ children }) => (
                          <ol className="list-decimal pl-5 space-y-1.5 my-1.5 text-[13.5px] leading-relaxed">
                            {children}
                          </ol>
                        ),
                        li: ({ children }) => <li className="pl-0.5">{children}</li>,
                        strong: ({ children }) => (
                          <strong className="font-bold text-current">{children}</strong>
                        ),
                        code: ({ children }) => (
                          <code className="rounded bg-white/45 px-1.5 py-0.5 font-mono text-[12px] text-[#0b4757]">
                            {children}
                          </code>
                        ),
                      }}
                    >
                      {isUser ? msg.content : normalizeMarkdown(msg.content)}
                    </ReactMarkdown>
                  </div>

                  {!isUser && msg.chart_spec && (
                    <div className="gsap-chart-reveal mt-3.5 w-full">
                      <ChartRenderer spec={msg.chart_spec} height={260} variant="embedded" />
                    </div>
                  )}

                  {!isUser && hasAnalysis && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {Boolean(msg.anomaly_report) && (
                        <button
                          type="button"
                          onClick={() => openAnalysisFor(msg, "anomalies")}
                          className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/80 bg-rose-50/85 px-3.5 py-1.5 text-[11px] font-semibold text-rose-900 shadow-xs hover:bg-rose-100 transition"
                        >
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                          View Anomaly Sheet & Chart
                        </button>
                      )}
                      {(msg.generated_sql || msg.generated_pandas) && (
                        <button
                          type="button"
                          onClick={() => openAnalysisFor(msg, "code")}
                          className="inline-flex items-center gap-1.5 rounded-full accent-gradient px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-sm hover:brightness-110 transition"
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          Run & Inspect SQL
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openAnalysisFor(msg, msg.chart_spec ? "chart" : "table")}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/45 px-3.5 py-1.5 text-[11px] font-semibold text-[#04242e] hover:bg-white/70 transition"
                      >
                        <BarChart2 className="h-3.5 w-3.5" />
                        Open Analysis Drawer
                      </button>
                    </div>
                  )}
                </div>
                )}

                {!isUser && (
                  <div className="mt-2 flex items-center gap-1.5 text-[#06303b]">
                    <button
                      type="button"
                      aria-label="Copy response"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="gsap-action-btn h-7 w-7 rounded-full border border-white/50 bg-white/25 backdrop-blur-sm flex items-center justify-center hover:bg-white/45 transition"
                    >
                      {copiedId === msg.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="Like response"
                      onClick={() => {
                        setRated((r) => ({ ...r, [msg.id]: "up" }));
                        onFeedback(msg.id, "up");
                      }}
                      className={`gsap-action-btn h-7 w-7 rounded-full border border-white/50 bg-white/25 backdrop-blur-sm flex items-center justify-center transition ${
                        rated[msg.id] === "up" ? "text-emerald-700 bg-white/50" : "hover:bg-white/45"
                      }`}
                    >
                      <ThumbsUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Dislike response"
                      onClick={() => {
                        setRated((r) => ({ ...r, [msg.id]: "down" }));
                        onFeedback(msg.id, "down");
                      }}
                      className={`gsap-action-btn h-7 w-7 rounded-full border border-white/50 bg-white/25 backdrop-blur-sm flex items-center justify-center transition ${
                        rated[msg.id] === "down" ? "text-rose-600 bg-white/50" : "hover:bg-white/45"
                      }`}
                    >
                      <ThumbsDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Inspect Code"
                      onClick={() => openAnalysisFor(msg, "code")}
                      className="gsap-action-btn h-7 w-7 rounded-full border border-white/50 bg-white/25 backdrop-blur-sm flex items-center justify-center hover:bg-white/45 transition"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Download insight"
                      onClick={() => handleDownloadBubble(msg)}
                      className="gsap-action-btn h-7 w-7 rounded-full border border-white/50 bg-white/25 backdrop-blur-sm flex items-center justify-center hover:bg-white/45 transition"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Regenerate response"
                      onClick={() => onRegenerate(msg)}
                      className="gsap-action-btn h-7 w-7 rounded-full border border-white/50 bg-white/25 backdrop-blur-sm flex items-center justify-center hover:bg-white/45 transition"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {isUser && (
                <div className="h-8 w-8 rounded-full accent-gradient flex items-center justify-center text-xs font-bold text-white shrink-0 mt-0.5">
                  {user ? user.full_name.charAt(0).toUpperCase() : "U"}
                </div>
              )}
            </div>
          );
        })}

        {isStreaming && (
          <div className="flex items-start gap-3">
            <div className="h-8 w-8 rounded-full accent-gradient flex items-center justify-center text-white shrink-0 shadow-md">
              <Sparkles className="h-4 w-4 animate-spin" />
            </div>
            <div className="glass-panel rounded-[20px] p-4 w-full max-w-2xl space-y-3 overflow-hidden">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="gsap-thinking-dot h-2 w-2 rounded-full bg-[#0b4757]" />
                    <span className="gsap-thinking-dot h-2 w-2 rounded-full bg-[#0891b2]" />
                    <span className="gsap-thinking-dot h-2 w-2 rounded-full bg-[#10b981]" />
                  </div>
                  <p className="text-xs font-bold text-[#04242e]">
                    {liveStep || "Thinking • Analyzing schema & executing DuckDB..."}
                  </p>
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#0b4757]/75">
                  AI Agent
                </span>
              </div>
              <div className="relative h-1.5 w-full rounded-full bg-white/40 overflow-hidden">
                <div className="gsap-thinking-sweep absolute inset-y-0 left-0 w-1/3 rounded-full accent-gradient" />
              </div>
              <div className="space-y-2 pt-0.5">
                <div className="h-2.5 w-4/5 rounded-full skeleton-shimmer" />
                <div className="h-2.5 w-3/5 rounded-full skeleton-shimmer" />
              </div>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <ChatComposer
        isStreaming={isStreaming}
        onSend={onSend}
        onUploadCsvs={onUploadCsvs}
        onOpenUploadModal={onOpenUploadModal}
      />
    </section>
  );
}
