// @vitest-environment happy-dom

import { act, cleanup, renderHook } from "@testing-library/react";
import type { PowerStatus } from "../shared/types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePowerState } from "./use-power-state";

type Handler = (payload: never) => void;
class FakeSocket {
  connected = true;
  emit = vi.fn();
  private handlers = new Map<string, Handler[]>();
  on(event: string, handler: Handler): void { this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]); }
  off(event: string, handler: Handler): void { this.handlers.set(event, (this.handlers.get(event) ?? []).filter((item) => item !== handler)); }
  dispatch(event: string, payload: unknown): void { this.handlers.get(event)?.forEach((handler) => handler(payload as never)); }
}
const status = (sequence: number): PowerStatus => ({ protocol_version: 1, role: "rover", entity_id: "rover-a", authority: { epoch: 2, sequence }, policy: "auto", requested_profile: "normal_rover", effective_profile: "normal_rover", state: "active", updated_at_ms: sequence });

describe("usePowerState", () => {
  afterEach(cleanup);

  it("does not regress live status and clears selected state on disconnect", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => usePowerState(socket as never, true, "rover-a"));
    act(() => { socket.dispatch("power_status", status(2)); socket.dispatch("power_status", status(1)); });
    expect(result.current.state.live?.authority.sequence).toBe(2);
    act(() => socket.dispatch("disconnect", undefined));
    expect(result.current.state.live).toBeNull();
    expect(result.current.state.entityId).toBe("rover-a");
  });

  it("rejects stale transitions and refreshes history after reconnect", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => usePowerState(socket as never, true, "rover-a"));
    const initialHistoryRequests = socket.emit.mock.calls.filter(([event]) => event === "power_history").length;
    act(() => {
      socket.dispatch("power_status", status(2));
      socket.dispatch("power_transition", { protocol_version: 1, transition_id: "stale", role: "rover", entity_id: "rover-a", authority: { epoch: 2, sequence: 1 }, requested_profile: "normal_rover", effective_profile: "idle_listening", state: "waking", issued_at_ms: 1, deadline_at_ms: 2 });
    });
    expect(result.current.state.transition).toBeNull();
    act(() => socket.dispatch("connect", undefined));
    expect(result.current.state.live).toBeNull();
    expect(socket.emit.mock.calls.filter(([event]) => event === "power_history")).toHaveLength(initialHistoryRequests + 1);
  });

  it("keeps the newest transition while awaiting the next status", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => usePowerState(socket as never, true, "rover-a"));
    act(() => {
      socket.dispatch("power_transition", { protocol_version: 1, transition_id: "new", role: "rover", entity_id: "rover-a", authority: { epoch: 2, sequence: 3 }, requested_profile: "normal_rover", effective_profile: "idle_listening", state: "waking", issued_at_ms: 1, deadline_at_ms: 2 });
      socket.dispatch("power_transition", { protocol_version: 1, transition_id: "old", role: "rover", entity_id: "rover-a", authority: { epoch: 2, sequence: 2 }, requested_profile: "normal_rover", effective_profile: "idle_listening", state: "waking", issued_at_ms: 1, deadline_at_ms: 2 });
    });
    expect(result.current.state.transition?.transition_id).toBe("new");
  });

  it("uses the browser request correlation to clear a policy request", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => usePowerState(socket as never, true, "rover-a"));
    act(() => { socket.dispatch("power_status", status(2)); expect(result.current.setPolicy("sleep")).toBe(true); });
    const request = socket.emit.mock.calls.find(([event]) => event === "power_policy")?.[1] as { request_id: string };
    act(() => socket.dispatch("power_command_result", { protocol_version: 1, command_id: "server-command", request_id: request.request_id, accepted: true, authority: { epoch: 3, sequence: 1 } }));
    expect(result.current.state.pendingRequestIds.size).toBe(0);
    expect(result.current.state.wakeDemandExpiresAt).toBeNull();
  });

  it("tracks a wake lease only after the wake result and retains live transition context", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => usePowerState(socket as never, true, "rover-a"));
    act(() => { socket.dispatch("power_status", status(2)); expect(result.current.wake()).toBe(true); });
    const request = socket.emit.mock.calls.find(([event]) => event === "power_wake")?.[1] as { request_id: string };
    act(() => socket.dispatch("power_transition", { protocol_version: 1, transition_id: "transition-a", role: "rover", entity_id: "rover-a", authority: { epoch: 3, sequence: 1 }, requested_profile: "normal_rover", effective_profile: "idle_listening", state: "waking", issued_at_ms: 1, deadline_at_ms: 2 }));
    expect(result.current.state.transition?.transition_id).toBe("transition-a");
    act(() => socket.dispatch("power_wake_result", { protocol_version: 1, request_id: request.request_id, accepted: true }));
    expect(result.current.state.wakeDemandExpiresAt).not.toBeNull();
  });
});
