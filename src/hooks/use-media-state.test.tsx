// @vitest-environment happy-dom

import { act, renderHook } from "@testing-library/react";
import type { Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readMediaState, writeMediaState } from "../lib/media-state-storage";
import type { ClientToServerEvents, ServerToClientEvents } from "../shared/types";
import { useMediaState } from "./use-media-state";

type RoboFleetSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type Listener = (payload: unknown) => void;

function createSocketFixture() {
  const listeners = new Map<string, Set<Listener>>();
  const emit = vi.fn();
  const socket = {
    emit,
    on: vi.fn((event: string, listener: Listener) => {
      const set = listeners.get(event) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(event, set);
      return socket;
    }),
    off: vi.fn((event: string, listener: Listener) => {
      listeners.get(event)?.delete(listener);
      return socket;
    }),
  } as unknown as RoboFleetSocket;

  const dispatch = (event: string, payload: unknown) => {
    for (const listener of listeners.get(event) ?? []) {
      listener(payload);
    }
  };

  return { socket, emit, dispatch };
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

describe("useMediaState", () => {
  beforeEach(() => {
    resetLocalStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetLocalStorage();
  });

  it("defaults to all false and never emits audio_control start on connect when audio is off", () => {
    const fixture = createSocketFixture();
    const { result } = renderHook(() =>
      useMediaState({
        socket: fixture.socket,
        isConnected: true,
        entityId: "rover-a",
      }),
    );

    expect(result.current.mediaState).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
    expect(fixture.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());
  });

  it("re-emits audio_control start on connect and reconnect when audioEnabled is preserved", () => {
    writeMediaState("rover-a", {
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: true,
    });

    const fixture = createSocketFixture();
    const { rerender } = renderHook(
      ({ isConnected }) =>
        useMediaState({
          socket: fixture.socket,
          isConnected,
          entityId: "rover-a",
        }),
      { initialProps: { isConnected: true } },
    );

    expect(fixture.emit).toHaveBeenCalledTimes(1);
    expect(fixture.emit).toHaveBeenCalledWith("audio_control", { command: "start" });

    rerender({ isConnected: false });
    rerender({ isConnected: true });

    expect(fixture.emit).toHaveBeenCalledTimes(2);
    expect(fixture.emit).toHaveBeenLastCalledWith("audio_control", { command: "start" });
  });

  it("never lets incoming media_state overwrite local OFF preference or auto-emit audio_control start (H1)", () => {
    const fixture = createSocketFixture();
    const { result, rerender } = renderHook(
      ({ entityId }: { entityId: string | null }) =>
        useMediaState({
          socket: fixture.socket,
          isConnected: true,
          entityId,
        }),
      { initialProps: { entityId: null as string | null } },
    );

    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 1_720_000_000_000,
      });
    });

    expect(result.current.mediaState).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
    expect(fixture.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());

    rerender({ entityId: "rover-a" });

    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 1_720_000_001_000,
      });
    });

    expect(result.current.mediaState).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
    expect(fixture.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());
  });

  it("applies server media_state off transitions for selected entity only and ignores foreign entities", () => {
    writeMediaState("rover-a", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: true,
    });

    const fixture = createSocketFixture();
    const { result } = renderHook(() =>
      useMediaState({
        socket: fixture.socket,
        isConnected: true,
        entityId: "rover-a",
      }),
    );

    expect(fixture.emit).toHaveBeenCalledWith("audio_control", { command: "start" });
    fixture.emit.mockClear();

    // Confirm initial server sync before testing server-initiated off transition.
    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 1_720_000_000_000,
      });
    });

    // Foreign entity media_state is ignored
    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-b",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: 1_720_000_001_000,
      });
    });

    expect(result.current.mediaState).toEqual({
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: true,
    });

    // Selected entity media_state turning OFF updates state and localStorage
    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: 1_720_000_002_000,
      });
    });

    expect(result.current.mediaState).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
  });

  it("ignores stale media_state payloads with older updated_at_ms per entity (M3)", () => {
    writeMediaState("rover-a", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: true,
    });
    writeMediaState("rover-b", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: true,
    });

    const fixture = createSocketFixture();
    const { result, rerender } = renderHook(
      ({ entityId }: { entityId: string | null }) =>
        useMediaState({
          socket: fixture.socket,
          isConnected: true,
          entityId,
        }),
      { initialProps: { entityId: "rover-a" as string | null } },
    );

    // Apply newer timestamp first
    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 2_000,
      });
    });

    // Stale payload with older timestamp must be ignored
    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: 1_000,
      });
    });

    expect(result.current.mediaState).toEqual({
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: true,
    });
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: true,
    });

    // Timestamp tracking is per entity: rover-b accepts 1_000 even after rover-a saw 2_000
    rerender({ entityId: "rover-b" });
    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-b",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 500,
      });
      fixture.dispatch("media_state", {
        entity_id: "rover-b",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: 1_000,
      });
    });

    expect(result.current.mediaState).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
  });

  it("skips auto-emitting audio_control start while entityId is null or empty until selectedEntity is known (L4)", () => {
    writeMediaState(null, {
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: true,
    });
    writeMediaState("rover-a", {
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: true,
    });

    const fixture = createSocketFixture();
    const { rerender } = renderHook(
      ({ entityId }: { entityId: string | null }) =>
        useMediaState({
          socket: fixture.socket,
          isConnected: true,
          entityId,
        }),
      { initialProps: { entityId: null as string | null } },
    );

    expect(fixture.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());

    rerender({ entityId: "" });
    expect(fixture.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());

    rerender({ entityId: "rover-a" });
    expect(fixture.emit).toHaveBeenCalledTimes(1);
    expect(fixture.emit).toHaveBeenCalledWith("audio_control", { command: "start" });
  });

  it("toggles audio without duplicate start emits and persists state", () => {
    const fixture = createSocketFixture();
    const { result } = renderHook(() =>
      useMediaState({
        socket: fixture.socket,
        isConnected: true,
        entityId: "rover-a",
      }),
    );

    act(() => {
      expect(result.current.toggleAudio()).toBe(true);
    });

    expect(result.current.mediaState.audioEnabled).toBe(true);
    expect(readMediaState("rover-a").audioEnabled).toBe(true);
    expect(fixture.emit).toHaveBeenCalledTimes(1);
    expect(fixture.emit).toHaveBeenCalledWith("audio_control", { command: "start" });

    act(() => {
      expect(result.current.toggleAudio()).toBe(true);
    });

    expect(result.current.mediaState.audioEnabled).toBe(false);
    expect(readMediaState("rover-a").audioEnabled).toBe(false);
    expect(fixture.emit).toHaveBeenCalledTimes(2);
    expect(fixture.emit).toHaveBeenLastCalledWith("audio_control", { command: "stop" });
  });

  it("preserves persisted audioEnabled and pending stream start across pre-confirmation media_state(false)", () => {
    writeMediaState("rover-a", {
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: true,
    });

    const fixture = createSocketFixture();
    const { result } = renderHook(() =>
      useMediaState({
        socket: fixture.socket,
        isConnected: true,
        entityId: "rover-a",
      }),
    );

    expect(fixture.emit).toHaveBeenCalledWith("audio_control", { command: "start" });

    // Connect-time media_state(false) arriving before audio_control start is processed must not wipe persisted audioEnabled.
    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: 1_000,
      });
    });

    expect(result.current.mediaState.audioEnabled).toBe(true);
    expect(readMediaState("rover-a").audioEnabled).toBe(true);

    // Clicking Start Stream while camera was off receives camera_enabled=true, stream_enabled=false first.
    act(() => {
      result.current.updateMediaState((prev) => ({
        ...prev,
        cameraEnabled: true,
        streamEnabled: true,
      }));
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: false,
        audio_enabled: true,
        updated_at_ms: 2_000,
      });
    });

    expect(result.current.mediaState).toEqual({
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: true,
    });

    // Once confirmed true, subsequent server stop transitions are honored.
    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 3_000,
      });
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: false,
        stream_enabled: false,
        audio_enabled: false,
        updated_at_ms: 4_000,
      });
    });

    expect(result.current.mediaState).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
  });

  it("keeps pending startAudio enabled when an in-flight media_state(audio_enabled: false) arrives first", () => {
    const fixture = createSocketFixture();
    const { result } = renderHook(() =>
      useMediaState({
        socket: fixture.socket,
        isConnected: true,
        entityId: "rover-a",
      }),
    );

    act(() => {
      expect(result.current.startAudio()).toBe(true);
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: false,
        updated_at_ms: 1_000,
      });
    });

    expect(result.current.mediaState.audioEnabled).toBe(true);
    expect(readMediaState("rover-a").audioEnabled).toBe(true);

    act(() => {
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: true,
        updated_at_ms: 2_000,
      });
      fixture.dispatch("media_state", {
        entity_id: "rover-a",
        camera_enabled: true,
        stream_enabled: true,
        audio_enabled: false,
        updated_at_ms: 3_000,
      });
    });

    expect(result.current.mediaState.audioEnabled).toBe(false);
    expect(readMediaState("rover-a").audioEnabled).toBe(false);
  });
});
