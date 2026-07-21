import { useEffect } from "react";
import type { AuthErrorEvent, RecordingOccurrence, RecordingScheduleCommandResult, RecordingScheduleSnapshot, RecordingSchedulerStatus } from "@robo-fleet/shared/types";
import type { RecordingScheduleSocket } from "./use-recording-schedule-store";
import { clearScheduleRuntime, resetScheduleState, scheduleResultError, type RecordingScheduleRuntime, type ScheduleStoreSetter } from "./recording-schedule-store-types";
import { logRecordingSchedulerEvent } from "./recording-schedule-debug";

interface EventsOptions {
  enabled: boolean; socket: RecordingScheduleSocket | null; isAuthenticated: boolean; entityId: string | null;
  runtime: RecordingScheduleRuntime; setState: ScheduleStoreSetter; clearPending: (requestId: string) => void; query: () => string | null;
}

export function useRecordingScheduleEvents({ enabled, socket, isAuthenticated, entityId, runtime, setState, clearPending, query }: EventsOptions) {
  useEffect(() => {
    if (!enabled) return;
    if (!socket || !isAuthenticated || !entityId) {
      clearScheduleRuntime(runtime);
      setState(resetScheduleState(entityId, isAuthenticated ? "idle" : "unauthenticated"));
      return;
    }
    const handleSnapshot = (snapshot: RecordingScheduleSnapshot) => {
      clearPending(snapshot.request_id);
      if (snapshot.request_id !== runtime.latestQueryId || snapshot.entity_id !== entityId) {
        logRecordingSchedulerEvent("snapshot-ignored", { requestId: snapshot.request_id, entityId: snapshot.entity_id, expectedRequestId: runtime.latestQueryId, expectedEntityId: entityId });
        return;
      }
      logRecordingSchedulerEvent("snapshot-received", { requestId: snapshot.request_id, entityId: snapshot.entity_id, scheduleCount: snapshot.schedules.length });
      setState((current) => ({ ...current, entityId, schedules: new Map(snapshot.schedules.map((schedule) => [schedule.schedule_id, schedule])), occurrences: new Map([...current.occurrences].filter(([, occurrence]) => occurrence.entity_id === entityId)), readiness: current.schedulerStatus?.readiness === "degraded" ? "degraded" : "ready" }));
    };
    const handleResult = (result: RecordingScheduleCommandResult) => {
      const commandEntity = runtime.commandEntities.get(result.request_id);
      runtime.commandEntities.delete(result.request_id);
      clearPending(result.request_id);
      if (commandEntity !== entityId) {
        logRecordingSchedulerEvent("command-result-ignored", { requestId: result.request_id, commandEntity, entityId });
        return;
      }
      logRecordingSchedulerEvent("command-result-received", { requestId: result.request_id, accepted: result.accepted, reasonCode: result.reason_code, hasSchedule: Boolean(result.schedule) });
      setState((current) => {
        const schedules = new Map(current.schedules);
        if (result.accepted && result.schedule) schedules.set(result.schedule.schedule_id, result.schedule);
        if (result.accepted && !result.schedule) schedules.delete(result.current_schedule?.schedule_id ?? "");
        if (!result.accepted && result.current_schedule) schedules.set(result.current_schedule.schedule_id, result.current_schedule);
        return { ...current, schedules, conflict: result.reason_code === "conflict" ? result.current_schedule : null, error: result.accepted ? null : scheduleResultError(result) };
      });
      query();
    };
    const handleOccurrence = (occurrence: RecordingOccurrence) => {
      if (occurrence.entity_id !== entityId) return;
      setState((current) => {
        const existing = current.occurrences.get(occurrence.occurrence_id);
        if (existing && existing.updated_at_ms > occurrence.updated_at_ms) return current;
        return { ...current, occurrences: new Map(current.occurrences).set(occurrence.occurrence_id, occurrence) };
      });
    };
    const handleStatus = (status: RecordingSchedulerStatus) => {
      logRecordingSchedulerEvent("scheduler-status-received", { readiness: status.readiness });
      setState((current) => ({ ...current, schedulerStatus: status, readiness: status.readiness === "ready" ? current.readiness === "syncing" ? "syncing" : "ready" : "degraded" }));
    };
    const reset = () => { logRecordingSchedulerEvent("socket-connected", { entityId }); clearScheduleRuntime(runtime); setState(resetScheduleState(entityId, "syncing")); query(); };
    const disconnect = (reason: string) => { logRecordingSchedulerEvent("socket-disconnected", { entityId, reason }); clearScheduleRuntime(runtime); setState(resetScheduleState(entityId, "degraded")); };
    const connectError = (error: Error) => logRecordingSchedulerEvent("socket-connect-error", { name: error.name, message: error.message });
    const authError = (event: AuthErrorEvent) => logRecordingSchedulerEvent("socket-auth-error", { reason: event.reason });
    socket.on("recording_schedule_snapshot", handleSnapshot); socket.on("recording_schedule_command_result", handleResult); socket.on("recording_occurrence_status", handleOccurrence); socket.on("recording_scheduler_status", handleStatus); socket.on("connect", reset); socket.on("disconnect", disconnect); socket.on("connect_error", connectError); socket.on("auth_error", authError);
    if (socket.connected) query();
    return () => { socket.off("recording_schedule_snapshot", handleSnapshot); socket.off("recording_schedule_command_result", handleResult); socket.off("recording_occurrence_status", handleOccurrence); socket.off("recording_scheduler_status", handleStatus); socket.off("connect", reset); socket.off("disconnect", disconnect); socket.off("connect_error", connectError); socket.off("auth_error", authError); clearScheduleRuntime(runtime); };
  }, [clearPending, enabled, entityId, isAuthenticated, query, runtime, setState, socket]);
}
