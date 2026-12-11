// @vitest-environment happy-dom

import { StrictMode, type ReactNode } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PowerCommandRequest, PowerStateSnapshot } from "../shared/types";
import {
  commandRejectedFixtures,
  powerCommandResultFixtures,
  powerStateFixtures,
} from "../shared/types/power-fixtures";
import { POWER_COMMAND_TIMEOUT_MS, useStandbyPower } from "./use-standby-power";
import { usePowerState } from "./use-power-state";

type Handler = (payload: never) => void;

class FakeSocket {
  connected = true;
  emit = vi.fn();
  private handlers = new Map<string, Handler[]>();

  on(event: string, handler: Handler): void {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
  }

  off(event: string, handler: Handler): void {
    this.handlers.set(
      event,
      (this.handlers.get(event) ?? []).filter((item) => item !== handler),
    );
  }

  dispatch(event: string, payload: unknown): void {
    this.handlers.get(event)?.forEach((handler) => handler(payload as never));
  }
}

const makeSnapshot = (
  overrides: Partial<PowerStateSnapshot> = {},
): PowerStateSnapshot => ({
  ...powerStateFixtures.active,
  entity_id: "rover-a",
  ...overrides,
});

describe("useStandbyPower", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("re-exports usePowerState from use-power-state", () => {
    expect(usePowerState).toBe(useStandbyPower);
  });

  it("orders power_state by updated_at_ms per boot_id and accepts boot_id changes unconditionally", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() =>
      useStandbyPower(socket as never, true, "rover-a", "rover-a"),
    );

    act(() => {
      socket.dispatch(
        "power_state",
        makeSnapshot({
          boot_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          updated_at_ms: 2_000,
          mode: "light_sleep",
        }),
      );
      socket.dispatch(
        "power_state",
        makeSnapshot({
          boot_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          updated_at_ms: 1_000,
          mode: "active",
        }),
      );
    });
    expect(result.current.mode).toBe("light_sleep");
    expect(result.current.isInteractive).toBe(false);

    // Restarted rover with clock drift (smaller updated_at_ms, new boot_id) is accepted.
    act(() => {
      socket.dispatch(
        "power_state",
        makeSnapshot({
          boot_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          updated_at_ms: 500,
          mode: "active",
        }),
      );
    });
    expect(result.current.mode).toBe("active");
    expect(result.current.isInteractive).toBe(true);
  });

  it("emits power_command and settles pending state on power_command_result", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() =>
      useStandbyPower(socket as never, true, "rover-kiwi", "rover-kiwi"),
    );

    act(() => {
      expect(result.current.setStandby(900)).toBe(true);
    });
    expect(result.current.isPending).toBe(true);

    const [event, payload] = socket.emit.mock.calls[0] as [
      string,
      PowerCommandRequest,
    ];
    expect(event).toBe("power_command");
    expect(payload).toMatchObject({
      protocol_version: 1,
      entity_id: "rover-kiwi",
      action: "set_standby",
      cycle_interval_s: 900,
    });

    act(() => {
      socket.dispatch("power_command_result", {
        ...powerCommandResultFixtures.accepted_standby,
        request_id: payload.request_id,
      });
    });

    expect(result.current.isPending).toBe(false);
    expect(result.current.mode).toBe("standby");
    expect(result.current.lastError).toBeNull();
  });

  it("emits set_light_sleep and wake for the selected rover", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() =>
      useStandbyPower(socket as never, true, "rover-kiwi", "rover-kiwi"),
    );

    act(() => {
      expect(result.current.setLightSleep()).toBe(true);
    });
    const sleepReq = socket.emit.mock.calls[0][1] as PowerCommandRequest;
    expect(sleepReq.action).toBe("set_light_sleep");

    act(() => {
      socket.dispatch("power_command_result", {
        protocol_version: 1,
        request_id: sleepReq.request_id,
        accepted: true,
        reason_code: null,
        detail: null,
        snapshot: powerStateFixtures.light_sleep,
      });
    });
    expect(result.current.mode).toBe("light_sleep");

    act(() => {
      expect(result.current.wake()).toBe(true);
    });
    const wakeReq = socket.emit.mock.calls[1][1] as PowerCommandRequest;
    expect(wakeReq.action).toBe("wake");
  });

  it("enforces OQ1 selected-rover check for sleep/standby/wake while allowing set_cycle_interval", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() =>
      useStandbyPower(socket as never, true, "rover-a", "rover-b"),
    );

    act(() => {
      expect(result.current.setStandby()).toBe(false);
    });
    expect(socket.emit).not.toHaveBeenCalled();
    expect(result.current.lastError).toBe(
      "Only the currently selected rover is supported",
    );

    act(() => {
      expect(result.current.setLightSleep()).toBe(false);
    });
    expect(socket.emit).not.toHaveBeenCalled();

    act(() => {
      expect(result.current.wake()).toBe(false);
    });
    expect(socket.emit).not.toHaveBeenCalled();

    // set_cycle_interval is allowed for any roster entity and validates 300..=86400
    act(() => {
      expect(result.current.setCycleInterval(120)).toBe(false);
    });
    expect(socket.emit).not.toHaveBeenCalled();
    expect(result.current.lastError).toContain("300s");

    act(() => {
      expect(result.current.setCycleInterval(300)).toBe(true);
    });
    expect(socket.emit).toHaveBeenCalledWith(
      "power_command",
      expect.objectContaining({
        protocol_version: 1,
        entity_id: "rover-a",
        action: "set_cycle_interval",
        cycle_interval_s: 300,
      }),
    );
  });

  it("handles server not_selected_rover reply and command_rejected events", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() =>
      useStandbyPower(socket as never, true, "rover-kiwi", "rover-kiwi"),
    );

    act(() => {
      expect(result.current.wake()).toBe(true);
    });
    const req = socket.emit.mock.calls[0][1] as PowerCommandRequest;
    act(() => {
      socket.dispatch("power_command_result", {
        ...powerCommandResultFixtures.not_selected_rover,
        request_id: req.request_id,
      });
    });
    expect(result.current.isPending).toBe(false);
    expect(result.current.lastError).toBe(
      "Only the currently selected rover is supported",
    );

    act(() => {
      socket.dispatch("command_rejected", commandRejectedFixtures[0]);
    });
    expect(result.current.lastRejectedCommand).toEqual(
      commandRejectedFixtures[0],
    );
    expect(result.current.lastError).toBe("rover is in standby");

    // Ignores command_rejected for other entities
    act(() => {
      socket.dispatch("command_rejected", {
        ...commandRejectedFixtures[1],
        entity_id: "rover-other",
      });
    });
    expect(result.current.lastRejectedCommand).toEqual(
      commandRejectedFixtures[0],
    );
  });

  it("clears lastRejectedCommand and matching lastError when power_state transitions back to active under StrictMode", () => {
    const socket = new FakeSocket();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <StrictMode>{children}</StrictMode>
    );
    const { result } = renderHook(
      () => useStandbyPower(socket as never, true, "rover-kiwi", "rover-kiwi"),
      { wrapper },
    );

    act(() => {
      socket.dispatch("power_state", {
        ...powerStateFixtures.standby,
        entity_id: "rover-kiwi",
        updated_at_ms: 1_000,
      });
      socket.dispatch("command_rejected", {
        ...commandRejectedFixtures[0],
        entity_id: "rover-kiwi",
      });
    });
    expect(result.current.lastRejectedCommand).toEqual({
      ...commandRejectedFixtures[0],
      entity_id: "rover-kiwi",
    });
    expect(result.current.lastError).toBe(commandRejectedFixtures[0].detail);

    // Non-interactive update (waking) retains rejection banner and error.
    act(() => {
      socket.dispatch("power_state", {
        ...powerStateFixtures.waking,
        entity_id: "rover-kiwi",
        updated_at_ms: 1_500,
      });
    });
    expect(result.current.lastRejectedCommand).not.toBeNull();
    expect(result.current.lastError).toBe(commandRejectedFixtures[0].detail);

    // Transition back to active clears both lastRejectedCommand and matching lastError.
    act(() => {
      socket.dispatch("power_state", {
        ...powerStateFixtures.active,
        entity_id: "rover-kiwi",
        updated_at_ms: 2_000,
      });
    });
    expect(result.current.mode).toBe("active");
    expect(result.current.lastRejectedCommand).toBeNull();
    expect(result.current.lastError).toBeNull();
  });

  it("resets state on disconnect and expires pending requests after 190_000 ms", () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    const { result } = renderHook(() =>
      useStandbyPower(socket as never, true, "rover-kiwi", "rover-kiwi"),
    );

    act(() => {
      socket.dispatch("power_state", powerStateFixtures.standby);
      expect(result.current.wake()).toBe(true);
    });
    expect(result.current.mode).toBe("standby");
    expect(result.current.isPending).toBe(true);

    // Still pending before 190_000 ms (covers 185s backend timeout)
    act(() => {
      vi.advanceTimersByTime(POWER_COMMAND_TIMEOUT_MS - 1);
    });
    expect(result.current.isPending).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.isPending).toBe(false);
    expect(result.current.lastError).toContain("timed out");

    act(() => {
      socket.dispatch("disconnect", "transport close");
    });
    expect(result.current.snapshot).toBeNull();
    expect(result.current.snapshotsByEntity.size).toBe(0);
    expect(result.current.lastError).toBeNull();
    expect(result.current.lastRejectedCommand).toBeNull();
  });
});
