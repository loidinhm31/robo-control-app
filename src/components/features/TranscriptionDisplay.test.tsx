// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SpeechTranscription, SttStatus } from "../../shared/types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TranscriptionDisplay } from "./TranscriptionDisplay";

const status: SttStatus = {
  state: "ready",
  profile: "vi-vad-offline",
  language: "vi",
  timestamp: 1_720_000_000_000,
  error: null,
};

function transcription(sourceKind: "browser" | "rover", index: number): SpeechTranscription {
  const entityId = sourceKind === "rover" ? `rover-${index}` : null;
  return {
    text: `${sourceKind} transcript ${index}`,
    confidence: null,
    language: "vi",
    duration_ms: 800,
    timestamp: 1_720_000_000_000 + index,
    utterance_id: `${sourceKind}-utterance-${index}`,
    stream_id: "550e8400-e29b-41d4-a716-446655440000",
    source_kind: sourceKind,
    entity_id: entityId,
    target_entity_id: entityId ?? "rover-browser-target",
    profile: "vi-vad-offline",
  };
}

describe("TranscriptionDisplay", () => {
  afterEach(cleanup);

  it("shows only rover-origin history with entity labels and nullable confidence", () => {
    render(
      <TranscriptionDisplay
        transcriptions={[
          transcription("rover", 1),
          transcription("browser", 2),
          transcription("rover", 3),
        ]}
        sttStatus={status}
        isAudioActive={false}
        maxHistory={2}
      />,
    );

    fireEvent.click(screen.getByText("STT ready"));
    expect(screen.getByText("rover transcript 1")).toBeTruthy();
    expect(screen.getByText("rover transcript 3")).toBeTruthy();
    expect(screen.queryByText("browser transcript 2")).toBeNull();
    expect(screen.getByTestId("rover-entity-badge").textContent).toBe("rover-1");
    expect(document.body.textContent).not.toContain("NaN%");
    expect(document.body.textContent).toContain("vi-vad-offline");
  });

  it("supports starting and stopping audio in active mode when both callbacks are provided", () => {
    const onStartAudio = vi.fn();
    const onStopAudio = vi.fn();

    const { rerender } = render(
      <TranscriptionDisplay
        transcriptions={[]}
        sttStatus={status}
        isAudioActive={false}
        onStartAudio={onStartAudio}
        onStopAudio={onStopAudio}
      />,
    );

    fireEvent.click(screen.getByText("STT ready"));
    const startButton = screen.getByRole("button", { name: "Rover audio Start" }) as HTMLButtonElement;
    expect(startButton.type).toBe("button");
    fireEvent.click(startButton);
    expect(onStartAudio).toHaveBeenCalledTimes(1);
    expect(onStopAudio).not.toHaveBeenCalled();

    rerender(
      <TranscriptionDisplay
        transcriptions={[]}
        sttStatus={status}
        isAudioActive={true}
        onStartAudio={onStartAudio}
        onStopAudio={onStopAudio}
      />,
    );

    const stopButton = screen.getByRole("button", { name: "Rover audio Stop" }) as HTMLButtonElement;
    fireEvent.click(stopButton);
    expect(onStopAudio).toHaveBeenCalledTimes(1);
  });

  it("allows stopping active audio when onStartAudio is undefined (Light Sleep / Standby) and hides Start when inactive", () => {
    const onStopAudio = vi.fn();

    const { rerender } = render(
      <TranscriptionDisplay
        transcriptions={[]}
        sttStatus={status}
        isAudioActive={true}
        onStartAudio={undefined}
        onStopAudio={onStopAudio}
      />,
    );

    fireEvent.click(screen.getByText("STT ready"));
    expect(screen.queryByRole("button", { name: "Rover audio Start" })).toBeNull();
    const stopButton = screen.getByRole("button", { name: "Rover audio Stop" }) as HTMLButtonElement;
    expect(stopButton.disabled).toBe(false);
    fireEvent.click(stopButton);
    expect(onStopAudio).toHaveBeenCalledTimes(1);

    rerender(
      <TranscriptionDisplay
        transcriptions={[]}
        sttStatus={status}
        isAudioActive={false}
        onStartAudio={undefined}
        onStopAudio={onStopAudio}
      />,
    );

    expect(screen.queryByRole("button", { name: "Rover audio Start" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Rover audio Stop" })).toBeNull();
  });

  it("renders stopping and unconfirmed retry-stop controls when onStartAudio is undefined", () => {
    const onStopAudio = vi.fn();
    const onRetryStopAudio = vi.fn();
    const onForceDisconnect = vi.fn();

    const { rerender } = render(
      <TranscriptionDisplay
        transcriptions={[]}
        sttStatus={status}
        isAudioActive={false}
        audioReleaseState="stopping"
        onStartAudio={undefined}
        onStopAudio={onStopAudio}
        onRetryStopAudio={onRetryStopAudio}
      />,
    );

    fireEvent.click(screen.getByText("STT ready"));
    const stoppingButton = screen.getByRole("button", { name: "Rover audio Stopping..." }) as HTMLButtonElement;
    expect(stoppingButton.disabled).toBe(false);
    fireEvent.click(stoppingButton);
    expect(onRetryStopAudio).toHaveBeenCalledTimes(1);
    expect(onStopAudio).not.toHaveBeenCalled();

    rerender(
      <TranscriptionDisplay
        transcriptions={[]}
        sttStatus={status}
        isAudioActive={false}
        audioReleaseState="unconfirmed"
        onStartAudio={undefined}
        onStopAudio={onStopAudio}
        onRetryStopAudio={onRetryStopAudio}
        onForceDisconnect={onForceDisconnect}
      />,
    );

    expect(screen.getByTestId("audio-release-unconfirmed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry audio Stop" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(onRetryStopAudio).toHaveBeenCalledTimes(3);
    expect(onForceDisconnect).toHaveBeenCalledTimes(1);

    // Falls back to onStopAudio if onRetryStopAudio is omitted
    rerender(
      <TranscriptionDisplay
        transcriptions={[]}
        sttStatus={status}
        isAudioActive={false}
        audioReleaseState="unconfirmed"
        onStartAudio={undefined}
        onStopAudio={onStopAudio}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry audio Stop" }));
    expect(onStopAudio).toHaveBeenCalledTimes(1);
  });

  it("omits audio stop/retry buttons when media is not ready (all audio callbacks undefined)", () => {
    const { rerender } = render(
      <TranscriptionDisplay
        transcriptions={[]}
        sttStatus={status}
        isAudioActive={true}
        audioReleaseState="idle"
      />,
    );

    fireEvent.click(screen.getByText("STT ready"));
    expect(screen.queryByRole("button", { name: /Rover audio/i })).toBeNull();

    rerender(
      <TranscriptionDisplay
        transcriptions={[]}
        sttStatus={status}
        isAudioActive={false}
        audioReleaseState="unconfirmed"
      />,
    );

    expect(screen.queryByRole("button", { name: /Retry audio Stop/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});
