"use client";

import { useState } from "react";
import { Database, Loader2, PlugZap } from "lucide-react";

interface DatabaseConnectCardProps {
  onConnect: (connectionUrl: string) => Promise<void>;
  isConnecting: boolean;
}

export function DatabaseConnectCard({ onConnect, isConnecting }: DatabaseConnectCardProps) {
  const [url, setUrl] = useState("");
  const [expanded, setExpanded] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || isConnecting) return;
    await onConnect(url.trim());
    setUrl("");
  };

  return (
    <div className="glass-panel rounded-3xl p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-cyan-50 text-[#0e7490] border border-cyan-200">
            <Database className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-[#06303b]">
              Connect External Database (Read-Only)
            </h3>
            <p className="text-[11px] text-[#3b6f7e]">
              Import tables from PostgreSQL or SQLite and join them with uploaded CSVs
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0b4757] hover:border-cyan-400 transition"
        >
          {expanded ? "Hide" : "Connect DB"}
        </button>
      </div>

      {expanded && (
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="postgresql://user:pass@host:5432/dbname  or  sqlite:///./local_analyst.db"
            className="flex-1 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-mono text-[#06303b] focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isConnecting || !url.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-full accent-gradient px-5 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-40 transition shrink-0"
          >
            {isConnecting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <PlugZap className="h-3.5 w-3.5" />
            )}
            Import Tables
          </button>
        </form>
      )}
    </div>
  );
}
