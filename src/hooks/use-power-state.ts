import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientToServerEvents, PowerHistoryResult, PowerPolicy, PowerStatus, PowerTransition, ServerToClientEvents } from "../shared/types";
import type { Socket } from "socket.io-client";
import { acceptPowerEvents, comparePowerAuthority, EMPTY_POWER_STATE, type PowerStateSnapshot, shouldReplacePowerStatus, shouldReplacePowerTransition } from "../lib/power-state";

type PowerSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
const requestId = (): string => crypto.randomUUID();
const POWER_REQUEST_TIMEOUT_MS = 30_000;

export interface UsePowerStateResult {
  state: PowerStateSnapshot;
  setPolicy: (policy: PowerPolicy) => boolean;
  wake: () => boolean;
  loadMore: () => boolean;
}

export function usePowerState(socket: PowerSocket | null, authenticated: boolean, entityId: string | null): UsePowerStateResult {
  const [state, setState] = useState<PowerStateSnapshot>(EMPTY_POWER_STATE);
  const historyRequest = useRef<string | null>(null);
  const pendingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const clearPendingTimers = useCallback(() => { pendingTimers.current.forEach((timer) => clearTimeout(timer)); pendingTimers.current.clear(); }, []);
  const reset = useCallback(() => { historyRequest.current = null; clearPendingTimers(); setState({ ...EMPTY_POWER_STATE, entityId, events: new Map(), pendingRequestIds: new Set() }); }, [clearPendingTimers, entityId]);
  const trackPending = useCallback((id: string) => {
    pendingTimers.current.set(id, setTimeout(() => {
      pendingTimers.current.delete(id);
      setState((current) => {
        if (!current.pendingRequestIds.has(id)) return current;
        const pendingRequestIds = new Set(current.pendingRequestIds); pendingRequestIds.delete(id);
        return { ...current, pendingRequestIds, error: "Power request timed out; wait for a fresh authority status." };
      });
    }, POWER_REQUEST_TIMEOUT_MS));
  }, []);
  const load = useCallback((cursor?: string | null): boolean => {
    if (!socket?.connected || !authenticated || !entityId) return false;
    const id = requestId(); historyRequest.current = id;
    socket.emit("power_history", { protocol_version: 1, request_id: id, ...(cursor ? { cursor } : {}) });
    return true;
  }, [authenticated, entityId, socket]);

  useEffect(() => { reset(); if (authenticated) load(); }, [authenticated, load, reset]);
  useEffect(() => {
    if (!socket) return;
    const status = (incoming: PowerStatus) => setState((current) => {
      if (incoming.entity_id !== entityId || !shouldReplacePowerStatus(current.live, incoming)) return current;
      return {
        ...current,
        live: incoming,
        transition: current.transition
          && comparePowerAuthority(incoming.authority, current.transition.authority) >= 0
          ? null
          : current.transition,
        error: null,
      };
    });
    const history = (result: PowerHistoryResult) => {
      if (result.request_id !== historyRequest.current) return;
      setState((current) => result.accepted
        ? { ...current, historical: result.historical_status?.entity_id === entityId ? result.historical_status : current.historical, events: acceptPowerEvents(current.events, result.events.filter((event) => event.entity_id === entityId)), historyCursor: result.next_cursor ?? null, error: null }
        : { ...current, error: result.detail ?? result.reason_code ?? "Power history unavailable" });
    };
    const transition = (incoming: PowerTransition) => setState((current) => {
      if (incoming.entity_id !== entityId
        || (current.live && comparePowerAuthority(incoming.authority, current.live.authority) < 0)
        || !shouldReplacePowerTransition(current.transition, incoming)) return current;
      return { ...current, transition: incoming };
    });
    const settle = (incoming: { command_id?: string; request_id?: string; accepted: boolean; detail?: string; reason_code?: string }, wake: boolean) => setState((current) => {
      const id = incoming.request_id ?? incoming.command_id;
      if (!id || !current.pendingRequestIds.has(id)) return current;
      const timer = pendingTimers.current.get(id); if (timer) clearTimeout(timer); pendingTimers.current.delete(id);
      const pendingRequestIds = new Set(current.pendingRequestIds); pendingRequestIds.delete(id);
      return { ...current, pendingRequestIds, wakeDemandExpiresAt: wake && incoming.accepted ? Date.now() + 120_000 : current.wakeDemandExpiresAt, error: incoming.accepted ? null : incoming.detail ?? incoming.reason_code ?? "Power request rejected" };
    });
    const commandResult = (incoming: { command_id?: string; request_id?: string; accepted: boolean; detail?: string; reason_code?: string }) => settle(incoming, false);
    const wakeResult = (incoming: { command_id?: string; request_id?: string; accepted: boolean; detail?: string; reason_code?: string }) => settle(incoming, true);
    const disconnect = () => reset();
    const connect = () => { reset(); if (authenticated) load(); };
    socket.on("power_status", status); socket.on("power_transition", transition); socket.on("power_history_result", history); socket.on("power_command_result", commandResult); socket.on("power_wake_result", wakeResult); socket.on("disconnect", disconnect); socket.on("connect", connect);
    return () => { socket.off("power_status", status); socket.off("power_transition", transition); socket.off("power_history_result", history); socket.off("power_command_result", commandResult); socket.off("power_wake_result", wakeResult); socket.off("disconnect", disconnect); socket.off("connect", connect); };
  }, [authenticated, entityId, load, reset, socket]);
  useEffect(() => () => clearPendingTimers(), [clearPendingTimers]);
  const setPolicy = useCallback((policy: PowerPolicy): boolean => {
    if (!socket?.connected || !authenticated || !entityId) {
      setState((current) => ({ ...current, error: "Power controls require an authenticated live connection." }));
      return false;
    }
    const id = requestId(); socket.emit("power_policy", { protocol_version: 1, request_id: id, policy });
    trackPending(id); setState((current) => ({ ...current, pendingRequestIds: new Set(current.pendingRequestIds).add(id), error: null })); return true;
  }, [authenticated, entityId, socket, trackPending]);
  const wake = useCallback((): boolean => {
    if (!socket?.connected || !authenticated || !entityId) {
      setState((current) => ({ ...current, error: "Power controls require an authenticated live connection." }));
      return false;
    }
    const id = requestId(); socket.emit("power_wake", { protocol_version: 1, request_id: id });
    trackPending(id); setState((current) => ({ ...current, pendingRequestIds: new Set(current.pendingRequestIds).add(id), error: null })); return true;
  }, [authenticated, entityId, socket, trackPending]);
  return { state, setPolicy, wake, loadMore: () => load(state.historyCursor) };
}
