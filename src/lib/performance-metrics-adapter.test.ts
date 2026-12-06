import { afterEach, describe, expect, it, vi } from "vitest";
import type { SystemMetrics } from "../shared/types";
import {
  isValidSystemMetrics,
  systemMetricsToResourceSnapshot,
} from "./performance-metrics-adapter";

const baseMetrics = (overrides: Partial<SystemMetrics> = {}): SystemMetrics => ({
  entity_id: "rover-alpha",
  total_cpu_percent: 37.5,
  total_memory_mb: 512,
  available_memory_mb: 1536,
  total_system_memory_mb: 2048,
  dataflow_fps: 30,
  end_to_end_latency_ms: 12,
  node_metrics: {},
  timestamp: 1_720_000_000_000,
  ...overrides,
});

describe("performance-metrics-adapter", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("isValidSystemMetrics", () => {
    it("accepts a valid SystemMetrics payload", () => {
      expect(isValidSystemMetrics(baseMetrics())).toBe(true);
    });

    it("rejects null, primitives, arrays, missing fields, and non-finite numbers", () => {
      expect(isValidSystemMetrics(null)).toBe(false);
      expect(isValidSystemMetrics(undefined)).toBe(false);
      expect(isValidSystemMetrics("metrics")).toBe(false);
      expect(isValidSystemMetrics(42)).toBe(false);
      expect(isValidSystemMetrics([])).toBe(false);
      expect(isValidSystemMetrics({})).toBe(false);
      expect(
        isValidSystemMetrics({
          total_cpu_percent: 10,
          total_memory_mb: 100,
          available_memory_mb: 200,
        }),
      ).toBe(false);
      expect(isValidSystemMetrics(baseMetrics({ total_cpu_percent: Number.NaN }))).toBe(false);
      expect(
        isValidSystemMetrics(baseMetrics({ available_memory_mb: Number.POSITIVE_INFINITY })),
      ).toBe(false);
      expect(
        isValidSystemMetrics({ ...baseMetrics(), total_memory_mb: "512" }),
      ).toBe(false);
    });
  });

  describe("systemMetricsToResourceSnapshot", () => {
    it("converts memory MB values to bytes and maps node_metrics", () => {
      const mib = 1024 * 1024;
      const metrics = baseMetrics({
        entity_id: "  rover-1  ",
        total_cpu_percent: 42.25,
        total_memory_mb: 256.5,
        available_memory_mb: 768,
        total_system_memory_mb: 1024,
        timestamp: 1_720_000_005_000,
        node_metrics: {
          camera: {
            node_id: "camera",
            fps: 30,
            avg_processing_time_ms: 5,
            max_processing_time_ms: 8,
            cpu_usage_percent: 18.5,
            memory_usage_mb: 64.25,
            queue_size: 1,
            dropped_frames: 0,
            timestamp: 1_720_000_004_900,
          },
          planner: {
            node_id: "planner",
            fps: 10,
            avg_processing_time_ms: 2,
            max_processing_time_ms: 4,
            cpu_usage_percent: 4.1,
            memory_usage_mb: 32,
            queue_size: 0,
            dropped_frames: 0,
            timestamp: 0,
          },
        },
      });

      const snapshot = systemMetricsToResourceSnapshot(metrics, 7);

      expect(snapshot).toEqual({
        schema_version: 1,
        entity_id: "rover-1",
        role: "rover",
        scope: "host",
        source: "procfs",
        sequence: 7,
        sampled_at_ms: 1_720_000_005_000,
        sample_interval_ms: 1000,
        cpu_usage_percent: 42.25,
        memory_used_bytes: Math.round(256.5 * mib),
        memory_available_bytes: 768 * mib,
        memory_limit_bytes: 1024 * mib,
        nodes: {
          camera: {
            state: "running",
            cpu_usage_percent: 18.5,
            memory_rss_bytes: Math.round(64.25 * mib),
            process_count: 1,
            sampled_at_ms: 1_720_000_004_900,
          },
          planner: {
            state: "running",
            cpu_usage_percent: 4.1,
            memory_rss_bytes: 32 * mib,
            process_count: 1,
            sampled_at_ms: 1_720_000_005_000,
          },
        },
      });
    });

    it("falls back to 'default' entity_id and Date.now() when missing or non-positive", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-08-01T12:00:00.000Z"));
      const expectedNow = Date.now();

      const snapshot = systemMetricsToResourceSnapshot(
        baseMetrics({
          entity_id: "   ",
          timestamp: 0,
          node_metrics: undefined as unknown as SystemMetrics["node_metrics"],
        }),
        1,
      );

      expect(snapshot.entity_id).toBe("default");
      expect(snapshot.sampled_at_ms).toBe(expectedNow);
      expect(snapshot.nodes).toEqual({});
    });

    it("handles null or non-object node_metrics safely", () => {
      for (const badNodes of [null, "invalid", 123, []]) {
        const snapshot = systemMetricsToResourceSnapshot(
          baseMetrics({
            node_metrics: badNodes as unknown as SystemMetrics["node_metrics"],
          }),
          3,
        );
        expect(snapshot.nodes).toEqual({});
      }
    });

    it("skips malformed node_metrics entries without throwing or emitting NaN", () => {
      const mib = 1024 * 1024;
      const snapshot = systemMetricsToResourceSnapshot(
        baseMetrics({
          timestamp: 1_720_000_010_000,
          node_metrics: {
            broken: null,
            arrayEntry: [],
            badNum: { cpu_usage_percent: Number.NaN, memory_usage_mb: 10 },
            badMem: { cpu_usage_percent: 5, memory_usage_mb: Number.POSITIVE_INFINITY },
            good: {
              node_id: "good",
              fps: 20,
              avg_processing_time_ms: 4,
              max_processing_time_ms: 7,
              cpu_usage_percent: 12.5,
              memory_usage_mb: 32,
              queue_size: 0,
              dropped_frames: 0,
              timestamp: 1_720_000_009_500,
            },
          } as unknown as SystemMetrics["node_metrics"],
        }),
        4,
      );

      expect(snapshot.nodes).toEqual({
        good: {
          state: "running",
          cpu_usage_percent: 12.5,
          memory_rss_bytes: 32 * mib,
          process_count: 1,
          sampled_at_ms: 1_720_000_009_500,
        },
      });
    });
  });
});
