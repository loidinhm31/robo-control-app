import type { Dispatch, SetStateAction } from "react";
import type {
  RecordingClip,
  RecordingPlaybackTicketResult,
  RecordingSessionState,
  RecordingSessionStatus,
} from "@robo-fleet/shared/types";

export type TimerHandle = ReturnType<typeof setTimeout>;
export type ClipListState = "idle" | "loading" | "ready" | "error";

export interface RecordingStoreState {
  statuses: Map<string, RecordingSessionStatus>;
  clips: RecordingClip[];
  clipListState: ClipListState;
  clipListError: string | null;
  tickets: Map<string, RecordingPlaybackTicketResult>;
  pendingRequestIds: Set<string>;
  pendingSessions: Map<string, string>;
  error: string | null;
  deleteError: string | null;
  deletedRecordingId: string | null;
}

export interface RecordingClipFilter {
  entity_id?: string | null;
  relative_directory?: string | null;
}

export interface TicketResolver {
  resolve: (result: RecordingPlaybackTicketResult) => void;
  reject: (error: Error) => void;
}

export interface RecordingStoreRuntime {
  pendingTimers: Map<string, TimerHandle>;
  ticketResolvers: Map<string, TicketResolver>;
  ticketExpiryTimers: Map<string, TimerHandle>;
  latestClipRequestId: string | null;
  latestClipFilter: RecordingClipFilter;
  completedRefreshes: Set<string>;
}

export const REQUEST_TIMEOUT_MS = 15_000;

export const EMPTY_STATE: RecordingStoreState = {
  statuses: new Map(),
  clips: [],
  clipListState: "idle",
  clipListError: null,
  tickets: new Map(),
  pendingRequestIds: new Set(),
  pendingSessions: new Map(),
  error: null,
  deleteError: null,
  deletedRecordingId: null,
};

export function resetMediaState(): RecordingStoreState {
  return {
    ...EMPTY_STATE,
    statuses: new Map(),
    tickets: new Map(),
    pendingRequestIds: new Set(),
    pendingSessions: new Map(),
  };
}

export function createRecordingStoreRuntime(): RecordingStoreRuntime {
  return {
    pendingTimers: new Map(),
    ticketResolvers: new Map(),
    ticketExpiryTimers: new Map(),
    latestClipRequestId: null,
    latestClipFilter: {},
    completedRefreshes: new Set(),
  };
}

export function resultError(result: { detail?: string | null; reason_code?: string | null }): string {
  return result.detail ?? result.reason_code ?? "recording request failed";
}

export function clearRecordingRuntime(runtime: RecordingStoreRuntime, reason: string): void {
  for (const timer of runtime.pendingTimers.values()) clearTimeout(timer);
  runtime.pendingTimers.clear();
  for (const timer of runtime.ticketExpiryTimers.values()) clearTimeout(timer);
  runtime.ticketExpiryTimers.clear();
  for (const resolver of runtime.ticketResolvers.values()) resolver.reject(new Error(reason));
  runtime.ticketResolvers.clear();
  runtime.latestClipRequestId = null;
  runtime.latestClipFilter = {};
  runtime.completedRefreshes.clear();
}

export type StoreSetter = Dispatch<SetStateAction<RecordingStoreState>>;

const ACTIVE_RECORDING_STATES = new Set<RecordingSessionState>(["starting", "recording", "stopping"]);

export function isRecordingSessionActive(status: RecordingSessionStatus): boolean {
  return ACTIVE_RECORDING_STATES.has(status.state);
}

export function selectRecordingStatusForEntity(
  statuses: Iterable<RecordingSessionStatus>,
  entityId: string,
): RecordingSessionStatus | undefined {
  let latest: RecordingSessionStatus | undefined;
  let latestActive: RecordingSessionStatus | undefined;
  for (const status of statuses) {
    if (status.entity_id !== entityId) continue;
    if (!latest || (status.started_at_ms ?? 0) >= (latest.started_at_ms ?? 0)) latest = status;
    if (isRecordingSessionActive(status) && (!latestActive || (status.started_at_ms ?? 0) >= (latestActive.started_at_ms ?? 0))) {
      latestActive = status;
    }
  }
  return latestActive ?? latest;
}
