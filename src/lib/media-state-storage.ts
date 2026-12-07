export interface PersistedMediaState {
  cameraEnabled: boolean;
  streamEnabled: boolean;
  audioEnabled: boolean;
}

export const DEFAULT_MEDIA_STATE: PersistedMediaState = {
  cameraEnabled: false,
  streamEnabled: false,
  audioEnabled: false,
};

const MEDIA_STATE_STORAGE_PREFIX = "robo-fleet-media-state:";
const FALLBACK_ENTITY_KEY = "__default__";

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/** Build the per-entity localStorage key, falling back when no entity is selected. */
export function getMediaStateStorageKey(entityId?: string | null): string {
  const normalized = typeof entityId === "string" ? entityId.trim() : "";
  return `${MEDIA_STATE_STORAGE_PREFIX}${normalized || FALLBACK_ENTITY_KEY}`;
}

/** Read persisted media toggles for an entity; defaults all flags to false (opt-in). */
export function readMediaState(entityId?: string | null): PersistedMediaState {
  const storage = getSafeLocalStorage();
  if (!storage) {
    return { ...DEFAULT_MEDIA_STATE };
  }

  try {
    const raw = storage.getItem(getMediaStateStorageKey(entityId));
    if (!raw) {
      return { ...DEFAULT_MEDIA_STATE };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULT_MEDIA_STATE };
    }
    const record = parsed as Partial<Record<keyof PersistedMediaState, unknown>>;
    return {
      cameraEnabled: typeof record.cameraEnabled === "boolean" ? record.cameraEnabled : false,
      streamEnabled: typeof record.streamEnabled === "boolean" ? record.streamEnabled : false,
      audioEnabled: typeof record.audioEnabled === "boolean" ? record.audioEnabled : false,
    };
  } catch {
    return { ...DEFAULT_MEDIA_STATE };
  }
}

/** Persist media toggles for an entity, ignoring storage errors (SSR/private mode). */
export function writeMediaState(
  entityId: string | null | undefined,
  state: PersistedMediaState,
): void {
  const storage = getSafeLocalStorage();
  if (!storage) {
    return;
  }

  try {
    const normalized: PersistedMediaState = {
      cameraEnabled: Boolean(state.cameraEnabled),
      streamEnabled: Boolean(state.streamEnabled),
      audioEnabled: Boolean(state.audioEnabled),
    };
    storage.setItem(getMediaStateStorageKey(entityId), JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private browsing access errors.
  }
}
