export const RECORDING_PROTOCOL_VERSION = 1 as const;

export type RecordingSessionState =
  | "starting"
  | "recording"
  | "stopping"
  | "completed"
  | "failed";

export type RecordingReasonCode =
  | "invalid_request"
  | "unauthenticated"
  | "invalid_entity"
  | "invalid_directory"
  | "already_recording"
  | "startup_timeout"
  | "timeout"
  | "storage_unavailable"
  | "encoder_failed"
  | "resource_limit"
  | "not_found"
  | "internal"
  | "active_recording"
  | "partial_recording"
  | "delete_failed";

export interface RecordingDeleteRequest {
  protocol_version: typeof RECORDING_PROTOCOL_VERSION;
  request_id: string;
  recording_id: string;
}

export interface RecordingDeleteResult {
  protocol_version: typeof RECORDING_PROTOCOL_VERSION;
  request_id: string;
  accepted: boolean;
  recording_id?: string;
  reason_code?: RecordingReasonCode;
  detail?: string;
}

export interface RecordingSessionStartAction {
  action: "start";
  entity_id: string;
  relative_directory: string;
}

export interface RecordingSessionStopAction {
  action: "stop";
  recording_id: string;
}

export type RecordingSessionAction =
  | RecordingSessionStartAction
  | RecordingSessionStopAction;

export type RecordingSessionCommand = {
  protocol_version: typeof RECORDING_PROTOCOL_VERSION;
  request_id: string;
} & RecordingSessionAction;

export interface RecordingSessionCommandResult {
  protocol_version: typeof RECORDING_PROTOCOL_VERSION;
  request_id: string;
  accepted: boolean;
  recording_id?: string;
  reason_code?: RecordingReasonCode;
  detail?: string;
}

export interface RecordingSessionStatus {
  protocol_version: typeof RECORDING_PROTOCOL_VERSION;
  request_id: string;
  recording_id: string;
  entity_id: string;
  state: RecordingSessionState;
  started_at_ms: number | null;
  duration_ms: number;
  bytes_written: number;
  reason_code: RecordingReasonCode | null;
}

export interface RecordingClipQuery {
  protocol_version: typeof RECORDING_PROTOCOL_VERSION;
  request_id: string;
  entity_id: string | null;
  relative_directory: string | null;
}

export type RecordingVideoCodec = "h264";
export type RecordingAudioCodec = "aac";

export interface RecordingClip {
  recording_id: string;
  entity_id: string;
  relative_path: string;
  started_at_ms: number;
  duration_ms: number;
  bytes_written: number;
  video_codec: RecordingVideoCodec;
  audio_codec: RecordingAudioCodec;
}

export interface RecordingClipQueryResult {
  protocol_version: typeof RECORDING_PROTOCOL_VERSION;
  request_id: string;
  accepted: boolean;
  clips: RecordingClip[];
  reason_code: RecordingReasonCode | null;
  detail: string | null;
}

export interface RecordingPlaybackTicketRequest {
  protocol_version: typeof RECORDING_PROTOCOL_VERSION;
  request_id: string;
  recording_id: string;
}

export interface RecordingPlaybackTicketResult {
  protocol_version: typeof RECORDING_PROTOCOL_VERSION;
  request_id: string;
  accepted?: boolean;
  recording_id?: string;
  ticket?: string;
  url?: string;
  expires_at_ms?: number;
  reason_code?: RecordingReasonCode;
  detail?: string;
}

// Compatibility types for the in-progress scheduler device-control draft.
// Manual file sessions intentionally use recording_session_* events instead.
export interface RecordingResourceState {
  camera: boolean;
  jpeg_publish: boolean;
  microphone: boolean;
}

export interface RecordingDeviceState {
  entity_id: string;
  authority_epoch: number;
  applied_revision: number;
  lease_status: "applied" | "pending" | "rejected";
  fault: string | null;
  resources: RecordingResourceState;
}

export interface RecordingStatusSnapshot {
  entity_id: string;
  desired_epoch: number;
  desired_revision: number;
  desired: {
    privacy_hard_off: boolean;
    resources: RecordingResourceState;
  };
  actual: RecordingDeviceState | null;
  camera_actual: RecordingDeviceState | null;
  audio_actual: RecordingDeviceState | null;
}

export interface RecordingCommandAck {
  result: "accepted";
  entity_id?: string;
  status?: RecordingStatusSnapshot;
}

export interface RecordingCommandRejection {
  result: "rejected" | "conflict";
  entity_id?: string;
  reason?: string;
  status?: RecordingStatusSnapshot;
}

export interface SchedulerMediaOverrideCommand {
  kind: "set_camera_override" | "set_audio_override";
  entity_id: string;
  enabled: boolean;
  requested_by: "authenticated-user";
}

export function isValidRelativeRecordingDirectory(value: string): boolean {
  return value.length > 0 && value.length <= 240 &&
    !value.startsWith("/") && !value.includes("\\") &&
    value.split("/").every((part) => part.length > 0 && part !== "." &&
      part !== ".." && /^[A-Za-z0-9_.-]+$/.test(part));
}

export function createRecordingRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  const randomHex = (length: number) => Array.from({ length }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${randomHex(8)}-${randomHex(4)}-4${randomHex(3)}-${(8 + Math.floor(Math.random() * 4)).toString(16)}${randomHex(3)}-${randomHex(12)}`;
}

export function createRecordingStartCommand(
  entityId: string,
  relativeDirectory: string,
): RecordingSessionCommand {
  return {
    protocol_version: RECORDING_PROTOCOL_VERSION,
    request_id: createRecordingRequestId(),
    action: "start",
    entity_id: entityId,
    relative_directory: relativeDirectory,
  };
}

export function createRecordingStopCommand(
  recordingId: string,
): RecordingSessionCommand {
  return {
    protocol_version: RECORDING_PROTOCOL_VERSION,
    request_id: createRecordingRequestId(),
    action: "stop",
    recording_id: recordingId,
  };
}
