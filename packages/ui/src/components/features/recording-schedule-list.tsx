import type { RecordingOccurrence, RecordingSchedule } from "@robo-fleet/shared/types";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { RecordingOccurrenceStatus } from "./recording-occurrence-status";

interface Props {
  schedules: RecordingSchedule[]; occurrences: ReadonlyMap<string, RecordingOccurrence>; pending: ReadonlySet<string>; disabled: boolean;
  onCreate: () => void; onEdit: (schedule: RecordingSchedule) => void; onToggle: (schedule: RecordingSchedule) => void; onDelete: (schedule: RecordingSchedule, trigger: HTMLButtonElement) => void;
}

function recurrence(schedule: RecordingSchedule): string {
  const { recurrence: value } = schedule;
  return value.kind === "weekly" ? `weekly • ${value.weekdays.join(", ")}` : value.kind.replace("_", " ");
}

function statusFor(schedule: RecordingSchedule, occurrences: ReadonlyMap<string, RecordingOccurrence>): RecordingOccurrence | null {
  const values = [...occurrences.values()].filter((occurrence) => occurrence.schedule_id === schedule.schedule_id);
  const active = values.filter((occurrence) => !["completed", "suppressed", "missed", "failed", "cancelled"].includes(occurrence.state));
  return active.sort((a, b) => a.planned_start_ms - b.planned_start_ms)[0]
    ?? values.sort((a, b) => b.updated_at_ms - a.updated_at_ms)[0]
    ?? null;
}

export function RecordingScheduleList({ schedules, occurrences, pending, disabled, onCreate, onEdit, onToggle, onDelete }: Props) {
  return <section className="glass-card rounded-lg border-l-4 border-syntax-purple p-4" aria-labelledby="recording-schedule-list-heading" data-testid="recording-schedule-list">
    <header className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-syntax-purple" aria-hidden="true" /><h2 id="recording-schedule-list-heading" className="font-mono font-bold text-syntax-purple">scheduled_jobs:</h2></div><button type="button" onClick={onCreate} disabled={disabled} className="btn-success inline-flex min-h-11 items-center gap-2 rounded px-3 font-mono text-xs" data-testid="recording-schedule-create"><Plus className="h-4 w-4" aria-hidden="true" />NEW</button></header>
    {schedules.length === 0 ? <p className="mt-4 rounded border border-dashed border-slate-700 p-6 text-center font-mono text-xs text-slate-500" data-testid="recording-schedule-empty">{"// no schedules for this rover"}</p> : <div className="mt-4 space-y-3">{schedules.map((schedule) => {
      const occurrence = statusFor(schedule, occurrences);
      const isPending = pending.size > 0;
      return <article key={schedule.schedule_id} className="rounded border border-slate-700 bg-slate-950/40 p-3" data-testid={`recording-schedule-${schedule.schedule_id}`}><header className="flex justify-between gap-3"><div><h3 className="font-mono font-bold text-slate-100">{schedule.title}</h3><p className="mt-1 font-mono text-xs text-slate-500">{recurrence(schedule)} • {schedule.recurrence.local_start.time} • {schedule.recurrence.local_start.timezone}</p></div><label className="inline-flex items-center gap-2 font-mono text-xs text-slate-300"><input type="checkbox" checked={schedule.enabled} onChange={() => onToggle(schedule)} disabled={disabled || isPending} aria-label={`Enable ${schedule.title}`} data-testid={`recording-schedule-enabled-${schedule.schedule_id}`} /><span className={schedule.enabled ? "text-syntax-green" : "text-slate-500"}>{schedule.enabled ? "ENABLED" : "DISABLED"}</span></label></header>
      <p className="mt-2 break-all font-mono text-xs text-slate-400">output: {schedule.relative_directory_template} • {(schedule.duration_ms / 60_000).toFixed(0)} min</p><RecordingOccurrenceStatus scheduleId={schedule.schedule_id} occurrence={occurrence} /><div className="mt-3 flex gap-2"><button type="button" onClick={() => onEdit(schedule)} disabled={disabled || isPending} className="btn-secondary min-h-11 rounded px-3 font-mono text-xs" data-testid={`recording-schedule-edit-${schedule.schedule_id}`}>EDIT</button><button type="button" onClick={(event) => onDelete(schedule, event.currentTarget)} disabled={disabled || isPending} className="btn-destructive inline-flex min-h-11 items-center gap-2 rounded px-3 font-mono text-xs" data-testid={`recording-schedule-delete-${schedule.schedule_id}`}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />DELETE</button></div></article>;
    })}</div>}
  </section>;
}
