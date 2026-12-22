import {
  MAX_STANDBY_CYCLE_INTERVAL_SECS,
  MIN_STANDBY_CYCLE_INTERVAL_SECS,
  type PowerMode,
  type PowerStateSnapshot,
} from "../shared/types";

const POWER_MODE_LABELS: Record<PowerMode, string> = {
  active: "Active",
  light_sleep: "Light Sleep",
  standby: "Standby",
  cycle_clip: "Cycle Clip",
  waking: "Waking",
  unreachable: "Unreachable",
  error: "Error",
};

/**
 * `updated_at_ms` orders snapshots that share the same `boot_id` (or when `boot_id` is absent).
 * If `boot_id` changes, accept the incoming snapshot unconditionally so a restarted rover
 * with clock drift is never ignored.
 */
export function shouldReplacePowerSnapshot(
  current: PowerStateSnapshot | null,
  incoming: PowerStateSnapshot,
): boolean {
  if (current === null) return true;
  const currentBootId = current.boot_id ?? null;
  const incomingBootId = incoming.boot_id ?? null;
  if (currentBootId !== incomingBootId) {
    return true;
  }
  return incoming.updated_at_ms >= current.updated_at_ms;
}

export function powerModeLabel(mode: PowerMode | null): string {
  if (mode === null) return "Awaiting state";
  return POWER_MODE_LABELS[mode];
}

export function isRoverInteractive(mode: PowerMode | null): boolean {
  return mode === null || mode === "active" || mode === "error";
}

export function validateCycleIntervalSeconds(secs: number): string | null {
  if (!Number.isFinite(secs) || !Number.isInteger(secs)) {
    return "Cycle interval must be a whole number of seconds.";
  }
  if (
    secs < MIN_STANDBY_CYCLE_INTERVAL_SECS ||
    secs > MAX_STANDBY_CYCLE_INTERVAL_SECS
  ) {
    return `Cycle interval must be between ${MIN_STANDBY_CYCLE_INTERVAL_SECS}s (5m) and ${MAX_STANDBY_CYCLE_INTERVAL_SECS}s (24h).`;
  }
  return null;
}

export function formatCountdownMs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = minutes.toString().padStart(2, "0");
  const ss = seconds.toString().padStart(2, "0");
  if (hours > 0) {
    return `${hours.toString().padStart(2, "0")}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}
