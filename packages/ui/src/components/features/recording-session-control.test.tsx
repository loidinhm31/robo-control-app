// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
});
