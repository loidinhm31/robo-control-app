import { describe, expect, it } from "vitest";
import type { RecordingScheduleDefinition } from "@robo-fleet/shared/types";
import { recordingScheduleValidationError } from "@robo-fleet/shared/types";

const NOW_MS = Date.UTC(2026, 6, 21, 12, 0);

function schedule(
  recurrence: RecordingScheduleDefinition["recurrence"],
  title = "Night patrol",
): RecordingScheduleDefinition {
  return {
    entity_id: "rover-a",
    title,
    enabled: true,
    recurrence,
    duration_ms: 60 * 60 * 1_000,
    relative_directory_template: "scheduled",
  };
}

function oneTime(date: string, time: string, timezone = "UTC") {
  return { kind: "one_time" as const, local_start: { date, time, timezone } };
}

describe("recordingScheduleValidationError", () => {
  it("rejects a stale one-time start and accepts a future one", () => {
    expect(recordingScheduleValidationError(schedule(oneTime("2026-07-21", "11:59")), NOW_MS)).toMatch(/future start time/i);
    expect(recordingScheduleValidationError(schedule(oneTime("2026-07-21", "12:01")), NOW_MS)).toBeNull();
  });

  it("compares the selected timezone instead of the browser timezone", () => {
    const beforeLocalNoon = oneTime("2026-07-21", "09:59", "Asia/Ho_Chi_Minh");
    const afterLocalNoon = oneTime("2026-07-21", "10:01", "Asia/Ho_Chi_Minh");
    const utcNow = Date.UTC(2026, 6, 21, 3, 0);
    expect(recordingScheduleValidationError(schedule(beforeLocalNoon), utcNow)).toMatch(/future start time/i);
    expect(recordingScheduleValidationError(schedule(afterLocalNoon), utcNow)).toBeNull();
  });

  it("uses the earlier instant for a DST fold and shifts a gap forward", () => {
    const fold = oneTime("2026-11-01", "01:30", "America/New_York");
    expect(recordingScheduleValidationError(schedule(fold), Date.UTC(2026, 10, 1, 6, 0))).toMatch(/future start time/i);

    const gap = oneTime("2026-03-08", "02:30", "America/New_York");
    expect(recordingScheduleValidationError(schedule(gap), Date.UTC(2026, 2, 8, 6, 59))).toBeNull();
    expect(recordingScheduleValidationError(schedule(gap), Date.UTC(2026, 2, 8, 7, 1))).toMatch(/future start time/i);
  });

  it("does not apply one-time staleness to daily or weekly anchors", () => {
    const localStart = { date: "2020-01-01", time: "09:00", timezone: "UTC" };
    expect(recordingScheduleValidationError(schedule({ kind: "daily", local_start: localStart }), NOW_MS)).toBeNull();
    expect(recordingScheduleValidationError(schedule({ kind: "weekly", local_start: localStart, weekdays: ["monday"] }), NOW_MS)).toBeNull();
  });

  it("reports malformed wall-clock fields and blank titles", () => {
    expect(recordingScheduleValidationError(schedule(oneTime("2026-02-30", "09:00")), NOW_MS)).toMatch(/valid local date/i);
    expect(recordingScheduleValidationError(schedule(oneTime("2026-07-21", "09:00"), "   "), NOW_MS)).toMatch(/title/i);
  });
});
