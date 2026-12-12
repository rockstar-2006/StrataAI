"use client";

import Link from "next/link";
import { Bell, KeyRound, MessageSquare, Moon, Sparkles, Sun, Zap } from "lucide-react";
import { ActiveView, useAnalystStore } from "@/store/useAnalystStore";

interface TopPillNavbarProps {
  onOpenSettings: () => void;
}

const NAV_ITEMS: { id: ActiveView; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "chat", label: "AI Chat" },
  { id: "datasets", label: "Datasets" },
  { id: "help", label: "Help" },
];

export function TopPillNavbar({ onOpenSettings }: TopPillNavbarProps) {
  const { activeView, setActiveView, theme, toggleTheme, user } = useAnalystStore();

  return (
    <header className="w-full px-4 pt-1 pb-3 flex items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <Link
          href="/"
          aria-label="StrataAI Home"
          className="flex h-9 w-9 items-center justify-center rounded-xl accent-gradient text-white font-bold shadow-md"
        >
          <Sparkles className="h-4 w-4" />
        </Link>

        <nav
          aria-label="Primary Navigation"
          className="glass-panel rounded-full px-1.5 py-1 flex items-center gap-1"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`rounded-full px-4 py-1.5 text-[12px] font-medium transition ${
                  active
                    ? "accent-gradient text-white shadow-sm"
                    : "text-[#3b6f7e] hover:text-[#06303b]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="glass-panel rounded-full p-1 flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => theme === "dark" && toggleTheme()}
            aria-label="Light Mode"
            className={`h-7 w-7 rounded-full flex items-center justify-center transition ${
              theme === "light" ? "bg-[#0b4757] text-white" : "text-[#3b6f7e] hover:text-[#06303b]"
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => theme === "light" && toggleTheme()}
            aria-label="Dark Mode"
            className={`h-7 w-7 rounded-full flex items-center justify-center transition ${
              theme === "dark" ? "bg-[#0b4757] text-white" : "text-[#3b6f7e] hover:text-[#06303b]"
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="glass-panel rounded-full p-1 flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="LLM Settings"
            className="h-7 w-7 rounded-full flex items-center justify-center text-[#3b6f7e] hover:text-[#06303b] transition"
          >
            <KeyRound className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveView("chat")}
            aria-label="AI Chat"
            className="h-7 w-7 rounded-full flex items-center justify-center text-[#3b6f7e] hover:text-[#06303b] transition"
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Notifications"
            className="h-7 w-7 rounded-full flex items-center justify-center text-[#3b6f7e] hover:text-[#06303b] transition"
          >
            <Bell className="h-3.5 w-3.5" />
          </button>
        </div>

        {user && (
          <div
            title="Available analysis credits (1 credit per SQL/Chat, 2 per Anomaly/Forecast)"
            className="hidden sm:flex items-center gap-1.5 glass-panel rounded-full px-3 py-1.5 text-[11px] font-bold text-[#04242e]"
          >
            <Zap className="h-3.5 w-3.5 text-amber-500" />
            <span>{user.credits ?? 250} credits</span>
          </div>
        )}

        <Link
          href="/auth"
          title={user ? `${user.full_name} (${user.email})` : "Sign In with Google"}
          className="h-9 w-9 rounded-full accent-gradient flex items-center justify-center text-xs font-bold text-white shadow-md overflow-hidden"
        >
          {user?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatar_url} alt={user.full_name} className="h-full w-full object-cover" />
          ) : user ? (
            user.full_name.charAt(0).toUpperCase()
          ) : (
            "G"
          )}
        </Link>
      </div>
    </header>
  );
}
