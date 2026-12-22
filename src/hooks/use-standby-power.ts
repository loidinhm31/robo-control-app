import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
  POWER_PROTOCOL_VERSION,
  type BrowserPowerAction,
  type ClientToServerEvents,
  type CommandRejectedPayload,
  type PowerCommandReply,
  type PowerCommandRequest,
  type PowerMode,
  type PowerStateSnapshot,
  type ServerToClientEvents,
} from "../shared/types";
import {
  isRoverInteractive,
  shouldReplacePowerSnapshot,
  validateCycleIntervalSeconds,
} from "../lib/power-state";

export type StandbyPowerSocket = Socket<
  ServerToClientEvents,
  ClientToServerEvents
>;

export const POWER_COMMAND_TIMEOUT_MS = 190_000;

export interface UseStandbyPowerResult {
  snapshotsByEntity: ReadonlyMap<string, PowerStateSnapshot>;
  snapshot: PowerStateSnapshot | null;
  mode: PowerMode | null;
  isInteractive: boolean;
  pendingRequestIds: ReadonlySet<string>;
  isPending: boolean;
  lastError: string | null;
  lastRejectedCommand: CommandRejectedPayload | null;
  setLightSleep: () => boolean;
  setStandby: (cycleIntervalSeconds?: number) => boolean;
  wake: () => boolean;
  setCycleInterval: (seconds: number, targetEntityId?: string) => boolean;
  getState: (targetEntityId?: string) => boolean;
  clearError: () => void;
}

const createRequestId = (): string => globalThis.crypto.randomUUID();

export function useStandbyPower(
  socket: StandbyPowerSocket | null,
  authenticated: boolean,
  entityId: string | null,
  selectedEntityId: string | null,
): UseStandbyPowerResult {
  const [snapshotsByEntity, setSnapshotsByEntity] = useState<
    Map<string, PowerStateSnapshot>
  >(() => new Map());
  const [pendingRequestIds, setPendingRequestIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastRejectedCommand, setLastRejectedCommand] =
    useState<CommandRejectedPayload | null>(null);

  const pendingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const entityIdRef = useRef<string | null>(entityId);
  entityIdRef.current = entityId;
  const lastRejectedCommandRef = useRef<CommandRejectedPayload | null>(
    lastRejectedCommand,
  );
  lastRejectedCommandRef.current = lastRejectedCommand;

  const clearPendingTimers = useCallback(() => {
    pendingTimersRef.current.forEach((timer) => clearTimeout(timer));
    pendingTimersRef.current.clear();
  }, []);

  const resetAll = useCallback(() => {
    clearPendingTimers();
    setSnapshotsByEntity(new Map());
    setPendingRequestIds(new Set());
    setLastError(null);
    lastRejectedCommandRef.current = null;
    setLastRejectedCommand(null);
  }, [clearPendingTimers]);

  const trackPending = useCallback((id: string) => {
    const timer = setTimeout(() => {
      pendingTimersRef.current.delete(id);
      setPendingRequestIds((current) => {
        if (!current.has(id)) return current;
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      setLastError(
        "Power command timed out; wait for a fresh authoritative power state.",
      );
    }, POWER_COMMAND_TIMEOUT_MS);
    pendingTimersRef.current.set(id, timer);
  }, []);

  useEffect(() => {
    if (!authenticated || !socket) {
      resetAll();
    }
  }, [authenticated, resetAll, socket]);

  useEffect(() => {
    if (!socket) return;

    const handlePowerState = (incoming: PowerStateSnapshot) => {
      setSnapshotsByEntity((current) => {
        const existing = current.get(incoming.entity_id) ?? null;
        if (!shouldReplacePowerSnapshot(existing, incoming)) return current;
        const next = new Map(current);
        next.set(incoming.entity_id, incoming);
        return next;
      });
      const currentRejected = lastRejectedCommandRef.current;
      if (
        currentRejected &&
        currentRejected.entity_id === incoming.entity_id &&
        isRoverInteractive(incoming.mode)
      ) {
        lastRejectedCommandRef.current = null;
        setLastRejectedCommand(null);
        setLastError((err) => (err === currentRejected.detail ? null : err));
      }
    };

    const handlePowerCommandResult = (reply: PowerCommandReply) => {
      const timer = pendingTimersRef.current.get(reply.request_id);
      if (timer) {
        clearTimeout(timer);
        pendingTimersRef.current.delete(reply.request_id);
      }

      setPendingRequestIds((current) => {
        if (!current.has(reply.request_id)) return current;
        const next = new Set(current);
        next.delete(reply.request_id);
        return next;
      });

      const snapshotReply = reply.snapshot;
      if (snapshotReply !== null) {
        setSnapshotsByEntity((current) => {
          const existing = current.get(snapshotReply.entity_id) ?? null;
          if (!shouldReplacePowerSnapshot(existing, snapshotReply)) {
            return current;
          }
          const next = new Map(current);
          next.set(snapshotReply.entity_id, snapshotReply);
          return next;
        });
      }

      if (!reply.accepted) {
        setLastError(
          reply.detail ?? reply.reason_code ?? "Power command rejected",
        );
      } else {
        setLastError(null);
        lastRejectedCommandRef.current = null;
        setLastRejectedCommand(null);
      }
    };

    const handleCommandRejected = (payload: CommandRejectedPayload) => {
      if (payload.entity_id !== entityIdRef.current) return;
      lastRejectedCommandRef.current = payload;
      setLastRejectedCommand(payload);
      setLastError(payload.detail);
    };

    const handleDisconnect = () => {
      resetAll();
    };

    const handleConnect = () => {
      resetAll();
    };

    socket.on("power_state", handlePowerState);
    socket.on("power_command_result", handlePowerCommandResult);
    socket.on("command_rejected", handleCommandRejected);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect", handleConnect);

    return () => {
      socket.off("power_state", handlePowerState);
      socket.off("power_command_result", handlePowerCommandResult);
      socket.off("command_rejected", handleCommandRejected);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect", handleConnect);
    };
  }, [resetAll, socket]);

  useEffect(() => () => clearPendingTimers(), [clearPendingTimers]);

  const emitCommand = useCallback(
    (
      targetEntityId: string | null,
      action: BrowserPowerAction,
      requireSelectedRover: boolean,
    ): boolean => {
      if (!socket?.connected || !authenticated) {
        setLastError(
          "Power controls require an authenticated live connection.",
        );
        return false;
      }
      if (!targetEntityId) {
        setLastError("Select a rover before sending power commands.");
        return false;
      }
      if (requireSelectedRover && targetEntityId !== selectedEntityId) {
        setLastError("Only the currently selected rover is supported");
        return false;
      }

      const id = createRequestId();
      const request: PowerCommandRequest = {
        protocol_version: POWER_PROTOCOL_VERSION,
        request_id: id,
        entity_id: targetEntityId,
        ...action,
      };
      socket.emit("power_command", request);
      trackPending(id);
      setPendingRequestIds((current) => new Set(current).add(id));
      setLastError(null);
      lastRejectedCommandRef.current = null;
      setLastRejectedCommand(null);
      return true;
    },
    [authenticated, selectedEntityId, socket, trackPending],
  );

  const setLightSleep = useCallback(
    (): boolean => emitCommand(entityId, { action: "set_light_sleep" }, true),
    [emitCommand, entityId],
  );

  const setStandby = useCallback(
    (cycleIntervalSeconds?: number): boolean => {
      if (cycleIntervalSeconds !== undefined) {
        const validationError = validateCycleIntervalSeconds(
          cycleIntervalSeconds,
        );
        if (validationError) {
          setLastError(validationError);
          return false;
        }
        return emitCommand(
          entityId,
          { action: "set_standby", cycle_interval_s: cycleIntervalSeconds },
          true,
        );
      }
      return emitCommand(entityId, { action: "set_standby" }, true);
    },
    [emitCommand, entityId],
  );

  const wake = useCallback(
    (): boolean => emitCommand(entityId, { action: "wake" }, true),
    [emitCommand, entityId],
  );

  const setCycleInterval = useCallback(
    (seconds: number, targetEntityId?: string): boolean => {
      const validationError = validateCycleIntervalSeconds(seconds);
      if (validationError) {
        setLastError(validationError);
        return false;
      }
      return emitCommand(
        targetEntityId ?? entityId,
        { action: "set_cycle_interval", cycle_interval_s: seconds },
        false,
      );
    },
    [emitCommand, entityId],
  );

  const getState = useCallback(
    (targetEntityId?: string): boolean =>
      emitCommand(targetEntityId ?? entityId, { action: "get_state" }, false),
    [emitCommand, entityId],
  );

  const clearError = useCallback(() => {
    setLastError(null);
    lastRejectedCommandRef.current = null;
    setLastRejectedCommand(null);
  }, []);

  const snapshot = entityId ? (snapshotsByEntity.get(entityId) ?? null) : null;
  const mode = snapshot?.mode ?? null;

  return {
    snapshotsByEntity,
    snapshot,
    mode,
    isInteractive: isRoverInteractive(mode),
    pendingRequestIds,
    isPending: pendingRequestIds.size > 0,
    lastError,
    lastRejectedCommand:
      lastRejectedCommand && lastRejectedCommand.entity_id === entityId
        ? lastRejectedCommand
        : null,
    setLightSleep,
    setStandby,
    wake,
    setCycleInterval,
    getState,
    clearError,
  };
}
