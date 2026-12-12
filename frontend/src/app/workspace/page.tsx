"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import gsap from "gsap";
import {
  createSession,
  deleteSession,
  fetchCurrentUser,
  getExportMarkdownUrl,
  getMessages,
  listDatasets,
  listSessions,
  renameSession,
  sendMessageFeedback,
  setStoredToken,
  streamChat,
  uploadDatasets,
} from "@/lib/api";
import { ChatMessage } from "@/types/analyst";
import { useAnalystStore } from "@/store/useAnalystStore";
import { TopPillNavbar } from "@/components/shell/TopPillNavbar";
import { LeftIconRail } from "@/components/shell/LeftIconRail";
import { HistoryRightPanel } from "@/components/shell/HistoryRightPanel";
import { AquariumCanvas } from "@/components/ui/AquariumCanvas";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { AnalysisDrawer } from "@/components/analysis/AnalysisDrawer";
import { DatasetUploadModal } from "@/components/datasets/DatasetUploadModal";
import { LlmSettingsModal } from "@/components/workspace/LlmSettingsModal";
import { ExecutiveDashboard } from "@/components/workspace/ExecutiveDashboard";
import { UploadDropzone } from "@/components/workspace/UploadDropzone";
import { DatabaseConnectCard } from "@/components/workspace/DatabaseConnectCard";
import { DataQualityCard } from "@/components/workspace/DataQualityCard";
import { connectExternalDatabase } from "@/lib/api";

function WorkspaceInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPrompt = searchParams.get("prompt");
  const initialView = searchParams.get("view") as "dashboard" | "chat" | "datasets" | null;

  const {
    activeView,
    setActiveView,
    setUser,
    sessions,
    setSessions,
    sessionId,
    setSessionId,
    datasets,
    setDatasets,
    setJoins,
    activeDatasetId,
    messages,
    setMessages,
    appendMessage,
  } = useAnalystStore();

  const [isUploading, setIsUploading] = useState(false);
  const [isConnectingDb, setIsConnectingDb] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [liveStep, setLiveStep] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialView && ["dashboard", "chat", "datasets"].includes(initialView)) {
      setActiveView(initialView);
    }
  }, [initialView, setActiveView]);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".gsap-shell-zone", {
        opacity: 0,
        y: 12,
        duration: 0.45,
        stagger: 0.06,
        ease: "power3.out",
        clearProps: "transform",
      });
    }, shellRef);
    return () => ctx.revert();
  }, []);

  const loadSessionData = useCallback(
    async (id: string) => {
      setSessionId(id);
      try {
        const [dsRes, msgRes] = await Promise.all([listDatasets(id), getMessages(id)]);
        setDatasets(dsRes.datasets);
        setJoins(dsRes.suggested_joins);
        setMessages(msgRes);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : "Failed to load session.");
      }
    },
    [setDatasets, setJoins, setMessages, setSessionId]
  );

  const refreshSessions = useCallback(async () => {
    const list = await listSessions();
    setSessions(list);
    return list;
  }, [setSessions]);

  useEffect(() => {
    (async () => {
      try {
        const currentUser = await fetchCurrentUser();
        if (!currentUser) {
          router.replace("/auth");
          return;
        }
        setUser(currentUser);
        const existing = await refreshSessions();
        if (existing.length > 0 && !initialPrompt) {
          await loadSessionData(existing[0].id);
        } else {
          const created = await createSession("New Data Analysis");
          await refreshSessions();
          setSessionId(created.id);
        }
      } catch {
        setErrorBanner(
          "Backend API is not reachable at http://localhost:8000. Start uvicorn to upload and analyze CSVs."
        );
      }
    })();
  }, [initialPrompt, loadSessionData, refreshSessions, router, setSessionId, setUser]);

  const handleNewChat = async () => {
    const created = await createSession(`Analysis ${sessions.length + 1}`);
    await refreshSessions();
    setSessionId(created.id);
    setDatasets([]);
    setJoins([]);
    setMessages([]);
    setActiveView("chat");
  };

  const handleRenameSession = async (id: string, title: string) => {
    await renameSession(id, title);
    await refreshSessions();
  };

  const handleDeleteSession = async (id: string) => {
    await deleteSession(id);
    const updated = await refreshSessions();
    if (id === sessionId && updated.length > 0) {
      await loadSessionData(updated[0].id);
    } else if (updated.length === 0) {
      await handleNewChat();
    }
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    handleNewChat();
  };

  const handleUpload = async (files: File[]) => {
    if (!sessionId) return;
    setErrorBanner(null);
    setIsUploading(true);
    try {
      const res = await uploadDatasets(sessionId, files);
      setDatasets([...datasets, ...res.datasets]);
      setJoins(res.suggested_joins);
      await refreshSessions();
      if (initialPrompt && messages.length === 0) {
        await handleSend(initialPrompt);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleConnectDb = async (connectionUrl: string) => {
    if (!sessionId) return;
    setErrorBanner(null);
    setIsConnectingDb(true);
    try {
      const res = await connectExternalDatabase(sessionId, connectionUrl);
      setDatasets([...datasets, ...res.datasets]);
      setJoins(res.suggested_joins);
      await refreshSessions();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Database connection failed.");
    } finally {
      setIsConnectingDb(false);
    }
  };

  const handleSend = async (prompt: string) => {
    if (!sessionId || isStreaming) return;
    window.dispatchEvent(new Event("aquarium:gulp"));
    setErrorBanner(null);
    const optimisticUser: ChatMessage = {
      id: `local-${Date.now()}`,
      session_id: sessionId,
      role: "user",
      content: prompt,
      reasoning_steps: [],
      created_at: new Date().toISOString(),
    };
    appendMessage(optimisticUser);
    setIsStreaming(true);
    setLiveStep("Analyzing schema & executing DuckDB query...");

    await streamChat(
      sessionId,
      prompt,
      {
        onStatus: (_step, message) => setLiveStep(message),
        onResult: (assistantMsg) => {
          appendMessage(assistantMsg);
          refreshSessions();
        },
        onError: (err) => setErrorBanner(err),
        onDone: () => {
          setIsStreaming(false);
          setLiveStep(null);
          fetchCurrentUser()
            .then((u) => {
              if (u) setUser(u);
            })
            .catch(() => {});
        },
      },
      activeDatasetId
    );
  };

  const handleRegenerate = (assistantMsg: ChatMessage) => {
    const idx = messages.findIndex((m) => m.id === assistantMsg.id);
    if (idx > 0) {
      const prevUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === "user");
      if (prevUser) handleSend(prevUser.content);
    }
  };

  const handleFeedback = async (msgId: string, rating: "up" | "down") => {
    if (!sessionId || msgId.startsWith("local-")) return;
    await sendMessageFeedback(sessionId, msgId, rating);
  };

  const handleExportReport = () => {
    if (sessionId) {
      window.open(getExportMarkdownUrl(sessionId), "_blank");
    }
  };

  return (
    <div ref={shellRef} className="h-screen p-2 sm:p-4 relative overflow-hidden flex">
      <AquariumCanvas />
      <div className="rounded-[28px] flex-1 min-h-0 flex flex-col relative z-10 overflow-hidden">
        <div className="gsap-shell-zone shrink-0">
          <TopPillNavbar onOpenSettings={() => setSettingsOpen(true)} />
        </div>

        <div className="gsap-shell-zone flex-1 min-h-0 flex gap-4 px-4 pb-4 overflow-hidden">
        <LeftIconRail
          onOpenSettings={() => setSettingsOpen(true)}
          onExportReport={handleExportReport}
          onLogout={handleLogout}
        />

        <main
          className={`flex-1 min-w-0 min-h-0 flex flex-col ${
            activeView === "chat" ? "overflow-hidden" : "overflow-y-auto pr-1"
          }`}
        >
          {errorBanner && (
            <div
              role="alert"
              className="mb-3 shrink-0 flex items-center justify-between gap-3 rounded-2xl border border-rose-400/80 bg-rose-50/95 dark:bg-rose-950/90 backdrop-blur-md px-4 py-3 text-xs font-semibold text-rose-900 dark:text-rose-100 shadow-md"
            >
              <span>⚠ {errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                aria-label="Dismiss error"
                className="rounded-full px-2 py-0.5 text-[11px] font-bold hover:bg-rose-200/60 dark:hover:bg-rose-800/60 transition"
              >
                ✕
              </button>
            </div>
          )}

          {activeView === "chat" && (
            <ChatPanel
              isStreaming={isStreaming}
              liveStep={liveStep}
              onSend={handleSend}
              onRegenerate={handleRegenerate}
              onFeedback={handleFeedback}
              onUploadCsvs={handleUpload}
              onOpenUploadModal={() => setUploadModalOpen(true)}
            />
          )}

          {activeView === "dashboard" && sessionId && (
            <div className="glass-panel rounded-[26px] p-6 h-[calc(100vh-5.5rem)] overflow-y-auto">
              <ExecutiveDashboard sessionId={sessionId} hasDatasets={datasets.length > 0} />
            </div>
          )}

          {activeView === "datasets" && (
            <div className="glass-panel rounded-[26px] p-6 h-[calc(100vh-5.5rem)] overflow-y-auto space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#06303b]">Datasets &amp; Quality Audit</h2>
                <button
                  type="button"
                  onClick={() => setUploadModalOpen(true)}
                  className="rounded-full accent-gradient px-4 py-1.5 text-xs font-semibold text-white shadow-sm"
                >
                  Preview 50 Rows
                </button>
              </div>
              <UploadDropzone onUpload={handleUpload} isUploading={isUploading} />
              <DatabaseConnectCard onConnect={handleConnectDb} isConnecting={isConnectingDb} />
              <DataQualityCard datasets={datasets} joins={useAnalystStore.getState().joins} />
            </div>
          )}

          {(activeView === "help" || activeView === "insights") && (
            <div className="glass-panel rounded-[26px] p-6 h-[calc(100vh-5.5rem)] overflow-y-auto space-y-3 text-sm text-[#06303b]">
              <h2 className="text-base font-bold">How to Use StrataAI</h2>
              <p className="text-xs text-[#3b6f7e]">
                1. Upload one or more CSV files using the <strong>+</strong> icon in the Aquarium or Composer.
              </p>
              <p className="text-xs text-[#3b6f7e]">
                2. Ask natural language questions—e.g. &ldquo;Which region generated the highest revenue?&rdquo; or &ldquo;Detect anomalies in the dataset&rdquo;.
              </p>
              <p className="text-xs text-[#3b6f7e]">
                3. Click <strong>Open Analysis Drawer</strong> on any response to inspect Charts, Data Tables, DuckDB SQL / Pandas Code, Reasoning, and Anomalies.
              </p>
            </div>
          )}
        </main>

        <HistoryRightPanel
          onNewChat={handleNewChat}
          onSelectSession={loadSessionData}
          onRenameSession={handleRenameSession}
          onDeleteSession={handleDeleteSession}
        />
        </div>
      </div>

      <AnalysisDrawer />
      <DatasetUploadModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        onUpload={handleUpload}
        isUploading={isUploading}
      />
      <LlmSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      </div>
  );
}

export default function WorkspacePage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <WorkspaceInner />
    </Suspense>
  );
}
