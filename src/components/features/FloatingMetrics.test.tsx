// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResourceSnapshot } from "../../shared/types";
import { FloatingMetrics } from "./FloatingMetrics";
import {
  formatMetricValue,
  formatRoverLabel,
  getCpuTextColor,
  getMaxMetricValue,
  getMemoryPercent,
  getMetricBarColor,
  getNodeMetricValue,
  resolveActiveRoverKey,
} from "./floating-metrics-helpers";

function makeSnapshot(
  entityId: string,
  overrides: Partial<ResourceSnapshot> = {},
): ResourceSnapshot {
  return {
    schema_version: 1,
    entity_id: entityId,
    role: "rover",
    scope: "host",
    source: "procfs",
    sequence: 1,
    sampled_at_ms: 1_720_000_000_000,
    sample_interval_ms: 1000,
    cpu_usage_percent: 42.4,
    cpu_capacity_cores: 4,
    memory_used_bytes: 512 * 1024 * 1024,
    memory_available_bytes: 512 * 1024 * 1024,
    memory_limit_bytes: 1024 * 1024 * 1024,
    nodes: {
      "z_nav_node": {
        state: "running",
        cpu_usage_percent: 24,
        memory_rss_bytes: 128 * 1024 * 1024,
        process_count: 1,
        sampled_at_ms: 1_720_000_000_000,
      },
      "a_camera_node": {
        state: "running",
        cpu_usage_percent: 68,
        memory_rss_bytes: 256 * 1024 * 1024,
        process_count: 2,
        sampled_at_ms: 1_720_000_000_000,
      },
    },
    ...overrides,
  };
}

describe("floating-metrics-helpers", () => {
  it("computes colors, percentages, values, and labels", () => {
    expect(getCpuTextColor(25)).toBe("text-emerald-400");
    expect(getCpuTextColor(65)).toBe("text-amber-400");
    expect(getCpuTextColor(90)).toBe("text-red-400");

    expect(getMetricBarColor(25, "cpu")).toBe("bg-emerald-500");
    expect(getMetricBarColor(65, "cpu")).toBe("bg-amber-500");
    expect(getMetricBarColor(90, "cpu")).toBe("bg-red-500");
    expect(getMetricBarColor(50, "memory")).toBe("bg-emerald-500");
    expect(getMetricBarColor(250, "memory")).toBe("bg-amber-500");
    expect(getMetricBarColor(600, "memory")).toBe("bg-red-500");

    const snap = makeSnapshot("rover-1");
    expect(getMemoryPercent(snap)).toBeCloseTo(50);
    expect(getNodeMetricValue(snap, "a_camera_node", "cpu")).toBe(68);
    expect(getNodeMetricValue(snap, "a_camera_node", "memory")).toBe(256);
    expect(getNodeMetricValue(null, "a_camera_node", "cpu")).toBe(0);
    expect(getMaxMetricValue(snap, "cpu")).toBe(100);
    expect(getMaxMetricValue(snap, "memory")).toBeCloseTo(256 * 1.2);
    expect(formatMetricValue(42.4, "cpu")).toBe("42%");
    expect(formatMetricValue(256.3, "memory")).toBe("256MB");
    expect(formatRoverLabel("fallback-key", snap)).toBe("rover-1");
    expect(formatRoverLabel("fallback-key", makeSnapshot(""))).toBe("fallback-key");

    const roster = new Map<string, ResourceSnapshot>([
      ["r1", snap],
      ["r2", makeSnapshot("rover-2")],
    ]);
    expect(resolveActiveRoverKey(roster, "r2")).toBe("r2");
    expect(resolveActiveRoverKey(roster, "missing")).toBe("r1");
    expect(resolveActiveRoverKey(new Map(), "r1")).toBeNull();
  });
});

describe("FloatingMetrics", () => {
  afterEach(cleanup);

  it("renders collapsed state with Metrics label, left-6 position, and valid Tailwind classes when empty", () => {
    const { container } = render(
      <FloatingMetrics metrics={new Map()} socket={null} />,
    );

    const toggle = screen.getByTestId("floating-metrics-toggle");
    expect(toggle.textContent).toContain("Metrics");

    const wrapper = toggle.parentElement;
    expect(wrapper?.className).toContain("left-6");
    expect(wrapper?.className).not.toContain("right-6");

    const html = container.innerHTML;
    expect(html).not.toContain("bg-primary");
    expect(html).not.toContain("bg-surface");
    expect(html).not.toContain("text-text");
    expect(html).not.toContain("text-muted");
  });

  it("renders formatted CPU% and MEM% in collapsed state when snapshot is provided", () => {
    const metrics = new Map<string, ResourceSnapshot>([
      ["rover-1", makeSnapshot("rover-1", { cpu_usage_percent: 42.4 })],
    ]);

    render(<FloatingMetrics metrics={metrics} socket={null} />);

    const toggle = screen.getByTestId("floating-metrics-toggle");
    expect(toggle.textContent).toContain("42%");
    expect(toggle.textContent).toContain("50%");
    expect(toggle.textContent).not.toContain("Metrics");
  });

  it("expands panel and shows waiting message when metrics map is empty", () => {
    render(<FloatingMetrics metrics={new Map()} socket={null} />);

    fireEvent.click(screen.getByTestId("floating-metrics-toggle"));
    const panel = screen.getByTestId("floating-metrics-panel");
    expect(panel.className).toContain("left-6");
    expect(panel.className).not.toContain("right-6");
    expect(panel.textContent).toContain("Waiting for metrics...");
  });

  it("renders overview stats, sorted node rows, and switches between CPU and MEM tabs", () => {
    const metrics = new Map<string, ResourceSnapshot>([
      ["rover-1", makeSnapshot("rover-1")],
    ]);

    render(<FloatingMetrics metrics={metrics} socket={null} />);
    fireEvent.click(screen.getByTestId("floating-metrics-toggle"));

    const panel = screen.getByTestId("floating-metrics-panel");
    expect(panel.textContent).toContain("42.4%");
    expect(panel.textContent).toContain("50%");
    expect(panel.textContent).toContain("(2 nodes)");
    expect(panel.textContent).toContain("Node CPU");

    const nodeText = panel.innerHTML;
    expect(nodeText.indexOf("a_camera_node")).toBeLessThan(
      nodeText.indexOf("z_nav_node"),
    );
    expect(panel.textContent).toContain("68%");
    expect(panel.textContent).toContain("24%");

    fireEvent.click(screen.getByRole("button", { name: "MEM" }));
    expect(panel.textContent).toContain("Node MEM");
    expect(panel.textContent).toContain("256MB");
    expect(panel.textContent).toContain("128MB");
  });

  it("switches between multiple rovers and handles selected rover disappearing", () => {
    const metrics = new Map<string, ResourceSnapshot>([
      ["key-1", makeSnapshot("rover-alpha", { cpu_usage_percent: 30 })],
      ["key-2", makeSnapshot("rover-beta", { cpu_usage_percent: 85 })],
    ]);

    const { rerender } = render(
      <FloatingMetrics metrics={metrics} socket={null} />,
    );
    expect(screen.getByTestId("floating-metrics-toggle").textContent).toContain(
      "2 robots",
    );

    fireEvent.click(screen.getByTestId("floating-metrics-toggle"));

    fireEvent.click(screen.getByRole("button", { name: "rover-beta" }));
    expect(screen.getByTestId("floating-metrics-panel").textContent).toContain(
      "85.0%",
    );

    const updatedMetrics = new Map<string, ResourceSnapshot>([
      ["key-1", makeSnapshot("rover-alpha", { cpu_usage_percent: 33.3 })],
    ]);
    rerender(<FloatingMetrics metrics={updatedMetrics} socket={null} />);
    expect(screen.getByTestId("floating-metrics-panel").textContent).toContain(
      "33.3%",
    );
  });

  it("emits performance_control on pause/resume click and minimizes panel", () => {
    const emit = vi.fn();
    const metrics = new Map<string, ResourceSnapshot>([
      ["rover-1", makeSnapshot("rover-1")],
    ]);

    render(<FloatingMetrics metrics={metrics} socket={{ emit }} />);
    fireEvent.click(screen.getByTestId("floating-metrics-toggle"));

    fireEvent.click(screen.getByRole("button", { name: "Pause monitoring" }));
    expect(emit).toHaveBeenNthCalledWith(1, "performance_control", {
      enabled: false,
    });

    fireEvent.click(screen.getByRole("button", { name: "Resume monitoring" }));
    expect(emit).toHaveBeenNthCalledWith(2, "performance_control", {
      enabled: true,
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Minimize system metrics" }),
    );
    expect(screen.queryByTestId("floating-metrics-panel")).toBeNull();
    expect(screen.getByTestId("floating-metrics-toggle")).toBeTruthy();
  });

  it("displays Monitoring paused banner when paused while currentMetrics is present", () => {
    const emit = vi.fn();
    const metrics = new Map<string, ResourceSnapshot>([
      ["rover-1", makeSnapshot("rover-1")],
    ]);

    render(<FloatingMetrics metrics={metrics} socket={{ emit }} />);
    fireEvent.click(screen.getByTestId("floating-metrics-toggle"));

    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pause monitoring" }));

    const banner = screen.getByRole("status");
    expect(banner.textContent).toContain("Monitoring paused");
    expect(banner.className).toContain("border-amber-500/40");
    expect(screen.getByTestId("floating-metrics-panel").textContent).toContain("42.4%");

    fireEvent.click(screen.getByRole("button", { name: "Resume monitoring" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("disables pause/resume button and emits nothing when socket is null", () => {
    const metrics = new Map<string, ResourceSnapshot>([
      ["rover-1", makeSnapshot("rover-1")],
    ]);

    render(<FloatingMetrics metrics={metrics} socket={null} />);
    fireEvent.click(screen.getByTestId("floating-metrics-toggle"));

    const pauseButton = screen.getByRole("button", {
      name: "Pause monitoring",
    }) as HTMLButtonElement;
    expect(pauseButton.disabled).toBe(true);
    expect(pauseButton.getAttribute("aria-disabled")).toBe("true");
    expect(pauseButton.className).toContain("disabled:opacity-40");
    expect(pauseButton.className).toContain("disabled:cursor-not-allowed");

    fireEvent.click(pauseButton);
    expect(screen.queryByRole("status")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Pause monitoring" }),
    ).toBeTruthy();
  });

  it("includes mobile-safe bottom-24 and sm:bottom-6 positioning classes on expanded panel", () => {
    render(<FloatingMetrics metrics={new Map()} socket={null} />);
    fireEvent.click(screen.getByTestId("floating-metrics-toggle"));

    const panel = screen.getByTestId("floating-metrics-panel");
    expect(panel.className).toContain("bottom-24");
    expect(panel.className).toContain("sm:bottom-6");
  });
});
