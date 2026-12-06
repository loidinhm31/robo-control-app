import { describe, expect, it } from "vitest";
import type { PowerEvent, PowerStatus } from "../shared/types";
import { acceptPowerEvents, comparePowerAuthority, powerStatusLabel, shouldReplacePowerStatus, shouldReplacePowerTransition } from "./power-state";

const status = (epoch: number, sequence: number, updatedAt = 1_000): PowerStatus => ({
  protocol_version: 1, role: "rover", entity_id: "rover-a", authority: { epoch, sequence }, policy: "auto",
  requested_profile: "normal_rover", effective_profile: "normal_rover", state: "active", updated_at_ms: updatedAt,
});
const event = (eventId: string): PowerEvent => ({
  protocol_version: 1, event_id: eventId, role: "rover", entity_id: "rover-a", authority: { epoch: 2, sequence: 1 },
  event_type: "command_applied", occurred_at_ms: 1_000,
});

describe("power state guards", () => {
  it("orders authority stamps lexicographically", () => {
    expect(comparePowerAuthority({ epoch: 2, sequence: 1 }, { epoch: 1, sequence: 99 })).toBeGreaterThan(0);
    expect(comparePowerAuthority({ epoch: 2, sequence: 1 }, { epoch: 2, sequence: 2 })).toBeLessThan(0);
    expect(comparePowerAuthority({ epoch: 2, sequence: 2 }, { epoch: 2, sequence: 2 })).toBe(0);
  });

  it("does not replace a queued transition with an older authority", () => {
    const current = { protocol_version: 1 as const, transition_id: "00000000-0000-0000-0000-000000000001", role: "rover" as const, entity_id: "rover-a", authority: { epoch: 2, sequence: 3 }, requested_profile: "normal_rover" as const, effective_profile: "idle_listening" as const, state: "waking" as const, issued_at_ms: 1, deadline_at_ms: 2 };
    expect(shouldReplacePowerTransition(current, { ...current, authority: { epoch: 2, sequence: 2 } })).toBe(false);
  });

  it("keeps a newer live authority status when a delayed status arrives", () => {
    expect(shouldReplacePowerStatus(status(3, 2), status(3, 1, 2_000))).toBe(false);
    expect(shouldReplacePowerStatus(status(3, 2), status(4, 1))).toBe(true);
  });

  it("deduplicates persisted events by event id and labels historical data safely", () => {
    const accepted = acceptPowerEvents(new Map([["event-a", event("event-a")]]), [event("event-a"), event("event-b")]);
    expect(accepted.size).toBe(2);
    expect(powerStatusLabel(null, true)).toBe("Historical / stale");
    expect(powerStatusLabel({ ...status(3, 1), state: "authority_unknown" }, false)).toBe("Authority unavailable");
  });
});
