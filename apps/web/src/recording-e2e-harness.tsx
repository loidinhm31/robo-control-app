import { useEffect, useMemo } from "react";
import type {
  FleetStatus,
  RecordingClip,
  RecordingPlaybackTicketResult,
  RecordingSessionCommand,
  RecordingSessionStatus,
} from "@robo-fleet/shared/types";
import { recordingClipFixture } from "@robo-fleet/shared/types/recording-fixtures";
import { MediaRecordingPage } from "@robo-fleet/ui/components/pages";
import type { RecordingSocket } from "@robo-fleet/ui/hooks";

type Listener = (...args: never[]) => void;
const ROVER_B_RECORDING_ID = "00000000-0000-4000-8000-000000000010";
const ROVER_B_REQUEST_ID = "00000000-0000-4000-8000-000000000011";

function statusFor(entityId: string, recordingId: string, requestId: string, state: RecordingSessionStatus["state"]): RecordingSessionStatus {
  return { protocol_version: 1, request_id: requestId, recording_id: recordingId, entity_id: entityId, state, started_at_ms: 1_720_000_000_000, duration_ms: state === "recording" ? 4_000 : 12_000, bytes_written: state === "recording" ? 12_345 : 54_321, reason_code: null };
}

function clipFor(entityId: string, recordingId: string): RecordingClip {
  return { ...recordingClipFixture, entity_id: entityId, recording_id: recordingId, relative_path: `${entityId}/clip.mp4` };
}

class RecordingE2ESocket {
  connected = true;
  private readonly listeners = new Map<string, Set<Listener>>();
  private clips: RecordingClip[] = [
    clipFor("rover-a", recordingClipFixture.recording_id),
    clipFor("rover-b", ROVER_B_RECORDING_ID),
  ];

  on(event: string, listener: Listener): this {
    const listeners = this.listeners.get(event) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(event, listeners);
    return this;
  }

  off(event: string, listener: Listener): this {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  emit(event: string, ...args: unknown[]): boolean {
    const payload = args[0];
    if (event === "recording_clip_list") {
      const request = payload as { request_id: string };
      queueMicrotask(() => this.dispatch("recording_clip_list_result", { protocol_version: 1, request_id: request.request_id, accepted: true, clips: this.clips, reason_code: null, detail: null }));
    }
    if (event === "recording_session_command") {
      const command = payload as RecordingSessionCommand;
      const entityId = "entity_id" in command ? command.entity_id : command.recording_id === ROVER_B_RECORDING_ID ? "rover-b" : "rover-a";
      const recordingId = "recording_id" in command ? command.recording_id : recordingClipFixture.recording_id;
      queueMicrotask(() => this.dispatch("recording_session_status", statusFor(entityId, recordingId, command.request_id, command.action === "start" ? "recording" : "completed")));
    }
    if (event === "recording_playback_ticket") {
      const request = payload as { request_id: string; recording_id: string };
      const result: RecordingPlaybackTicketResult = { protocol_version: 1, request_id: request.request_id, recording_id: request.recording_id, ticket: "e2e-ticket", url: "/recordings/playback/e2e-ticket", expires_at_ms: Date.now() + 60_000 };
      queueMicrotask(() => this.dispatch("recording_playback_ticket_result", result));
    }
    if (event === "recording_delete") {
      const request = payload as { request_id: string; recording_id: string };
      const accepted = this.clips.some((clip) => clip.recording_id === request.recording_id);
      if (accepted) this.clips = this.clips.filter((clip) => clip.recording_id !== request.recording_id);
      queueMicrotask(() => this.dispatch("recording_delete_result", { protocol_version: 1, request_id: request.request_id, recording_id: request.recording_id, accepted, reason_code: null, detail: null }));
    }
    return true;
  }

  dispatch(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args as never[]);
  }
}

export function RecordingE2EHarness() {
  const socket = useMemo(() => new RecordingE2ESocket(), []);
  useEffect(() => {
    socket.dispatch("recording_session_status", statusFor("rover-b", ROVER_B_RECORDING_ID, ROVER_B_REQUEST_ID, "recording"));
  }, [socket]);
  const fleetStatus: FleetStatus = { selected_entity: "rover-a", fleet_roster: ["rover-a", "rover-b"], timestamp: 1_720_000_000_000 };
  return <MediaRecordingPage socket={socket as unknown as RecordingSocket} playbackOrigin="http://localhost:3030" isConnected isAuthenticated fleetStatus={fleetStatus} />;
}
