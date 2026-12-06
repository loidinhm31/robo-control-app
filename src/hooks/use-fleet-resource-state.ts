import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
  LIFECYCLE_PROTOCOL_VERSION,
  createRecordingRequestId,
  type ClientToServerEvents,
  type LifecycleCapability,
  type LifecycleCommandResult,
  type LifecycleDesiredState,
  type LifecycleStatus,
  type LifecycleTarget,
  type ResourceSnapshot,
  type ServerToClientEvents,
} from "../shared/types";
import {
  isValidSystemMetrics,
  systemMetricsToResourceSnapshot,
} from "../lib/performance-metrics-adapter";
import {
  isTerminalLifecycleState,
  lifecycleTargetKey,
  normalizeLifecycleCapabilities,
  resourceTargetKey,
  shouldReplaceLifecycleStatus,
  shouldReplaceSnapshot,
} from "../lib/fleet-resource-state";

type FleetSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface PendingLifecycleRequest {
  requestId: string;
  target: LifecycleTarget;
  desiredState: LifecycleDesiredState;
  managerEpoch: number;
  expectedRevision: number;
  expiresAtMs: number;
}

export interface FleetResourceState {
  snapshots: Map<string, ResourceSnapshot>;
  capabilities: Map<string, LifecycleCapability>;
  statuses: Map<string, LifecycleStatus>;
  pending: Map<string, PendingLifecycleRequest>;
  results: Map<string, LifecycleCommandResult>;
}

const emptyState = (): FleetResourceState => ({
  snapshots: new Map(), capabilities: new Map(), statuses: new Map(), pending: new Map(), results: new Map(),
});

export function useFleetResourceState(socket: FleetSocket | null) {
  const [state, setState] = useState<FleetResourceState>(emptyState);
  const authoritativeKeysRef = useRef<Set<string>>(new Set());
  const legacySeqRef = useRef(0);
  const reset = useCallback(() => {
    authoritativeKeysRef.current.clear();
    legacySeqRef.current = 0;
    setState(emptyState());
  }, []);

  useEffect(() => {
    if (!socket) return reset;
    const upsertSnapshot = (
      key: string,
      snapshot: ResourceSnapshot,
      forceReplace = false,
    ) => setState((current) => {
      if (!forceReplace && !shouldReplaceSnapshot(current.snapshots.get(key), snapshot)) return current;
      const snapshots = new Map(current.snapshots);
      snapshots.set(key, snapshot);
      return { ...current, snapshots };
    });
    const acceptSnapshot = (snapshot: ResourceSnapshot) => {
      const key = resourceTargetKey(snapshot);
      const wasAuthoritative = authoritativeKeysRef.current.has(key);
      authoritativeKeysRef.current.add(key);
      upsertSnapshot(key, snapshot, !wasAuthoritative);
    };
    const acceptLegacyMetrics = (payload: unknown) => {
      if (!isValidSystemMetrics(payload)) return;
      const snapshot = systemMetricsToResourceSnapshot(payload, ++legacySeqRef.current);
      const key = resourceTargetKey(snapshot);
      if (authoritativeKeysRef.current.has(key)) return;
      upsertSnapshot(key, snapshot);
    };
    const acceptCapabilities = (payload: unknown) => setState((current) => {
      const capabilities = normalizeLifecycleCapabilities(payload);
      const next = new Map(capabilities.map((capability) => [lifecycleTargetKey(capability.target), capability]));
      return { ...current, capabilities: next };
    });
    const acceptCapability = (capability: LifecycleCapability) => setState((current) => {
      const next = new Map(current.capabilities);
      next.set(lifecycleTargetKey(capability.target), capability);
      return { ...current, capabilities: next };
    });
    const acceptStatus = (status: LifecycleStatus) => setState((current) => {
      const key = lifecycleTargetKey(status.target);
      if (!shouldReplaceLifecycleStatus(current.statuses.get(key), status)) return current;
      const statuses = new Map(current.statuses);
      const pending = new Map(current.pending);
      const results = new Map(current.results);
      const request = pending.get(key);
      const isNewerTerminal = request && isTerminalLifecycleState(status.effective_state) &&
        (status.manager_epoch > request.managerEpoch ||
          (status.manager_epoch === request.managerEpoch && status.revision > request.expectedRevision));
      if (isNewerTerminal) {
        pending.delete(key);
        if (status.desired_state !== request.desiredState) {
          results.set(key, {
            protocol_version: LIFECYCLE_PROTOCOL_VERSION, request_id: request.requestId,
            accepted: false, manager_epoch: status.manager_epoch, revision: status.revision,
            reason_code: "conflict",
          });
        }
      }
      statuses.set(key, status);
      return { ...current, statuses, pending, results };
    });
    const acceptResult = (result: LifecycleCommandResult) => setState((current) => {
      const pendingEntry = [...current.pending.entries()].find(([, value]) => value.requestId === result.request_id);
      if (!pendingEntry) return current;
      const [key] = pendingEntry;
      const pending = new Map(current.pending);
      if (!result.accepted) pending.delete(key);
      const results = new Map(current.results);
      results.set(key, result);
      return { ...current, pending, results };
    });
    socket.on("resource_snapshot", acceptSnapshot);
    socket.on("performance_metrics", acceptLegacyMetrics);
    socket.on("lifecycle_capability", acceptCapability);
    socket.on("lifecycle_capabilities", acceptCapabilities);
    socket.on("lifecycle_status", acceptStatus);
    socket.on("node_lifecycle_command_result", acceptResult);
    socket.on("disconnect", reset);
    return () => {
      socket.off("resource_snapshot", acceptSnapshot);
      socket.off("performance_metrics", acceptLegacyMetrics);
      socket.off("lifecycle_capability", acceptCapability); socket.off("lifecycle_capabilities", acceptCapabilities);
      socket.off("lifecycle_status", acceptStatus); socket.off("node_lifecycle_command_result", acceptResult);
      socket.off("disconnect", reset);
    };
  }, [reset, socket]);

  useEffect(() => {
    const nextExpiry = Math.min(...Array.from(state.pending.values()).map((request) => request.expiresAtMs));
    if (!Number.isFinite(nextExpiry)) return;
    const timeout = setTimeout(() => setState((current) => {
      const now = Date.now();
      const pending = new Map(current.pending);
      const results = new Map(current.results);
      const expired = Array.from(pending.entries()).filter(([, request]) => request.expiresAtMs <= now);
      if (expired.length === 0) return current;
      expired.forEach(([key, request]) => {
        pending.delete(key);
        results.set(key, {
          protocol_version: LIFECYCLE_PROTOCOL_VERSION, request_id: request.requestId,
          accepted: false, manager_epoch: request.managerEpoch, revision: request.expectedRevision,
          reason_code: "timeout",
        });
      });
      return { ...current, pending, results };
    }), Math.max(0, nextExpiry - Date.now()) + 1);
    return () => clearTimeout(timeout);
  }, [state.pending]);

  const requestLifecycle = useCallback((target: LifecycleTarget, desiredState: LifecycleDesiredState): boolean => {
    if (!socket || !socket.connected) return false;
    const key = lifecycleTargetKey(target);
    const capability = state.capabilities.get(key);
    const status = state.statuses.get(key);
    if (!capability?.supported || capability.always_on || !status || state.pending.has(key)) return false;
    const issuedAt = Date.now();
    const requestId = createRecordingRequestId();
    const expiresAtMs = issuedAt + 15_000;
    socket.emit("node_lifecycle_command", {
      protocol_version: LIFECYCLE_PROTOCOL_VERSION, request_id: requestId,
      manager_epoch: status.manager_epoch, target, desired_state: desiredState,
      expected_revision: status.revision, issued_at_ms: issuedAt, expires_at_ms: expiresAtMs,
    });
    setState((current) => {
      const pending = new Map(current.pending);
      const results = new Map(current.results);
      results.delete(key);
      pending.set(key, { requestId, target, desiredState, managerEpoch: status.manager_epoch, expectedRevision: status.revision, expiresAtMs });
      return { ...current, pending, results };
    });
    return true;
  }, [socket, state.capabilities, state.pending, state.statuses]);

  return { state, reset, requestLifecycle };
}
