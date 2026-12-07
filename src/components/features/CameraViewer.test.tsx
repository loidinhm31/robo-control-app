// @vitest-environment happy-dom

import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readMediaState, writeMediaState } from "../../lib";
import { recordingSessionStatusFixture } from "../../shared/types/recording-fixtures";
import type { UseRecordingStoreResult } from "../../hooks";
import { EMPTY_STATE } from "../../hooks/recording-store-types";
import { CameraViewer as CameraViewerBase } from "./CameraViewer";

const CameraViewer: React.FC<React.ComponentProps<typeof CameraViewerBase>> = (props) => (
  <CameraViewerBase {...props} isAuthenticated={props.isAuthenticated ?? true} />
);

type Listener = (payload: unknown) => void;

function socketFixture(connected = true) {
  const listeners = new Map<string, Set<Listener>>();
  const emit = vi.fn();
  const socket = {
    connected,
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
  } as unknown as Socket & { connected: boolean };
  const dispatch = (event: string, payload: unknown) => {
    for (const listener of listeners.get(event) ?? []) {
      listener(payload);
    }
  };
  return { socket, emit, dispatch };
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

function resetLocalStorage(): void {
  const existing = globalThis.localStorage as Storage | undefined;
  if (
    existing &&
    typeof existing.clear === "function" &&
    typeof existing.getItem === "function" &&
    typeof existing.setItem === "function"
  ) {
    existing.clear();
    return;
  }

  const store = new Map<string, string>();
  const polyfill: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: polyfill,
  });
  if (typeof window !== "undefined") {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      writable: true,
      value: polyfill,
    });
  }
}

beforeEach(() => {
  resetLocalStorage();
});

afterEach(() => {
  cleanup();
  resetLocalStorage();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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
  it("keeps camera, stream, and audio OFF by default on first visit (never auto-starts)", () => {
    const fixture = socketFixture();
    render(<CameraViewer isConnected socket={fixture.socket} recordingEntityId="rover-a" />);

    expect(fixture.emit).not.toHaveBeenCalledWith("stream_control", expect.anything());
    expect(fixture.emit).not.toHaveBeenCalledWith("camera_control", expect.anything());
    expect(fixture.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());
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

  it("does not auto-start camera or stream after turning camera off across remount and reconnect", () => {
    writeMediaState("rover-a", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: false,
    });
    const first = socketFixture();
    const { unmount } = render(
      <CameraViewer isConnected socket={first.socket} recordingEntityId="rover-a" />,
    );

    fireEvent.click(screen.getByTestId("camera-power-toggle"));

    expect(first.emit.mock.calls.slice(-2)).toEqual([
      ["stream_control", { command: "stop", video_enabled: false, target_fps: 15 }],
      ["camera_control", { command: "stop" }],
    ]);
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });

    unmount();

    const second = socketFixture();
    const { rerender } = render(
      <CameraViewer isConnected socket={second.socket} recordingEntityId="rover-a" />,
    );
    rerender(<CameraViewer isConnected={false} socket={second.socket} recordingEntityId="rover-a" />);
    rerender(<CameraViewer isConnected socket={second.socket} recordingEntityId="rover-a" />);

    expect(second.emit).not.toHaveBeenCalledWith(
      "stream_control",
      expect.objectContaining({ command: "start" }),
    );
    expect(second.emit).not.toHaveBeenCalledWith(
      "camera_control",
      expect.objectContaining({ command: "start" }),
    );
  });

  it("restores stream demand on remount and reconnect when camera and stream were turned on", () => {
    const first = socketFixture();
    const { unmount } = render(
      <CameraViewer isConnected socket={first.socket} recordingEntityId="rover-a" />,
    );

    fireEvent.click(screen.getByTestId("camera-power-toggle"));

    expect(first.emit).toHaveBeenCalledWith("camera_control", { command: "start" });
    expect(first.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: false,
    });

    unmount();

    const second = socketFixture();
    const { rerender } = render(
      <CameraViewer isConnected socket={second.socket} recordingEntityId="rover-a" />,
    );
    expect(second.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });

    second.emit.mockClear();
    second.socket.connected = false;
    rerender(<CameraViewer isConnected={false} socket={second.socket} recordingEntityId="rover-a" />);
    expect(second.emit).not.toHaveBeenCalledWith("stream_control", expect.anything());

    second.emit.mockClear();
    second.socket.connected = true;
    rerender(<CameraViewer isConnected socket={second.socket} recordingEntityId="rover-a" />);
    expect(second.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });
  });

  it("stops the active stream before stopping the camera", () => {
    writeMediaState("rover-a", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: false,
    });
    const fixture = socketFixture();
    render(<CameraViewer isConnected socket={fixture.socket} recordingEntityId="rover-a" />);

    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    fireEvent.click(screen.getByTestId("camera-power-toggle"));

    expect(fixture.emit.mock.calls.slice(-2)).toEqual([
      ["stream_control", { command: "stop", video_enabled: false, target_fps: 15 }],
      ["camera_control", { command: "stop" }],
    ]);
  });

  it("toggles stream ON/OFF and ensures cameraEnabled is persisted when starting stream", () => {
    const fixture = socketFixture();
    render(<CameraViewer isConnected socket={fixture.socket} recordingEntityId="rover-a" />);

    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    expect(fixture.emit).toHaveBeenCalledWith("camera_control", { command: "start" });
    expect(fixture.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: false,
    });

    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    expect(fixture.emit).toHaveBeenLastCalledWith("stream_control", {
      command: "stop",
      video_enabled: false,
      target_fps: 15,
    });
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: true,
      streamEnabled: false,
      audioEnabled: false,
    });
  });

  it("persists audio state across remount and reconnect", () => {
    const first = socketFixture();
    const { unmount } = render(
      <CameraViewer isConnected socket={first.socket} recordingEntityId="rover-a" />,
    );

    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    expect(first.emit).toHaveBeenCalledWith("audio_control", { command: "start" });
    expect(readMediaState("rover-a").audioEnabled).toBe(true);
    unmount();

    const second = socketFixture();
    const { rerender, unmount: unmountSecond } = render(
      <CameraViewer isConnected socket={second.socket} recordingEntityId="rover-a" />,
    );
    expect(second.emit).toHaveBeenCalledWith("audio_control", { command: "start" });

    second.emit.mockClear();
    rerender(<CameraViewer isConnected={false} socket={second.socket} recordingEntityId="rover-a" />);
    rerender(<CameraViewer isConnected socket={second.socket} recordingEntityId="rover-a" />);
    expect(second.emit).toHaveBeenCalledWith("audio_control", { command: "start" });

    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    expect(second.emit).toHaveBeenCalledWith("audio_control", { command: "stop" });
    expect(readMediaState("rover-a").audioEnabled).toBe(false);
    unmountSecond();

    const third = socketFixture();
    render(<CameraViewer isConnected socket={third.socket} recordingEntityId="rover-a" />);
    expect(third.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());
  });

  it("does not overwrite local OFF preference or auto-start stream/audio from backend media_state (H1)", () => {
    const fixture = socketFixture();
    render(<CameraViewer isConnected socket={fixture.socket} recordingEntityId="rover-a" />);

    expect(fixture.emit).not.toHaveBeenCalledWith("stream_control", expect.anything());
    expect(fixture.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());

    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 1_720_000_000_000,
      });
    });

    expect(fixture.emit).not.toHaveBeenCalledWith("stream_control", expect.anything());
    expect(fixture.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
  });

  it("does not emit stream_control stop on pagehide or beforeunload and preserves persisted streamEnabled (M2)", () => {
    writeMediaState("rover-a", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: false,
    });
    const fixture = socketFixture();
    render(<CameraViewer isConnected socket={fixture.socket} recordingEntityId="rover-a" />);

    fixture.emit.mockClear();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
      window.dispatchEvent(new Event("beforeunload"));
    });

    expect(fixture.emit).not.toHaveBeenCalled();
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: false,
    });
  });

  it("clears stream demand on disconnect without buffering stream_control stop and re-emits stop when connected (M1)", () => {
    writeMediaState("rover-a", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: false,
    });
    const fixture = socketFixture(true);
    const { rerender, unmount } = render(
      <CameraViewer isConnected socket={fixture.socket} recordingEntityId="rover-a" />,
    );

    expect(fixture.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });

    fixture.emit.mockClear();
    fixture.socket.connected = false;
    rerender(<CameraViewer isConnected={false} socket={fixture.socket} recordingEntityId="rover-a" />);
    expect(fixture.emit).not.toHaveBeenCalledWith("stream_control", expect.anything());

    // Reconnecting re-emits start because demand ref was cleared on disconnect
    fixture.socket.connected = true;
    rerender(<CameraViewer isConnected socket={fixture.socket} recordingEntityId="rover-a" />);
    expect(fixture.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });

    // Unmounting while disconnected also skips buffered stop
    fixture.emit.mockClear();
    fixture.socket.connected = false;
    unmount();
    expect(fixture.emit).not.toHaveBeenCalledWith("stream_control", expect.anything());
  });

  it("only activates audio playback when onToggleAudio confirms audio is enabled (L2)", () => {
    const audioContextSpy = vi.fn(() => ({
      state: "running",
      currentTime: 0,
      destination: {},
      createGain: () => ({ gain: { value: 1 }, connect: vi.fn() }),
      createBiquadFilter: () => ({ type: "lowpass", frequency: { value: 0 }, Q: { value: 0 }, connect: vi.fn() }),
      resume: vi.fn(() => Promise.resolve()),
      close: vi.fn(() => Promise.resolve()),
    }));
    vi.stubGlobal("AudioContext", audioContextSpy);

    const fixture = socketFixture();
    const onToggleAudio = vi.fn(() => false);
    const { rerender } = render(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        recordingEntityId="rover-a"
        mediaState={{ cameraEnabled: false, streamEnabled: false, audioEnabled: false }}
        onToggleAudio={onToggleAudio}
      />,
    );

    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    expect(onToggleAudio).toHaveBeenCalledTimes(1);
    expect(audioContextSpy).not.toHaveBeenCalled();

    onToggleAudio.mockReturnValue(true);
    rerender(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        recordingEntityId="rover-a"
        mediaState={{ cameraEnabled: false, streamEnabled: false, audioEnabled: false }}
        onToggleAudio={onToggleAudio}
      />,
    );
    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    expect(onToggleAudio).toHaveBeenCalledTimes(2);
    expect(audioContextSpy).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });

  it("keeps supported camera and audio controls available while recording transitions", () => {
    writeMediaState("rover-a", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: true,
    });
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
