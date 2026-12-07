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
  entityId,
  enabled = true,
}: UseMediaStateOptions): UseMediaStateReturn {
  const normalizedEntityId = normalizeEntityId(entityId);
  const [mediaState, setMediaState] = useState<PersistedMediaState>(() =>
    readMediaState(normalizedEntityId),
  );
  const mediaStateRef = useRef<PersistedMediaState>(mediaState);
  const entityIdRef = useRef<string | null>(normalizedEntityId);
  const syncedAudioSocketRef = useRef<RoboFleetSocket | null>(null);
  const lastAppliedUpdatedAtMsRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    entityIdRef.current = normalizedEntityId;
    if (!enabled) return;

    syncedAudioSocketRef.current = null;
    const nextState = readMediaState(normalizedEntityId);

    if (!areMediaStatesEqual(mediaStateRef.current, nextState)) {
      mediaStateRef.current = nextState;
      setMediaState(nextState);
    }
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
      if (!targetEntityId) {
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

      // Per-entity localStorage preference is the sole source of truth for enabling media;
      // server media_state may turn active flags off, but must never override a local OFF preference.
      const localPref =
        targetEntityId === currentEntityId
          ? mediaStateRef.current
          : readMediaState(targetEntityId);
      const nextState: PersistedMediaState = {
        cameraEnabled: localPref.cameraEnabled && Boolean(data.camera_enabled),
        streamEnabled: localPref.streamEnabled && Boolean(data.stream_enabled),
        audioEnabled: localPref.audioEnabled && Boolean(data.audio_enabled),
      };

      if (!areMediaStatesEqual(localPref, nextState)) {
        writeMediaState(targetEntityId, nextState);
      }

      // Wait until a real selectedEntity is known before updating hook state.
      if (!currentEntityId) {
        return;
      }

      if (!nextState.audioEnabled) {
        syncedAudioSocketRef.current = null;
      }

      if (!areMediaStatesEqual(mediaStateRef.current, nextState)) {
        mediaStateRef.current = nextState;
        setMediaState(nextState);
      }
    };

    socket.on("media_state", handleMediaState);
    return () => {
      socket.off("media_state", handleMediaState);
    };
  }, [enabled, socket]);

  useEffect(() => {
    if (!enabled || !isConnected || !socket || !normalizedEntityId) {
      syncedAudioSocketRef.current = null;
      return;
    }

    if (mediaState.audioEnabled && syncedAudioSocketRef.current !== socket) {
      socket.emit("audio_control", { command: "start" });
      syncedAudioSocketRef.current = socket;
    }
  }, [enabled, isConnected, mediaState.audioEnabled, normalizedEntityId, socket]);

  const updateMediaState = useCallback(
    (updater: MediaStateUpdater): PersistedMediaState => {
      const prev = mediaStateRef.current;
      const next = typeof updater === "function" ? updater(prev) : updater;
      mediaStateRef.current = next;
      writeMediaState(entityIdRef.current, next);
      setMediaState(next);
      return next;
    },
    [],
  );

  const startAudio = useCallback((): boolean => {
    if (!isConnected || !socket) {
      return false;
    }
    syncedAudioSocketRef.current = socket;
    socket.emit("audio_control", { command: "start" });
    updateMediaState((prev) => ({ ...prev, audioEnabled: true }));
    return true;
  }, [isConnected, socket, updateMediaState]);

  const stopAudio = useCallback((): boolean => {
    if (!isConnected || !socket) {
      return false;
    }
    syncedAudioSocketRef.current = null;
    socket.emit("audio_control", { command: "stop" });
    updateMediaState((prev) => ({ ...prev, audioEnabled: false }));
    return true;
  }, [isConnected, socket, updateMediaState]);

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
