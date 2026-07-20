import type { Dispatch, SetStateAction } from "react";
import type {
  RecordingOccurrence,
  RecordingSchedule,
  RecordingSchedulerStatus,
} from "@robo-fleet/shared/types";

export type SchedulerConnectionState = "idle" | "syncing" | "ready" | "degraded" | "unauthenticated";
export type TimerHandle = ReturnType<typeof setTimeout>;

export interface RecordingScheduleStoreState {
  entityId: string | null;
  schedules: Map<string, RecordingSchedule>;
  occurrences: Map<string, RecordingOccurrence>;
  readiness: SchedulerConnectionState;
  schedulerStatus: RecordingSchedulerStatus | null;
  pendingRequestIds: Set<string>;
  error: string | null;
  conflict: RecordingSchedule | null;
}

export interface RecordingScheduleRuntime {
  pendingTimers: Map<string, TimerHandle>;
  commandEntities: Map<string, string>;
  latestQueryId: string | null;
}

export const REQUEST_TIMEOUT_MS = 15_000;
export const EMPTY_SCHEDULE_STATE: RecordingScheduleStoreState = {
  entityId: null, schedules: new Map(), occurrences: new Map(), readiness: "idle",
  schedulerStatus: null, pendingRequestIds: new Set(), error: null, conflict: null,
};

export function createRecordingScheduleRuntime(): RecordingScheduleRuntime {
  return { pendingTimers: new Map(), commandEntities: new Map(), latestQueryId: null };
}

export function resetScheduleState(entityId: string | null, readiness: SchedulerConnectionState): RecordingScheduleStoreState {
  return { ...EMPTY_SCHEDULE_STATE, entityId, readiness, schedules: new Map(), occurrences: new Map(), pendingRequestIds: new Set() };
}

export function clearScheduleRuntime(runtime: RecordingScheduleRuntime): void {
  for (const timer of runtime.pendingTimers.values()) clearTimeout(timer);
  runtime.pendingTimers.clear();
  runtime.commandEntities.clear();
  runtime.latestQueryId = null;
}

export function scheduleResultError(result: { detail: string | null; reason_code: string | null }): string {
  return result.detail ?? result.reason_code ?? "schedule request failed";
}

export type ScheduleStoreSetter = Dispatch<SetStateAction<RecordingScheduleStoreState>>;
