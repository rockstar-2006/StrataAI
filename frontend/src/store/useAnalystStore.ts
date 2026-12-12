import { create } from "zustand";
import {
  ChatMessage,
  DatasetOut,
  JoinSuggestion,
  SessionSummary,
  UserProfile,
} from "@/types/analyst";

export type ActiveView = "dashboard" | "chat" | "datasets" | "reports" | "insights" | "help";
export type AnalysisTab = "chart" | "table" | "code" | "reasoning" | "anomalies";

interface AnalystState {
  theme: "dark" | "light";
  toggleTheme: () => void;

  activeView: ActiveView;
  setActiveView: (v: ActiveView) => void;

  user: UserProfile | null;
  setUser: (u: UserProfile | null) => void;

  sessions: SessionSummary[];
  setSessions: (s: SessionSummary[]) => void;

  sessionId: string | null;
  setSessionId: (id: string | null) => void;

  datasets: DatasetOut[];
  setDatasets: (d: DatasetOut[]) => void;
  joins: JoinSuggestion[];
  setJoins: (j: JoinSuggestion[]) => void;
  activeDatasetId: string | null;
  setActiveDatasetId: (id: string | null) => void;

  messages: ChatMessage[];
  setMessages: (m: ChatMessage[]) => void;
  appendMessage: (m: ChatMessage) => void;

  // Analysis Drawer
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  drawerTab: AnalysisTab;
  setDrawerTab: (tab: AnalysisTab) => void;
  selectedMessage: ChatMessage | null;
  openAnalysisFor: (msg: ChatMessage, tab?: AnalysisTab) => void;
}

export const useAnalystStore = create<AnalystState>((set) => ({
  theme: "light",
  toggleTheme: () =>
    set((s) => {
      const next = s.theme === "light" ? "dark" : "light";
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("dark", next === "dark");
      }
      return { theme: next };
    }),

  activeView: "chat",
  setActiveView: (activeView) => set({ activeView }),

  user: null,
  setUser: (user) => set({ user }),

  sessions: [],
  setSessions: (sessions) => set({ sessions }),

  sessionId: null,
  setSessionId: (sessionId) => set({ sessionId }),

  datasets: [],
  setDatasets: (datasets) => set({ datasets }),
  joins: [],
  setJoins: (joins) => set({ joins }),
  activeDatasetId: null,
  setActiveDatasetId: (activeDatasetId) => set({ activeDatasetId }),

  messages: [],
  setMessages: (messages) => set({ messages }),
  appendMessage: (m) => set((s) => ({ messages: [...s.messages, m] })),

  drawerOpen: false,
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  drawerTab: "code",
  setDrawerTab: (drawerTab) => set({ drawerTab }),
  selectedMessage: null,
  openAnalysisFor: (msg, tab = "code") =>
    set({ selectedMessage: msg, drawerTab: tab, drawerOpen: true }),
}));
