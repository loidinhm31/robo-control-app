import { useEffect, useMemo, useState } from "react";
import type { IsoWeekday, RecordingSchedule, RecordingScheduleDefinition, RecordingScheduleRecurrence } from "@robo-fleet/shared/types";
import { isSupportedTimeZone, recordingScheduleDirectoryError, recordingScheduleValidationError } from "@robo-fleet/shared/types";

const DAYS: IsoWeekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
type Kind = RecordingScheduleRecurrence["kind"];
interface Draft { title: string; kind: Kind; date: string; time: string; timezone: string; weekdays: IsoWeekday[]; duration: number; directory: string; enabled: boolean; }

function initial(schedule: RecordingSchedule | null): Draft {
  const local = schedule?.recurrence.local_start;
  return { title: schedule?.title ?? "", kind: schedule?.recurrence.kind ?? "one_time", date: local?.date ?? new Date().toISOString().slice(0, 10), time: local?.time ?? "09:00", timezone: local?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC", weekdays: schedule?.recurrence.kind === "weekly" ? schedule.recurrence.weekdays : [], duration: (schedule?.duration_ms ?? 60 * 60 * 1_000) / 60_000, directory: schedule?.relative_directory_template ?? "scheduled", enabled: schedule?.enabled ?? true };
}
function definition(draft: Draft, entityId: string): RecordingScheduleDefinition {
  const local_start = { date: draft.date, time: draft.time, timezone: draft.timezone };
  const recurrence: RecordingScheduleRecurrence = draft.kind === "weekly" ? { kind: "weekly", local_start, weekdays: draft.weekdays } : draft.kind === "daily" ? { kind: "daily", local_start } : { kind: "one_time", local_start };
  return { entity_id: entityId, title: draft.title.trim(), enabled: draft.enabled, recurrence, duration_ms: Math.round(draft.duration * 60_000), relative_directory_template: draft.directory.trim() };
}

interface Props { entityId: string | null; schedule: RecordingSchedule | null; pending: boolean; disabled: boolean; conflict: RecordingSchedule | null; onSubmit: (value: RecordingScheduleDefinition, revision?: number) => void; onCancel: () => void; onReapply: () => void; }

export function RecordingScheduleEditor({ entityId, schedule, pending, disabled, conflict, onSubmit, onCancel, onReapply }: Props) {
  const [draft, setDraft] = useState(() => initial(schedule));
  useEffect(() => setDraft(initial(schedule)), [schedule]);
  const validation = useMemo(() => entityId ? recordingScheduleValidationError(definition(draft, entityId)) : "Select a rover before scheduling a recording.", [draft, entityId]);
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const timezones = useMemo(() => {
    const intl = Intl as typeof Intl & { supportedValuesOf?: (key: "timeZone") => string[] };
    const values: string[] = intl.supportedValuesOf?.("timeZone") ?? [Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC", "UTC"];
    return [...new Set(values)].sort();
  }, []);
  const error = recordingScheduleDirectoryError(draft.directory) ?? validation;
  const titleError = validation?.startsWith("Title must") ?? false;
  const startError = validation?.startsWith("Choose a future start time") ?? false;
  return <section className="glass-card rounded-lg border-l-4 border-syntax-cyan p-4" aria-labelledby="recording-schedule-editor-heading" data-testid="recording-schedule-editor"><h2 id="recording-schedule-editor-heading" className="font-mono font-bold text-syntax-cyan">{schedule ? "edit_schedule:" : "new_schedule:"}</h2>
    {conflict && <div className="mt-3 rounded border border-syntax-yellow/60 bg-syntax-yellow/10 p-3 font-mono text-xs text-syntax-yellow" role="alert" data-testid="recording-schedule-conflict">This schedule changed elsewhere (revision {conflict.revision}). Review the authoritative values, then reapply your edits.<button type="button" onClick={onReapply} className="ml-2 underline" data-testid="recording-schedule-reapply">LOAD LATEST</button></div>}
    <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); if (!validation && entityId) onSubmit(definition(draft, entityId), schedule?.revision); }}>
      <label className="block font-mono text-xs text-slate-300">Title<input value={draft.title} onChange={(event) => update("title", event.target.value)} disabled={disabled} required autoComplete="off" aria-invalid={titleError} aria-describedby={titleError ? "recording-schedule-title-help recording-schedule-validation-error" : "recording-schedule-title-help"} className="glass-input mt-1 w-full" data-testid="recording-schedule-title" /></label><p id="recording-schedule-title-help" className="font-mono text-[11px] text-slate-500">Required; use 1–128 characters.</p>
      <fieldset><legend className="font-mono text-xs text-slate-300">Recurrence</legend><div className="mt-1 flex flex-wrap gap-3">{(["one_time", "daily", "weekly"] as Kind[]).map((kind) => <label key={kind} className="font-mono text-xs text-slate-300"><input type="radio" checked={draft.kind === kind} onChange={() => update("kind", kind)} disabled={disabled} data-testid={`recording-schedule-recurrence-${kind.replace("_", "-")}`} /> {kind.replace("_", " ")}</label>)}</div></fieldset>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="font-mono text-xs text-slate-300">Local date<input type="date" value={draft.date} onChange={(event) => update("date", event.target.value)} disabled={disabled} aria-invalid={startError} aria-describedby={startError ? "recording-schedule-validation-error" : undefined} className="glass-input mt-1 w-full" data-testid="recording-schedule-date" /></label><label className="font-mono text-xs text-slate-300">Local time<input type="time" value={draft.time} onChange={(event) => update("time", event.target.value)} disabled={disabled} aria-invalid={startError} aria-describedby={startError ? "recording-schedule-validation-error" : undefined} className="glass-input mt-1 w-full" data-testid="recording-schedule-time" /></label></div>
      <label className="block font-mono text-xs text-slate-300">IANA timezone<select value={draft.timezone} onChange={(event) => update("timezone", event.target.value)} disabled={disabled} className="glass-input mt-1 w-full" data-testid="recording-schedule-timezone">{isSupportedTimeZone(draft.timezone) ? null : <option value={draft.timezone}>{draft.timezone}</option>}{timezones.map((timezone) => <option key={timezone} value={timezone}>{timezone}</option>)}</select></label>
      {draft.kind === "weekly" && <fieldset><legend className="font-mono text-xs text-slate-300">Weekdays</legend><div className="mt-1 grid grid-cols-2 gap-1">{DAYS.map((day) => <label key={day} className="font-mono text-xs text-slate-300"><input type="checkbox" checked={draft.weekdays.includes(day)} onChange={() => update("weekdays", draft.weekdays.includes(day) ? draft.weekdays.filter((value) => value !== day) : [...draft.weekdays, day])} disabled={disabled} data-testid={`recording-schedule-weekday-${day}`} /> {day}</label>)}</div></fieldset>}
      <label className="block font-mono text-xs text-slate-300">Duration (minutes)<input type="number" min="1" max="1440" value={draft.duration} onChange={(event) => update("duration", Number(event.target.value))} disabled={disabled} className="glass-input mt-1 w-full" data-testid="recording-schedule-duration-minutes" /></label>
      <label className="block font-mono text-xs text-slate-300">Relative recording output subfolder<input value={draft.directory} onChange={(event) => update("directory", event.target.value)} disabled={disabled} className="glass-input mt-1 w-full" aria-invalid={Boolean(error)} aria-describedby="recording-schedule-directory-help" data-testid="recording-schedule-directory" /></label><p id="recording-schedule-directory-help" className="font-mono text-[11px] text-slate-500">Relative to the configured root; server validation is authoritative.</p>
      <label className="inline-flex gap-2 font-mono text-xs text-slate-300"><input type="checkbox" checked={draft.enabled} onChange={(event) => update("enabled", event.target.checked)} disabled={disabled} /> Enable this schedule</label><p className="font-mono text-[11px] text-slate-500">timezone: {draft.timezone} • server resolves DST</p>{validation && <p id="recording-schedule-validation-error" className="font-mono text-xs text-syntax-red" role="alert">{validation}</p>}
      <div className="flex gap-2"><button type="submit" disabled={disabled || pending || Boolean(validation)} className="btn-success min-h-11 rounded px-3 font-mono text-xs" data-testid="recording-schedule-submit">{pending ? "WAITING..." : schedule ? "SAVE" : "CREATE"}</button><button type="button" onClick={onCancel} className="btn-secondary min-h-11 rounded px-3 font-mono text-xs" data-testid="recording-schedule-cancel">CANCEL</button></div>
    </form></section>;
}
