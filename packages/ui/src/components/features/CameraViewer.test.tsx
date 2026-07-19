// @vitest-environment happy-dom

import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Socket } from "socket.io-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { recordingSessionStatusFixture } from "@robo-fleet/shared/types/recording-fixtures";
import type { UseRecordingStoreResult } from "../../hooks";
import { EMPTY_STATE } from "../../hooks/recording-store-types";
import { CameraViewer as CameraViewerBase } from "./CameraViewer";

const CameraViewer: React.FC<React.ComponentProps<typeof CameraViewerBase>> = (props) => (
  <CameraViewerBase {...props} isAuthenticated={props.isAuthenticated ?? true} />
);

type Listener = (payload: unknown) => void;

function socketFixture() {
  const listeners = new Map<string, Set<Listener>>();
  const emit = vi.fn();
  const socket = {
    emit,
    on: vi.fn((event: string, listener: Listener) => {
      const eventListeners = listeners.get(event) ?? new Set<Listener>();
      eventListeners.add(listener);
      listeners.set(event, eventListeners);
      return socket;
    }),
    off: vi.fn((event: string, listener: Listener) => {
      listeners.get(event)?.delete(listener);
      return socket;
    }),
  } as unknown as Socket;
  return { socket, emit };
}

function recordingStoreFixture(active: boolean) {
  const startRecording = vi.fn(() => "start-request");
  const stopRecording = vi.fn(() => "stop-request");
  const status = {
    ...recordingSessionStatusFixture,
    started_at_ms: Date.now() - 2_000,
  };
  const store: UseRecordingStoreResult = {
    state: {
      ...EMPTY_STATE,
      statuses: new Map(active ? [[status.recording_id, status]] : []),
      clips: [],
      tickets: new Map(),
      pendingRequestIds: new Set(),
      pendingSessions: new Map(),
    },
    startRecording,
    stopRecording,
    deleteRecording: vi.fn(() => "delete-request"),
    requestClipList: vi.fn(() => "list-request"),
    requestPlaybackTicket: vi.fn(),
    clearTicket: vi.fn(),
    clearError: vi.fn(),
  };
  return { store, startRecording, stopRecording, status };
}

afterEach(cleanup);

describe("CameraViewer recording controls", () => {
  it("starts and stops the shared recorder from Camera Feed and shows REC state", () => {
    const fixture = socketFixture();
    const idle = recordingStoreFixture(false);
    const { rerender } = render(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        recordingEntityId="rover-a"
        recordingStore={idle.store}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Start recording for rover-a" }));
    expect(idle.startRecording).toHaveBeenCalledWith("rover-a", "manual");
    expect(screen.queryByTestId("camera-recording-indicator")).toBeNull();

    const active = recordingStoreFixture(true);
    active.store.state.statuses = new Map([
      ["00000000-0000-4000-8000-000000000099", {
        ...active.status,
        recording_id: "00000000-0000-4000-8000-000000000099",
        state: "completed",
        started_at_ms: (active.status.started_at_ms ?? 0) - 60_000,
      }],
      [active.status.recording_id, active.status],
    ]);
    rerender(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        recordingEntityId="rover-a"
        recordingStore={active.store}
      />,
    );

    expect(screen.getByTestId("camera-recording-indicator").textContent).toContain("REC 00:02");
    fireEvent.click(screen.getByRole("button", { name: "Stop recording for rover-a" }));
    expect(active.stopRecording).toHaveBeenCalledWith(active.status.recording_id, "rover-a");
  });
});

describe("CameraViewer media controls", () => {
  it("starts a browser view demand when Camera Feed opens", () => {
    const fixture = socketFixture();
    render(<CameraViewer isConnected socket={fixture.socket} />);

    expect(fixture.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });
  });

  it("disables camera and audio controls until a socket is available", () => {
    const recording = recordingStoreFixture(false);
    render(
      <CameraViewer
        isConnected
        socket={null}
        recordingEntityId="rover-a"
        recordingStore={recording.store}
      />,
    );

    expect((screen.getByTestId("camera-power-toggle") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("audio-power-toggle") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("camera-record-toggle") as HTMLButtonElement).disabled).toBe(true);
  });

  it("stops the active stream before stopping the camera", () => {
    const fixture = socketFixture();
    render(<CameraViewer isConnected socket={fixture.socket} />);

    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    fireEvent.click(screen.getByTestId("camera-power-toggle"));

    expect(fixture.emit.mock.calls.slice(-2)).toEqual([
      ["stream_control", { command: "stop", video_enabled: false, target_fps: 15 }],
      ["camera_control", { command: "stop" }],
    ]);
  });

  it("keeps supported camera and audio controls available while recording transitions", () => {
    const fixture = socketFixture();
    const pending = recordingStoreFixture(false);
    pending.store.state.pendingSessions = new Map([["rover-a", "start-request"]]);

    render(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        recordingEntityId="rover-a"
        recordingStore={pending.store}
      />,
    );

    const cameraButton = screen.getByTestId("camera-power-toggle");
    const audioButton = screen.getByTestId("audio-power-toggle");
    expect((cameraButton as HTMLButtonElement).disabled).toBe(false);
    expect((audioButton as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(cameraButton);
    fireEvent.click(audioButton);

    expect(fixture.emit).toHaveBeenCalledWith("camera_control", { command: "stop" });
    expect(fixture.emit).toHaveBeenCalledWith("audio_control", { command: "stop" });
    expect(fixture.emit).not.toHaveBeenCalledWith("recording_command", expect.anything());
  });
});
