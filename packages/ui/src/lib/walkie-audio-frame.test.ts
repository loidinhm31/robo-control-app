import { describe, expect, it } from "vitest";
import { normalizeWalkieAudioFrame } from "./walkie-audio-frame";

const metadata = () => ({
  protocol_version: 1 as const,
  stream_id: "550e8400-e29b-41d4-a716-446655440000",
  frame_id: 4,
  capture_timestamp_ms: 1_716_999_999_950,
  sample_rate: 16_000,
  channels: 1 as const,
  sample_count: 2,
  format: "f32le" as const,
});

describe("normalizeWalkieAudioFrame", () => {
  it("accepts the frozen metadata-plus-binary contract", () => {
    const payload = new Float32Array([0.25, -0.5]);
    const result = normalizeWalkieAudioFrame(metadata(), payload);

    expect(result.metadata).toEqual(metadata());
    expect(result.payload).toBe(payload);
  });

  it("accepts ArrayBuffer payloads", () => {
    const payload = new Float32Array([0.25, -0.5]).buffer;
    const result = normalizeWalkieAudioFrame(metadata(), payload);

    expect(Array.from(result.payload)).toEqual([0.25, -0.5]);
  });

  it.each([
    [
      "wrong version",
      { ...metadata(), protocol_version: 2 },
      new Float32Array(2),
    ],
    ["non-mono", { ...metadata(), channels: 2 }, new Float32Array(2)],
    ["bad format", { ...metadata(), format: "s16le" }, new Float32Array(2)],
    ["bad uuid", { ...metadata(), stream_id: "bad-id" }, new Float32Array(2)],
    ["payload mismatch", metadata(), new Float32Array(3)],
    ["non-finite payload", metadata(), new Float32Array([0, Number.NaN])],
    ["missing payload", metadata(), undefined],
  ])("rejects %s", (_name, nextMetadata, payload) => {
    expect(() => normalizeWalkieAudioFrame(nextMetadata, payload)).toThrow();
  });
});
