import type { RecordingOccurrence, RecordingOccurrenceState } from "@robo-fleet/shared/types";

const LABELS: Record<RecordingOccurrenceState, string> = {
  planned: "PLANNED", due: "DUE", start_pending: "STARTING", active: "ACTIVE", stop_pending: "FINALIZING",
  completed: "COMPLETED", suppressed: "SUPPRESSED", missed: "MISSED", failed: "FAILED", cancelled: "CANCELLED",
};

function timestamp(value: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(value);
}

export function RecordingOccurrenceStatus({ scheduleId, occurrence }: { scheduleId: string; occurrence: RecordingOccurrence | null }) {
  if (!occurrence) return <p className="mt-3 font-mono text-xs text-slate-500" data-testid={`recording-occurrence-${scheduleId}`}>next run: awaiting scheduler resolution</p>;
  const retrying = occurrence.next_retry_at_ms !== null;
  return <div className="mt-3 rounded border border-slate-700 bg-slate-950/50 p-3 font-mono text-xs" data-testid={`recording-occurrence-${scheduleId}`}>
    <p className="flex flex-wrap items-center gap-2"><span className={occurrence.state === "failed" || occurrence.state === "missed" ? "text-syntax-red" : occurrence.state === "active" ? "text-syntax-green" : "text-syntax-cyan"} data-testid={`recording-occurrence-state-${scheduleId}`}>[{retrying ? "RETRYING" : LABELS[occurrence.state]}]</span><span className="text-slate-400">{timestamp(occurrence.planned_start_ms)}</span></p>
    {occurrence.dst_resolution !== "exact" && <p className="mt-1 text-syntax-yellow">DST: {occurrence.dst_resolution.replace("_", " ")}</p>}
    {retrying && <p className="mt-1 text-syntax-yellow">retry {occurrence.retry_count}: {timestamp(occurrence.next_retry_at_ms!)}</p>}
    {occurrence.suppressed_by_manual && <p className="mt-1 text-syntax-orange">suppressed by manual recording</p>}
    {occurrence.last_error && <p className="mt-1 text-syntax-red" data-testid={`recording-occurrence-error-${scheduleId}`}>{occurrence.last_error.detail}</p>}
  </div>;
}
