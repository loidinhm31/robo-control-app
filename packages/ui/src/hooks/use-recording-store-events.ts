import { useEffect } from "react";
import type {
  RecordingClipQueryResult,
  RecordingPlaybackTicketResult,
  RecordingSessionCommandResult,
  RecordingSessionStatus,
} from "@robo-fleet/shared/types";
import type { RecordingSocket } from "./use-recording-store";
import {
  clearRecordingRuntime,
  resetMediaState,
  resultError,
  type RecordingStoreRuntime,
  type StoreSetter,
} from "./recording-store-types";

interface RecordingStoreEventsOptions {
  enabled: boolean;
  socket: RecordingSocket | null;
  isAuthenticated: boolean;
  runtime: RecordingStoreRuntime;
  setState: StoreSetter;
  requestClipList: (filter?: { entity_id?: string | null; relative_directory?: string | null }) => string | null;
  clearPending: (requestId: string) => void;
  scheduleTicketExpiry: (recordingId: string, expiresAtMs: number) => void;
}

export function useRecordingStoreEvents({ enabled, socket, isAuthenticated, runtime, setState, requestClipList, clearPending, scheduleTicketExpiry }: RecordingStoreEventsOptions) {
  useEffect(() => {
    if (!enabled) return;
    if (!socket) {
      clearRecordingRuntime(runtime, "recording socket unavailable");
      setState(resetMediaState());
      return;
    }

    const handleStatus = (status: RecordingSessionStatus) => {
      clearPending(status.request_id);
      setState((current) => {
        const statuses = new Map(current.statuses);
        statuses.set(status.recording_id, status);
        return { ...current, statuses, error: status.reason_code ? resultError(status) : current.error };
      });
      if (status.state === "completed" && !runtime.completedRefreshes.has(status.recording_id)) {
        runtime.completedRefreshes.add(status.recording_id);
        requestClipList(runtime.latestClipFilter);
      }
    };

    const handleCommandResult = (result: RecordingSessionCommandResult) => {
      clearPending(result.request_id);
      if (!result.accepted) setState((current) => ({ ...current, error: resultError(result) }));
    };

    const handleClipResult = (result: RecordingClipQueryResult) => {
      clearPending(result.request_id);
      if (result.request_id !== runtime.latestClipRequestId) return;
      setState((current) => ({ ...current, clips: result.accepted ? result.clips : [], clipListState: result.accepted ? "ready" : "error", clipListError: result.accepted ? null : resultError(result) }));
    };

    const handleTicketResult = (result: RecordingPlaybackTicketResult) => {
      const resolver = runtime.ticketResolvers.get(result.request_id);
      if (!resolver) return;
      clearPending(result.request_id);
      const hasTicket = Boolean(result.recording_id && result.url && result.expires_at_ms !== undefined && result.ticket);
      if (hasTicket) {
        setState((current) => ({ ...current, tickets: new Map(current.tickets).set(result.recording_id!, result) }));
        scheduleTicketExpiry(result.recording_id!, result.expires_at_ms!);
      } else {
        setState((current) => ({ ...current, error: resultError(result) }));
      }
      runtime.ticketResolvers.delete(result.request_id);
      if (hasTicket) resolver.resolve(result);
      else resolver.reject(new Error(resultError(result)));
    };

    const handleDeleteResult = (result: import("@robo-fleet/shared/types").RecordingDeleteResult) => {
      clearPending(result.request_id);
      if (result.accepted && result.recording_id) {
        const deletedRecordingId = result.recording_id;
        setState((current) => {
          const tickets = new Map(current.tickets);
          tickets.delete(deletedRecordingId);
          return { ...current, clips: current.clips.filter((clip) => clip.recording_id !== deletedRecordingId), tickets, deleteError: null, deletedRecordingId };
        });
        requestClipList(runtime.latestClipFilter);
      } else {
        setState((current) => ({ ...current, deleteError: resultError(result) }));
      }
    };

    const handleConnect = () => {
      if (!isAuthenticated) return;
      clearRecordingRuntime(runtime, "recording socket reconnected");
      setState(resetMediaState());
      requestClipList();
    };

    const handleDisconnect = () => {
      clearRecordingRuntime(runtime, "socket disconnected");
      setState(resetMediaState());
    };

    socket.on("recording_session_status", handleStatus);
    socket.on("recording_session_command_result", handleCommandResult);
    socket.on("recording_clip_list_result", handleClipResult);
    socket.on("recording_playback_ticket_result", handleTicketResult);
    socket.on("recording_delete_result", handleDeleteResult);
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    if (socket.connected && isAuthenticated) requestClipList();

    return () => {
      socket.off("recording_session_status", handleStatus);
      socket.off("recording_session_command_result", handleCommandResult);
      socket.off("recording_clip_list_result", handleClipResult);
      socket.off("recording_playback_ticket_result", handleTicketResult);
      socket.off("recording_delete_result", handleDeleteResult);
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      clearRecordingRuntime(runtime, "recording store cleaned up");
    };
  }, [clearPending, enabled, isAuthenticated, requestClipList, runtime, scheduleTicketExpiry, setState, socket]);

  useEffect(() => {
    if (!enabled) return;
    if (isAuthenticated) return;
    clearRecordingRuntime(runtime, "authentication session ended");
    setState(resetMediaState());
  }, [enabled, isAuthenticated, runtime, setState]);
}
