"use client";

import { useMemo, useState } from "react";
import { Check, MessageCircle, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { SessionSummary } from "@/types/analyst";
import { useAnalystStore } from "@/store/useAnalystStore";

interface HistoryRightPanelProps {
  onNewChat: () => void;
  onSelectSession: (id: string) => void;
  onRenameSession: (id: string, newTitle: string) => void;
  onDeleteSession: (id: string) => void;
}

function getBucket(isoDate: string): "Today" | "5 Days Ago" | "7 Days Ago" {
  const diffDays = Math.floor(
    (Date.now() - new Date(isoDate).getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays <= 1) return "Today";
  if (diffDays <= 5) return "5 Days Ago";
  return "7 Days Ago";
}

export function HistoryRightPanel({
  onNewChat,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
}: HistoryRightPanelProps) {
  const { sessions, sessionId } = useAnalystStore();
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");

  const grouped = useMemo(() => {
    const filtered = sessions.filter((s) =>
      s.title.toLowerCase().includes(search.toLowerCase())
    );
    const groups: Record<"Today" | "5 Days Ago" | "7 Days Ago", SessionSummary[]> = {
      Today: [],
      "5 Days Ago": [],
      "7 Days Ago": [],
    };
    filtered.forEach((s) => groups[getBucket(s.created_at)].push(s));
    return groups;
  }, [sessions, search]);

  return (
    <aside
      aria-label="History Chat"
      className="hidden lg:flex w-72 shrink-0 flex-col glass-panel rounded-[24px] p-4 h-full min-h-0 overflow-hidden"
    >
      <div className="shrink-0 flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold">History Chat</h2>
        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex items-center gap-1 rounded-full accent-gradient px-3 py-1 text-[11px] font-medium text-white shadow-sm hover:brightness-110 transition"
        >
          <Plus className="h-3 w-3" /> New Chat
        </button>
      </div>

      <div className="mt-3 flex items-center gap-2 rounded-full border border-white/45 bg-white/15 px-3 py-1.5 backdrop-blur-sm">
        <Search className="h-3 w-3 text-[#0b4757]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search history..."
          className="w-full bg-transparent text-[11px] text-[#06303b] placeholder-[#0b4757]/60 focus:outline-none"
        />
      </div>

      <div className="mt-4 flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
        {(["Today", "5 Days Ago", "7 Days Ago"] as const).map((bucket) => {
          const list = grouped[bucket];
          if (!list.length) return null;
          return (
            <div key={bucket}>
              <p className="text-[11px] font-medium text-[#0b4757]/75 mb-2 px-1">{bucket}</p>
              <div className="space-y-1.5">
                {list.map((s) => {
                  const active = s.id === sessionId;
                  const isEditing = editingId === s.id;
                  return (
                    <div
                      key={s.id}
                      onClick={() => !isEditing && onSelectSession(s.id)}
                      className={`group flex items-center justify-between gap-2 rounded-full border px-2.5 py-2 text-[11.5px] transition cursor-pointer ${
                        active
                          ? "border-white/75 bg-white/30 text-[#06303b] font-semibold shadow-sm"
                          : "border-white/35 bg-white/12 text-[#06303b]/80 hover:bg-white/25 hover:text-[#06303b]"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="h-5 w-5 rounded-full bg-white/30 border border-white/50 flex items-center justify-center shrink-0">
                          <MessageCircle className="h-3 w-3 text-[#0b4757]" />
                        </span>
                        {isEditing ? (
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && editTitle.trim()) {
                                onRenameSession(s.id, editTitle.trim());
                                setEditingId(null);
                              }
                            }}
                            autoFocus
                            className="w-full bg-transparent border-b border-cyan-600 text-xs focus:outline-none"
                          />
                        ) : (
                          <span className="truncate">{s.title}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition">
                        {isEditing ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (editTitle.trim()) onRenameSession(s.id, editTitle.trim());
                              setEditingId(null);
                            }}
                            className="p-1 text-emerald-600"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label="Rename chat"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingId(s.id);
                              setEditTitle(s.title);
                            }}
                            className="p-1 text-[#3b6f7e] hover:text-[#06303b]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                        {sessions.length > 1 && (
                          <button
                            type="button"
                            aria-label="Delete chat"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSession(s.id);
                            }}
                            className="p-1 text-[#3b6f7e] hover:text-rose-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
