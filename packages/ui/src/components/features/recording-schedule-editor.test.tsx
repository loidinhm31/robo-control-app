// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecordingScheduleEditor } from "./recording-schedule-editor";

describe("RecordingScheduleEditor", () => {
  it("blocks an unsafe output directory and supports a keyboard recurrence choice", () => {
    render(<RecordingScheduleEditor entityId="rover-a" schedule={null} pending={false} disabled={false} conflict={null} onSubmit={() => undefined} onCancel={() => undefined} onReapply={() => undefined} />);
    fireEvent.change(screen.getByTestId("recording-schedule-title"), { target: { value: "Night patrol" } });
    fireEvent.click(screen.getByTestId("recording-schedule-recurrence-weekly"));
    fireEvent.change(screen.getByTestId("recording-schedule-directory"), { target: { value: "../secret" } });
    expect((screen.getByRole("button", { name: "CREATE" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/safe relative directory/i)).toBeTruthy();
    fireEvent.change(screen.getByTestId("recording-schedule-directory"), { target: { value: "schedules/night" } });
    fireEvent.click(screen.getByTestId("recording-schedule-weekday-monday"));
    expect((screen.getByRole("button", { name: "CREATE" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
