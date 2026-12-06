import type { NodeResourceUsage, ResourceSnapshot, SystemMetrics } from "../shared/types";

const BYTES_PER_MIB = 1024 * 1024;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate that an unknown socket payload carries finite SystemMetrics totals. */
export function isValidSystemMetrics(payload: unknown): payload is SystemMetrics {
  if (!isPlainObject(payload)) {
    return false;
  }
  return (
    isFiniteNumber(payload.total_cpu_percent) &&
    isFiniteNumber(payload.total_memory_mb) &&
    isFiniteNumber(payload.available_memory_mb) &&
    isFiniteNumber(payload.total_system_memory_mb)
  );
}

/** Convert a legacy SystemMetrics payload into a versioned ResourceSnapshot. */
export function systemMetricsToResourceSnapshot(
  metrics: SystemMetrics,
  sequence: number,
): ResourceSnapshot {
  const entityId =
    typeof metrics.entity_id === "string" && metrics.entity_id.trim().length > 0
      ? metrics.entity_id.trim()
      : "default";
  const sampledAtMs =
    isFiniteNumber(metrics.timestamp) && metrics.timestamp > 0
      ? metrics.timestamp
      : Date.now();

  const nodes: Record<string, NodeResourceUsage> = {};
  const rawNodes: unknown = metrics.node_metrics;
  if (isPlainObject(rawNodes)) {
    for (const [nodeId, rawNode] of Object.entries(rawNodes)) {
      if (!isPlainObject(rawNode)) continue;
      if (
        !isFiniteNumber(rawNode.cpu_usage_percent) ||
        !isFiniteNumber(rawNode.memory_usage_mb)
      ) {
        continue;
      }
      nodes[nodeId] = {
        state: "running",
        cpu_usage_percent: rawNode.cpu_usage_percent,
        memory_rss_bytes: Math.round(rawNode.memory_usage_mb * BYTES_PER_MIB),
        process_count: 1,
        sampled_at_ms:
          isFiniteNumber(rawNode.timestamp) && rawNode.timestamp > 0
            ? rawNode.timestamp
            : sampledAtMs,
      };
    }
  }

  return {
    schema_version: 1,
    entity_id: entityId,
    // role: "rover", scope: "host", and sample_interval_ms: 1000 match the legacy performance_monitor producer defaults.
    role: "rover",
    scope: "host",
    source: "procfs",
    sequence,
    sampled_at_ms: sampledAtMs,
    sample_interval_ms: 1000,
    cpu_usage_percent: metrics.total_cpu_percent,
    memory_used_bytes: Math.round(metrics.total_memory_mb * BYTES_PER_MIB),
    memory_available_bytes: Math.round(metrics.available_memory_mb * BYTES_PER_MIB),
    memory_limit_bytes: Math.round(metrics.total_system_memory_mb * BYTES_PER_MIB),
    nodes,
  };
}
