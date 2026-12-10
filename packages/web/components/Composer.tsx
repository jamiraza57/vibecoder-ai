"use client";

import { useState, KeyboardEvent } from "react";

export function Composer({ onSend, disabled }: { onSend: (text: string) => void; disabled: boolean }) {
  const [value, setValue] = useState("");

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue("");
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const canSend = !disabled && value.trim().length > 0;

  return (
    <div className="glow-ring flex items-end gap-2 rounded-2xl border border-ink-border bg-ink-raised p-2 pl-4 shadow-xl shadow-black/20 transition-shadow">
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        placeholder={disabled ? "Jami is working…" : "Message Jami.ai…"}
        rows={1}
        className="max-h-40 min-h-[2.25rem] flex-1 resize-none self-center overflow-hidden bg-transparent py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600 placeholder:truncate outline-none disabled:opacity-60"
      />
      <button
        onClick={submit}
        disabled={!canSend}
        aria-label="Send message"
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all active:scale-90 ${
          canSend
            ? "animate-gradient-x bg-aurora bg-200% text-white shadow-md shadow-accent-fuchsia/30"
            : "bg-ink-elevated text-zinc-600"
        }`}
      >
        {disabled ? (
          <span className="flex gap-0.5">
            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-current [animation-delay:-0.2s]" />
            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-current [animation-delay:-0.1s]" />
            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-current" />
          </span>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        )}
      </button>
    </div>
  );
}
