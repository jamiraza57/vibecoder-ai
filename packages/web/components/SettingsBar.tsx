"use client";

export interface Settings {
  workspace: string;
  model: string;
  checkpoint: boolean;
  autoApprove: string[];
}

const APPROVE_LEVELS = ["WRITE", "EXECUTE", "DESTRUCTIVE"] as const;

export function SettingsBar({ settings, onChange, disabled }: { settings: Settings; onChange: (s: Settings) => void; disabled: boolean }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Workspace</span>
        <input
          disabled={disabled}
          value={settings.workspace}
          onChange={(e) => onChange({ ...settings, workspace: e.target.value })}
          placeholder="/absolute/path/to/project"
          className="mono glow-ring w-full rounded-lg border border-ink-border bg-ink px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 outline-none transition-shadow"
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Model override</span>
        <input
          disabled={disabled}
          value={settings.model}
          onChange={(e) => onChange({ ...settings, model: e.target.value })}
          placeholder="server default"
          className="mono glow-ring w-full rounded-lg border border-ink-border bg-ink px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 outline-none transition-shadow"
        />
      </label>

      <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
        <input
          type="checkbox"
          disabled={disabled}
          checked={settings.checkpoint}
          onChange={(e) => onChange({ ...settings, checkpoint: e.target.checked })}
          className="h-3.5 w-3.5 rounded border-ink-border bg-ink text-accent-violet accent-accent-violet"
        />
        Checkpoint before each run
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Auto-approve</span>
        <div className="flex flex-wrap gap-x-3 gap-y-1.5">
          {APPROVE_LEVELS.map((level) => (
            <label key={level} className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400">
              <input
                type="checkbox"
                disabled={disabled}
                checked={settings.autoApprove.includes(level)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...settings.autoApprove, level]
                    : settings.autoApprove.filter((l) => l !== level);
                  onChange({ ...settings, autoApprove: next });
                }}
                className="h-3.5 w-3.5 rounded border-ink-border bg-ink accent-accent-fuchsia"
              />
              <span className={level === "DESTRUCTIVE" ? "font-medium text-rose-400" : ""}>{level}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
