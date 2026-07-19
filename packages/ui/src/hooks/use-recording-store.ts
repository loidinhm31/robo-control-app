import { useCallback, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@robo-fleet/shared/types";
import { useRecordingStoreActions } from "./use-recording-store-actions";
import { useRecordingStoreEvents } from "./use-recording-store-events";
import {
  createRecordingStoreRuntime,
  EMPTY_STATE,
  type RecordingClipFilter,
  type RecordingStoreState,
  type RecordingStoreRuntime,
} from "./recording-store-types";

export type RecordingSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type { ClipListState, RecordingClipFilter, RecordingStoreState } from "./recording-store-types";

export interface UseRecordingStoreResult {
  state: RecordingStoreState;
  startRecording: (entityId: string, relativeDirectory: string) => string | null;
  stopRecording: (recordingId: string, entityId?: string) => string | null;
  deleteRecording: (recordingId: string) => string | null;
  requestClipList: (filter?: RecordingClipFilter) => string | null;
  requestPlaybackTicket: (recordingId: string) => Promise<import("@robo-fleet/shared/types").RecordingPlaybackTicketResult>;
  clearTicket: (recordingId: string) => void;
  clearError: () => void;
}

export function useRecordingStore(socket: RecordingSocket | null, isAuthenticated: boolean, enabled = true): UseRecordingStoreResult {
  const [state, setState] = useState<RecordingStoreState>(EMPTY_STATE);
  const runtime = useRef<RecordingStoreRuntime>(createRecordingStoreRuntime()).current;

  const clearPending = useCallback((requestId: string) => {
    const timer = runtime.pendingTimers.get(requestId);
    if (timer) clearTimeout(timer);
    runtime.pendingTimers.delete(requestId);
    setState((current) => {
      const pendingRequestIds = new Set(current.pendingRequestIds);
      pendingRequestIds.delete(requestId);
      const pendingSessions = new Map(current.pendingSessions);
      for (const [entityId, pendingId] of pendingSessions) if (pendingId === requestId) pendingSessions.delete(entityId);
      return { ...current, pendingRequestIds, pendingSessions };
    });
  }, [runtime]);

  const markPending = useCallback((requestId: string, entityId?: string) => {
    setState((current) => ({ ...current, pendingRequestIds: new Set(current.pendingRequestIds).add(requestId), pendingSessions: entityId ? new Map(current.pendingSessions).set(entityId, requestId) : current.pendingSessions, error: null }));
  }, []);

  const actions = useRecordingStoreActions({ socket, isAuthenticated, runtime, setState, clearPending, markPending });
  useRecordingStoreEvents({ enabled, socket, isAuthenticated, runtime, setState, requestClipList: actions.requestClipList, clearPending, scheduleTicketExpiry: actions.scheduleTicketExpiry });

  return { state, startRecording: actions.startRecording, stopRecording: actions.stopRecording, deleteRecording: actions.deleteRecording, requestClipList: actions.requestClipList, requestPlaybackTicket: actions.requestPlaybackTicket, clearTicket: actions.clearTicket, clearError: actions.clearError };
}
