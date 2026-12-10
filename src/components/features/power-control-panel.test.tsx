// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PowerMode } from "../../shared/types";
import {
  commandRejectedFixtures,
  powerStateFixtures,
} from "../../shared/types/power-fixtures";
import {
  PowerControlPanel,
  type PowerControlPanelProps,
} from "./power-control-panel";

function renderPanel(
  overrides: Partial<PowerControlPanelProps> = {},
): PowerControlPanelProps {
  const props: PowerControlPanelProps = {
    entityId: "rover-kiwi",
    selectedEntityId: "rover-kiwi",
    snapshot: powerStateFixtures.active,
    isConnected: true,
    isAuthenticated: true,
    isPending: false,
    lastError: null,
    lastRejectedCommand: null,
    onSetLightSleep: vi.fn(() => true),
    onSetStandby: vi.fn(() => true),
    onWake: vi.fn(() => true),
    onSetCycleInterval: vi.fn(() => true),
    onClearError: vi.fn(),
    ...overrides,
  };
  render(<PowerControlPanel {...props} />);
  return props;
}

describe("PowerControlPanel", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders status badge labels for all 7 PowerMode values and awaiting state", () => {
    const expectedLabels: Record<PowerMode, string> = {
      active: "ACTIVE",
      light_sleep: "LIGHT SLEEP",
      standby: "STANDBY",
      cycle_clip: "CYCLE CLIP",
      waking: "WAKING",
      unreachable: "UNREACHABLE",
      error: "ERROR",
    };

    renderPanel({ snapshot: null });
    expect(screen.getByTestId("power-mode-badge").textContent).toContain(
      "AWAITING STATE",
    );
    cleanup();

    for (const [mode, label] of Object.entries(expectedLabels) as Array<
      [PowerMode, string]
    >) {
      renderPanel({ snapshot: powerStateFixtures[mode] });
      expect(screen.getByTestId("power-mode-badge").textContent).toContain(
        label,
      );
      cleanup();
    }
  });

  it("enables and disables Light Sleep, Standby, and Wake per mode and pending state", () => {
    const props = renderPanel({ snapshot: powerStateFixtures.active });
    expect(
      (screen.getByTestId("power-light-sleep-btn") as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    expect(
      (screen.getByTestId("power-standby-btn") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      (screen.getByTestId("power-wake-btn") as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByTestId("power-light-sleep-btn"));
    fireEvent.click(screen.getByTestId("power-standby-btn"));
    expect(props.onSetLightSleep).toHaveBeenCalledTimes(1);
    expect(props.onSetStandby).toHaveBeenCalledTimes(1);
    cleanup();

    renderPanel({ snapshot: powerStateFixtures.light_sleep });
    expect(
      (screen.getByTestId("power-light-sleep-btn") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("power-standby-btn") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      (screen.getByTestId("power-wake-btn") as HTMLButtonElement).disabled,
    ).toBe(false);
    cleanup();

    const standbyProps = renderPanel({ snapshot: powerStateFixtures.standby });
    expect(
      (screen.getByTestId("power-light-sleep-btn") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("power-standby-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("power-wake-btn") as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("power-wake-btn"));
    expect(standbyProps.onWake).toHaveBeenCalledTimes(1);
    cleanup();

    renderPanel({ snapshot: powerStateFixtures.standby, isPending: true });
    expect(screen.getByTestId("power-pending-indicator")).toBeTruthy();
    expect(
      (screen.getByTestId("power-wake-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("shows OQ1 badge and disables sleep/standby/wake when entityId !== selectedEntityId while keeping cycle interval enabled", () => {
    const props = renderPanel({
      entityId: "rover-b",
      selectedEntityId: "rover-a",
      snapshot: { ...powerStateFixtures.standby, entity_id: "rover-b" },
    });

    expect(screen.getByTestId("power-oq1-badge").textContent).toContain(
      "Selected rover only (OQ1)",
    );
    expect(
      (screen.getByTestId("power-light-sleep-btn") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("power-standby-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("power-wake-btn") as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByTestId("power-interval-preset-5m"));
    expect(props.onSetCycleInterval).toHaveBeenCalledWith(300, "rover-b");
  });

  it("validates custom cycle interval input between 300s and 86400s", () => {
    const props = renderPanel({ snapshot: powerStateFixtures.active });
    const input = screen.getByTestId(
      "power-cycle-interval-input",
    ) as HTMLInputElement;
    const apply = screen.getByTestId(
      "power-cycle-interval-apply",
    ) as HTMLButtonElement;

    fireEvent.change(input, { target: { value: "299" } });
    expect(screen.getByTestId("power-interval-error")).toBeTruthy();
    expect(apply.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "1200" } });
    expect(screen.queryByTestId("power-interval-error")).toBeNull();
    expect(apply.disabled).toBe(false);
    fireEvent.click(apply);
    expect(props.onSetCycleInterval).toHaveBeenCalledWith(1200, "rover-kiwi");
  });

  it("renders live next-cycle countdown in standby and active_cycle_id in cycle_clip", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_720_000_000_000);

    renderPanel({
      snapshot: {
        ...powerStateFixtures.standby,
        next_cycle_at_ms: 1_720_000_065_000,
      },
    });
    expect(
      screen.getByTestId("power-next-cycle-countdown").textContent,
    ).toBe("01:05");

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(
      screen.getByTestId("power-next-cycle-countdown").textContent,
    ).toBe("01:03");
    cleanup();

    renderPanel({ snapshot: powerStateFixtures.cycle_clip });
    expect(screen.getByTestId("power-cycle-clip-id").textContent).toBe(
      "cycle-1720000910000",
    );
  });

  it("surfaces command_rejected, lastError, and snapshot.last_error in an accessible alert region", () => {
    const props = renderPanel({
      snapshot: powerStateFixtures.error,
      lastError: "rover is in standby",
      lastRejectedCommand: commandRejectedFixtures[0],
    });

    const alert = screen.getByTestId("power-alert");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toContain("rover_command");
    expect(alert.textContent).toContain("rover_in_standby");
    expect(alert.textContent).toContain("dora start failed: exit code 1");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss power error" }));
    expect(props.onClearError).toHaveBeenCalledTimes(1);
  });
});
