import type { ResourceSnapshot } from "../../shared/types";

export type TabType = "cpu" | "memory";

export function getCpuTextColor(value: number): string {
  if (value < 50) return "text-emerald-400";
  if (value < 80) return "text-amber-400";
  return "text-red-400";
}

export function getMetricBarColor(value: number, type: TabType): string {
  switch (type) {
    case "cpu":
      if (value < 50) return "bg-emerald-500";
      if (value < 80) return "bg-amber-500";
      return "bg-red-500";
    case "memory":
      if (value < 100) return "bg-emerald-500";
      if (value < 500) return "bg-amber-500";
      return "bg-red-500";
    default:
      return "bg-slate-600";
  }
}

export function getMemoryPercent(snapshot: ResourceSnapshot): number {
  const used = snapshot.memory_used_bytes ?? 0;
  const limit =
    snapshot.memory_limit_bytes ?? used + (snapshot.memory_available_bytes ?? 0);
  if (!limit || limit <= 0) return 0;
  return (used / limit) * 100;
}

export function getNodeMetricValue(
  snapshot: ResourceSnapshot | null,
  nodeId: string,
  type: TabType,
): number {
  const node = snapshot?.nodes[nodeId];
  if (!node) return 0;
  switch (type) {
    case "cpu":
      return node.cpu_usage_percent ?? 0;
    case "memory":
      return node.memory_rss_bytes ? node.memory_rss_bytes / (1024 * 1024) : 0;
    default:
      return 0;
  }
}

export function getMaxMetricValue(
  snapshot: ResourceSnapshot | null,
  type: TabType,
): number {
  if (!snapshot) return 100;
  const values = Object.keys(snapshot.nodes).map((nodeId) =>
    getNodeMetricValue(snapshot, nodeId, type),
  );
  const max = Math.max(...values, 1);

  switch (type) {
    case "cpu":
    case "memory":
      return Math.max(100, max * 1.2);
    default:
      return 100;
  }
}

export function formatMetricValue(value: number, type: TabType): string {
  switch (type) {
    case "cpu":
      return `${value.toFixed(0)}%`;
    case "memory":
      return `${value.toFixed(0)}MB`;
    default:
      return value.toFixed(1);
  }
}

export function formatRoverLabel(
  key: string,
  snapshot: ResourceSnapshot,
): string {
  return snapshot.entity_id || key;
}

export function resolveActiveRoverKey(
  metrics: Map<string, ResourceSnapshot>,
  selectedRover: string | null,
): string | null {
  if (selectedRover && metrics.has(selectedRover)) return selectedRover;
  return metrics.keys().next().value ?? null;
}
