// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RecordingOccurrence } from "@robo-fleet/shared/types";
import { RecordingOccurrenceStatus } from "./recording-occurrence-status";

describe("RecordingOccurrenceStatus", () => {
  it("makes retry, manual suppression, and error detail visible without an action", () => {
    const occurrence = { occurrence_id: "1", schedule_id: "schedule", schedule_revision: 1, entity_id: "rover-a", planned_start_ms: 1_720_000_000_000, planned_end_ms: 1_720_000_060_000, dst_resolution: "gap_shifted", state: "start_pending", retry_count: 2, next_retry_at_ms: 1_720_000_010_000, group_id: null, start_request_id: "2", attempts: [], last_error: { reason_code: "unavailable", detail: "recorder unavailable" }, suppressed_by_manual: true, created_at_ms: 1, updated_at_ms: 2, terminal_at_ms: null, expires_at_ms: null } as unknown as RecordingOccurrence;
    render(<RecordingOccurrenceStatus scheduleId="schedule" occurrence={occurrence} />);
    expect(screen.getByText("[RETRYING]")).toBeTruthy();
    expect(screen.getByText("suppressed by manual recording")).toBeTruthy();
    expect(screen.getByText("recorder unavailable")).toBeTruthy();
  });
});
