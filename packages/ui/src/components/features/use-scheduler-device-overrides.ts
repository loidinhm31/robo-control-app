import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  RecordingCommandAck,
  RecordingCommandRejection,
  RecordingStatusSnapshot,
  ServerToClientEvents,
} from "@robo-fleet/shared/types";
import {
  buildAudioOverrideCommand,
  buildCameraOverrideCommand,
} from "../../lib";

type OverrideKind = "camera" | "audio";

interface OverrideState {
  desired: boolean;
  actual: boolean | null;
  pending: boolean;
  error: string | null;
}

interface UseSchedulerDeviceOverridesOptions {
  socket: Socket<ServerToClientEvents, ClientToServerEvents> | null;
  selectedEntityId: string | null;
  isAuthenticated: boolean;
}

const INITIAL_STATE: OverrideState = {
  desired: false,
  actual: null,
  pending: false,
  error: null,
};

function actualForKind(
  status: RecordingStatusSnapshot,
  kind: OverrideKind,
) {
  if (kind === "camera") {
    return status.camera_actual ?? status.actual ?? null;
  }
  return status.audio_actual ?? status.actual ?? null;
}

function actualConfirmsOverride(
  status: RecordingStatusSnapshot,
  kind: OverrideKind,
  target: boolean,
): boolean {
  const actual = actualForKind(status, kind);
  if (
    !actual ||
    actual.entity_id !== status.entity_id ||
    actual.authority_epoch !== status.desired_epoch ||
    actual.applied_revision < status.desired_revision ||
    actual.lease_status !== "applied" ||
    actual.fault
  ) {
    return false;
  }

  return kind === "camera"
    ? actual.resources.camera === target
    : actual.resources.microphone === target;
}

export function useSchedulerDeviceOverrides({
  socket,
  selectedEntityId,
  isAuthenticated,
}: UseSchedulerDeviceOverridesOptions) {
  const [camera, setCamera] = useState<OverrideState>(INITIAL_STATE);
  const [audio, setAudio] = useState<OverrideState>(INITIAL_STATE);
  const pendingKindRef = useRef<OverrideKind | null>(null);
  const pendingTargetRef = useRef<boolean | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusVersionRef = useRef<{ epoch: number; revision: number } | null>(null);

  const clearPending = useCallback((kind: OverrideKind, error: string | null) => {
    pendingKindRef.current = null;
    pendingTargetRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const update = (current: OverrideState): OverrideState => ({
      ...current,
      pending: false,
      error,
    });
    if (kind === "camera") setCamera(update);
    else setAudio(update);
  }, []);

  const applyStatus = useCallback((status: RecordingStatusSnapshot) => {
    if (!selectedEntityId || status.entity_id !== selectedEntityId) return;
    const current = statusVersionRef.current;
    if (
      current &&
      (status.desired_epoch < current.epoch ||
        (status.desired_epoch === current.epoch &&
          status.desired_revision < current.revision))
    ) return;

    statusVersionRef.current = {
      epoch: status.desired_epoch,
      revision: status.desired_revision,
    };
    const cameraDesired = status.desired.resources.camera;
    const audioDesired = status.desired.resources.microphone;
    const cameraActual = actualForKind(status, "camera");
    const audioActual = actualForKind(status, "audio");
    setCamera((state) => ({
      ...state,
      desired: cameraDesired,
      actual: cameraActual?.resources.camera ?? null,
    }));
    setAudio((state) => ({
      ...state,
      desired: audioDesired,
      actual: audioActual?.resources.microphone ?? null,
    }));

    const kind = pendingKindRef.current;
    const target = pendingTargetRef.current;
    if (kind && target !== null) {
      const desiredMatches = kind === "camera"
        ? target === cameraDesired
        : target === audioDesired;
      if (desiredMatches && actualConfirmsOverride(status, kind, target)) {
        clearPending(kind, null);
      }
    }
  }, [clearPending, selectedEntityId]);

  useEffect(() => {
    if (!socket) return;
    const handleCommandStatus = (
      ack: RecordingCommandAck | RecordingCommandRejection,
    ) => {
      if (ack.entity_id && ack.entity_id !== selectedEntityId) return;
      const kind = pendingKindRef.current;
      if ((ack.result === "rejected" || ack.result === "conflict") && kind) {
        clearPending(kind, ack.reason ?? `${kind} override ${ack.result}`);
        return;
      }
      if ("status" in ack && ack.status) applyStatus(ack.status);
    };
    socket.on("recording_status", applyStatus);
    socket.on("recording_command_status", handleCommandStatus);
    return () => {
      socket.off("recording_status", applyStatus);
      socket.off("recording_command_status", handleCommandStatus);
    };
  }, [applyStatus, clearPending, selectedEntityId, socket]);

  useEffect(() => {
    pendingKindRef.current = null;
    pendingTargetRef.current = null;
    statusVersionRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setCamera(INITIAL_STATE);
    setAudio(INITIAL_STATE);
  }, [selectedEntityId]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const requestOverride = useCallback((kind: OverrideKind, enabled: boolean): boolean => {
    if (!isAuthenticated || !socket || !selectedEntityId || pendingKindRef.current) return false;
    pendingKindRef.current = kind;
    pendingTargetRef.current = enabled;
    const update = (current: OverrideState): OverrideState => ({
      ...current,
      pending: true,
      error: null,
    });
    if (kind === "camera") setCamera(update);
    else setAudio(update);
    timerRef.current = setTimeout(() => {
      clearPending(kind, `rover did not confirm the ${kind} override`);
    }, 15_000);
    const command = kind === "camera"
      ? buildCameraOverrideCommand(selectedEntityId, enabled)
      : buildAudioOverrideCommand(selectedEntityId, enabled);
    socket.emit("recording_command", { command });
    return true;
  }, [clearPending, isAuthenticated, selectedEntityId, socket]);

  return {
    camera,
    audio,
    anyPending: camera.pending || audio.pending,
    requestCameraOverride: (enabled: boolean) => requestOverride("camera", enabled),
    requestAudioOverride: (enabled: boolean) => requestOverride("audio", enabled),
  };
}
