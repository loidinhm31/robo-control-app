// @vitest-environment happy-dom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type {
  PowerCommandRequest,
  ResourceSnapshot,
  SpeechTranscription,
  SttStatus,
  SystemMetrics,
  TtsConfigState,
  VoiceStatus,
} from "../../shared/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type SocketHandler = (...args: never[]) => void;

class FakeSocket {
  readonly io = { engine: { transport: { name: "websocket" } } };
  id = "socket-test";
  connected = true;
  emit = vi.fn<(event: string, payload?: unknown) => this>(() => this);
  private readonly handlers = new Map<string, Set<SocketHandler>>();

  on(event: string, handler: SocketHandler): this {
    const listeners = this.handlers.get(event) ?? new Set<SocketHandler>();
    listeners.add(handler);
    this.handlers.set(event, listeners);
    return this;
  }

  off(event: string, handler: SocketHandler): this {
    this.handlers.get(event)?.delete(handler);
    return this;
  }

  disconnect(): this {
    if (this.connected) {
      this.connected = false;
      this.dispatch("disconnect", "io client disconnect");
    }
    return this;
  }

  dispatch(event: string, ...args: unknown[]): void {
    for (const handler of this.handlers.get(event) ?? []) {
      handler(...args as never[]);
    }
  }
}

const socketMock = vi.hoisted(() => ({
  current: null as FakeSocket | null,
  io: vi.fn(),
}));

vi.mock("socket.io-client", () => ({
  io: socketMock.io,
}));

import { MEDIA_RELEASE_UNCONFIRMED_MS, readMediaState, writeMediaState } from "../../lib";
import { powerStateFixtures } from "../../shared/types/power-fixtures";
import { recordingClipFixture } from "../../shared/types/recording-fixtures";
import { RoboRoverControl } from "./RoboRoverControl";

const readyStatus: SttStatus = {
  state: "ready",
  profile: "en-vad-offline",
  language: "en",
  timestamp: 1_720_000_000_000,
  error: null,
};

function privateTranscription(text: string, utteranceId: string): SpeechTranscription {
  return {
    text,
    confidence: null,
    language: "en",
    duration_ms: 500,
    timestamp: 1_720_000_000_000,
    utterance_id: utteranceId,
    stream_id: "550e8400-e29b-41d4-a716-446655440000",
    source_kind: "browser",
    entity_id: null,
    target_entity_id: "rover-a",
    profile: "en-vad-offline",
  };
}

function resourceSnapshot(
  entityId: string,
  overrides: Partial<ResourceSnapshot> = {},
): ResourceSnapshot {
  return {
    schema_version: 1,
    entity_id: entityId,
    role: "rover",
    scope: "host",
    source: "procfs",
    sequence: 1,
    sampled_at_ms: 1_720_000_000_000,
    sample_interval_ms: 1000,
    cpu_usage_percent: 42.5,
    cpu_capacity_cores: 4,
    memory_used_bytes: 1_073_741_824,
    memory_available_bytes: 3_221_225_472,
    memory_limit_bytes: 4_294_967_296,
    nodes: {
      camera_node: {
        state: "running",
        cpu_usage_percent: 12.3,
        memory_rss_bytes: 268_435_456,
        process_count: 1,
        sampled_at_ms: 1_720_000_000_000,
      },
      control_node: {
        state: "running",
        cpu_usage_percent: 8.4,
        memory_rss_bytes: 134_217_728,
        process_count: 2,
        sampled_at_ms: 1_720_000_000_000,
      },
    },
    ...overrides,
  };
}

function voiceStatus(
  entityId: string,
  revision: number,
  state: VoiceStatus["state"] = "ready",
): VoiceStatus {
  return {
    entity_id: entityId,
    state,
    applied_revision: revision,
    applied_config: {
      language: "en",
      speaker_id: 5,
      speed: 1.0,
      num_steps: 8,
      volume: 0.8,
    },
    timestamp: 1_720_000_000_000 + revision,
  };
}

function configState(
  revision: number,
  statuses: VoiceStatus[],
): TtsConfigState {
  return {
    desired_revision: revision,
    desired_config: {
      language: "en",
      speaker_id: 5,
      speed: 1.0,
      num_steps: 8,
      volume: 0.8,
    },
    applied_rovers: statuses.filter((status) => status.applied_revision === revision).length,
    active_rovers: statuses.length,
    rovers: statuses,
    timestamp: 1_720_000_000_100 + revision,
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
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
}

function resetWebStorage(name: "localStorage" | "sessionStorage"): void {
  // Always install a fresh in-memory Storage so parallel workers do not share Node's --localstorage-file.
  const polyfill = createMemoryStorage();
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value: polyfill,
  });
  if (typeof window !== "undefined") {
    Object.defineProperty(window, name, {
      configurable: true,
      writable: true,
      value: polyfill,
    });
  }
}

describe("RoboRoverControl STT session boundaries", () => {
  beforeEach(() => {
    resetWebStorage("localStorage");
    resetWebStorage("sessionStorage");
    socketMock.current = new FakeSocket();
    socketMock.io.mockReset();
    socketMock.io.mockImplementation(() => socketMock.current);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("keeps this browser's media selection when another browser changes the fleet default", async () => {
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;
    const status = (entityId: string, timestamp: number) => ({
      selected_entity: entityId, fleet_roster: ["rover-a", "rover-b"], timestamp,
    });

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature");
      socket.dispatch("fleet_status", status("rover-a", 1));
      socket.dispatch("fleet_status", status("rover-b", 2));
    });
    expect(screen.getByText("Active").closest("button")?.textContent).toContain("rover-a");
    fireEvent.click(screen.getByRole("button", { name: "rover-b" }));
    const command = socket.emit.mock.calls.find(([event]) => event === "fleet_select")?.[1] as { timestamp: number };
    act(() => socket.dispatch("fleet_status", status("rover-b", command.timestamp)));
    expect(screen.getByText("Active").closest("button")?.textContent).toContain("rover-b");
  });

  it("isolates media and recording targets across two sockets and two rovers", async () => {
    const socketA = new FakeSocket();
    socketA.id = "socket-a";
    const socketB = new FakeSocket();
    socketB.id = "socket-b";
    let callIndex = 0;
    socketMock.io.mockImplementation(() => (callIndex++ === 0 ? socketA : socketB));

    const clientA = render(<RoboRoverControl />);
    const clientB = render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(2));

    const fleetSnapshot = (entityId: string, timestamp: number) => ({
      selected_entity: entityId,
      fleet_roster: ["rover-a", "rover-b"],
      timestamp,
    });

    act(() => {
      socketA.dispatch("connect");
      socketA.dispatch("auth_token", "header.payload.sig-a");
      socketA.dispatch("fleet_status", fleetSnapshot("rover-a", 1));
      socketB.dispatch("connect");
      socketB.dispatch("auth_token", "header.payload.sig-b");
      socketB.dispatch("fleet_status", fleetSnapshot("rover-a", 1));
    });

    // Client B switches to rover-b; backend broadcasts fleet_status("rover-b") to both sockets.
    const roverBButtonInB = clientB.container.querySelectorAll("button");
    const selectB = [...roverBButtonInB].find((btn) => btn.textContent?.includes("rover-b"))!;
    fireEvent.click(selectB);
    const bCmd = socketB.emit.mock.calls.find(([event]) => event === "fleet_select")?.[1] as { timestamp: number };
    act(() => {
      socketA.dispatch("fleet_status", fleetSnapshot("rover-b", bCmd.timestamp));
      socketB.dispatch("fleet_status", fleetSnapshot("rover-b", bCmd.timestamp));
    });

    // Client A still displays rover-a as its active media & recording target, while B moved to rover-b.
    const activeInA = [...clientA.container.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Active"));
    const activeInB = [...clientB.container.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Active"));
    expect(activeInA?.textContent).toContain("rover-a");
    expect(activeInB?.textContent).toContain("rover-b");

    // Client A's CameraViewer records for rover-a, not rover-b, and disables tracking while global target mismatches.
    const openCamA = clientA.container.querySelector('[data-testid="camera-feed-open"]')!;
    fireEvent.click(openCamA);
    const recBtnA = clientA.container.querySelector('[data-testid="camera-record-toggle"]') as HTMLButtonElement;
    expect(recBtnA.getAttribute("aria-label")).toBe("Start recording for rover-a");
    fireEvent.click(recBtnA);
    expect(socketA.emit).toHaveBeenCalledWith(
      "recording_session_command",
      expect.objectContaining({ entity_id: "rover-a", action: "start" }),
    );

    // Client A can re-select its displayed rover-a when global fleet default differs.
    socketA.emit.mockClear();
    fireEvent.click(activeInA!);
    expect(socketA.emit).toHaveBeenCalledWith(
      "fleet_select",
      expect.objectContaining({ entity_id: "rover-a" }),
    );
  });

  it("resets active audio and video across transport reconnect and auth expiry without auto-restarting", async () => {
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: 10,
      });
    });

    fireEvent.click(screen.getByTestId("camera-feed-open"));
    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    expect(screen.getByTestId("camera-stream-toggle").title).toBe("Stop Stream");
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-label")).toBe("Turn audio off");

    // Stop and confirm before disconnect, then transport disconnect + reconnect must stay idle.
    fireEvent.click(screen.getByTestId("camera-power-toggle"));
    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    act(() => {
      socket.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: Date.now(),
      });
    });
    socket.emit.mockClear();
    act(() => {
      socket.connected = false;
      socket.dispatch("disconnect", "transport close");
    });
    expect(screen.getByTestId("camera-stream-toggle").title).toBe("Start Stream");
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-label")).toBe("Turn audio on");

    act(() => {
      socket.connected = true;
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature-2");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: 20,
      });
    });
    const mediaStarts = socket.emit.mock.calls.filter(([event]) =>
      event === "stream_control" || event === "camera_control" || event === "audio_control"
    );
    expect(mediaStarts).toHaveLength(0);

    // Start both again, then expire auth -> controls return idle and disable, and do not emit unauthenticated.
    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    expect(screen.getByTestId("camera-stream-toggle").title).toBe("Stop Stream");
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-label")).toBe("Turn audio off");

    socket.emit.mockClear();
    act(() => {
      socket.dispatch("auth_error", { reason: "token_expired" });
    });
    expect((screen.getByTestId("camera-stream-toggle") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("audio-power-toggle") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-label")).toBe("Turn audio on");
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it("keeps audio release pending/unconfirmed until confirmed or disconnected", async () => {
    vi.useFakeTimers();
    render(<RoboRoverControl />);
    await act(async () => { await Promise.resolve(); });
    const socket = socketMock.current!;

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: 10,
      });
    });

    fireEvent.click(screen.getByRole("button", { name: "Restore Fleet Speech Transcription" }));
    fireEvent.click(screen.getByRole("button", { name: "Rover audio Start" }));
    expect(screen.getByRole("button", { name: "Rover audio Stop" })).toBeTruthy();

    socket.emit.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Rover audio Stop" }));
    expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "stop" });
    expect(screen.queryByRole("button", { name: "Rover audio Start" })).toBeNull();
    expect(screen.getByRole("button", { name: "Rover audio Stopping..." })).toBeTruthy();

    // Aggregate audio_enabled=true (another consumer) does NOT confirm stop.
    act(() => {
      socket.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: true,
        updated_at_ms: Date.now(),
      });
    });
    expect(screen.queryByRole("button", { name: "Rover audio Start" })).toBeNull();

    // Advance past retry window -> retries stop and shows unconfirmed banner with Disconnect.
    act(() => { vi.advanceTimersByTime(1_300); });
    expect(socket.emit.mock.calls.filter(([event]) => event === "audio_control").length).toBeGreaterThanOrEqual(3);
    expect(screen.getByTestId("audio-release-unconfirmed")).toBeTruthy();

    // Confirm release via media_state audio_enabled=false -> returns to Rover audio Start.
    act(() => {
      socket.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: Date.now(),
      });
    });
    expect(screen.getByRole("button", { name: "Rover audio Start" })).toBeTruthy();
    expect(screen.queryByTestId("audio-release-unconfirmed")).toBeNull();
    vi.useRealTimers();
  });

  it("clears private history on session loss and restores authoritative status events", async () => {
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: Date.now(),
      });
      socket.dispatch("stt_status", readyStatus);
      socket.dispatch(
        "voice_command_transcription",
        privateTranscription("private command one", "utterance-one"),
      );
    });
    fireEvent.click(screen.getByText("Voice"));
    expect(await screen.findByText("private command one")).toBeTruthy();
    expect(screen.getByTestId("stt-profile").textContent).toBe("en-vad-offline");

    act(() => socket.dispatch("disconnect", "transport close"));
    await waitFor(() => expect(screen.queryByText("private command one")).toBeNull());
    expect(screen.getByTestId("stt-profile").textContent).toBe("unavailable");

    act(() => {
      socket.connected = true;
      socket.dispatch("connect");
      socket.dispatch("stt_status", {
        ...readyStatus,
        profile: "vi-vad-offline",
        language: "vi",
      });
    });
    await waitFor(() => expect(screen.getByTestId("stt-profile").textContent)
      .toBe("vi-vad-offline"));

    act(() => {
      socket.dispatch(
        "voice_command_transcription",
        privateTranscription("private command two", "utterance-two"),
      );
    });
    expect(await screen.findByText("private command two")).toBeTruthy();
    act(() => socket.dispatch("auth_error", { reason: "token_expired" }));
    await waitFor(() => expect(screen.queryByText("private command two")).toBeNull());
  });

  it("hydrates authoritative TTS state on reconnect and clears stale voice UI on disconnect", async () => {
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: Date.now(),
      });
      socket.dispatch("tts_config_state", configState(4, [voiceStatus("rover-a", 4)]));
      socket.dispatch("voice_status", voiceStatus("rover-a", 4));
    });

    fireEvent.click(screen.getByText("Voice"));
    expect(await screen.findByText("Desired R4")).toBeTruthy();
    expect(screen.getByText("Applied 1/1")).toBeTruthy();

    act(() => {
      socket.dispatch("tts_command_result", {
        command_id: "cmd-1",
        entity_id: "rover-a",
        state: "interrupted",
        timestamp: Date.now(),
        reason_code: "interrupted_by_walkie",
        detail: "live walkie started",
      });
    });
    expect(await screen.findByText("Walkie-talkie took priority")).toBeTruthy();

    act(() => socket.dispatch("disconnect", "transport close"));
    await waitFor(() =>
      expect(
        screen.getByText("Waiting for the server to publish the authoritative TTS configuration."),
      ).toBeTruthy()
    );
    expect(screen.queryByText("Walkie-talkie took priority")).toBeNull();

    act(() => {
      socket.connected = true;
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature");
      socket.dispatch("tts_config_state", configState(5, [voiceStatus("rover-a", 5)]));
      socket.dispatch("voice_status", voiceStatus("rover-a", 5, "speaking"));
    });
    expect(await screen.findByText("Desired R5")).toBeTruthy();
  });
});

describe("RoboRoverControl FloatingMetrics integration", () => {
  beforeEach(() => {
    resetWebStorage("localStorage");
    resetWebStorage("sessionStorage");
    socketMock.current = new FakeSocket();
    socketMock.io.mockReset();
    socketMock.io.mockImplementation(() => socketMock.current);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders updated FloatingMetrics on resource_snapshot and expands System Metrics with per-node rows", async () => {
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: Date.now(),
      });
      socket.dispatch("resource_snapshot", resourceSnapshot("rover-a"));
    });

    const metricsButton = await screen.findByRole("button", {
      name: /open system metrics/i,
    });
    expect(metricsButton.textContent).toContain("43%");
    expect(metricsButton.textContent).toContain("25%");

    fireEvent.click(metricsButton);

    expect(await screen.findByText("System Metrics")).toBeTruthy();
    expect(screen.getByText("(2 nodes)")).toBeTruthy();
    expect(screen.getByText("42.5%")).toBeTruthy();
    expect(screen.getByText("camera_node")).toBeTruthy();
    expect(screen.getByText("control_node")).toBeTruthy();
    expect(screen.getByText("12%")).toBeTruthy();
    expect(screen.getByText("8%")).toBeTruthy();

    act(() => {
      socket.dispatch(
        "resource_snapshot",
        resourceSnapshot("rover-a", {
          sequence: 2,
          sampled_at_ms: 1_720_000_001_000,
          cpu_usage_percent: 67.8,
          memory_used_bytes: 2_147_483_648,
          nodes: {
            camera_node: {
              state: "running",
              cpu_usage_percent: 24.5,
              memory_rss_bytes: 268_435_456,
              process_count: 1,
              sampled_at_ms: 1_720_000_001_000,
            },
            control_node: {
              state: "paused",
              cpu_usage_percent: 0,
              memory_rss_bytes: 134_217_728,
              process_count: 1,
              sampled_at_ms: 1_720_000_001_000,
            },
          },
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText("67.8%")).toBeTruthy();
      expect(screen.getByText("50%")).toBeTruthy();
      expect(screen.getByText("25%")).toBeTruthy();
      expect(screen.getByText("0%")).toBeTruthy();
    });
  });

  it("renders updated FloatingMetrics on legacy performance_metrics and expands System Metrics with per-node rows", async () => {
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;

    const legacyPayload: SystemMetrics = {
      entity_id: "rover-a",
      total_cpu_percent: 38.4,
      total_memory_mb: 1024,
      available_memory_mb: 3072,
      total_system_memory_mb: 4096,
      dataflow_fps: 30,
      end_to_end_latency_ms: 15,
      timestamp: 1_720_000_000_500,
      node_metrics: {
        lidar_node: {
          node_id: "lidar_node",
          fps: 20,
          avg_processing_time_ms: 5,
          max_processing_time_ms: 9,
          cpu_usage_percent: 19.2,
          memory_usage_mb: 256,
          queue_size: 0,
          dropped_frames: 0,
          timestamp: 1_720_000_000_500,
        },
        planner_node: {
          node_id: "planner_node",
          fps: 10,
          avg_processing_time_ms: 8,
          max_processing_time_ms: 14,
          cpu_usage_percent: 11.4,
          memory_usage_mb: 128,
          queue_size: 1,
          dropped_frames: 0,
          timestamp: 1_720_000_000_500,
        },
      },
    };

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: Date.now(),
      });
      socket.dispatch("performance_metrics", legacyPayload);
    });

    const metricsButton = await screen.findByRole("button", {
      name: /open system metrics/i,
    });
    expect(metricsButton.textContent).toContain("38%");
    expect(metricsButton.textContent).toContain("25%");

    fireEvent.click(metricsButton);

    expect(await screen.findByText("System Metrics")).toBeTruthy();
    expect(screen.getByText("(2 nodes)")).toBeTruthy();
    expect(screen.getByText("38.4%")).toBeTruthy();
    expect(screen.getByText("lidar_node")).toBeTruthy();
    expect(screen.getByText("planner_node")).toBeTruthy();
    expect(screen.getByText("19%")).toBeTruthy();
    expect(screen.getByText("11%")).toBeTruthy();
  });
});

describe("RoboRoverControl unified media persistence and sync", () => {
  beforeEach(() => {
    resetWebStorage("localStorage");
    resetWebStorage("sessionStorage");
    socketMock.current = new FakeSocket();
    socketMock.io.mockReset();
    socketMock.io.mockImplementation(() => socketMock.current);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("keeps CameraViewer and TranscriptionDisplay audio in sync and never auto-starts on first visit", async () => {
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: Date.now(),
      });
    });

    fireEvent.click(screen.getByTestId("camera-feed-open"));
    fireEvent.click(screen.getByText(/STT unknown/i));

    expect(socket.emit).not.toHaveBeenCalledWith("stream_control", expect.anything());
    expect(socket.emit).not.toHaveBeenCalledWith("camera_control", expect.anything());
    expect(socket.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());
    expect(screen.getByRole("button", { name: "Turn audio on" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rover audio Start" })).toBeTruthy();

    // Enable audio from CameraViewer -> TranscriptionDisplay reflects active state
    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "start" });
    expect(screen.getByRole("button", { name: "Turn audio off" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rover audio Stop" })).toBeTruthy();

    // Disable audio from TranscriptionDisplay -> pending until media_state confirms, then CameraViewer reflects inactive state
    fireEvent.click(screen.getByRole("button", { name: "Rover audio Stop" }));
    expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "stop" });
    act(() => {
      socket.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: Date.now(),
      });
    });
    expect(screen.getByRole("button", { name: "Turn audio on" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rover audio Start" })).toBeTruthy();
  });

  it("preserves camera and audio state across disconnect/reconnect and remount, and hydrates from media_state", async () => {
    writeMediaState("rover-a", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: true,
    });

    const { unmount } = render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: Date.now(),
      });
    });

    await waitFor(() =>
      expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "start" }),
    );
    fireEvent.click(screen.getByTestId("camera-feed-open"));
    expect(socket.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });

    // Disconnect and reconnect preserves audioEnabled and restores both streams
    socket.emit.mockClear();
    act(() => {
      socket.connected = false;
      socket.dispatch("disconnect", "transport close");
    });
    act(() => {
      socket.connected = true;
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature-2");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: Date.now(),
      });
    });

    await waitFor(() =>
      expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "start" }),
    );
    expect(socket.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });

    // Backend confirms active media before server-initiated off transition updates localStorage
    socket.emit.mockClear();
    act(() => {
      socket.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 1_719_999_999_000,
      });
      socket.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: 1_720_000_000_000,
      });
    });

    await waitFor(() => {
      expect(readMediaState("rover-a")).toEqual({
        cameraEnabled: false,
        streamEnabled: false,
        audioEnabled: false,
      });
      expect(screen.getByRole("button", { name: "Turn camera on" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Turn audio on" })).toBeTruthy();
    });

    // Remount after turning off never auto-starts camera, stream, or audio
    unmount();
    socketMock.current = new FakeSocket();
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(2));
    const remountSocket = socketMock.current!;

    act(() => {
      remountSocket.dispatch("connect");
      remountSocket.dispatch("auth_token", "header.payload.signature-3");
      remountSocket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a"],
        timestamp: Date.now(),
      });
    });
    fireEvent.click(screen.getByTestId("camera-feed-open"));

    expect(remountSocket.emit).not.toHaveBeenCalledWith(
      "stream_control",
      expect.objectContaining({ command: "start" }),
    );
    expect(remountSocket.emit).not.toHaveBeenCalledWith(
      "camera_control",
      expect.objectContaining({ command: "start" }),
    );
    expect(remountSocket.emit).not.toHaveBeenCalledWith(
      "audio_control",
      expect.objectContaining({ command: "start" }),
    );
  });

  it("reconciles active media demand downward when switching from an active rover to an OFF rover", async () => {
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a", "rover-b"],
        timestamp: 1_000,
      });
    });

    fireEvent.click(screen.getByTestId("camera-feed-open"));
    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    fireEvent.click(screen.getByTestId("audio-power-toggle"));

    act(() => {
      socket.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 1_100,
      });
    });

    socket.emit.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /rover-b/i }));
    const fleetSelectCall = socket.emit.mock.calls.find(([event]) => event === "fleet_select");
    expect(fleetSelectCall).toBeDefined();
    const selectTimestamp = (fleetSelectCall![1] as { timestamp: number }).timestamp;

    socket.emit.mockClear();
    act(() => {
      socket.dispatch("fleet_status", {
        selected_entity: "rover-b",
        fleet_roster: ["rover-a", "rover-b"],
        timestamp: selectTimestamp,
      });
    });

    await waitFor(() => {
      expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "stop" });
      expect(socket.emit).toHaveBeenCalledWith("camera_control", { command: "stop" });
    });
    expect(screen.getByTestId("camera-power-toggle").getAttribute("aria-label")).toBe("Stopping camera");
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-label")).toBe("Stopping audio");
  });
});

describe("RoboRoverControl Phase 04 standby power integration", () => {
  beforeEach(() => {
    resetWebStorage("localStorage");
    resetWebStorage("sessionStorage");
    socketMock.current = new FakeSocket();
    socketMock.io.mockReset();
    socketMock.io.mockImplementation(() => socketMock.current);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("disables rover-bound controls in Standby while keeping Wake, STOP, and clip browsing/playback usable", async () => {
    render(<RoboRoverControl />);
    await waitFor(() => expect(socketMock.io).toHaveBeenCalledTimes(1));
    const socket = socketMock.current!;

    act(() => {
      socket.dispatch("connect");
      socket.dispatch("auth_token", "header.payload.signature");
      socket.dispatch("fleet_status", {
        selected_entity: "rover-a",
        fleet_roster: ["rover-a", "rover-b"],
        timestamp: 10,
      });
      socket.dispatch("stt_status", { ...readyStatus, state: "standby" });
      socket.dispatch("power_state", {
        ...powerStateFixtures.standby,
        entity_id: "rover-a",
      });
    });

    expect(screen.getByTestId("power-control-panel")).toBeTruthy();
    expect(screen.getByTestId("power-mode-badge").textContent).toContain("STANDBY");
    expect(screen.getByTestId("power-controls-disabled-banner").textContent).toContain(
      "Standby",
    );

    // Drive/arm controls disabled
    expect((screen.getByTestId("rover-omega-slider") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("arm-home-button") as HTMLButtonElement).disabled).toBe(true);

    // Camera/audio/stream/record toggles disabled in Standby
    fireEvent.click(screen.getByTestId("camera-feed-open"));
    expect((screen.getByTestId("camera-stream-toggle") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("camera-power-toggle") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("audio-power-toggle") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("camera-record-toggle") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("camera-power-disabled-banner")).toBeTruthy();

    // [ STOP ] stays enabled
    const stopButton = screen.getByText("[ STOP ]").closest("button") as HTMLButtonElement;
    expect(stopButton.disabled).toBe(false);

    // Recordings view disables manual Start while keeping clip browsing & playback usable
    fireEvent.click(screen.getByTestId("recordings-view-tab"));
    expect((screen.getByTestId("recording-start-rover-a") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("recording-disabled-reason-rover-a").textContent).toContain("Standby");

    const clipListReq = socket.emit.mock.calls.find(([event]) => event === "recording_clip_list")?.[1] as { request_id: string };
    act(() => {
      socket.dispatch("recording_clip_list_result", {
        protocol_version: 1,
        request_id: clipListReq.request_id,
        accepted: true,
        clips: [recordingClipFixture],
        reason_code: null,
        detail: null,
      });
    });
    fireEvent.click(screen.getByText(recordingClipFixture.relative_path));
    expect(socket.emit).toHaveBeenCalledWith(
      "recording_playback_ticket",
      expect.objectContaining({ recording_id: recordingClipFixture.recording_id }),
    );

    // Return to control view and click Wake -> emits power_command wake; active restores controls
    fireEvent.click(screen.getByTestId("control-view-tab"));
    socket.emit.mockClear();
    fireEvent.click(screen.getByTestId("power-wake-btn"));
    const powerCall = socket.emit.mock.calls.find(([event]) => event === "power_command");
    expect(powerCall).toBeDefined();
    const wakeReq = powerCall![1] as PowerCommandRequest;
    expect(wakeReq).toMatchObject({
      protocol_version: 1,
      entity_id: "rover-a",
      action: "wake",
    });

    act(() => {
      socket.dispatch("power_command_result", {
        protocol_version: 1,
        request_id: wakeReq.request_id,
        accepted: true,
        reason_code: null,
        detail: null,
        snapshot: { ...powerStateFixtures.active, entity_id: "rover-a" },
      });
    });

    expect((screen.getByTestId("rover-omega-slider") as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByTestId("arm-home-button") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByTestId("power-controls-disabled-banner")).toBeNull();
  });

  it("zeros roverVelocity on standby/light_sleep so waking to active does not re-emit stale non-zero velocity", async () => {
    vi.useFakeTimers();
    try {
      render(<RoboRoverControl />);
      await act(async () => {
        await Promise.resolve();
      });
      const socket = socketMock.current!;

      act(() => {
        socket.dispatch("connect");
        socket.dispatch("auth_token", "header.payload.signature");
        socket.dispatch("fleet_status", {
          selected_entity: "rover-a",
          fleet_roster: ["rover-a"],
          timestamp: 10,
        });
        socket.dispatch("power_state", {
          ...powerStateFixtures.active,
          entity_id: "rover-a",
          updated_at_ms: 1_000,
        });
      });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      const omegaSlider = screen.getByTestId("rover-omega-slider") as HTMLInputElement;
      fireEvent.change(omegaSlider, { target: { value: "0.5" } });
      expect(omegaSlider.value).toBe("0.5");
      expect(socket.emit).toHaveBeenCalledWith("rover_command", {
        command_type: "velocity",
        v_x: 0,
        v_y: 0,
        omega_z: 0.5,
      });

      // Enter Light Sleep -> velocity resets to zero
      act(() => {
        socket.dispatch("power_state", {
          ...powerStateFixtures.light_sleep,
          entity_id: "rover-a",
          updated_at_ms: 2_000,
        });
      });
      expect(omegaSlider.disabled).toBe(true);
      expect(omegaSlider.value).toBe("0");

      // Advance past throttle window and wake back to Active -> must not re-emit omega_z=0.5
      act(() => {
        vi.advanceTimersByTime(150);
      });
      socket.emit.mockClear();

      act(() => {
        socket.dispatch("power_state", {
          ...powerStateFixtures.active,
          entity_id: "rover-a",
          updated_at_ms: 3_000,
        });
      });
      expect(omegaSlider.disabled).toBe(false);
      expect(omegaSlider.value).toBe("0");

      const roverCommands = socket.emit.mock.calls
        .filter(([event]) => event === "rover_command")
        .map(([, payload]) => payload as { command_type: string; v_x?: number; v_y?: number; omega_z?: number });
      expect(roverCommands.every((cmd) => (cmd.v_x ?? 0) === 0 && (cmd.v_y ?? 0) === 0 && (cmd.omega_z ?? 0) === 0)).toBe(true);
      expect(socket.emit).not.toHaveBeenCalledWith(
        "rover_command",
        expect.objectContaining({ omega_z: 0.5 }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("allows stopping active audio and retrying release in TranscriptionDisplay during Light Sleep and Standby while blocking new audio and TTS", async () => {
    vi.useFakeTimers();
    try {
      render(<RoboRoverControl />);
      await act(async () => {
        await Promise.resolve();
      });
      const socket = socketMock.current!;

      act(() => {
        socket.dispatch("connect");
        socket.dispatch("auth_token", "header.payload.signature");
        socket.dispatch("fleet_status", {
          selected_entity: "rover-a",
          fleet_roster: ["rover-a"],
          timestamp: 10,
        });
        socket.dispatch("power_state", {
          ...powerStateFixtures.active,
          entity_id: "rover-a",
          updated_at_ms: 1_000,
        });
      });

      // Open TranscriptionDisplay and Voice panel, start rover audio while Active
      fireEvent.click(screen.getByText(/STT unknown/i));
      fireEvent.click(screen.getByText("Voice"));
      fireEvent.click(screen.getByText("Speak Message"));
      fireEvent.click(screen.getByRole("button", { name: "Rover audio Start" }));
      expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "start" });

      act(() => {
        socket.dispatch("media_state", {
          entity_id: "rover-a",
          camera_enabled: false,
          stream_enabled: false,
          audio_enabled: true,
          updated_at_ms: 1_100,
        });
      });
      expect(screen.getByRole("button", { name: "Rover audio Stop" })).toBeTruthy();

      // Transition to Light Sleep -> stopping active audio remains enabled, TTS playback is blocked
      socket.emit.mockClear();
      act(() => {
        socket.dispatch("power_state", {
          ...powerStateFixtures.light_sleep,
          entity_id: "rover-a",
          updated_at_ms: 2_000,
        });
      });

      const ttsInput = screen.getByTestId("tts-text-input") as HTMLInputElement;
      const ttsSubmit = screen.getByTestId("tts-submit-button") as HTMLButtonElement;
      fireEvent.change(ttsInput, { target: { value: "hello rover" } });
      expect(ttsSubmit.disabled).toBe(true);
      fireEvent.click(ttsSubmit);
      expect(socket.emit).not.toHaveBeenCalledWith("tts_command", expect.anything());

      const lightSleepStopBtn = screen.getByRole("button", { name: "Rover audio Stop" }) as HTMLButtonElement;
      expect(lightSleepStopBtn.disabled).toBe(false);
      fireEvent.click(lightSleepStopBtn);
      expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "stop" });
      expect(screen.getByRole("button", { name: "Rover audio Stopping..." })).toBeTruthy();

      // Unconfirmed release -> retry stop works during Light Sleep
      act(() => {
        vi.advanceTimersByTime(MEDIA_RELEASE_UNCONFIRMED_MS);
      });
      expect(screen.getByTestId("audio-release-unconfirmed")).toBeTruthy();
      socket.emit.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Retry audio Stop" }));
      expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "stop" });
      expect(screen.getByRole("button", { name: "Rover audio Stopping..." })).toBeTruthy();

      // Confirm release -> Start button must remain hidden in Light Sleep
      act(() => {
        socket.dispatch("media_state", {
          entity_id: "rover-a",
          camera_enabled: false,
          stream_enabled: false,
          audio_enabled: false,
          updated_at_ms: 2_500,
        });
      });
      expect(screen.queryByRole("button", { name: "Rover audio Start" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Rover audio Stop" })).toBeNull();

      // Return to Active -> can start audio again
      socket.emit.mockClear();
      act(() => {
        socket.dispatch("power_state", {
          ...powerStateFixtures.active,
          entity_id: "rover-a",
          updated_at_ms: 3_000,
        });
      });
      fireEvent.click(screen.getByRole("button", { name: "Rover audio Start" }));
      expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "start" });
      act(() => {
        socket.dispatch("media_state", {
          entity_id: "rover-a",
          camera_enabled: false,
          stream_enabled: false,
          audio_enabled: true,
          updated_at_ms: 3_100,
        });
      });

      // Transition to Standby -> stopping active audio remains enabled, TTS and starting new audio remain blocked
      socket.emit.mockClear();
      act(() => {
        socket.dispatch("power_state", {
          ...powerStateFixtures.standby,
          entity_id: "rover-a",
          updated_at_ms: 4_000,
        });
      });
      expect((screen.getByTestId("tts-submit-button") as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Rover audio Stop" }));
      expect(socket.emit).toHaveBeenCalledWith("audio_control", { command: "stop" });

      act(() => {
        socket.dispatch("media_state", {
          entity_id: "rover-a",
          camera_enabled: false,
          stream_enabled: false,
          audio_enabled: false,
          updated_at_ms: 4_100,
        });
      });
      expect(screen.queryByRole("button", { name: "Rover audio Start" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Rover audio Stop" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
