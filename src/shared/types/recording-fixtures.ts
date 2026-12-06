import {
  RECORDING_PROTOCOL_VERSION,
  type RecordingClip,
  type RecordingSessionCommandResult,
  type RecordingSessionStatus,
  type RecordingStatusSnapshot,
} from "./recording";

export const recordingSessionStatusFixture: RecordingSessionStatus = {
  protocol_version: RECORDING_PROTOCOL_VERSION,
  request_id: "00000000-0000-4000-8000-000000000001",
  recording_id: "00000000-0000-4000-8000-000000000002",
  entity_id: "rover-a",
  state: "recording",
  started_at_ms: 1_720_000_000_000,
  duration_ms: 2_000,
  bytes_written: 1024,
  reason_code: null,
};

const deviceState = (resources: RecordingStatusSnapshot["desired"]["resources"]): RecordingStatusSnapshot["actual"] => ({
  entity_id: "rover-a",
  authority_epoch: 1,
  applied_revision: 1,
  lease_status: "applied",
  fault: null,
  resources,
});

export const recordingStatusFixture: RecordingStatusSnapshot = {
  entity_id: "rover-a",
  desired_epoch: 1,
  desired_revision: 1,
  desired: {
    privacy_hard_off: false,
    resources: { camera: false, jpeg_publish: false, microphone: false },
  },
  actual: deviceState({ camera: false, jpeg_publish: false, microphone: false }),
  camera_actual: deviceState({ camera: false, jpeg_publish: false, microphone: false }),
  audio_actual: deviceState({ camera: false, jpeg_publish: false, microphone: false }),
};

export const recordingClipFixture: RecordingClip = {
  recording_id: recordingSessionStatusFixture.recording_id,
  entity_id: recordingSessionStatusFixture.entity_id,
  relative_path: "rover-a/clip.mp4",
  started_at_ms: recordingSessionStatusFixture.started_at_ms ?? 0,
  duration_ms: recordingSessionStatusFixture.duration_ms,
  bytes_written: recordingSessionStatusFixture.bytes_written,
  video_codec: "h264",
  audio_codec: "aac",
};

export const recordingCommandResultFixture: RecordingSessionCommandResult = {
  protocol_version: RECORDING_PROTOCOL_VERSION,
  request_id: recordingSessionStatusFixture.request_id,
  accepted: true,
  recording_id: recordingSessionStatusFixture.recording_id,
};

export const commandAckFixture = {
  result: "accepted" as const,
  entity_id: "rover-a",
  status: recordingStatusFixture,
};
