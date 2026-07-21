// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordingScheduleEditor } from "./recording-schedule-editor";

afterEach(cleanup);

describe("RecordingScheduleEditor", () => {
  it("keeps a new title blank and exposes required-field feedback", () => {
    render(<RecordingScheduleEditor entityId="rover-a" schedule={null} pending={false} disabled={false} conflict={null} onSubmit={() => undefined} onCancel={() => undefined} onReapply={() => undefined} />);

    const title = screen.getByTestId("recording-schedule-title");
    expect((title as HTMLInputElement).value).toBe("");
    expect((title as HTMLInputElement).required).toBe(true);
    expect(title.getAttribute("autocomplete")).toBe("off");
    expect(title.getAttribute("aria-invalid")).toBe("true");
    expect(title.getAttribute("aria-describedby")).toBe("recording-schedule-title-help recording-schedule-validation-error");
    expect(screen.getByRole("alert").textContent).toMatch(/title must be 1–128 characters/i);
    expect((screen.getByRole("button", { name: "CREATE" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("blocks stale one-time starts, then submits a future one", () => {
    const onSubmit = vi.fn();
    render(<RecordingScheduleEditor entityId="rover-a" schedule={null} pending={false} disabled={false} conflict={null} onSubmit={onSubmit} onCancel={() => undefined} onReapply={() => undefined} />);

    fireEvent.change(screen.getByTestId("recording-schedule-title"), { target: { value: "Night patrol" } });
    fireEvent.change(screen.getByTestId("recording-schedule-date"), { target: { value: "2020-01-01" } });
    fireEvent.change(screen.getByTestId("recording-schedule-time"), { target: { value: "09:00" } });

    const submit = screen.getByRole("button", { name: "CREATE" });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/future start time/i);
    expect(screen.getByTestId("recording-schedule-date").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByTestId("recording-schedule-time").getAttribute("aria-describedby")).toBe("recording-schedule-validation-error");

    fireEvent.change(screen.getByTestId("recording-schedule-date"), { target: { value: "2099-01-01" } });
    expect((submit as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ title: "Night patrol", recurrence: { kind: "one_time" } });
  });

  it("allows a past anchor for a daily recurrence", () => {
    const onSubmit = vi.fn();
    render(<RecordingScheduleEditor entityId="rover-a" schedule={null} pending={false} disabled={false} conflict={null} onSubmit={onSubmit} onCancel={() => undefined} onReapply={() => undefined} />);

    fireEvent.change(screen.getByTestId("recording-schedule-title"), { target: { value: "Daily patrol" } });
    fireEvent.click(screen.getByTestId("recording-schedule-recurrence-daily"));
    fireEvent.change(screen.getByTestId("recording-schedule-date"), { target: { value: "2020-01-01" } });
    expect((screen.getByRole("button", { name: "CREATE" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "CREATE" }));
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ title: "Daily patrol", recurrence: { kind: "daily" } });
  });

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
