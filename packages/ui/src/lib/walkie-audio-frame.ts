import type {
  WalkieAudioBinaryPayload,
  WalkieAudioFrameMetadata,
} from "@robo-fleet/shared/types";

const MIN_SAMPLE_RATE = 8_000;
const MAX_SAMPLE_RATE = 192_000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const safeInteger = (value: unknown, field: string): number => {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new Error(`${field} must be a non-negative safe integer`);
  }
  return value as number;
};

const normalizePayload = (payload: WalkieAudioBinaryPayload): Float32Array => {
  if (payload instanceof Float32Array) return payload;
  if (payload instanceof ArrayBuffer) return new Float32Array(payload);
  throw new Error("walkie payload must be Float32Array or ArrayBuffer");
};

export interface NormalizedWalkieAudioFrame {
  metadata: WalkieAudioFrameMetadata;
  payload: Float32Array;
}

export function normalizeWalkieAudioFrame(
  metadata: WalkieAudioFrameMetadata | unknown,
  payload: WalkieAudioBinaryPayload | undefined,
): NormalizedWalkieAudioFrame {
  if (typeof metadata !== "object" || metadata === null) {
    throw new Error("walkie metadata must be an object");
  }
  if (payload === undefined) {
    throw new Error("missing walkie binary attachment");
  }

  const candidate = metadata as Record<string, unknown>;
  if (candidate.protocol_version !== 1) {
    throw new Error("unsupported walkie protocol_version");
  }
  if (candidate.format !== "f32le") {
    throw new Error("walkie format must be f32le");
  }
  if (candidate.channels !== 1) {
    throw new Error("walkie payload must be mono");
  }

  const streamId = candidate.stream_id;
  if (typeof streamId !== "string" || !UUID_PATTERN.test(streamId)) {
    throw new Error("stream_id must be a UUID");
  }

  const frameId = safeInteger(candidate.frame_id, "frame_id");
  const captureTimestampMs = safeInteger(
    candidate.capture_timestamp_ms,
    "capture_timestamp_ms",
  );
  const sampleRate = safeInteger(candidate.sample_rate, "sample_rate");
  const sampleCount = safeInteger(candidate.sample_count, "sample_count");
  if (sampleRate < MIN_SAMPLE_RATE || sampleRate > MAX_SAMPLE_RATE) {
    throw new Error("unsupported sample_rate");
  }
  if (sampleCount === 0) {
    throw new Error("sample_count must be positive");
  }

  const normalizedPayload = normalizePayload(payload);
  if (normalizedPayload.length !== sampleCount) {
    throw new Error("sample_count does not match walkie payload");
  }
  if (!normalizedPayload.every(Number.isFinite)) {
    throw new Error("walkie payload contains non-finite samples");
  }

  return {
    metadata: {
      protocol_version: 1,
      stream_id: streamId,
      frame_id: frameId,
      capture_timestamp_ms: captureTimestampMs,
      sample_rate: sampleRate,
      channels: 1,
      sample_count: sampleCount,
      format: "f32le",
    },
    payload: normalizedPayload,
  };
}
