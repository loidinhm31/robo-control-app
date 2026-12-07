// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MEDIA_STATE,
  getMediaStateStorageKey,
  readMediaState,
  writeMediaState,
} from "./media-state-storage";

function resetLocalStorage(): Storage {
  const existing = globalThis.localStorage as Storage | undefined;
  if (
    existing &&
    typeof existing.clear === "function" &&
    typeof existing.getItem === "function" &&
    typeof existing.setItem === "function"
  ) {
    existing.clear();
    return existing;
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
  return polyfill;
}

describe("media-state-storage", () => {
  beforeEach(() => {
    resetLocalStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetLocalStorage();
  });

  it("returns opt-in all-false defaults when nothing is stored", () => {
    expect(readMediaState("rover-a")).toEqual(DEFAULT_MEDIA_STATE);
    expect(readMediaState(null)).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
  });

  it("persists and reads state per entity with fallback key for unselected entity", () => {
    writeMediaState("rover-a", {
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: false,
    });
    writeMediaState("rover-b", {
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: true,
    });
    writeMediaState(null, {
      cameraEnabled: true,
      streamEnabled: false,
      audioEnabled: true,
    });

    expect(getMediaStateStorageKey("rover-a")).toBe("robo-fleet-media-state:rover-a");
    expect(getMediaStateStorageKey("  ")).toBe("robo-fleet-media-state:__default__");
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: true,
      streamEnabled: true,
      audioEnabled: false,
    });
    expect(readMediaState("rover-b")).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: true,
    });
    expect(readMediaState(undefined)).toEqual({
      cameraEnabled: true,
      streamEnabled: false,
      audioEnabled: true,
    });
  });

  it("handles malformed JSON and non-boolean values safely", () => {
    localStorage.setItem(getMediaStateStorageKey("rover-a"), "{not-valid-json");
    expect(readMediaState("rover-a")).toEqual(DEFAULT_MEDIA_STATE);

    localStorage.setItem(
      getMediaStateStorageKey("rover-a"),
      JSON.stringify({ cameraEnabled: "yes", streamEnabled: true, audioEnabled: 1 }),
    );
    expect(readMediaState("rover-a")).toEqual({
      cameraEnabled: false,
      streamEnabled: true,
      audioEnabled: false,
    });
  });

  it("fails safely when localStorage throws", () => {
    const storage = resetLocalStorage();
    vi.spyOn(storage, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(storage, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    expect(() =>
      writeMediaState("rover-a", {
        cameraEnabled: true,
        streamEnabled: true,
        audioEnabled: true,
      }),
    ).not.toThrow();
    expect(readMediaState("rover-a")).toEqual(DEFAULT_MEDIA_STATE);
  });
});
