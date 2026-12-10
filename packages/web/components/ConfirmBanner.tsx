"use client";

interface Props {
  message: string;
  onAnswer: (approved: boolean) => void;
  busy: boolean;
}

export function ConfirmBanner({ message, onAnswer, busy }: Props) {
  return (
    <div className="flex animate-fade-in-up flex-col gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-3.5 py-3">
      <div className="flex items-start gap-2 text-sm text-amber-200">
        <span className="mt-0.5 text-base">⚠</span>
        <span>{message}</span>
      </div>
      <div className="flex gap-2">
        <button
          disabled={busy}
          onClick={() => onAnswer(true)}
          className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-sm font-medium text-black transition-transform hover:bg-amber-400 active:scale-95 disabled:opacity-50"
        >
          Approve
        </button>
        <button
          disabled={busy}
          onClick={() => onAnswer(false)}
          className="rounded-lg border border-ink-border px-3.5 py-1.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-ink-elevated disabled:opacity-50"
        >
          Deny
        </button>
      </div>
    </div>
  );
}
