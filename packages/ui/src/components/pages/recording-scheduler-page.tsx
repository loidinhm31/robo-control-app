import { useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type { ClientToServerEvents, FleetStatus, RecordingSchedule, RecordingScheduleDefinition, ServerToClientEvents } from "@robo-fleet/shared/types";
import { AlertTriangle, CalendarClock } from "lucide-react";
import { ConfirmationDialog } from "../molecules";
import { RecordingScheduleEditor, RecordingScheduleList } from "../features";
import { useRecordingScheduleStore, type UseRecordingScheduleStoreResult } from "../../hooks";

type SchedulerSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
interface Props { socket: SchedulerSocket | null; isConnected: boolean; isAuthenticated: boolean; fleetStatus: FleetStatus | null; store?: UseRecordingScheduleStoreResult; }

export function RecordingSchedulerPage({ socket, isConnected, isAuthenticated, fleetStatus, store: providedStore }: Props) {
  const entityId = fleetStatus?.selected_entity ?? null;
  const localStore = useRecordingScheduleStore(socket, isAuthenticated, entityId, !providedStore);
  const store = providedStore ?? localStore;
  const [editing, setEditing] = useState<RecordingSchedule | null | "create">(null);
  const [pendingDelete, setPendingDelete] = useState<RecordingSchedule | null>(null);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const schedules = useMemo(() => [...store.state.schedules.values()].sort((a, b) => a.title.localeCompare(b.title)), [store.state.schedules]);
  const disabled = !isConnected || !isAuthenticated || store.state.readiness === "degraded";
  if (!isAuthenticated) return <main className="glass-card rounded-lg p-6 font-mono text-sm text-slate-400" data-testid="recording-scheduler-login-required"><h2 className="text-syntax-cyan">RECORDING_SCHEDULER</h2><p className="mt-3">Sign in to view and manage recording schedules.</p></main>;
  const submit = (definition: RecordingScheduleDefinition, revision?: number) => { if (editing && editing !== "create" && revision) store.update(editing.schedule_id, revision, definition); else store.create(definition); };
  return <main className="space-y-4" aria-labelledby="recording-scheduler-heading" data-testid="recording-scheduler-page"><header className="glass-card flex flex-wrap items-center gap-3 rounded-lg border-l-4 border-syntax-cyan p-4"><CalendarClock className="h-6 w-6 text-syntax-cyan" aria-hidden="true" /><div><h1 id="recording-scheduler-heading" className="font-mono text-lg font-bold text-syntax-cyan">RECORDING_SCHEDULER</h1><p className="font-mono text-xs text-slate-500">{"// scheduled fleet media • "}{entityId ?? "select a rover"}</p></div></header>
    {store.state.readiness === "syncing" && <p className="font-mono text-xs text-slate-400" role="status" data-testid="recording-scheduler-syncing">synchronizing authoritative schedules...</p>}
    {(store.state.readiness === "degraded" || !isConnected) && <p className="rounded border border-syntax-yellow/50 bg-syntax-yellow/10 p-3 font-mono text-xs text-syntax-yellow" role="status" data-testid="recording-scheduler-degraded">Scheduler state is unavailable; manual recording remains available. {store.state.schedulerStatus?.detail ?? ""}</p>}
    {store.state.error && <p className="rounded border border-syntax-red/50 bg-syntax-red/10 p-3 font-mono text-xs text-syntax-red" role="alert" data-testid="recording-scheduler-error"><AlertTriangle className="mr-2 inline h-4 w-4" aria-hidden="true" />{store.state.error}<button type="button" onClick={store.clearError} className="ml-2 underline">dismiss</button></p>}
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]"><RecordingScheduleList schedules={schedules} occurrences={store.state.occurrences} pending={store.state.pendingRequestIds} disabled={disabled || !entityId} onCreate={() => setEditing("create")} onEdit={setEditing} onToggle={(schedule) => store.setEnabled(schedule, !schedule.enabled)} onDelete={(schedule, trigger) => { deleteTrigger.current = trigger; setPendingDelete(schedule); }} />
      {editing ? <RecordingScheduleEditor entityId={entityId} schedule={editing === "create" ? null : editing} pending={store.state.pendingRequestIds.size > 0} disabled={disabled} conflict={store.state.conflict} onSubmit={submit} onCancel={() => { store.clearConflict(); setEditing(null); }} onReapply={() => { if (store.state.conflict) { setEditing(store.state.conflict); store.clearConflict(); } }} /> : <aside className="glass-card rounded-lg border border-dashed border-slate-700 p-6 font-mono text-xs text-slate-500">Choose a schedule to edit it, or create a new one. The server resolves recurrence and daylight-saving time.</aside>}</div>
    <ConfirmationDialog open={Boolean(pendingDelete)} onOpenChange={(open) => { if (!open) setPendingDelete(null); }} onCloseAutoFocus={(event) => { event.preventDefault(); deleteTrigger.current?.focus(); }} title="Delete schedule?" description={`Delete ${pendingDelete?.title ?? "this schedule"}? This cannot be undone.`} confirmLabel="Delete schedule" onConfirm={() => { if (pendingDelete) store.remove(pendingDelete); setPendingDelete(null); }} />
  </main>;
}
