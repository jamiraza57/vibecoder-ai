"use client";

interface Props {
  message: string;
  onAnswer: (approved: boolean) => void;
  busy: boolean;
}

export function ConfirmBanner({ message, onAnswer, busy }: Props) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5">
      <div className="text-sm text-amber-200">⚠ {message}</div>
      <div className="flex gap-2">
        <button
          disabled={busy}
          onClick={() => onAnswer(true)}
          className="rounded-md bg-amber-500 px-3 py-1 text-sm font-medium text-black hover:bg-amber-400 disabled:opacity-50"
        >
          Approve
        </button>
        <button
          disabled={busy}
          onClick={() => onAnswer(false)}
          className="rounded-md border border-surface-border px-3 py-1 text-sm font-medium text-zinc-300 hover:bg-surface-raised disabled:opacity-50"
        >
          Deny
        </button>
      </div>
    </div>
  );
}
