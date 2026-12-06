// Versioned, resource-only monitoring contracts.

export type ResourceRole = "rover" | "orchestra";

export type ResourceScope = "host" | "container" | "unknown";

export type ResourceSource = "procfs" | "cgroup_v2" | "unknown";

export type NodeResourceState = "running" | "not_found" | "ambiguous" | "paused";

export interface NodeResourceUsage {
  state: NodeResourceState;
  cpu_usage_percent?: number | null;
  memory_rss_bytes?: number | null;
  process_count: number;
  sampled_at_ms: number;
}

export interface ResourceSnapshot {
  schema_version: 1;
  entity_id: string;
  role: ResourceRole;
  scope: ResourceScope;
  source: ResourceSource;
  sequence: number;
  sampled_at_ms: number;
  sample_interval_ms: number;
  cpu_usage_percent?: number | null;
  cpu_capacity_cores?: number | null;
  memory_used_bytes?: number | null;
  memory_available_bytes?: number | null;
  memory_limit_bytes?: number | null;
  nodes: Record<string, NodeResourceUsage>;
}
