// @vitest-environment happy-dom

import { act, cleanup, renderHook } from "@testing-library/react";
import type {
  LifecycleCapability,
  LifecycleCommandResult,
  LifecycleStatus,
  ResourceSnapshot,
  SystemMetrics,
} from "../shared/types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFleetResourceState } from "./use-fleet-resource-state";

type Handler = (payload: unknown) => void;

class FakeSocket {
  connected = true;
  readonly emit = vi.fn();
  private readonly handlers = new Map<string, Handler[]>();

  on(event: string, handler: Handler): void { this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]); }
  off(event: string, handler: Handler): void { this.handlers.set(event, (this.handlers.get(event) ?? []).filter((value) => value !== handler)); }
  listenerCount(event: string): number { return this.handlers.get(event)?.length ?? 0; }
  dispatch(event: string, payload: unknown = undefined): void { this.handlers.get(event)?.forEach((handler) => handler(payload)); }
}

const target = { role: "rover" as const, entity_id: "rover-a", node_id: "audio-capture" };
const capability: LifecycleCapability = { target, supported: true, always_on: false };
const running: LifecycleStatus = {
  protocol_version: 1, manager_epoch: 2, target, revision: 4, desired_state: "running",
  effective_state: "running", components: [], updated_at_ms: 10_000,
};

const legacyMetrics = (overrides: Partial<SystemMetrics> = {}): SystemMetrics => ({
  entity_id: "rover-a",
  total_cpu_percent: 31.5,
  total_memory_mb: 256,
  available_memory_mb: 768,
  total_system_memory_mb: 1024,
  dataflow_fps: 30,
  end_to_end_latency_ms: 10,
  node_metrics: {},
  timestamp: 20_000,
  ...overrides,
});

const authoritativeSnapshot = (overrides: Partial<ResourceSnapshot> = {}): ResourceSnapshot => ({
  schema_version: 1,
  entity_id: "rover-a",
  role: "rover",
  scope: "container",
  source: "cgroup_v2",
  sequence: 10,
  sampled_at_ms: 30_000,
  sample_interval_ms: 1000,
  cpu_usage_percent: 12.5,
  memory_used_bytes: 128 * 1024 * 1024,
  memory_available_bytes: 896 * 1024 * 1024,
  memory_limit_bytes: 1024 * 1024 * 1024,
  nodes: {},
  ...overrides,
});

describe("useFleetResourceState", () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("keeps pending lifecycle work until a newer terminal authoritative status and resets on disconnect", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => useFleetResourceState(socket as never));
    act(() => { socket.dispatch("lifecycle_capability", capability); socket.dispatch("lifecycle_status", running); });

    let requested = false;
    act(() => { requested = result.current.requestLifecycle(target, "quiesced"); });
    expect(requested).toBe(true);
    const request = socket.emit.mock.calls[0]?.[1] as { request_id: string };
    const accepted: LifecycleCommandResult = { protocol_version: 1, request_id: request.request_id, accepted: true, manager_epoch: 2, revision: 5, reason_code: null };
    act(() => socket.dispatch("node_lifecycle_command_result", accepted));
    expect(result.current.state.pending.size).toBe(1);

    act(() => socket.dispatch("lifecycle_status", { ...running, revision: 5, desired_state: "quiesced", effective_state: "quiesced" }));
    expect(result.current.state.pending.size).toBe(0);
    act(() => socket.dispatch("disconnect"));
    expect(result.current.state.statuses.size).toBe(0);
  });

  it("replaces capability snapshots and turns a conflicting terminal update into a visible result", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => useFleetResourceState(socket as never));
    act(() => { socket.dispatch("lifecycle_capabilities", [capability]); socket.dispatch("lifecycle_status", running); });
    let requested = false;
    act(() => { requested = result.current.requestLifecycle(target, "quiesced"); });
    expect(requested).toBe(true);

    act(() => socket.dispatch("lifecycle_capabilities", []));
    expect(result.current.state.capabilities.size).toBe(0);
    act(() => socket.dispatch("lifecycle_status", { ...running, revision: 5 }));
    expect(result.current.state.pending.size).toBe(0);
    expect(result.current.state.results.get("rover:rover-a:audio-capture")?.reason_code).toBe("conflict");
  });

  it("accepts the object envelope used by older lifecycle bridges", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => useFleetResourceState(socket as never));

    act(() => socket.dispatch("lifecycle_capabilities", { capabilities: [capability] }));

    expect(result.current.state.capabilities.get("rover:rover-a:audio-capture")).toEqual(capability);
  });

  it("supersedes a pending request after a manager epoch rollover resets revisions", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => useFleetResourceState(socket as never));
    act(() => { socket.dispatch("lifecycle_capability", capability); socket.dispatch("lifecycle_status", running); });
    let requested = false;
    act(() => { requested = result.current.requestLifecycle(target, "quiesced"); });
    expect(requested).toBe(true);

    act(() => socket.dispatch("lifecycle_status", { ...running, manager_epoch: 3, revision: 0 }));
    expect(result.current.state.pending.size).toBe(0);
    expect(result.current.state.results.get("rover:rover-a:audio-capture")?.reason_code).toBe("conflict");
  });

  it("expires pending lifecycle work when no authoritative terminal result arrives", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-22T00:00:00.000Z"));
    const socket = new FakeSocket();
    const { result } = renderHook(() => useFleetResourceState(socket as never));
    act(() => { socket.dispatch("lifecycle_capability", capability); socket.dispatch("lifecycle_status", running); });
    let requested = false;
    act(() => { requested = result.current.requestLifecycle(target, "quiesced"); });
    expect(requested).toBe(true);
    expect(result.current.state.pending.size).toBe(1);

    act(() => vi.advanceTimersByTime(15_001));
    expect(result.current.state.pending.size).toBe(0);
    expect(result.current.state.results.get("rover:rover-a:audio-capture")?.reason_code).toBe("timeout");
  });

  it("adapts valid performance_metrics into snapshots and falls back to default entity_id", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => useFleetResourceState(socket as never));

    act(() => socket.dispatch("performance_metrics", { invalid: true }));
    expect(result.current.state.snapshots.size).toBe(0);

    act(() => socket.dispatch("performance_metrics", legacyMetrics()));
    expect(result.current.state.snapshots.get("rover:rover-a")).toMatchObject({
      entity_id: "rover-a",
      role: "rover",
      source: "procfs",
      sequence: 1,
      cpu_usage_percent: 31.5,
      memory_used_bytes: 256 * 1024 * 1024,
    });

    act(() => socket.dispatch("performance_metrics", legacyMetrics({ entity_id: undefined })));
    expect(result.current.state.snapshots.get("rover:default")).toMatchObject({
      entity_id: "default",
      sequence: 2,
    });
  });

  it("prefers authoritative resource_snapshot over performance_metrics until disconnect resets state", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => useFleetResourceState(socket as never));

    act(() => socket.dispatch("resource_snapshot", authoritativeSnapshot()));
    expect(result.current.state.snapshots.get("rover:rover-a")?.source).toBe("cgroup_v2");

    act(() => socket.dispatch("performance_metrics", legacyMetrics({ total_cpu_percent: 99 })));
    expect(result.current.state.snapshots.get("rover:rover-a")?.source).toBe("cgroup_v2");
    expect(result.current.state.snapshots.get("rover:rover-a")?.cpu_usage_percent).toBe(12.5);

    act(() => socket.dispatch("performance_metrics", legacyMetrics({ entity_id: "rover-b", total_cpu_percent: 55 })));
    expect(result.current.state.snapshots.get("rover:rover-b")?.cpu_usage_percent).toBe(55);

    act(() => socket.dispatch("disconnect"));
    expect(result.current.state.snapshots.size).toBe(0);

    act(() => socket.dispatch("performance_metrics", legacyMetrics({ total_cpu_percent: 44 })));
    expect(result.current.state.snapshots.get("rover:rover-a")).toMatchObject({
      source: "procfs",
      sequence: 1,
      cpu_usage_percent: 44,
    });
  });

  it("replaces legacy snapshots when first authoritative resource_snapshot arrives with a lower sequence", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => useFleetResourceState(socket as never));

    act(() => {
      for (let i = 1; i <= 5; i += 1) {
        socket.dispatch("performance_metrics", legacyMetrics({ total_cpu_percent: 40 + i }));
      }
    });
    expect(result.current.state.snapshots.get("rover:rover-a")).toMatchObject({
      source: "procfs",
      sequence: 5,
      cpu_usage_percent: 45,
    });

    act(() => {
      socket.dispatch("resource_snapshot", authoritativeSnapshot({ sequence: 1, cpu_usage_percent: 12.5 }));
    });
    expect(result.current.state.snapshots.get("rover:rover-a")).toMatchObject({
      source: "cgroup_v2",
      sequence: 1,
      cpu_usage_percent: 12.5,
    });

    act(() => {
      socket.dispatch("performance_metrics", legacyMetrics({ total_cpu_percent: 99 }));
    });
    expect(result.current.state.snapshots.get("rover:rover-a")).toMatchObject({
      source: "cgroup_v2",
      sequence: 1,
      cpu_usage_percent: 12.5,
    });

    act(() => {
      socket.dispatch("resource_snapshot", authoritativeSnapshot({ sequence: 0, cpu_usage_percent: 88 }));
    });
    expect(result.current.state.snapshots.get("rover:rover-a")).toMatchObject({
      source: "cgroup_v2",
      sequence: 1,
      cpu_usage_percent: 12.5,
    });

    act(() => {
      socket.dispatch("resource_snapshot", authoritativeSnapshot({ sequence: 2, cpu_usage_percent: 15 }));
    });
    expect(result.current.state.snapshots.get("rover:rover-a")).toMatchObject({
      source: "cgroup_v2",
      sequence: 2,
      cpu_usage_percent: 15,
    });
  });

  it("removes performance_metrics listener on unmount", () => {
    const socket = new FakeSocket();
    const { unmount } = renderHook(() => useFleetResourceState(socket as never));

    expect(socket.listenerCount("performance_metrics")).toBe(1);
    unmount();
    expect(socket.listenerCount("performance_metrics")).toBe(0);
  });
});
