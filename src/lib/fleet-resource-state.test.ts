import { describe, expect, it } from "vitest";
import type { LifecycleStatus, ResourceSnapshot } from "../shared/types";
import { isSnapshotFresh, shouldReplaceLifecycleStatus, shouldReplaceSnapshot } from "./fleet-resource-state";

const snapshot = (sequence: number, sampledAt = 10_000): ResourceSnapshot => ({
  schema_version: 1, entity_id: "rover-a", role: "rover", scope: "container", source: "cgroup_v2",
  sequence, sampled_at_ms: sampledAt, sample_interval_ms: 5_000, nodes: {},
});

const status = (revision: number, updatedAt = 10_000): LifecycleStatus => ({
  protocol_version: 1, manager_epoch: 3, revision, updated_at_ms: updatedAt,
  target: { role: "rover", entity_id: "rover-a", node_id: "audio-capture" },
  desired_state: "running", effective_state: "running", components: [],
});

describe("fleet resource state guards", () => {
  it("keeps a newer resource sample when an older sequence arrives", () => {
    expect(shouldReplaceSnapshot(snapshot(2), snapshot(1))).toBe(false);
    expect(shouldReplaceSnapshot(snapshot(2), snapshot(2, 10_001))).toBe(true);
  });

  it("rejects lifecycle regressions and expires samples after three intervals", () => {
    expect(shouldReplaceLifecycleStatus(status(3), status(2, 20_000))).toBe(false);
    expect(shouldReplaceLifecycleStatus(status(3), { ...status(3), manager_epoch: 4 })).toBe(true);
    expect(isSnapshotFresh(snapshot(1), 24_999)).toBe(true);
    expect(isSnapshotFresh(snapshot(1), 25_000)).toBe(false);
  });
});
