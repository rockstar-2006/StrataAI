"use client";

import { useEffect, useState } from "react";
import { Database, Mic, MicOff, Paperclip, Plus, Send } from "lucide-react";
import { useAnalystStore } from "@/store/useAnalystStore";

const LIVE_PLACEHOLDERS = [
  "Which region generated the highest revenue?",
  "Show monthly sales trends across categories...",
  "Detect anomalies in the dataset...",
  "What are the top five customers?",
];

interface ChatComposerProps {
  isStreaming: boolean;
  onSend: (prompt: string) => void;
  onUploadCsvs: (files: File[]) => void;
  onOpenUploadModal: () => void;
  draftText?: string;
}

export function ChatComposer({
  isStreaming,
  onSend,
  onUploadCsvs,
  onOpenUploadModal,
  draftText,
}: ChatComposerProps) {
  const { datasets, activeDatasetId, setActiveDatasetId } = useAnalystStore();
  const [input, setInput] = useState(draftText || "");
  const [listening, setListening] = useState(false);
  const [phIdx, setPhIdx] = useState(0);
  const [typedPh, setTypedPh] = useState("");

  useEffect(() => {
    if (datasets.length === 0) return;
    const target = LIVE_PLACEHOLDERS[phIdx];
    let c = 0;
    const t = setInterval(() => {
      c += 1;
      setTypedPh(target.slice(0, c));
      if (c >= target.length) {
        clearInterval(t);
        setTimeout(() => setPhIdx((p) => (p + 1) % LIVE_PLACEHOLDERS.length), 1800);
      }
    }, 35);
    return () => clearInterval(t);
  }, [phIdx, datasets.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming || datasets.length === 0) return;
    const text = input.trim();
    setInput("");
    onSend(text);
  };

  const handleMic = () => {
    const SR =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SR) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SR as any)();
    rec.lang = "en-US";
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      const t = ev.results?.[0]?.[0]?.transcript;
      if (t) setInput(t);
    };
    rec.start();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[22px] border border-white/50 bg-white/20 p-3 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_14px_32px_-16px_rgba(0,70,90,0.45)] focus-within:border-white/80 transition-colors"
    >
      <input
        type="text"
        value={input}
        onChange={(e) => {
          setInput(e.target.value);
          window.dispatchEvent(new Event("aquarium:bubble"));
        }}
        disabled={datasets.length === 0 || isStreaming}
        placeholder={
          datasets.length > 0
            ? typedPh || "Ask a question or make a request..."
            : "Upload a CSV file first using + or paperclip..."
        }
        className="w-full bg-transparent px-2 py-1.5 text-sm font-medium text-[#04242e] placeholder-[#04242e]/75 focus:outline-none disabled:opacity-75"
      />

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Open Upload Modal"
            onClick={onOpenUploadModal}
            className="h-8 w-8 rounded-full border border-white/50 bg-white/25 backdrop-blur-sm flex items-center justify-center text-[#06303b] hover:bg-white/45 transition"
          >
            <Plus className="h-4 w-4" />
          </button>

          <label
            aria-label="Attach CSV file"
            className="cursor-pointer h-8 w-8 rounded-full border border-white/50 bg-white/25 backdrop-blur-sm flex items-center justify-center text-[#06303b] hover:bg-white/45 transition"
          >
            <Paperclip className="h-3.5 w-3.5" />
            <input
              type="file"
              accept=".csv"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length > 0) onUploadCsvs(files);
              }}
            />
          </label>

          {datasets.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-white/50 bg-white/25 backdrop-blur-sm px-2.5 py-1 text-[11px] font-medium text-[#06303b]">
              <Database className="h-3 w-3 text-[#0e7490]" />
              <select
                aria-label="Active dataset"
                value={activeDatasetId || "all"}
                onChange={(e) =>
                  setActiveDatasetId(e.target.value === "all" ? null : e.target.value)
                }
                className="bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="all">All Tables ({datasets.length})</option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.table_name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Voice input"
            onClick={handleMic}
            className={`h-8 w-8 rounded-full flex items-center justify-center transition ${
              listening
                ? "bg-cyan-500/20 text-cyan-700 animate-pulse"
                : "text-[#3b6f7e] hover:text-[#06303b]"
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <button
            type="submit"
            aria-label="Send message"
            disabled={datasets.length === 0 || isStreaming || !input.trim()}
            className="h-9 w-9 rounded-full accent-gradient flex items-center justify-center text-white shadow-md hover:brightness-110 disabled:opacity-40 transition"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    </form>
  );
}
