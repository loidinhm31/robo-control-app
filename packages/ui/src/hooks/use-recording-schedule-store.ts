import { useCallback, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type {
  ClientToServerEvents, RecordingSchedule, RecordingScheduleDefinition, ServerToClientEvents,
} from "@robo-fleet/shared/types";
import { useRecordingScheduleActions } from "./use-recording-schedule-actions";
import { useRecordingScheduleEvents } from "./use-recording-schedule-events";
import { createRecordingScheduleRuntime, EMPTY_SCHEDULE_STATE, type RecordingScheduleRuntime, type RecordingScheduleStoreState } from "./recording-schedule-store-types";

export type RecordingScheduleSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type { RecordingScheduleStoreState } from "./recording-schedule-store-types";

export interface UseRecordingScheduleStoreResult {
  state: RecordingScheduleStoreState;
  query: () => string | null;
  create: (schedule: RecordingScheduleDefinition) => string | null;
  update: (scheduleId: string, expectedRevision: number, schedule: RecordingScheduleDefinition) => string | null;
  setEnabled: (schedule: RecordingSchedule, enabled: boolean) => string | null;
  remove: (schedule: RecordingSchedule) => string | null;
  clearError: () => void;
  clearConflict: () => void;
}

export function useRecordingScheduleStore(socket: RecordingScheduleSocket | null, isAuthenticated: boolean, entityId: string | null, enabled = true): UseRecordingScheduleStoreResult {
  const [state, setState] = useState<RecordingScheduleStoreState>(EMPTY_SCHEDULE_STATE);
  const runtime = useRef<RecordingScheduleRuntime>(createRecordingScheduleRuntime()).current;
  const clearPending = useCallback((requestId: string) => {
    const timer = runtime.pendingTimers.get(requestId);
    if (timer) clearTimeout(timer);
    runtime.pendingTimers.delete(requestId);
    runtime.commandEntities.delete(requestId);
    setState((current) => ({ ...current, pendingRequestIds: new Set([...current.pendingRequestIds].filter((value) => value !== requestId)) }));
  }, [runtime]);
  const markPending = useCallback((requestId: string) => {
    setState((current) => ({ ...current, pendingRequestIds: new Set(current.pendingRequestIds).add(requestId), error: null }));
  }, []);
  const actions = useRecordingScheduleActions({ socket, isAuthenticated, entityId, runtime, setState, clearPending, markPending });
  useRecordingScheduleEvents({ enabled, socket, isAuthenticated, entityId, runtime, setState, clearPending, query: actions.query });
  return { state, query: actions.query, create: actions.create, update: actions.update, setEnabled: actions.setEnabled, remove: actions.remove, clearError: actions.clearError, clearConflict: actions.clearConflict };
}
