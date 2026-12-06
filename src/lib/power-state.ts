import type { PowerEvent, PowerStatus, PowerTransition } from "../shared/types";

export interface PowerStateSnapshot {
  entityId: string | null;
  live: PowerStatus | null;
  historical: PowerStatus | null;
  transition: PowerTransition | null;
  events: Map<string, PowerEvent>;
  historyCursor: string | null;
  pendingRequestIds: Set<string>;
  wakeDemandExpiresAt: number | null;
  error: string | null;
}

export const EMPTY_POWER_STATE: PowerStateSnapshot = {
  entityId: null, live: null, historical: null, transition: null, events: new Map(), historyCursor: null, pendingRequestIds: new Set(), wakeDemandExpiresAt: null, error: null,
};

/** Authority ordering is protocol ordering, never JavaScript object ordering. */
export function comparePowerAuthority(
  left: PowerStatus["authority"],
  right: PowerStatus["authority"],
): number {
  if (left.epoch !== right.epoch) return left.epoch - right.epoch;
  return left.sequence - right.sequence;
}

export function shouldReplacePowerStatus(current: PowerStatus | null, incoming: PowerStatus): boolean {
  return current === null
    || comparePowerAuthority(incoming.authority, current.authority) > 0
    || (comparePowerAuthority(incoming.authority, current.authority) === 0
      && incoming.updated_at_ms >= current.updated_at_ms);
}

export function shouldReplacePowerTransition(
  current: PowerTransition | null,
  incoming: PowerTransition,
): boolean {
  return current === null || comparePowerAuthority(incoming.authority, current.authority) >= 0;
}

export function acceptPowerEvents(current: Map<string, PowerEvent>, incoming: readonly PowerEvent[]): Map<string, PowerEvent> {
  const next = new Map(current);
  incoming.forEach((event) => next.set(event.event_id, event));
  return next;
}

export function sortedPowerEvents(events: Map<string, PowerEvent>): PowerEvent[] {
  return [...events.values()].sort((left, right) => right.occurred_at_ms - left.occurred_at_ms || left.event_id.localeCompare(right.event_id));
}

export function powerStatusLabel(status: PowerStatus | null, hasHistory: boolean): string {
  if (status?.state === "authority_unknown") return "Authority unavailable";
  if (status) return status.state.replace(/_/g, " ");
  return hasHistory ? "Historical / stale" : "Awaiting live authority";
}
