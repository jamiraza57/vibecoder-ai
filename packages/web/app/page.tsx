"use client";

import { useEffect, useRef, useState } from "react";
import { SettingsBar, type Settings } from "@/components/SettingsBar";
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
      alert("Set a workspace path first (top bar) — it's the directory the agent will read/write/run commands in.");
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
  }

  return (
    <div className="flex h-screen flex-col">
      <div className="flex items-center justify-between border-b border-surface-border bg-surface-raised px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-lg font-semibold">VibeCoder AI</span>
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300">local dev tool — don&apos;t expose publicly</span>
        </div>
        <button onClick={newChat} className="rounded-md border border-surface-border px-3 py-1 text-sm text-zinc-300 hover:bg-surface">
          New chat
        </button>
      </div>

      <SettingsBar settings={settings} onChange={setSettings} disabled={busy} />

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          {turns.length === 0 && (
            <div className="mt-16 text-center text-zinc-500">
              Set a workspace above, then describe a task — e.g. &quot;Find why the login API fails and fix it. Run the tests.&quot;
            </div>
          )}

          {turns.map((turn) => (
            <div key={turn.id} className="flex flex-col gap-2">
              <div className="ml-auto max-w-[80%] rounded-2xl bg-cyan-600 px-4 py-2 text-sm text-white">{turn.userText}</div>

              <ActivityLog events={turn.events} />

              {turn.pendingConfirm && (
                <ConfirmBanner
                  message={turn.pendingConfirm.message}
                  busy={false}
                  onAnswer={(approved) => handleConfirmAnswer(turn.id, turn.pendingConfirm!.confirmId, approved)}
                />
              )}

              {turn.finalText && (
                <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-surface-raised px-4 py-2.5 text-sm text-zinc-100">
                  {turn.finalText}
                </div>
              )}

              {turn.state === "FAILED" && (
                <div className="max-w-[85%] rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                  Run failed: {turn.failureReason}
                </div>
              )}

              {turn.error && (
                <div className="max-w-[85%] rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                  Error: {turn.error}
                </div>
              )}

              {turn.streaming && !turn.pendingConfirm && (
                <div className="text-xs text-zinc-500">working…</div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl">
        <Composer onSend={handleSend} disabled={busy} />
      </div>
    </div>
  );
}
