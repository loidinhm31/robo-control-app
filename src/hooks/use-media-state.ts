import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
  readMediaState,
  writeMediaState,
  type PersistedMediaState,
} from "../lib/media-state-storage";
import type {
  ClientToServerEvents,
  MediaState,
  ServerToClientEvents,
} from "../shared/types";

type RoboFleetSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface UseMediaStateOptions {
  socket: RoboFleetSocket | null;
  isConnected: boolean;
  isAuthenticated?: boolean;
  entityId: string | null;
  enabled?: boolean;
}

export type MediaStateUpdater =
  | PersistedMediaState
  | ((prev: PersistedMediaState) => PersistedMediaState);

export interface UseMediaStateReturn {
  mediaState: PersistedMediaState;
  updateMediaState: (updater: MediaStateUpdater) => PersistedMediaState;
  startAudio: () => boolean;
  stopAudio: () => boolean;
  toggleAudio: () => boolean;
}

function areMediaStatesEqual(a: PersistedMediaState, b: PersistedMediaState): boolean {
  return (
    a.cameraEnabled === b.cameraEnabled &&
    a.streamEnabled === b.streamEnabled &&
    a.audioEnabled === b.audioEnabled
  );
}

function normalizeEntityId(entityId: string | null | undefined): string | null {
  if (typeof entityId !== "string") return null;
  const trimmed = entityId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Manage unified camera, stream, and audio state per entity,
 * persisted in localStorage and synced with backend `media_state` events.
 */
export function useMediaState({
  socket,
  isConnected,
  isAuthenticated = true,
  entityId,
  enabled = true,
}: UseMediaStateOptions): UseMediaStateReturn {
  const normalizedEntityId = normalizeEntityId(entityId);
  const [stateEntry, setStateEntry] = useState<{
    entityId: string | null;
    state: PersistedMediaState;
  }>(() => ({
    entityId: normalizedEntityId,
    state: readMediaState(normalizedEntityId),
  }));
  const mediaState =
    enabled && stateEntry.entityId !== normalizedEntityId
      ? readMediaState(normalizedEntityId)
      : stateEntry.state;
  const mediaStateRef = useRef<PersistedMediaState>(mediaState);
  mediaStateRef.current = mediaState;
  const entityIdRef = useRef<string | null>(normalizedEntityId);
  const syncedAudioSocketRef = useRef<RoboFleetSocket | null>(null);
  const pendingStartRef = useRef<{ stream: boolean; audio: boolean }>({
    stream: false,
    audio: false,
  });
  const lastAppliedUpdatedAtMsRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    entityIdRef.current = normalizedEntityId;
    if (!enabled) return;

    syncedAudioSocketRef.current = null;
    const nextState = readMediaState(normalizedEntityId);
    pendingStartRef.current = {
      stream: false,
      audio: nextState.audioEnabled,
    };

    mediaStateRef.current = nextState;
    setStateEntry((prev) =>
      prev.entityId === normalizedEntityId && areMediaStatesEqual(prev.state, nextState)
        ? prev
        : { entityId: normalizedEntityId, state: nextState },
    );
  }, [enabled, normalizedEntityId]);

  useEffect(() => {
    if (!enabled || !socket) return;

    const handleMediaState = (data: MediaState) => {
      const currentEntityId = entityIdRef.current;
      const payloadEntityId = normalizeEntityId(data.entity_id);
      if (currentEntityId && payloadEntityId && payloadEntityId !== currentEntityId) {
        return;
      }

      const targetEntityId = payloadEntityId ?? currentEntityId;
      if (!targetEntityId || !currentEntityId) {
        return;
      }

      // Ignore out-of-order/stale media_state payloads per entity.
      if (typeof data.updated_at_ms === "number" && Number.isFinite(data.updated_at_ms)) {
        const lastApplied = lastAppliedUpdatedAtMsRef.current.get(targetEntityId);
        if (lastApplied !== undefined && data.updated_at_ms < lastApplied) {
          return;
        }
        lastAppliedUpdatedAtMsRef.current.set(targetEntityId, data.updated_at_ms);
      }

      if (data.stream_enabled || !data.camera_enabled) {
        pendingStartRef.current.stream = false;
      }
      if (data.audio_enabled) {
        pendingStartRef.current.audio = false;
      }

      // Per-entity localStorage preference is the sole source of truth for enabling media;
      // server media_state may turn active flags off once no start is pending, and must never override local OFF.
      const localPref = mediaStateRef.current;
      const keepPendingStream =
        pendingStartRef.current.stream && Boolean(data.camera_enabled) && !data.stream_enabled;
      const nextState: PersistedMediaState = {
        cameraEnabled: localPref.cameraEnabled && Boolean(data.camera_enabled),
        streamEnabled:
          localPref.streamEnabled && (Boolean(data.stream_enabled) || keepPendingStream),
        audioEnabled:
          localPref.audioEnabled &&
          (Boolean(data.audio_enabled) ||
            pendingStartRef.current.audio ||
            syncedAudioSocketRef.current !== socket),
      };

      if (!areMediaStatesEqual(localPref, nextState)) {
        writeMediaState(targetEntityId, nextState);
      }

      if (!nextState.audioEnabled) {
        syncedAudioSocketRef.current = null;
      }

      if (!areMediaStatesEqual(mediaStateRef.current, nextState)) {
        mediaStateRef.current = nextState;
        setStateEntry({ entityId: currentEntityId, state: nextState });
      }
    };

    socket.on("media_state", handleMediaState);
    return () => {
      socket.off("media_state", handleMediaState);
    };
  }, [enabled, socket]);

  useEffect(() => {
    if (!enabled || !isConnected || !isAuthenticated || !socket || socket.connected === false || !normalizedEntityId) {
      syncedAudioSocketRef.current = null;
      return;
    }

    if (mediaState.audioEnabled && syncedAudioSocketRef.current !== socket) {
      pendingStartRef.current.audio = true;
      socket.emit("audio_control", { command: "start" });
      syncedAudioSocketRef.current = socket;
    }
  }, [enabled, isAuthenticated, isConnected, mediaState.audioEnabled, normalizedEntityId, socket]);

  const updateMediaState = useCallback(
    (updater: MediaStateUpdater): PersistedMediaState => {
      const prev = mediaStateRef.current;
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (next.streamEnabled && !prev.streamEnabled) {
        pendingStartRef.current.stream = true;
      } else if (!next.streamEnabled) {
        pendingStartRef.current.stream = false;
      }
      if (!next.audioEnabled) {
        pendingStartRef.current.audio = false;
      }
      mediaStateRef.current = next;
      writeMediaState(entityIdRef.current, next);
      setStateEntry({ entityId: entityIdRef.current, state: next });
      return next;
    },
    [],
  );

  const startAudio = useCallback((): boolean => {
    if (!isConnected || !isAuthenticated || !socket || socket.connected === false) {
      return false;
    }
    syncedAudioSocketRef.current = socket;
    pendingStartRef.current.audio = true;
    socket.emit("audio_control", { command: "start" });
    updateMediaState((prev) => ({ ...prev, audioEnabled: true }));
    return true;
  }, [isAuthenticated, isConnected, socket, updateMediaState]);

  const stopAudio = useCallback((): boolean => {
    if (!isConnected || !isAuthenticated || !socket || socket.connected === false) {
      return false;
    }
    syncedAudioSocketRef.current = null;
    pendingStartRef.current.audio = false;
    socket.emit("audio_control", { command: "stop" });
    updateMediaState((prev) => ({ ...prev, audioEnabled: false }));
    return true;
  }, [isAuthenticated, isConnected, socket, updateMediaState]);

  const toggleAudio = useCallback((): boolean => {
    return mediaStateRef.current.audioEnabled ? stopAudio() : startAudio();
  }, [startAudio, stopAudio]);

  return {
    mediaState,
    updateMediaState,
    startAudio,
    stopAudio,
    toggleAudio,
  };
}
