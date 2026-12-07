// Socket.IO event types — web_bridge/src/main.rs is source of truth

export type AuthErrorReason =
  | "invalid_credentials"
  | "token_expired"
  | "rate_limited"
  | "idle_timeout";

export interface AuthErrorEvent {
  reason: AuthErrorReason;
}

import type { VideoFrame } from "./telemetry";
import type { DetectionFrame, TrackingTelemetry } from "./tracking";
import type {
  WebArmCommand,
  WebRoverCommand,
  WebTrackingCommand,
} from "./commands";
import type {
  SpeechTranscription,
  SttStatus,
  TtsCommandAck,
  TtsCommandInput,
  TtsCommandResult,
  TtsConfigState,
  TtsConfigUpdate,
  VoiceCommandAudioFrame,
  VoiceCommandControl,
  VoiceStatus,
} from "./voice";
import type { ResourceSnapshot } from "./resource";
import type { SystemMetrics } from "./performance";
import type {
  LifecycleCapability,
  LifecycleCapabilitiesPayload,
  LifecycleCommand,
  LifecycleCommandResult,
  LifecycleStatus,
} from "./lifecycle";
import type {
  FleetStatus,
  FleetSelectCommand,
  ActiveRoversStatus,
} from "./fleet";
import type {
  RecordingClipQuery,
  RecordingClipQueryResult,
  RecordingDeleteRequest,
  RecordingDeleteResult,
  RecordingPlaybackTicketRequest,
  RecordingPlaybackTicketResult,
  RecordingSessionCommand,
  RecordingSessionCommandResult,
  RecordingSessionStatus,
  RecordingCommandAck,
  RecordingCommandRejection,
  RecordingStatusSnapshot,
  SchedulerMediaOverrideCommand,
} from "./recording";
import type {
  RecordingOccurrence,
  RecordingScheduleCommand,
  RecordingScheduleCommandResult,
  RecordingScheduleQuery,
  RecordingSchedulerStatus,
  RecordingScheduleSnapshot,
} from "./recording-schedule";
import type {
  PowerCommandSocketResult,
  PowerHistoryQuery,
  PowerHistoryResult,
  PowerPolicyRequest,
  PowerStatus,
  PowerTransition,
  PowerWakeRequest,
  PowerWakeResult,
} from "./power";

export interface LegacyAudioFrameEvent {
  timestamp: number;
  frame_id: number;
  sample_rate: number;
  channels: number;
  format: string;
  data: number[];
}

export interface OriginAudioFrameEvent extends LegacyAudioFrameEvent {
  capture_timestamp_ms: number;
  stream_id: string;
  sample_count: number;
  entity_id?: string | null;
}

export interface BrowserAudioFrameMetadata {
  protocol_version: 1;
  timestamp: number;
  capture_timestamp_ms: number;
  stream_id: string;
  frame_id: number;
  sample_rate: number;
  channels: number;
  sample_count: number;
  duration_ms: number;
  format: "s16le";
  entity_id?: string | null;
  data?: never;
}

export interface WalkieAudioFrameMetadata {
  protocol_version: 1;
  stream_id: string;
  frame_id: number;
  capture_timestamp_ms: number;
  sample_rate: number;
  channels: 1;
  sample_count: number;
  format: "f32le";
}

export type WalkieAudioBinaryPayload = Float32Array | ArrayBuffer;

export type AudioBinaryPayload =
  | ArrayBuffer
  | ArrayBufferView
  | Blob
  | number[]
  | null
  | undefined;

export type AudioFrameEvent =
  | LegacyAudioFrameEvent
  | OriginAudioFrameEvent
  | BrowserAudioFrameMetadata;

export interface EntityMediaState {
  entity_id: string;
  camera_enabled: boolean;
  stream_enabled: boolean;
  audio_enabled: boolean;
  updated_at_ms: number;
}

export type MediaState = EntityMediaState;

export interface ServerToClientEvents {
  auth_token: (token: string) => void;
  auth_error: (event: AuthErrorEvent) => void;
  command_ack: () => void;
  video_frame: (
    frame: Omit<VideoFrame, "data">,
    data: ArrayBuffer | Uint8Array,
  ) => void;
  media_state: (data: MediaState) => void;
  audio_frame: (
    frame: AudioFrameEvent,
    binaryData?: AudioBinaryPayload,
  ) => void;
  detections: (frame: DetectionFrame) => void;
  tracked_detections: (frame: DetectionFrame) => void;
  tracking_telemetry: (telemetry: TrackingTelemetry) => void;
  servo_telemetry: (telemetry: TrackingTelemetry) => void;
  transcription: (data: SpeechTranscription) => void;
  voice_command_transcription: (data: SpeechTranscription) => void;
  stt_status: (status: SttStatus) => void;
  tts_command_ack: (ack: TtsCommandAck) => void;
  tts_command_result: (result: TtsCommandResult) => void;
  tts_config_state: (state: TtsConfigState) => void;
  voice_status: (status: VoiceStatus) => void;
  resource_snapshot: (snapshot: ResourceSnapshot) => void;
  performance_metrics: (metrics: SystemMetrics) => void;
  lifecycle_capability: (capability: LifecycleCapability) => void;
  lifecycle_capabilities: (capabilities: LifecycleCapabilitiesPayload) => void;
  lifecycle_status: (status: LifecycleStatus) => void;
  node_lifecycle_command_result: (result: LifecycleCommandResult) => void;
  fleet_status: (status: FleetStatus) => void;
  active_rovers_status: (status: ActiveRoversStatus) => void;
  recording_session_command_result: (result: RecordingSessionCommandResult) => void;
  recording_session_status: (status: RecordingSessionStatus) => void;
  recording_clip_list_result: (result: RecordingClipQueryResult) => void;
  recording_playback_ticket_result: (result: RecordingPlaybackTicketResult) => void;
  recording_delete_result: (result: RecordingDeleteResult) => void;
  recording_status: (status: RecordingStatusSnapshot) => void;
  recording_command_status: (result: RecordingCommandAck | RecordingCommandRejection) => void;
  recording_schedule_command_result: (result: RecordingScheduleCommandResult) => void;
  recording_schedule_snapshot: (snapshot: RecordingScheduleSnapshot) => void;
  recording_occurrence_status: (occurrence: RecordingOccurrence) => void;
  recording_scheduler_status: (status: RecordingSchedulerStatus) => void;
  power_status: (status: PowerStatus) => void;
  power_transition: (transition: PowerTransition) => void;
  power_command_result: (result: PowerCommandSocketResult) => void;
  power_wake_result: (result: PowerWakeResult) => void;
  power_history_result: (result: PowerHistoryResult) => void;
}

export interface ClientToServerEvents {
  auth_refresh: (request: { token: string }) => void;
  arm_command: (command: WebArmCommand) => void;
  rover_command: (command: WebRoverCommand) => void;
  tracking_command: (command: WebTrackingCommand) => void;
  camera_control: (control: { command: "start" | "stop" }) => void;
  stream_control: (control: {
    command: "start" | "stop";
    video_enabled: boolean;
    audio_enabled?: boolean;
    target_fps?: number;
  }) => void;
  audio_control: (control: { command: "start" | "stop" }) => void;
  tts_command: (command: TtsCommandInput) => void;
  tts_config_update: (update: TtsConfigUpdate) => void;
  audio_stream: (
    metadata: WalkieAudioFrameMetadata,
    payload: WalkieAudioBinaryPayload,
  ) => void;
  voice_command_control: (control: VoiceCommandControl) => void;
  voice_command_audio: (frame: VoiceCommandAudioFrame) => void;
  fleet_select: (command: FleetSelectCommand) => void;
  node_lifecycle_command: (command: LifecycleCommand) => void;
  recording_session_command: (command: RecordingSessionCommand) => void;
  recording_clip_list: (query: RecordingClipQuery) => void;
  recording_playback_ticket: (request: RecordingPlaybackTicketRequest) => void;
  recording_delete: (request: RecordingDeleteRequest) => void;
  recording_command: (command: { command: SchedulerMediaOverrideCommand }) => void;
  recording_schedule_command: (command: RecordingScheduleCommand) => void;
  recording_schedule_query: (query: RecordingScheduleQuery) => void;
  power_policy: (request: PowerPolicyRequest) => void;
  power_wake: (request: PowerWakeRequest) => void;
  power_history: (query: PowerHistoryQuery) => void;
  performance_control: (control: { enabled: boolean }) => void;
}

function verifySocketContracts(): void {
  const walkieMetadata = {
    protocol_version: 1,
    stream_id: "550e8400-e29b-41d4-a716-446655440000",
    frame_id: 0,
    capture_timestamp_ms: 1720000000000,
    sample_rate: 48_000,
    channels: 1,
    sample_count: 960,
    format: "f32le",
  } satisfies WalkieAudioFrameMetadata;

  const walkiePayload = new Float32Array(
    960,
  ) satisfies WalkieAudioBinaryPayload;

  void [walkieMetadata, walkiePayload];
}

void verifySocketContracts;
