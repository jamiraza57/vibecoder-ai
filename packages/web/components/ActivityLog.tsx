"use client";

import type { ActivityEvent } from "@/lib/types";

function ToolCallLine({ event }: { event: Extract<ActivityEvent, { type: "tool_call_start" }> }) {
  const argsPreview = Object.entries(event.input)
    .map(([k, v]) => `${k}: ${typeof v === "string" ? JSON.stringify(v.length > 60 ? v.slice(0, 60) + "…" : v) : JSON.stringify(v)}`)
    .join(", ");
  return (
    <div className="flex items-start gap-2 text-sm text-zinc-400">
      <span className="text-cyan-400">●</span>
      <span className="mono">
        <span className="text-zinc-200">{event.toolName}</span>
        {argsPreview ? <span className="text-zinc-500">({argsPreview})</span> : null}
      </span>
    </div>
  );
}

function ToolResultLine({ event }: { event: Extract<ActivityEvent, { type: "tool_call_end" }> }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <span className={event.ok ? "text-emerald-400" : "text-red-400"}>{event.ok ? "✓" : "✗"}</span>
      <span className="mono text-zinc-400">
        <span className="text-zinc-300">{event.toolName}</span>: {event.summary || (event.ok ? "done" : "failed")}
      </span>
    </div>
  );
}

export function ActivityLog({ events }: { events: ActivityEvent[] }) {
  if (!events.length) return null;
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-surface-border bg-surface-raised/50 px-3 py-2.5">
      {events.map((event, i) => {
        if (event.type === "tool_call_start") return <ToolCallLine key={i} event={event} />;
        if (event.type === "tool_call_end") return <ToolResultLine key={i} event={event} />;
        if (event.type === "loop_protection") {
          return (
            <div key={i} className="text-sm text-amber-400">
              ⚠ {event.reason}
            </div>
          );
        }
        // Intermediate assistant_text (the model narrating before/between tool calls) — shown dimmed, inline.
        return (
          <div key={i} className="whitespace-pre-wrap text-sm italic text-zinc-500">
            {event.text}
          </div>
        );
      })}
    </div>
  );
}
