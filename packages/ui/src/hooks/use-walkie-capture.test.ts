import { describe, expect, it } from "vitest";
import { walkieFrameSize } from "./walkie-capture-runtime";

describe("walkieFrameSize", () => {
  it.each([
    [16_000, 320],
    [44_100, 882],
    [48_000, 960],
  ])("uses 20 ms at the actual %i Hz context rate", (sampleRate, expected) => {
    expect(walkieFrameSize(sampleRate)).toBe(expected);
    expect(expected / sampleRate).toBeCloseTo(0.02, 8);
  });
});
