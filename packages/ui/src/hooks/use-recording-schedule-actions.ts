import { useCallback } from "react";
import type { RecordingSchedule, RecordingScheduleDefinition } from "@robo-fleet/shared/types";
import { createRecordingScheduleRequestId, RECORDING_SCHEDULE_PROTOCOL_VERSION, recordingScheduleValidationError } from "@robo-fleet/shared/types";
import type { RecordingScheduleSocket } from "./use-recording-schedule-store";
import { REQUEST_TIMEOUT_MS, type RecordingScheduleRuntime, type ScheduleStoreSetter } from "./recording-schedule-store-types";
import { logRecordingSchedulerEvent } from "./recording-schedule-debug";

interface ActionsOptions {
  socket: RecordingScheduleSocket | null; isAuthenticated: boolean; entityId: string | null;
  runtime: RecordingScheduleRuntime; setState: ScheduleStoreSetter;
  clearPending: (requestId: string) => void; markPending: (requestId: string) => void;
}

type CommandPayload =
  | { action: "create"; schedule: RecordingScheduleDefinition }
  | { action: "update"; schedule_id: string; expected_revision: number; schedule: RecordingScheduleDefinition }
  | { action: "set_enabled"; schedule_id: string; expected_revision: number; enabled: boolean }
  | { action: "delete"; schedule_id: string; expected_revision: number };

export function useRecordingScheduleActions({ socket, isAuthenticated, entityId, runtime, setState, clearPending, markPending }: ActionsOptions) {
  const armTimeout = useCallback((requestId: string, message: string) => {
    runtime.pendingTimers.set(requestId, setTimeout(() => {
      runtime.commandEntities.delete(requestId);
      clearPending(requestId);
      logRecordingSchedulerEvent("request-timeout", { requestId, message });
      setState((current) => ({ ...current, error: message }));
    }, REQUEST_TIMEOUT_MS));
  }, [clearPending, runtime, setState]);
  const query = useCallback(() => {
    if (!socket || !isAuthenticated || !entityId) {
      logRecordingSchedulerEvent("query-skipped", { hasSocket: Boolean(socket), isAuthenticated, hasEntityId: Boolean(entityId) });
      return null;
    }
    const requestId = createRecordingScheduleRequestId();
    runtime.latestQueryId = requestId;
    markPending(requestId);
    setState((current) => ({
      ...current,
      entityId,
      schedules: current.entityId === entityId ? current.schedules : new Map(),
      occurrences: current.entityId === entityId ? current.occurrences : new Map(),
      readiness: "syncing",
    }));
    logRecordingSchedulerEvent("query-emitted", { requestId, entityId, connected: socket.connected });
    socket.emit("recording_schedule_query", { protocol_version: RECORDING_SCHEDULE_PROTOCOL_VERSION, request_id: requestId, entity_id: entityId });
    armTimeout(requestId, "schedule synchronization timed out");
    return requestId;
  }, [armTimeout, entityId, isAuthenticated, markPending, runtime, setState, socket]);
  const command = useCallback((payload: CommandPayload, error: string) => {
    if (!socket || !isAuthenticated || !entityId) {
      logRecordingSchedulerEvent("command-skipped", { action: payload.action, hasSocket: Boolean(socket), isAuthenticated, hasEntityId: Boolean(entityId) });
      return null;
    }
    const requestId = createRecordingScheduleRequestId();
    runtime.commandEntities.set(requestId, entityId);
    markPending(requestId);
    logRecordingSchedulerEvent("command-emitted", { requestId, action: payload.action, entityId, connected: socket.connected });
    socket.emit("recording_schedule_command", { protocol_version: RECORDING_SCHEDULE_PROTOCOL_VERSION, request_id: requestId, ...payload } as never);
    armTimeout(requestId, error);
    return requestId;
  }, [armTimeout, entityId, isAuthenticated, markPending, runtime, socket]);
  const create = useCallback((schedule: RecordingScheduleDefinition) => {
    const error = recordingScheduleValidationError(schedule);
    if (error) {
      logRecordingSchedulerEvent("create-validation-failed", { entityId: schedule.entity_id });
      setState((current) => ({ ...current, error }));
      return null;
    }
    return command({ action: "create", schedule }, "schedule creation timed out");
  }, [command, setState]);
  const update = useCallback((scheduleId: string, expectedRevision: number, schedule: RecordingScheduleDefinition) => {
    const error = recordingScheduleValidationError(schedule);
    if (error) { setState((current) => ({ ...current, error })); return null; }
    return command({ action: "update", schedule_id: scheduleId, expected_revision: expectedRevision, schedule }, "schedule update timed out");
  }, [command, setState]);
  const setEnabled = useCallback((schedule: RecordingSchedule, enabled: boolean) => command({ action: "set_enabled", schedule_id: schedule.schedule_id, expected_revision: schedule.revision, enabled }, "schedule update timed out"), [command]);
  const remove = useCallback((schedule: RecordingSchedule) => command({ action: "delete", schedule_id: schedule.schedule_id, expected_revision: schedule.revision }, "schedule deletion timed out"), [command]);
  const clearError = useCallback(() => setState((current) => ({ ...current, error: null })), [setState]);
  const clearConflict = useCallback(() => setState((current) => ({ ...current, conflict: null })), [setState]);
  return { query, create, update, setEnabled, remove, clearError, clearConflict };
}
