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
    <div className="flex flex-wrap items-center gap-3 border-b border-surface-border bg-surface-raised px-4 py-2.5 text-sm">
      <label className="flex flex-1 min-w-[240px] items-center gap-2">
        <span className="whitespace-nowrap text-zinc-400">Workspace</span>
        <input
          disabled={disabled}
          value={settings.workspace}
          onChange={(e) => onChange({ ...settings, workspace: e.target.value })}
          placeholder="/absolute/path/to/project"
          className="mono w-full rounded-md border border-surface-border bg-surface px-2 py-1 text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-cyan-500"
        />
      </label>

      <label className="flex items-center gap-2">
        <span className="whitespace-nowrap text-zinc-400">Model</span>
        <input
          disabled={disabled}
          value={settings.model}
          onChange={(e) => onChange({ ...settings, model: e.target.value })}
          placeholder="server default"
          className="mono w-40 rounded-md border border-surface-border bg-surface px-2 py-1 text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-cyan-500"
        />
      </label>

      <label className="flex items-center gap-1.5 whitespace-nowrap text-zinc-400">
        <input
          type="checkbox"
          disabled={disabled}
          checked={settings.checkpoint}
          onChange={(e) => onChange({ ...settings, checkpoint: e.target.checked })}
        />
        Checkpoint before each run
      </label>

      <div className="flex items-center gap-2 whitespace-nowrap text-zinc-400">
        <span>Auto-approve:</span>
        {APPROVE_LEVELS.map((level) => (
          <label key={level} className="flex items-center gap-1">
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
            />
            <span className={level === "DESTRUCTIVE" ? "text-red-400" : ""}>{level}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
