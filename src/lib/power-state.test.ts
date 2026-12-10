import { describe, expect, it } from "vitest";
import {
  DEFAULT_STANDBY_CYCLE_INTERVAL_SECS,
  MAX_STANDBY_CYCLE_INTERVAL_SECS,
  MIN_STANDBY_CYCLE_INTERVAL_SECS,
  type PowerMode,
  type PowerStateSnapshot,
} from "../shared/types";
import {
  commandRejectedFixtures,
  powerCommandFixtures,
  powerCommandResultFixtures,
  powerStateFixtures,
} from "../shared/types/power-fixtures";
import {
  formatCountdownMs,
  isRoverInteractive,
  powerModeLabel,
  shouldReplacePowerSnapshot,
  validateCycleIntervalSeconds,
} from "./power-state";

const makeSnapshot = (
  overrides: Partial<PowerStateSnapshot> = {},
): PowerStateSnapshot => ({
  ...powerStateFixtures.active,
  ...overrides,
});

describe("power state helpers and wire fixtures", () => {
  it("parses golden wire fixtures for all 7 modes, commands, results, and rejections", () => {
    const modes: PowerMode[] = [
      "active",
      "light_sleep",
      "standby",
      "cycle_clip",
      "waking",
      "unreachable",
      "error",
    ];
    for (const mode of modes) {
      expect(powerStateFixtures[mode].mode).toBe(mode);
      expect(powerStateFixtures[mode].protocol_version).toBe(1);
    }
    expect(powerCommandFixtures.set_standby.action).toBe("set_standby");
    expect(powerCommandFixtures.set_standby.cycle_interval_s).toBe(
      DEFAULT_STANDBY_CYCLE_INTERVAL_SECS,
    );
    expect(powerCommandFixtures.set_cycle_interval.cycle_interval_s).toBe(
      MIN_STANDBY_CYCLE_INTERVAL_SECS,
    );
    expect(powerCommandResultFixtures.not_selected_rover.reason_code).toBe(
      "not_selected_rover",
    );
    expect(commandRejectedFixtures).toHaveLength(3);
  });

  it("orders snapshots with identical or absent boot_id by updated_at_ms", () => {
    const current = makeSnapshot({
      boot_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      updated_at_ms: 2_000,
    });
    expect(shouldReplacePowerSnapshot(null, current)).toBe(true);
    expect(
      shouldReplacePowerSnapshot(
        current,
        makeSnapshot({
          boot_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          updated_at_ms: 1_999,
        }),
      ),
    ).toBe(false);
    expect(
      shouldReplacePowerSnapshot(
        current,
        makeSnapshot({
          boot_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          updated_at_ms: 2_000,
        }),
      ),
    ).toBe(true);

    const standbyCurrent = powerStateFixtures.standby;
    expect(
      shouldReplacePowerSnapshot(standbyCurrent, {
        ...standbyCurrent,
        updated_at_ms: standbyCurrent.updated_at_ms - 1,
      }),
    ).toBe(false);
    expect(
      shouldReplacePowerSnapshot(standbyCurrent, {
        ...standbyCurrent,
        updated_at_ms: standbyCurrent.updated_at_ms + 1,
      }),
    ).toBe(true);
  });

  it("accepts incoming snapshot unconditionally when boot_id changes despite clock drift", () => {
    const current = makeSnapshot({
      boot_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      updated_at_ms: 9_999_999,
    });
    const restarted = makeSnapshot({
      boot_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      updated_at_ms: 1_000,
    });
    expect(shouldReplacePowerSnapshot(current, restarted)).toBe(true);

    const standby = powerStateFixtures.standby;
    expect(
      shouldReplacePowerSnapshot(standby, {
        ...powerStateFixtures.cycle_clip,
        updated_at_ms: 100,
      }),
    ).toBe(true);
  });

  it("classifies interactivity and labels all modes", () => {
    expect(isRoverInteractive(null)).toBe(true);
    expect(isRoverInteractive("active")).toBe(true);
    expect(isRoverInteractive("error")).toBe(true);
    expect(isRoverInteractive("light_sleep")).toBe(false);
    expect(isRoverInteractive("standby")).toBe(false);
    expect(isRoverInteractive("cycle_clip")).toBe(false);
    expect(isRoverInteractive("waking")).toBe(false);
    expect(isRoverInteractive("unreachable")).toBe(false);

    expect(powerModeLabel(null)).toBe("Awaiting state");
    expect(powerModeLabel("light_sleep")).toBe("Light Sleep");
    expect(powerModeLabel("cycle_clip")).toBe("Cycle Clip");
  });

  it("validates cycle_interval_s bounds (300..=86400 integer seconds)", () => {
    expect(validateCycleIntervalSeconds(MIN_STANDBY_CYCLE_INTERVAL_SECS)).toBeNull();
    expect(validateCycleIntervalSeconds(DEFAULT_STANDBY_CYCLE_INTERVAL_SECS)).toBeNull();
    expect(validateCycleIntervalSeconds(MAX_STANDBY_CYCLE_INTERVAL_SECS)).toBeNull();
    expect(validateCycleIntervalSeconds(299)).not.toBeNull();
    expect(validateCycleIntervalSeconds(86_401)).not.toBeNull();
    expect(validateCycleIntervalSeconds(300.5)).not.toBeNull();
    expect(validateCycleIntervalSeconds(Number.NaN)).not.toBeNull();
  });

  it("formats countdown durations in mm:ss and hh:mm:ss", () => {
    expect(formatCountdownMs(0)).toBe("00:00");
    expect(formatCountdownMs(-500)).toBe("00:00");
    expect(formatCountdownMs(65_000)).toBe("01:05");
    expect(formatCountdownMs(3_665_000)).toBe("01:01:05");
  });
});
