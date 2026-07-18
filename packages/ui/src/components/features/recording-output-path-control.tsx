import { FolderOpen } from "lucide-react";
import { isValidRelativeRecordingDirectory } from "@robo-fleet/shared/types";

interface RecordingOutputPathControlProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function recordingDirectoryError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Enter a relative output subfolder.";
  if (trimmed.startsWith("/") || trimmed.startsWith("\\")) {
    return "Use a relative folder below the configured recording root.";
  }
  if (trimmed.split(/[\\/]/).some((part) => part === "..")) {
    return "Parent-directory traversal is not allowed.";
  }
  if (!isValidRelativeRecordingDirectory(trimmed)) {
    return "Use letters, numbers, dots, dashes, underscores, and single slashes.";
  }
  return null;
}

export function RecordingOutputPathControl({
  value,
  onChange,
  disabled = false,
}: RecordingOutputPathControlProps) {
  const error = recordingDirectoryError(value);
  return (
    <section className="glass-card rounded-lg border-l-4 border-syntax-cyan p-4" aria-labelledby="recording-output-heading">
      <div className="mb-3 flex items-center gap-2">
        <FolderOpen className="h-5 w-5 text-syntax-cyan" aria-hidden="true" />
        <h2 id="recording-output-heading" className="font-mono text-sm font-bold text-syntax-cyan">
          output_subfolder:
        </h2>
      </div>
      <label htmlFor="recording-output-directory" className="sr-only">Relative recording output subfolder</label>
      <input
        id="recording-output-directory"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        placeholder="missions/yard-run-01"
        aria-invalid={Boolean(error)}
        aria-describedby="recording-output-help recording-output-error"
        className="glass-input w-full font-mono text-sm"
        autoComplete="off"
        spellCheck={false}
      />
      <p id="recording-output-help" className="mt-2 text-xs text-slate-500">
        Relative to the deployment-configured recording root. The server remains authoritative.
      </p>
      <p className="mt-2 rounded border border-slate-700 bg-slate-950/70 px-3 py-2 font-mono text-xs text-slate-400">
        <span className="text-syntax-orange">resolved:</span> {value.trim() || "(required)"}
      </p>
      {error && <p id="recording-output-error" className="mt-2 text-xs text-syntax-red" role="alert">{error}</p>}
    </section>
  );
}
