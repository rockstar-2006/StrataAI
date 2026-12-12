"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, KeyRound, Loader2, X, XCircle } from "lucide-react";
import {
  getStoredLlmConfig,
  LlmConfig,
  setStoredLlmConfig,
  testLlmConnection,
} from "@/lib/api";

interface LlmSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const DEFAULT_MODELS: Record<LlmConfig["provider"], string> = {
  groq: "llama-3.3-70b-versatile",
  openai: "gpt-4o-mini",
  gemini: "gemini-2.5-flash",
  anthropic: "claude-3-5-sonnet-latest",
};

export function LlmSettingsModal({ open, onClose }: LlmSettingsModalProps) {
  const [provider, setProvider] = useState<LlmConfig["provider"]>("groq");
  const [model, setModel] = useState("llama-3.3-70b-versatile");
  const [apiKey, setApiKey] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    latency_ms?: number;
    error?: string;
  } | null>(null);

  useEffect(() => {
    const saved = getStoredLlmConfig();
    if (saved) {
      setProvider(saved.provider);
      setModel(saved.model);
      setApiKey(saved.apiKey);
    }
  }, [open]);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testLlmConnection({ provider, model, apiKey });
      setTestResult(res);
    } catch (err) {
      setTestResult({ ok: false, error: err instanceof Error ? err.message : "Test failed" });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    setStoredLlmConfig({ provider, model: model.trim(), apiKey: apiKey.trim() });
    onClose();
  };

  const handleClear = () => {
    setStoredLlmConfig(null);
    setApiKey("");
    setTestResult(null);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            className="w-full max-w-md glass-panel rounded-[26px] p-6"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/70">
              <div className="flex items-center gap-2 font-bold text-sm text-[#06303b]">
                <KeyRound className="h-4 w-4 text-[#0e7490]" />
                LLM Provider &amp; Model Settings
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-7 w-7 rounded-full border border-slate-200 bg-white flex items-center justify-center text-[#3b6f7e] hover:text-[#06303b]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#06303b] mb-1.5">Provider</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(["groq", "openai", "gemini", "anthropic"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setProvider(p);
                        setModel(DEFAULT_MODELS[p]);
                        setTestResult(null);
                      }}
                      className={`rounded-full py-2 font-semibold capitalize border transition ${
                        provider === p
                          ? "accent-gradient text-white border-transparent shadow-sm"
                          : "bg-white text-[#3b6f7e] border-slate-200 hover:border-cyan-400"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#06303b] mb-1">
                  Model Name (manual)
                </label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-mono text-[#06303b] focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#06303b] mb-1">API Key</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Paste API key (stored locally in browser)"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-mono text-[#06303b] focus:border-cyan-500 focus:outline-none"
                />
              </div>

              {testResult && (
                <div
                  className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 ${
                    testResult.ok
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  )}
                  <span className="break-all">
                    {testResult.ok
                      ? `Connected! Verified in ${testResult.latency_ms}ms`
                      : testResult.error}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-slate-200/70">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing || !model.trim() || !apiKey.trim()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 font-semibold text-[#0b4757] hover:border-cyan-400 disabled:opacity-40 transition"
                >
                  {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Test Connection
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClear}
                    className="rounded-full px-3 py-2 text-[#3b6f7e] hover:text-[#06303b]"
                  >
                    Use .env
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!model.trim() || !apiKey.trim()}
                    className="rounded-full accent-gradient px-5 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-40 transition"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
