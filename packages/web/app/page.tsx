"use client";

import { useEffect, useRef, useState } from "react";
import type { Settings } from "@/components/SettingsBar";
import { Sidebar } from "@/components/Sidebar";
import { Composer } from "@/components/Composer";
import { ActivityLog } from "@/components/ActivityLog";
import { ConfirmBanner } from "@/components/ConfirmBanner";
import type { ChatTurn } from "@/lib/types";

const SETTINGS_KEY = "vibecoder.settings";
const SESSION_KEY = "vibecoder.sessionId";

function loadSettings(): Settings {
  if (typeof window === "undefined") return { workspace: "", model: "", checkpoint: false, autoApprove: [] };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // fall through to defaults
  }
  return { workspace: "", model: "", checkpoint: false, autoApprove: [] };
}

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  let id = window.localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export default function Page() {
  const [settings, setSettings] = useState<Settings>(loadSettings());
  const [sessionId, setSessionId] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSessionId(getOrCreateSessionId());
  }, []);

  useEffect(() => {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  function updateTurn(id: string, patch: Partial<ChatTurn>) {
    setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }

  function appendEvent(id: string, event: ChatTurn["events"][number]) {
    setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, events: [...t.events, event] } : t)));
  }

  async function handleSend(task: string) {
    if (!settings.workspace.trim()) {
      alert("Set a workspace path first (sidebar) — it's the directory the agent will read/write/run commands in.");
      return;
    }

    const turnId = crypto.randomUUID();
    const turn: ChatTurn = { id: turnId, userText: task, events: [], pendingConfirm: null, streaming: true };
    setTurns((prev) => [...prev, turn]);
    setBusy(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          workspace: settings.workspace,
          model: settings.model || undefined,
          task,
          checkpoint: settings.checkpoint,
          autoApprove: settings.autoApprove,
        }),
      });

      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => "");
        updateTurn(turnId, { error: text || `Request failed (${res.status})`, streaming: false });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, newlineIndex);
          buffer = buffer.slice(newlineIndex + 1);
          if (!line.trim()) continue;

          const event = JSON.parse(line);

          switch (event.type) {
            case "assistant_text":
              appendEvent(turnId, { type: "assistant_text", text: event.text });
              break;
            case "tool_call_start":
              appendEvent(turnId, { type: "tool_call_start", toolName: event.toolName, input: event.input });
              break;
            case "tool_call_end":
              appendEvent(turnId, { type: "tool_call_end", toolName: event.toolName, ok: event.ok, summary: event.summary });
              break;
            case "loop_protection":
              appendEvent(turnId, { type: "loop_protection", reason: event.reason });
              break;
            case "confirm_request":
              updateTurn(turnId, { pendingConfirm: { confirmId: event.confirmId, message: event.message } });
              break;
            case "run_complete":
              updateTurn(turnId, {
                finalText: event.finalText,
                state: event.state,
                failureReason: event.failureReason,
                pendingConfirm: null,
              });
              break;
            case "error":
              updateTurn(turnId, { error: event.message, pendingConfirm: null });
              break;
          }
        }
      }
    } catch (err) {
      updateTurn(turnId, { error: (err as Error).message });
    } finally {
      updateTurn(turnId, { streaming: false });
      setBusy(false);
    }
  }

  async function handleConfirmAnswer(turnId: string, confirmId: string, approved: boolean) {
    updateTurn(turnId, { pendingConfirm: null });
    try {
      await fetch("/api/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmId, approved }),
      });
    } catch {
      // The stream itself will surface any resulting failure via a subsequent event.
    }
  }

  function newChat() {
    const id = crypto.randomUUID();
    window.localStorage.setItem(SESSION_KEY, id);
    setSessionId(id);
    setTurns([]);
    setSidebarOpen(false);
  }

  return (
    <div className="flex h-screen bg-ink">
      <Sidebar
        settings={settings}
        onChange={setSettings}
        disabled={busy}
        onNewChat={newChat}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <div className="flex items-center gap-3 border-b border-ink-border bg-ink-raised px-3 py-2.5 md:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-ink-elevated"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <span className="text-gradient text-base font-semibold">Jami.ai</span>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto flex max-w-3xl flex-col gap-5">
            {turns.length === 0 && (
              <div className="relative mt-[12vh] flex flex-col items-center text-center">
                <div className="aurora-blob -z-10 h-56 w-56 bg-accent-violet animate-blob" />
                <div className="aurora-blob -z-10 left-1/2 h-40 w-40 -translate-x-[60%] bg-accent-cyan animate-blob [animation-delay:2s]" />
                <h1 className="text-gradient animate-gradient-x bg-200% text-3xl font-semibold">Hey, I&apos;m Jami</h1>
                <p className="mt-3 max-w-sm text-sm text-zinc-500">
                  Set a workspace in the sidebar, then describe a task — e.g. &ldquo;Find why the login API fails and fix it. Run the tests.&rdquo;
                </p>
              </div>
            )}

            {turns.map((turn) => (
              <div key={turn.id} className="flex animate-fade-in-up flex-col gap-2.5">
                <div className="ml-auto max-w-[80%] rounded-2xl bg-aurora px-4 py-2.5 text-sm font-medium text-white shadow-md shadow-accent-violet/20">
                  {turn.userText}
                </div>

                <ActivityLog events={turn.events} />

                {turn.pendingConfirm && (
                  <ConfirmBanner
                    message={turn.pendingConfirm.message}
                    busy={false}
                    onAnswer={(approved) => handleConfirmAnswer(turn.id, turn.pendingConfirm!.confirmId, approved)}
                  />
                )}

                {turn.finalText && (
                  <div className="max-w-[85%] animate-fade-in-up whitespace-pre-wrap rounded-2xl border border-ink-border bg-ink-raised px-4 py-3 text-sm leading-relaxed text-zinc-100">
                    {turn.finalText}
                  </div>
                )}

                {turn.state === "FAILED" && (
                  <div className="max-w-[85%] rounded-xl border border-rose-500/30 bg-rose-500/[0.08] px-3.5 py-2.5 text-sm text-rose-300">
                    Run failed: {turn.failureReason}
                  </div>
                )}

                {turn.error && (
                  <div className="max-w-[85%] rounded-xl border border-rose-500/30 bg-rose-500/[0.08] px-3.5 py-2.5 text-sm text-rose-300">
                    Error: {turn.error}
                  </div>
                )}

                {turn.streaming && !turn.pendingConfirm && (
                  <div className="flex items-center gap-2 pl-1 text-xs text-zinc-500">
                    <span className="flex gap-1">
                      <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-accent-fuchsia [animation-delay:-0.2s]" />
                      <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-accent-fuchsia [animation-delay:-0.1s]" />
                      <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-accent-fuchsia" />
                    </span>
                    Jami is working…
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="mx-auto w-full max-w-3xl px-4 pb-4">
          <Composer onSend={handleSend} disabled={busy} />
        </div>
      </div>
    </div>
  );
}
