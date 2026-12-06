import type {
  LifecycleCapability,
  LifecycleStatus,
  LifecycleTarget,
  ResourceSnapshot,
} from "../shared/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isLifecycleCapability(value: unknown): value is LifecycleCapability {
  if (!isRecord(value) || !isRecord(value.target)) return false;
  const { target } = value;
  return (target.role === "orchestra" || target.role === "rover") &&
    typeof target.entity_id === "string" && typeof target.node_id === "string" &&
    typeof value.supported === "boolean" && typeof value.always_on === "boolean";
}

/** Accept the canonical array and the legacy object envelope at the wire boundary. */
export function normalizeLifecycleCapabilities(payload: unknown): LifecycleCapability[] {
  const values = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.capabilities)
      ? payload.capabilities
      : [];
  return values.filter(isLifecycleCapability);
}

export function resourceTargetKey(target: Pick<LifecycleTarget, "role" | "entity_id">): string {
  return `${target.role}:${target.entity_id}`;
}

export function lifecycleTargetKey(target: LifecycleTarget): string {
  return `${resourceTargetKey(target)}:${target.node_id}`;
}

export function isSnapshotFresh(snapshot: ResourceSnapshot | undefined, now = Date.now()): boolean {
  if (!snapshot) return false;
  return now - snapshot.sampled_at_ms < Math.max(snapshot.sample_interval_ms * 3, 15_000);
}

export function shouldReplaceSnapshot(
  current: ResourceSnapshot | undefined,
  incoming: ResourceSnapshot,
): boolean {
  return !current || incoming.sequence > current.sequence ||
    (incoming.sequence === current.sequence && incoming.sampled_at_ms > current.sampled_at_ms);
}

export function shouldReplaceLifecycleStatus(
  current: LifecycleStatus | undefined,
  incoming: LifecycleStatus,
): boolean {
  return !current || incoming.manager_epoch > current.manager_epoch ||
    (incoming.manager_epoch === current.manager_epoch &&
      (incoming.revision > current.revision ||
        (incoming.revision === current.revision && incoming.updated_at_ms >= current.updated_at_ms)));
}

export function isTerminalLifecycleState(state: LifecycleStatus["effective_state"]): boolean {
  return ["running", "quiesced", "degraded", "failed", "superseded"].includes(state);
}
