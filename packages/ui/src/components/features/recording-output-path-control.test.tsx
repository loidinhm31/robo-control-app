// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordingOutputPathControl, recordingDirectoryError } from "./recording-output-path-control";

afterEach(cleanup);

describe("recording output path control", () => {
  it("accepts a safe relative directory and displays it as relative", () => {
    render(<RecordingOutputPathControl value="missions/yard-run-01" onChange={() => undefined} />);
    expect(recordingDirectoryError("missions/yard-run-01")).toBeNull();
    expect(screen.getByText("missions/yard-run-01")).toBeTruthy();
  });

  it.each(["/home/operator", "../outside", "missions/../outside", "missions\\yard"]) (
    "rejects unsafe directory %s",
    (value) => expect(recordingDirectoryError(value)).not.toBeNull(),
  );

  it("keeps the server-authoritative validation hint visible while editing", () => {
    const onChange = vi.fn();
    render(<RecordingOutputPathControl value="/absolute" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Relative recording output subfolder"), { target: { value: "runs/today" } });
    expect(onChange).toHaveBeenCalledWith("runs/today");
    expect(screen.getByRole("alert").textContent).toContain("relative");
  });
});
