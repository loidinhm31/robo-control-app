import { CircleStop, LoaderCircle, Mic, Play, Video } from "lucide-react";
import type { RecordingSessionState, RecordingSessionStatus } from "../../shared/types";
import { useRecordingElapsed } from "../../hooks/use-recording-elapsed";

export interface RecordingSessionControlProps {
  entityId: string;
  status?: RecordingSessionStatus;
  canStart: boolean;
  disabledReason?: string | null;
  pending: boolean;
  onStart: () => void;
  onStop: () => void;
}

const STATE_LABELS: Record<RecordingSessionState | "idle", string> = {
  idle: "IDLE",
  starting: "STARTING",
  recording: "RECORDING",
  stopping: "FINALIZING",
  completed: "COMPLETED",
  failed: "ERROR",
};

const STATE_COLORS: Record<RecordingSessionState | "idle", string> = {
  idle: "text-slate-400 border-slate-600",
  starting: "text-syntax-yellow border-syntax-yellow/50",
  recording: "text-syntax-green border-syntax-green/50",
  stopping: "text-syntax-orange border-syntax-orange/50",
  completed: "text-syntax-cyan border-syntax-cyan/50",
  failed: "text-syntax-red border-syntax-red/50",
};

function formatElapsed(durationMs: number): string {
  const seconds = Math.max(0, Math.floor(durationMs / 1000));
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function RecordingSessionControl({
  entityId,
  status,
  canStart,
  disabledReason = null,
  pending,
  onStart,
  onStop,
}: RecordingSessionControlProps) {
  const state = status?.state ?? "idle";
  const elapsedMs = useRecordingElapsed(status);
  const active = state === "starting" || state === "recording" || state === "stopping";
  const transition = pending || state === "starting" || state === "stopping";
  return (
    <article className="glass-card rounded-lg border border-slate-700 p-4" aria-live="polite">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">entity_id</p>
          <h3 className="font-mono text-base font-bold text-slate-100">{entityId}</h3>
        </div>
        <div className={`rounded border px-2 py-1 font-mono text-[11px] font-bold ${STATE_COLORS[state]}`}>
          [{STATE_LABELS[state]}]
        </div>
      </header>
      <div className="mt-4 grid grid-cols-2 gap-3 text-xs font-mono">
        <div><span className="text-slate-500">elapsed</span><p className="text-syntax-cyan">{status ? formatElapsed(elapsedMs) : "—"}</p></div>
        <div><span className="text-slate-500">bytes</span><p className="text-syntax-cyan">{status?.bytes_written.toLocaleString() ?? "—"}</p></div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs font-mono">
        <span className="inline-flex items-center gap-1 text-syntax-cyan"><Video className="h-3.5 w-3.5" aria-hidden="true" /> video</span>
        <span className="inline-flex items-center gap-1 text-syntax-purple"><Mic className="h-3.5 w-3.5" aria-hidden="true" /> audio</span>
        {status?.reason_code && <span className="text-syntax-red">gap/error: {status.reason_code}</span>}
      </div>
      <p className="mt-3 truncate font-mono text-xs text-slate-500" title={status?.recording_id}>
        file: {status?.recording_id ? `${status.recording_id}.mp4` : "—"}
      </p>
      <button
        type="button"
        onClick={active ? onStop : onStart}
        disabled={active ? transition : !canStart || pending}
        className={`mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded px-3 py-2 font-mono text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40 ${active ? "btn-destructive" : "btn-success"}`}
        data-testid={`recording-${active ? "stop" : "start"}-${entityId}`}
      >
        {pending || state === "starting" || state === "stopping" ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : active ? <CircleStop className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
        {pending ? "WAITING..." : active ? "STOP RECORDING" : "START RECORDING"}
      </button>
      {!active && !canStart && disabledReason && (
        <p className="mt-2 font-mono text-[11px] text-amber-300" data-testid={`recording-disabled-reason-${entityId}`}>
          {disabledReason}
        </p>
      )}
    </article>
  );
}
