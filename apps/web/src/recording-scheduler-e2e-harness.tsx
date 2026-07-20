import { useMemo } from "react";
import type { FleetStatus, RecordingSchedule, RecordingScheduleCommand, RecordingScheduleQuery } from "@robo-fleet/shared/types";
import { recordingScheduleAcceptedResult, recordingScheduleSnapshot } from "@robo-fleet/shared/types/recording-schedule-fixtures";
import { RecordingSchedulerPage } from "@robo-fleet/ui/components/pages";
import type { RecordingScheduleSocket } from "@robo-fleet/ui/hooks";

type Listener = (...args: never[]) => void;
class SchedulerE2ESocket {
  connected = true; private readonly listeners = new Map<string, Set<Listener>>();
  private schedules: RecordingSchedule[] = [...recordingScheduleSnapshot.schedules];
  on(event: string, listener: Listener): this { const entries = this.listeners.get(event) ?? new Set<Listener>(); entries.add(listener); this.listeners.set(event, entries); return this; }
  off(event: string, listener: Listener): this { this.listeners.get(event)?.delete(listener); return this; }
  emit(event: string, payload: unknown): boolean {
    if (event === "recording_schedule_query") { const query = payload as RecordingScheduleQuery; queueMicrotask(() => this.dispatch("recording_schedule_snapshot", { ...recordingScheduleSnapshot, request_id: query.request_id, entity_id: query.entity_id, schedules: this.schedules.filter((schedule) => schedule.entity_id === query.entity_id) })); }
    if (event === "recording_schedule_command") {
      const command = payload as RecordingScheduleCommand;
      if (command.action === "create") {
        const schedule = { ...recordingScheduleAcceptedResult.schedule!, ...command.schedule, revision: 1 };
        this.schedules = [...this.schedules, schedule];
        queueMicrotask(() => this.dispatch("recording_schedule_command_result", { ...recordingScheduleAcceptedResult, request_id: command.request_id, schedule }));
      } else if (command.action === "delete") {
        this.schedules = this.schedules.filter((schedule) => schedule.schedule_id !== command.schedule_id);
        queueMicrotask(() => this.dispatch("recording_schedule_command_result", { protocol_version: 1, request_id: command.request_id, accepted: true, schedule: null, current_schedule: null, reason_code: null, detail: null }));
      } else if (command.action === "set_enabled") {
        const schedule = this.schedules.find((item) => item.schedule_id === command.schedule_id)!;
        const updated = { ...schedule, enabled: command.enabled, revision: schedule.revision + 1 };
        this.schedules = this.schedules.map((item) => item.schedule_id === updated.schedule_id ? updated : item);
        queueMicrotask(() => this.dispatch("recording_schedule_command_result", { ...recordingScheduleAcceptedResult, request_id: command.request_id, schedule: updated }));
      } else if (command.action === "update") {
        const schedule = this.schedules.find((item) => item.schedule_id === command.schedule_id)!;
        const updated = { ...schedule, ...command.schedule, revision: schedule.revision + 1 };
        this.schedules = this.schedules.map((item) => item.schedule_id === updated.schedule_id ? updated : item);
        queueMicrotask(() => this.dispatch("recording_schedule_command_result", { ...recordingScheduleAcceptedResult, request_id: command.request_id, schedule: updated }));
      }
    }
    return true;
  }
  private dispatch(event: string, payload: unknown): void { for (const listener of this.listeners.get(event) ?? []) listener(payload as never); }
}

export function RecordingSchedulerE2EHarness() {
  const socket = useMemo(() => new SchedulerE2ESocket(), []);
  const fleetStatus: FleetStatus = { selected_entity: "rover-a", fleet_roster: ["rover-a"], timestamp: 1_720_000_000_000 };
  return <RecordingSchedulerPage socket={socket as unknown as RecordingScheduleSocket} isConnected isAuthenticated fleetStatus={fleetStatus} />;
}
