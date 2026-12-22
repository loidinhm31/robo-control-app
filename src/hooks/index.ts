// Hooks exports

export {
  useConnection,
  type UseConnectionReturn,
} from "./useConnection";

export {
  useTelemetry,
  type UseTelemetryReturn,
} from "./useTelemetry";

export {
  useFleet,
  type UseFleetReturn,
} from "./useFleet";

export {
  useDraggableWindow,
  type Position,
  type UseDraggableWindowOptions,
  type UseDraggableWindowReturn,
} from "./useDraggableWindow";

export {
  useMetricColor,
  getMetricColor,
  getMetricStatus,
  type MetricType,
  type MetricThresholds,
  type UseMetricColorOptions,
  type UseMetricColorReturn,
} from "./useMetricColor";

export { useFleetResourceState, type FleetResourceState } from "./use-fleet-resource-state";
export {
  useMediaState,
  type MediaStateUpdater,
  type UseMediaStateOptions,
  type UseMediaStateReturn,
} from "./use-media-state";
export {
  POWER_COMMAND_TIMEOUT_MS,
  useStandbyPower,
  usePowerState,
  type StandbyPowerSocket,
  type UseStandbyPowerResult,
  type UsePowerStateResult,
} from "./use-power-state";

export {
  useAudioStream,
  type UseAudioStreamReturn,
} from "./use-audio-stream";
export { useMediaReleaseRetry } from "./use-media-release-retry";

export {
  useBrowserVoiceCapture,
  type BrowserVoiceCaptureState,
  type BrowserVoiceSocket,
  type UseBrowserVoiceCaptureReturn,
} from "./use-browser-voice-capture";

export {
  useRecordingStore,
  type ClipListState,
  type RecordingClipFilter,
  type RecordingSocket,
  type RecordingStoreState,
  type UseRecordingStoreResult,
} from "./use-recording-store";

export { useRecordingElapsed } from "./use-recording-elapsed";
export { isRecordingSessionActive, selectRecordingStatusForEntity } from "./recording-store-types";
export {
  useRecordingScheduleStore,
  type RecordingScheduleSocket,
  type RecordingScheduleStoreState,
  type UseRecordingScheduleStoreResult,
} from "./use-recording-schedule-store";
