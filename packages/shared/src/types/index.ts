// Central export for all types

// Commands
export type {
  JointPositions,
  WebArmCommand,
  WebRoverCommand,
  WebTrackingCommand,
} from "./commands";

// Telemetry
export type {
  ArmTelemetry,
  RoverTelemetry,
  VideoFrame,
  OverlayData,
  VideoStats,
  CameraStatus,
} from "./telemetry";

// Tracking
export type {
  BoundingBox,
  DetectionResult,
  DetectionFrame,
  DetectionDisplaySettings,
  TrackingState,
  ControlMode,
  TrackingTarget,
  TrackingTelemetry,
  ControlOutput,
} from "./tracking";

// Voice
export type {
  SpeechTranscription,
  SpeechStats,
  SttProfile,
  SttSourceKind,
  SttState,
  SttStatus,
  VoiceCommandAudioFrame,
  VoiceCommandControl,
  PlaybackSource,
  PlaybackState,
  PlaybackStateKind,
  TtsAckState,
  TtsCommand,
  TtsCommandAck,
  TtsCommandInput,
  TtsCommandResult,
  TtsConfigCommand,
  TtsConfigState,
  TtsConfigUpdate,
  TtsLanguage,
  TtsPriority,
  TtsResultState,
  TtsRuntimeConfig,
  VoiceReasonCode,
  VoiceState,
  VoiceStatus,
} from "./voice";

// Performance
export type { NodeMetrics, SystemMetrics } from "./performance";

// UI
export type { LogEntry, ConnectionState } from "./ui";

// Socket
export type {
  ServerToClientEvents,
  ClientToServerEvents,
  AuthErrorReason,
  AuthErrorEvent,
  AudioBinaryPayload,
  AudioFrameEvent,
  BrowserAudioFrameMetadata,
  LegacyAudioFrameEvent,
  OriginAudioFrameEvent,
  WalkieAudioBinaryPayload,
  WalkieAudioFrameMetadata,
} from "./socket";

// Fleet
export type {
  FleetStatus,
  FleetSelectCommand,
  RoverStatus,
  FleetRosterUpdate,
  ActiveRoversStatus,
} from "./fleet";

// Manual recording and playback
export {
  RECORDING_PROTOCOL_VERSION,
  createRecordingRequestId,
  createRecordingStartCommand,
  createRecordingStopCommand,
  isValidRelativeRecordingDirectory,
} from "./recording";
export type {
  RecordingAudioCodec,
  RecordingClip,
  RecordingClipQuery,
  RecordingClipQueryResult,
  RecordingDeleteRequest,
  RecordingDeleteResult,
  RecordingReasonCode,
  RecordingSessionAction,
  RecordingSessionCommand,
  RecordingSessionCommandResult,
  RecordingSessionState,
  RecordingSessionStatus,
  RecordingPlaybackTicketRequest,
  RecordingPlaybackTicketResult,
  RecordingVideoCodec,
  RecordingCommandAck,
  RecordingCommandRejection,
  RecordingDeviceState,
  RecordingResourceState,
  RecordingStatusSnapshot,
  SchedulerMediaOverrideCommand,
} from "./recording";
