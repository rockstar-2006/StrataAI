"use client";

import {
  BarChart3,
  ChevronDown,
  Database,
  FileText,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Settings,
} from "lucide-react";
import { ActiveView, useAnalystStore } from "@/store/useAnalystStore";

interface LeftIconRailProps {
  onOpenSettings: () => void;
  onExportReport: () => void;
  onLogout: () => void;
}

export function LeftIconRail({
  onOpenSettings,
  onExportReport,
  onLogout,
}: LeftIconRailProps) {
  const { activeView, setActiveView } = useAnalystStore();

  const items: { id: ActiveView; label: string; icon: typeof LayoutDashboard }[] = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "chat", label: "Charts & AI Chat", icon: BarChart3 },
    { id: "datasets", label: "Datasets", icon: Database },
    { id: "reports", label: "Reports", icon: FileText },
    { id: "insights", label: "Insights", icon: Lightbulb },
  ];

  return (
    <aside
      aria-label="Sidebar Icon Rail"
      className="hidden md:flex w-14 shrink-0 flex-col items-center justify-between py-2"
    >
      <div className="flex flex-col items-center gap-2.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              title={item.label}
              onClick={() => {
                if (item.id === "reports") {
                  onExportReport();
                } else {
                  setActiveView(item.id);
                }
              }}
              className={`h-10 w-10 rounded-full flex items-center justify-center transition ${
                active
                  ? "accent-gradient text-white shadow-md"
                  : "glass-panel text-[#3b6f7e] hover:text-[#06303b]"
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}

        <div className="pt-1 text-[#3b6f7e]">
          <ChevronDown className="h-3.5 w-3.5" />
        </div>
      </div>

      <div className="flex flex-col items-center gap-2.5">
        <button
          type="button"
          aria-label="Settings"
          title="LLM & API Key Settings"
          onClick={onOpenSettings}
          className="h-10 w-10 rounded-full glass-panel flex items-center justify-center text-[#3b6f7e] hover:text-[#06303b] transition"
        >
          <Settings className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Logout"
          title="Sign Out"
          onClick={onLogout}
          className="h-10 w-10 rounded-full glass-panel flex items-center justify-center text-[#3b6f7e] hover:text-rose-500 transition"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
