// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordingSessionControl } from "./recording-session-control";
import { recordingSessionStatusFixture } from "@robo-fleet/shared/types/recording-fixtures";

afterEach(cleanup);

describe("recording session control", () => {
  it("does not start an unauthenticated or invalid path session", () => {
    const onStart = vi.fn();
    render(<RecordingSessionControl entityId="rover-a" canStart={false} pending={false} onStart={onStart} onStop={() => undefined} />);
    const button = screen.getByRole("button", { name: /start recording/i });
    expect(button).toHaveProperty("disabled", true);
    fireEvent.click(button);
    expect(onStart).not.toHaveBeenCalled();
  });

  it("shows the active state and stops the session", () => {
    const onStop = vi.fn();
    render(<RecordingSessionControl entityId="rover-a" status={recordingSessionStatusFixture} canStart={false} pending={false} onStart={() => undefined} onStop={onStop} />);
    expect(screen.getByText("[RECORDING]")).toBeTruthy();
    const button = screen.getByRole("button", { name: /stop recording/i });
    fireEvent.click(button);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("advances active elapsed time without another status event", () => {
    vi.useFakeTimers();
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    render(
      <RecordingSessionControl
        entityId="rover-a"
        status={{ ...recordingSessionStatusFixture, duration_ms: 0 }}
        canStart={false}
        pending={false}
        onStart={() => undefined}
        onStop={() => undefined}
      />,
    );

    now.mockReturnValue(1_000);
    act(() => vi.advanceTimersByTime(1_000));

    expect(screen.getByText("00:01")).toBeTruthy();
    now.mockRestore();
    vi.useRealTimers();
  });

  it("re-anchors when the backend status changes", () => {
    vi.useFakeTimers();
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    const { rerender } = render(
      <RecordingSessionControl
        entityId="rover-a"
        status={{ ...recordingSessionStatusFixture, duration_ms: 1_000 }}
        canStart={false}
        pending={false}
        onStart={() => undefined}
        onStop={() => undefined}
      />,
    );

    now.mockReturnValue(4_000);
    rerender(
      <RecordingSessionControl
        entityId="rover-a"
        status={{ ...recordingSessionStatusFixture, duration_ms: 2_000 }}
        canStart={false}
        pending={false}
        onStart={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(screen.getByText("00:02")).toBeTruthy();

    now.mockReturnValue(5_000);
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByText("00:03")).toBeTruthy();
    now.mockRestore();
    vi.useRealTimers();
  });

  it("freezes terminal duration and cleans up active timers", () => {
    vi.useFakeTimers();
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    const { rerender, unmount } = render(
      <RecordingSessionControl
        entityId="rover-a"
        status={recordingSessionStatusFixture}
        canStart={false}
        pending={false}
        onStart={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(vi.getTimerCount()).toBe(1);

    rerender(
      <RecordingSessionControl
        entityId="rover-a"
        status={{ ...recordingSessionStatusFixture, state: "completed", duration_ms: 4_321 }}
        canStart={true}
        pending={false}
        onStart={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(screen.getByText("00:04")).toBeTruthy();
    now.mockReturnValue(10_000);
    act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByText("00:04")).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);

    rerender(
      <RecordingSessionControl
        entityId="rover-a"
        status={recordingSessionStatusFixture}
        canStart={false}
        pending={false}
        onStart={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    now.mockRestore();
    vi.useRealTimers();
  });
});
