// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RecordingOccurrence } from "@robo-fleet/shared/types";
import { recordingScheduleAcceptedResult } from "@robo-fleet/shared/types/recording-schedule-fixtures";
import { RecordingScheduleList } from "./recording-schedule-list";

describe("RecordingScheduleList", () => {
  it("prefers the next nonterminal occurrence over completed history", () => {
    const schedule = recordingScheduleAcceptedResult.schedule!;
    const completed = { occurrence_id: "old", schedule_id: schedule.schedule_id, schedule_revision: 1, entity_id: "rover-a", planned_start_ms: 1_000, planned_end_ms: 2_000, dst_resolution: "exact", state: "completed", retry_count: 0, next_retry_at_ms: null, group_id: null, start_request_id: "request-old", attempts: [], last_error: null, suppressed_by_manual: false, created_at_ms: 1, updated_at_ms: 10, terminal_at_ms: 10, expires_at_ms: 7_776_000_010 } as unknown as RecordingOccurrence;
    const upcoming = { ...completed, occurrence_id: "next", state: "planned", planned_start_ms: 10_000, planned_end_ms: 11_000, updated_at_ms: 11, terminal_at_ms: null, expires_at_ms: null };
    render(<RecordingScheduleList schedules={[schedule]} occurrences={new Map([[completed.occurrence_id, completed], [upcoming.occurrence_id, upcoming]])} pending={new Set()} disabled={false} onCreate={() => undefined} onEdit={() => undefined} onToggle={() => undefined} onDelete={() => undefined} />);
    expect(screen.getByTestId(`recording-occurrence-state-${schedule.schedule_id}`).textContent).toBe("[PLANNED]");
  });
});
