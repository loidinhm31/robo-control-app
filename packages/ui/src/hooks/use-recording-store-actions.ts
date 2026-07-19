import { useCallback } from "react";
import type { RecordingSocket } from "./use-recording-store";
import type { RecordingPlaybackTicketResult } from "@robo-fleet/shared/types";
import {
  createRecordingRequestId,
  createRecordingStartCommand,
  createRecordingStopCommand,
  RECORDING_PROTOCOL_VERSION,
} from "@robo-fleet/shared/types";
import {
  type RecordingClipFilter,
  type RecordingStoreRuntime,
  type StoreSetter,
  resultError,
  REQUEST_TIMEOUT_MS,
} from "./recording-store-types";

interface RecordingStoreActionsOptions {
  socket: RecordingSocket | null;
  isAuthenticated: boolean;
  runtime: RecordingStoreRuntime;
  setState: StoreSetter;
  clearPending: (requestId: string) => void;
  markPending: (requestId: string, entityId?: string) => void;
}

export function useRecordingStoreActions({ socket, isAuthenticated, runtime, setState, clearPending, markPending }: RecordingStoreActionsOptions) {
  const armTimeout = useCallback((requestId: string, onTimeout?: () => void) => {
    runtime.pendingTimers.set(requestId, setTimeout(() => {
      clearPending(requestId);
      onTimeout?.();
    }, REQUEST_TIMEOUT_MS));
  }, [clearPending, runtime]);

  const requestClipList = useCallback((filter: RecordingClipFilter = {}) => {
    if (!socket || !isAuthenticated) return null;
    const requestId = createRecordingRequestId();
    const normalizedFilter = { entity_id: filter.entity_id ?? null, relative_directory: filter.relative_directory ?? null };
    runtime.latestClipRequestId = requestId;
    runtime.latestClipFilter = normalizedFilter;
    markPending(requestId);
    setState((current) => ({ ...current, clipListState: "loading", clipListError: null }));
    socket.emit("recording_clip_list", { protocol_version: RECORDING_PROTOCOL_VERSION, request_id: requestId, ...normalizedFilter });
    armTimeout(requestId, () => setState((current) => ({ ...current, clipListState: "error", clipListError: "recording list request timed out" })));
    return requestId;
  }, [armTimeout, isAuthenticated, markPending, runtime, setState, socket]);

  const startRecording = useCallback((entityId: string, relativeDirectory: string) => {
    if (!socket || !isAuthenticated) return null;
    const command = createRecordingStartCommand(entityId, relativeDirectory);
    markPending(command.request_id, entityId);
    socket.emit("recording_session_command", command);
    armTimeout(command.request_id, () => setState((current) => ({ ...current, error: "recording start request timed out" })));
    return command.request_id;
  }, [armTimeout, isAuthenticated, markPending, setState, socket]);

  const stopRecording = useCallback((recordingId: string, entityId?: string) => {
    if (!socket || !isAuthenticated) return null;
    const command = createRecordingStopCommand(recordingId);
    markPending(command.request_id, entityId);
    socket.emit("recording_session_command", command);
    armTimeout(command.request_id, () => setState((current) => ({ ...current, error: "recording stop request timed out" })));
    return command.request_id;
  }, [armTimeout, isAuthenticated, markPending, setState, socket]);

  const deleteRecording = useCallback((recordingId: string) => {
    if (!socket || !isAuthenticated) return null;
    const requestId = createRecordingRequestId();
    markPending(requestId);
    setState((current) => ({ ...current, deleteError: null, deletedRecordingId: null }));
    socket.emit("recording_delete", {
      protocol_version: RECORDING_PROTOCOL_VERSION,
      request_id: requestId,
      recording_id: recordingId,
    });
    armTimeout(requestId, () => setState((current) => ({ ...current, deleteError: "recording delete request timed out" })));
    return requestId;
  }, [armTimeout, isAuthenticated, markPending, setState, socket]);

  const clearTicket = useCallback((recordingId: string) => {
    const timer = runtime.ticketExpiryTimers.get(recordingId);
    if (timer) clearTimeout(timer);
    runtime.ticketExpiryTimers.delete(recordingId);
    setState((current) => {
      if (!current.tickets.has(recordingId)) return current;
      const tickets = new Map(current.tickets);
      tickets.delete(recordingId);
      return { ...current, tickets };
    });
  }, [runtime, setState]);

  const scheduleTicketExpiry = useCallback((recordingId: string, expiresAtMs: number) => {
    const previousTimer = runtime.ticketExpiryTimers.get(recordingId);
    if (previousTimer) clearTimeout(previousTimer);
    runtime.ticketExpiryTimers.set(recordingId, setTimeout(() => clearTicket(recordingId), Math.max(0, expiresAtMs - Date.now()) + 1));
  }, [clearTicket, runtime]);

  const requestPlaybackTicket = useCallback((recordingId: string) => {
    if (!socket || !isAuthenticated) return Promise.reject(new Error("sign in to play recordings"));
    const requestId = createRecordingRequestId();
    markPending(requestId);
    return new Promise<RecordingPlaybackTicketResult>((resolve, reject) => {
      runtime.ticketResolvers.set(requestId, { resolve, reject });
      socket.emit("recording_playback_ticket", { protocol_version: RECORDING_PROTOCOL_VERSION, request_id: requestId, recording_id: recordingId });
      armTimeout(requestId, () => {
        runtime.ticketResolvers.delete(requestId);
        reject(new Error("playback ticket request timed out"));
      });
    });
  }, [armTimeout, isAuthenticated, markPending, runtime, socket]);

  const clearError = useCallback(() => setState((current) => ({ ...current, error: null, clipListError: null })), [setState]);
  return { requestClipList, startRecording, stopRecording, deleteRecording, requestPlaybackTicket, clearTicket, scheduleTicketExpiry, clearError, resultError };
}
