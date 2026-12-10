"use client";

import { SettingsBar, type Settings } from "@/components/SettingsBar";

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  disabled: boolean;
  onNewChat: () => void;
  open: boolean;
  onClose: () => void;
}

export function Sidebar({ settings, onChange, disabled, onNewChat, open, onClose }: Props) {
  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-20 bg-black/60 backdrop-blur-sm md:hidden"
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-72 shrink-0 flex-col border-r border-ink-border bg-ink-raised transition-transform duration-300 ease-out md:static md:z-auto md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand */}
        <div className="relative overflow-hidden px-5 py-5">
          <div className="aurora-blob -left-6 -top-10 h-28 w-28 bg-accent-violet animate-blob" />
          <div className="aurora-blob -right-8 top-2 h-20 w-20 bg-accent-cyan animate-blob [animation-delay:3s]" />
          <div className="relative flex items-center gap-2.5">
            <div className="h-8 w-8 shrink-0 animate-gradient-x rounded-xl bg-aurora bg-200% shadow-lg shadow-accent-violet/20" />
            <div>
              <div className="text-gradient animate-gradient-x bg-200% text-lg font-semibold leading-none">Jami.ai</div>
              <div className="mt-1 text-[11px] leading-none text-zinc-500">autonomous coding agent</div>
            </div>
          </div>
        </div>

        <div className="px-4">
          <button
            onClick={onNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-ink-border bg-ink px-3 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:border-accent-violet/50 hover:bg-ink-elevated active:scale-[0.98]"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New chat
          </button>
        </div>

        <div className="mt-5 flex-1 overflow-y-auto px-4 pb-4">
          <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">Settings</div>
          <div className="mt-3">
            <SettingsBar settings={settings} onChange={onChange} disabled={disabled} />
          </div>
        </div>

        <div className="border-t border-ink-border px-4 py-3">
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-300/90">
            ⚠ Local dev tool only — no auth. Don&apos;t expose this to a public URL.
          </div>
        </div>
      </aside>
    </>
  );
}
