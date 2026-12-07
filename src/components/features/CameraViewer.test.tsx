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

type ViewerProps = React.ComponentProps<typeof CameraViewerBase>;
const CameraViewer: React.FC<
  Omit<ViewerProps, "isAuthenticated" | "audioEnabled" | "trackingTargetMatches"> &
  Partial<Pick<ViewerProps, "isAuthenticated" | "audioEnabled" | "trackingTargetMatches">>
> = ({ isAuthenticated = true, audioEnabled = false, trackingTargetMatches = true, ...props }) => (
  <CameraViewerBase trackingTargetMatches={trackingTargetMatches} {...props} isAuthenticated={isAuthenticated} audioEnabled={audioEnabled} />
);

function canvasContextFixture() {
  const clearRect = vi.fn();
  const drawImage = vi.fn();
  const ctx = {
    clearRect,
    drawImage,
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn(() => ({ width: 20 })),
    setLineDash: vi.fn(),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
  } as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  return { clearRect, drawImage, ctx };
}

const jpegFramePayload = () => new Uint8Array([0xff, 0xd8, 0x00, 0xd9]);

const detectionFrame = (frameId: number, trackingId = 7) => ({
  frame_id: frameId,
  timestamp: 1_720_000_000_000 + frameId,
  width: 640,
  height: 480,
  detections: [
    {
      bbox: { x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.5 },
      class_id: 0,
      class_name: "person",
      confidence: 0.92,
      tracking_id: trackingId,
    },
  ],
});

type Listener = (...args: unknown[]) => void;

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
  const dispatch = (event: string, ...args: unknown[]) => {
    for (const listener of listeners.get(event) ?? []) listener(...args);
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
  // Always install a fresh in-memory Storage so parallel workers do not share Node's --localstorage-file.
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
  vi.useRealTimers();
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

  it("waits for authentication and a rover selection, then starts only on request", () => {
    const fixture = socketFixture();
    const { rerender, unmount } = render(
      <CameraViewer isConnected isAuthenticated={false} recordingEntityId="rover-a" socket={fixture.socket} />,
    );
    const streamButton = screen.getByTestId("camera-stream-toggle") as HTMLButtonElement;
    expect(streamButton.disabled).toBe(true);

    rerender(<CameraViewer isConnected socket={fixture.socket} />);
    expect(streamButton.disabled).toBe(true);

    rerender(<CameraViewer isConnected recordingEntityId="rover-a" socket={fixture.socket} />);
    expect(streamButton.disabled).toBe(false);
    expect(fixture.emit).not.toHaveBeenCalled();
    fireEvent.click(streamButton);
    expect(fixture.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });
    unmount();
    expect(fixture.emit.mock.calls.at(-1)).toEqual(["camera_control", { command: "stop" }]);
  });

  it("does not let aggregate rover media snapshots change this viewer's demand", () => {
    const fixture = socketFixture();
    render(<CameraViewer isConnected recordingEntityId="rover-a" socket={fixture.socket} />);
    const streamButton = screen.getByTestId("camera-stream-toggle");
    act(() => fixture.dispatch("media_state", {
      entity_id: "rover-a", camera_enabled: true, stream_enabled: true, audio_enabled: true, updated_at_ms: Date.now(),
    }));
    expect(streamButton.title).toBe("Start Stream");
    expect(fixture.emit).not.toHaveBeenCalled();

    fireEvent.click(streamButton);
    // Foreign-entity media_state must not drop this viewer's demand.
    act(() => fixture.dispatch("media_state", {
      entity_id: "rover-b", camera_enabled: false, stream_enabled: false, audio_enabled: false, updated_at_ms: Date.now(),
    }));
    expect(streamButton.title).toBe("Stop Stream");
    expect(fixture.emit.mock.calls.map(([event, payload]) => [event, (payload as { command: string }).command])).toEqual([
      ["camera_control", "start"],
      ["stream_control", "start"],
    ]);
  });

  it("drops video requests on disconnect and starts the next session idle when not persisted", () => {
    const fixture = socketFixture();
    const { rerender } = render(
      <CameraViewer isConnected recordingEntityId="rover-a" socket={fixture.socket} />,
    );
    const streamButton = screen.getByTestId("camera-stream-toggle");
    fireEvent.click(streamButton);
    fireEvent.click(streamButton);
    act(() => fixture.dispatch("media_state", {
      entity_id: "rover-a", camera_enabled: false, stream_enabled: false, audio_enabled: false, updated_at_ms: Date.now(),
    }));
    fixture.emit.mockClear();
    fixture.socket.connected = false;
    rerender(<CameraViewer isConnected={false} recordingEntityId="rover-a" socket={fixture.socket} />);
    fixture.socket.connected = true;
    rerender(<CameraViewer isConnected recordingEntityId="rover-a" socket={fixture.socket} />);
    expect(streamButton.title).toBe("Start Stream");
    expect(fixture.emit).not.toHaveBeenCalled();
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

    expect(first.emit).toHaveBeenLastCalledWith("camera_control", { command: "stop" });
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });

    act(() => first.dispatch("media_state", {
      entity_id: "rover-a", camera_enabled: false, stream_enabled: false, audio_enabled: false, updated_at_ms: Date.now(),
    }));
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

    fireEvent.click(screen.getByTestId("camera-stream-toggle"));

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

  it("releases both camera and JPEG in one action after confirmation without stopping audio or tracking", () => {
    const fixture = socketFixture();
    const { unmount } = render(
      <CameraViewer isConnected recordingEntityId="rover-a" socket={fixture.socket} />,
    );

    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    fixture.emit.mockClear();
    fireEvent.click(screen.getByTestId("camera-power-toggle"));

    expect(fixture.emit.mock.calls).toEqual([["camera_control", { command: "stop" }]]);
    // Unconfirmed Stop stays in pending state rather than falsely showing Off.
    expect(screen.getByTestId("camera-power-toggle").getAttribute("aria-label")).toBe("Stopping camera");
    expect(screen.getByTestId("camera-stream-toggle").title).toBe("Stopping Stream...");

    act(() => fixture.dispatch("media_state", {
      entity_id: "rover-a",
      camera_enabled: false,
      stream_enabled: false,
      audio_enabled: false,
      updated_at_ms: Date.now(),
    }));
    expect(screen.getByTestId("camera-power-toggle").getAttribute("aria-label")).toBe("Turn camera on");
    expect(screen.getByTestId("camera-stream-toggle").title).toBe("Start Stream");

    fixture.emit.mockClear();
    unmount();
    expect(fixture.emit).not.toHaveBeenCalled();
  });

  it("preserves cleanup marker, retries, and shows unconfirmed release when stop is dropped or another consumer stays active", () => {
    vi.useFakeTimers();
    const fixture = socketFixture();
    const onForceDisconnect = vi.fn();
    const { unmount } = render(
      <CameraViewer
        isConnected
        recordingEntityId="rover-a"
        socket={fixture.socket}
        onForceDisconnect={onForceDisconnect}
      />,
    );

    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    fixture.emit.mockClear();
    fireEvent.click(screen.getByTestId("camera-power-toggle"));

    // Media state for a different rover must not confirm rover-a's stop.
    act(() => fixture.dispatch("media_state", {
      entity_id: "rover-b",
      camera_enabled: false,
      stream_enabled: false,
      audio_enabled: false,
      updated_at_ms: Date.now(),
    }));
    expect(screen.getByTestId("camera-power-toggle").getAttribute("aria-label")).toBe("Stopping camera");

    // Another consumer keeps capture active on rover-a: aggregate true cannot confirm this socket's stop.
    act(() => fixture.dispatch("media_state", {
      entity_id: "rover-a",
      camera_enabled: true,
      stream_enabled: true,
      audio_enabled: false,
      updated_at_ms: Date.now(),
    }));
    expect(screen.getByTestId("camera-power-toggle").getAttribute("aria-label")).toBe("Stopping camera");

    // Bounded retries run, then explicit unconfirmed banner offers retry and disconnect.
    act(() => { vi.advanceTimersByTime(1_300); });
    expect(fixture.emit.mock.calls.filter(([event]) => event === "camera_control").length).toBeGreaterThanOrEqual(3);
    expect(screen.getByTestId("media-release-unconfirmed")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(onForceDisconnect).toHaveBeenCalledTimes(1);

    // Panel close while unconfirmed still attempts a final stop release.
    fixture.emit.mockClear();
    unmount();
    expect(fixture.emit.mock.calls).toEqual([["camera_control", { command: "stop" }]]);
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
    act(() => second.dispatch("media_state", {
      entity_id: "rover-a", camera_enabled: false, stream_enabled: false, audio_enabled: false, updated_at_ms: Date.now(),
    }));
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
    const fixture = socketFixture();
    const onAudioChange = vi.fn();
    const pending = recordingStoreFixture(false);
    pending.store.state.pendingSessions = new Map([["rover-a", "start-request"]]);

    render(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        onAudioChange={onAudioChange}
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

    expect(fixture.emit).toHaveBeenCalledWith("camera_control", { command: "start" });
    expect(onAudioChange).toHaveBeenCalledWith(true);
    expect(fixture.emit).not.toHaveBeenCalledWith("recording_command", expect.anything());
  });
});

describe("CameraViewer tracking and canvas lifecycle", () => {
  it("keeps camera-only detection and tracking controls in sync without JPEG streaming", () => {
    const fixture = socketFixture();
    render(<CameraViewer isConnected recordingEntityId="rover-a" socket={fixture.socket} />);

    fireEvent.click(screen.getByTestId("camera-power-toggle"));
    const detectBtn = screen.getByTitle("Enable Detection") as HTMLButtonElement;
    expect(detectBtn.disabled).toBe(false);
    fireEvent.click(detectBtn);
    expect(fixture.emit).toHaveBeenCalledWith("tracking_command", {
      command_type: "enable_detection",
    });

    act(() => fixture.dispatch("tracking_telemetry", {
      state: "DetectionOnly",
      target: null,
      distance_estimate: null,
      control_output: null,
      control_mode: "Manual",
      timestamp: Date.now(),
    }));

    expect(screen.getByTitle("Disable Detection")).toBeTruthy();
    expect((screen.getByTitle("Enable Tracking") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText("Detection Active")).toBeTruthy();

    // Starting JPEG streaming preserves tracking telemetry instead of wiping it.
    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    expect(screen.getByTitle("Disable Detection")).toBeTruthy();
    expect(screen.getByText("Detection Active")).toBeTruthy();
  });

  it("clears canvas, cached detections, and cancels in-flight renders on stop, rover switch, and disconnect", async () => {
    const { clearRect, drawImage } = canvasContextFixture();
    const images: Array<{ onload: (() => void) | null; onerror: (() => void) | null; src: string; removeAttribute: (name: string) => void }> = [];
    const OriginalImage = window.Image;
    class DeferredImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = "";
      get src() { return this._src; }
      set src(value: string) { this._src = value; }
      removeAttribute() { this._src = ""; }
      constructor() { images.push(this); }
    }
    window.Image = DeferredImage as unknown as typeof Image;
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-frame");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);

    try {
      const fixture = socketFixture();
      const { rerender } = render(
        <CameraViewer isConnected recordingEntityId="rover-a" socket={fixture.socket} />,
      );

      fireEvent.click(screen.getByTestId("camera-stream-toggle"));
      await act(async () => {
        fixture.dispatch("tracked_detections", detectionFrame(1, 0));
        fixture.dispatch("tracking_telemetry", {
          state: "Tracking",
          target: {
            tracking_id: 0,
            class_name: "person",
            bbox: { x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.5 },
            last_seen: Date.now(),
            confidence: 0.92,
            lost_frames: 0,
          },
          distance_estimate: 1.5,
          control_output: null,
          control_mode: "Autonomous",
          timestamp: Date.now(),
        });
        fixture.dispatch("video_frame", { timestamp: Date.now(), frame_id: 1, width: 640, height: 480, codec: "jpeg" }, jpegFramePayload());
      });

      // Detection ID 0 is selectable while streaming in camera_with_detections view.
      fireEvent.click(screen.getByText("person", { selector: "span.font-medium" }));
      expect(fixture.emit).toHaveBeenCalledWith("tracking_command", {
        command_type: "select_target",
        tracking_id: 0,
      });

      // Trigger another frame and stop stream before img.onload fires -> in-flight render must be cancelled.
      const image = images[0]!;
      const pendingOnload = image.onload;
      fixture.emit.mockClear();
      clearRect.mockClear();
      fireEvent.click(screen.getByTestId("camera-stream-toggle"));
      expect(clearRect).toHaveBeenCalled();
      expect(screen.queryByText(/Detected Objects/)).toBeNull();

      act(() => { pendingOnload?.(); });
      expect(drawImage).not.toHaveBeenCalled();

      // Confirm stream stop, then verify rover switch clears telemetry & disables tracking when global target mismatches.
      act(() => fixture.dispatch("media_state", {
        entity_id: "rover-a", camera_enabled: false, stream_enabled: false, audio_enabled: false, updated_at_ms: Date.now(),
      }));
      fireEvent.click(screen.getByTestId("camera-stream-toggle"));
      act(() => fixture.dispatch("tracking_telemetry", {
        state: "DetectionOnly",
        target: null,
        distance_estimate: null,
        control_output: null,
        control_mode: "Manual",
        timestamp: Date.now(),
      }));
      expect(screen.getByTitle("Disable Detection")).toBeTruthy();

      clearRect.mockClear();
      rerender(<CameraViewer isConnected recordingEntityId="rover-b" trackingTargetMatches={false} socket={fixture.socket} />);
      expect(clearRect).toHaveBeenCalled();
      expect((screen.getByTitle("Enable Detection") as HTMLButtonElement).disabled).toBe(true);
      expect(screen.queryByText("Detection Active")).toBeNull();

      // Disconnected socket blocks tracking_command even if props lag.
      rerender(<CameraViewer isConnected recordingEntityId="rover-b" trackingTargetMatches socket={fixture.socket} />);
      fixture.emit.mockClear();
      fixture.socket.connected = false;
      fireEvent.click(screen.getByTitle("Enable Detection"));
      expect(fixture.emit).not.toHaveBeenCalledWith("tracking_command", expect.anything());
    } finally {
      window.Image = OriginalImage;
    }
  });

  it("blocks stream start during pending camera stop, preserves unmount stop under camera-only demand, and gates clicks on videoEnabled", () => {
    const fixture = socketFixture();
    const { container, unmount } = render(
      <CameraViewer isConnected recordingEntityId="rover-a" socket={fixture.socket} />,
    );

    // Enable camera-only, confirm, then click Turn camera off (cameraState becomes "stopping").
    fireEvent.click(screen.getByTestId("camera-power-toggle"));
    act(() => fixture.dispatch("media_state", {
      entity_id: "rover-a", camera_enabled: true, stream_enabled: false, audio_enabled: false, updated_at_ms: 1_000,
    }));
    fireEvent.click(screen.getByTestId("camera-power-toggle"));
    expect(screen.getByTestId("camera-power-toggle").getAttribute("aria-label")).toBe("Stopping camera");

    // Medium #1: clicking Start Stream while camera stop is pending must be ignored.
    fixture.emit.mockClear();
    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    expect(fixture.emit).not.toHaveBeenCalledWith("stream_control", expect.objectContaining({ command: "start" }));
    expect(fixture.emit).not.toHaveBeenCalledWith("camera_control", expect.objectContaining({ command: "start" }));

    // High #3: incoming camera_enabled=true, stream_enabled=false while stopping must not clear unmount camera stop.
    act(() => fixture.dispatch("media_state", {
      entity_id: "rover-a", camera_enabled: true, stream_enabled: false, audio_enabled: false, updated_at_ms: 2_000,
    }));
    fixture.emit.mockClear();
    unmount();
    expect(fixture.emit).toHaveBeenCalledWith("camera_control", { command: "stop" });

    // Low #3: disabling local video display hides detections list and blocks blind canvas clicks.
    const fixture2 = socketFixture();
    const view2 = render(<CameraViewer isConnected recordingEntityId="rover-a" socket={fixture2.socket} />);
    fireEvent.click(view2.getByTestId("camera-stream-toggle"));
    act(() => fixture2.dispatch("media_state", {
      entity_id: "rover-a", camera_enabled: true, stream_enabled: true, audio_enabled: false, updated_at_ms: 3_000,
    }));
    act(() => fixture2.dispatch("tracking_telemetry", {
      state: "Enabled",
      target: null,
      distance_estimate: null,
      control_output: null,
      control_mode: "Manual",
      timestamp: 3_000,
    }));
    act(() => fixture2.dispatch("tracked_detections", {
      frame_id: 1,
      detections: [{ class_name: "person", class_id: 0, confidence: 0.9, tracking_id: 7, bbox: { x1: 0, y1: 0, x2: 1, y2: 1 } }],
      timestamp: 3_000,
    }));
    expect(view2.getByText(/Detected Objects/)).toBeTruthy();

    fireEvent.click(view2.getByTitle("Disable Video"));
    expect(view2.queryByText(/Detected Objects/)).toBeNull();

    const canvas = (view2.container ?? container).querySelector("canvas")!;
    Object.defineProperty(canvas, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    });
    fixture2.emit.mockClear();
    fireEvent.click(canvas, { clientX: 50, clientY: 50 });
    expect(fixture2.emit).not.toHaveBeenCalledWith("tracking_command", expect.anything());
    view2.unmount();
  });
});
