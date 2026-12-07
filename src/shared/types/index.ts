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

// Resource monitoring
export type {
  NodeResourceState,
  NodeResourceUsage,
  ResourceRole,
  ResourceScope,
  ResourceSnapshot,
  ResourceSource,
} from "./resource";

// Lifecycle control
export { LIFECYCLE_PROTOCOL_VERSION } from "./lifecycle";
export type {
  LifecycleCapability,
  LifecycleCapabilitiesPayload,
  LifecycleCommand,
  LifecycleCommandResult,
  LifecycleComponentState,
  LifecycleComponentStatus,
  LifecycleDesiredState,
  LifecycleEffectiveState,
  LifecycleReasonCode,
  LifecycleRole,
  LifecycleStatus,
  LifecycleTarget,
} from "./lifecycle";

// Workload power coordination
export { POWER_PROTOCOL_VERSION } from "./power";
export type {
  PowerAuthority,
  PowerAuthoritySnapshot,
  PowerCommand,
  PowerCommandAction,
  PowerCommandResult,
  PowerDemand,
  PowerDemandAction,
  PowerDemandPriority,
  PowerDemandSource,
  PowerEvent,
  PowerEventType,
  PowerHistoryQuery,
  PowerHistoryResult,
  PowerPolicy,
  PowerPolicyRequest,
  PowerProfile,
  PowerReasonCode,
  PowerRole,
  PowerState,
  PowerStatus,
  PowerTransition,
  PowerWakeRequest,
  PowerWakeResult,
} from "./power";

// UI
export type { LogEntry, ConnectionState } from "./ui";
// Performance
export type { SystemMetrics, NodeMetrics } from "./performance";


// Socket
export type {
  ServerToClientEvents,
  ClientToServerEvents,
  MediaState,
  AuthErrorReason,
  AuthErrorEvent,
  EntityMediaState,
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

// Durable recording schedules; manual session and retired lease-draft contracts stay separate.
export {
  RECORDING_SCHEDULE_PROTOCOL_VERSION,
} from "./recording-schedule";
export {
  createRecordingScheduleRequestId,
  isSupportedTimeZone,
  localStartOf,
  recordingScheduleDirectoryError,
  recordingScheduleValidationError,
  SCHEDULE_MAX_DURATION_MS,
  SCHEDULE_MIN_DURATION_MS,
} from "./recording-schedule-helpers";
export type {
  DstResolution,
  IsoWeekday,
  RecordingAttemptState,
  RecordingClipAttempt,
  RecordingLocalStart,
  RecordingOccurrence,
  RecordingOccurrenceError,
  RecordingOccurrenceState,
  RecordingSchedule,
  RecordingScheduleAction,
  RecordingScheduleCommand,
  RecordingScheduleCommandResult,
  RecordingScheduleDefinition,
  RecordingScheduleQuery,
  RecordingScheduleReasonCode,
  RecordingScheduleRecurrence,
  RecordingSchedulerReadiness,
  RecordingSchedulerStatus,
  RecordingScheduleSnapshot,
} from "./recording-schedule";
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
