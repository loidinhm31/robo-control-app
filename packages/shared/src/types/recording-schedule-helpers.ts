import { isValidRelativeRecordingDirectory } from "./recording";
import type {
  RecordingScheduleDefinition,
  RecordingScheduleRecurrence,
} from "./recording-schedule";

export const SCHEDULE_MIN_DURATION_MS = 60_000;
export const SCHEDULE_MAX_DURATION_MS = 24 * 60 * 60 * 1_000;
const MINUTE_MS = 60_000;
const LOCAL_RESOLUTION_SEARCH_MINUTES = 3 * 60;
const LOCAL_GAP_SEARCH_MINUTES = 24 * 60;

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export function createRecordingScheduleRequestId(): string {
  return globalThis.crypto.randomUUID();
}

export function recordingScheduleDirectoryError(value: string): string | null {
  const path = value.trim();
  if (!path) return "Enter a relative output directory.";
  if (path.startsWith("/") || path.startsWith("\\") || path.split(/[\\/]/).includes("..")) {
    return "Use a safe relative directory below the configured recording root.";
  }
  return isValidRelativeRecordingDirectory(path)
    ? null
    : "Use letters, numbers, dots, dashes, underscores, and single slashes.";
}

export function isSupportedTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone }).format();
    return true;
  } catch {
    return false;
  }
}

export function localStartOf(recurrence: RecordingScheduleRecurrence) {
  return recurrence.local_start;
}

function parseWallClock(date: string, time: string): { wall: WallClock; naiveMs: number } | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dateMatch || !timeMatch) return null;
  const wall: WallClock = {
    year: Number(dateMatch[1]),
    month: Number(dateMatch[2]),
    day: Number(dateMatch[3]),
    hour: Number(timeMatch[1]),
    minute: Number(timeMatch[2]),
  };
  if (wall.month < 1 || wall.month > 12 || wall.hour > 23 || wall.minute > 59) return null;
  const dateValue = new Date(0);
  dateValue.setUTCFullYear(wall.year, wall.month - 1, wall.day);
  dateValue.setUTCHours(wall.hour, wall.minute, 0, 0);
  if (
    dateValue.getUTCFullYear() !== wall.year ||
    dateValue.getUTCMonth() !== wall.month - 1 ||
    dateValue.getUTCDate() !== wall.day ||
    dateValue.getUTCHours() !== wall.hour ||
    dateValue.getUTCMinutes() !== wall.minute
  ) {
    return null;
  }
  return { wall, naiveMs: dateValue.getTime() };
}

function wallClockMs(value: WallClock): number {
  const dateValue = new Date(0);
  dateValue.setUTCFullYear(value.year, value.month - 1, value.day);
  dateValue.setUTCHours(value.hour, value.minute, 0, 0);
  return dateValue.getTime();
}

function formatWallClock(formatter: Intl.DateTimeFormat, instantMs: number): WallClock | null {
  try {
    const parts = formatter.formatToParts(new Date(instantMs));
    const values = Object.fromEntries(
      parts
        .filter((part) => ["year", "month", "day", "hour", "minute"].includes(part.type))
        .map((part) => [part.type, Number(part.value)]),
    ) as Partial<Record<keyof WallClock, number>>;
    if (Object.values(values).some((value) => value === undefined || Number.isNaN(value))) return null;
    return values as WallClock;
  } catch {
    return null;
  }
}

/**
 * Resolve a minute-precision local wall clock without assuming the browser's
 * own timezone. Exact folds select the earliest instant; gaps select the
 * first representable minute after the requested value, matching the server.
 * A null result means the browser cannot prove a resolution and the server
 * remains authoritative.
 */
function resolveLocalStartMs(date: string, time: string, timezone: string): number | null {
  const parsed = parseWallClock(date, time);
  if (!parsed) return null;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    return null;
  }

  const requestedMs = parsed.naiveMs;
  const sample = formatWallClock(formatter, requestedMs);
  if (!sample) return null;
  const approximateMs = requestedMs - (wallClockMs(sample) - requestedMs);
  const search = (targetMs: number, minutes: number, predicate: (wallMs: number) => boolean) => {
    let best: number | null = null;
    for (let offset = -minutes; offset <= minutes; offset += 1) {
      const candidateMs = targetMs + offset * MINUTE_MS;
      const candidate = formatWallClock(formatter, candidateMs);
      if (!candidate) continue;
      const candidateWallMs = wallClockMs(candidate);
      if (!predicate(candidateWallMs)) continue;
      if (best === null || candidateMs < best) best = candidateMs;
    }
    return best;
  };

  const exact = search(
    approximateMs,
    LOCAL_RESOLUTION_SEARCH_MINUTES,
    (wallMs) => wallMs === requestedMs,
  );
  if (exact !== null) return exact;

  // A DST gap has no exact match. Scan forward to find the first representable
  // wall clock, bounded by the server's one-day gap resolution loop.
  let bestGap: { wallMs: number; instantMs: number } | null = null;
  for (let offset = -LOCAL_RESOLUTION_SEARCH_MINUTES; offset <= LOCAL_GAP_SEARCH_MINUTES; offset += 1) {
    const candidateMs = approximateMs + offset * MINUTE_MS;
    const candidate = formatWallClock(formatter, candidateMs);
    if (!candidate) continue;
    const candidateWallMs = wallClockMs(candidate);
    if (candidateWallMs < requestedMs) continue;
    if (
      bestGap === null ||
      candidateWallMs < bestGap.wallMs ||
      (candidateWallMs === bestGap.wallMs && candidateMs < bestGap.instantMs)
    ) {
      bestGap = { wallMs: candidateWallMs, instantMs: candidateMs };
    }
  }
  return bestGap?.instantMs ?? null;
}

/** Mirrors browser-safe portions of server validation; the server remains authoritative. */
export function recordingScheduleValidationError(
  schedule: RecordingScheduleDefinition,
  nowMs = Date.now(),
): string | null {
  if (!schedule.entity_id.trim()) return "Select a rover before scheduling a recording.";
  if (schedule.title.trim().length < 1 || schedule.title.trim().length > 128) return "Title must be 1–128 characters.";
  if (schedule.duration_ms < SCHEDULE_MIN_DURATION_MS || schedule.duration_ms > SCHEDULE_MAX_DURATION_MS) return "Duration must be between 1 minute and 24 hours.";
  const directoryError = recordingScheduleDirectoryError(schedule.relative_directory_template);
  if (directoryError) return directoryError;
  const start = localStartOf(schedule.recurrence);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start.date) || !/^\d{2}:\d{2}$/.test(start.time)) return "Enter a valid local date and time.";
  if (!parseWallClock(start.date, start.time)) return "Enter a valid local date and time.";
  if (!isSupportedTimeZone(start.timezone)) return "Select a supported IANA timezone.";
  if (schedule.recurrence.kind === "weekly" && schedule.recurrence.weekdays.length === 0) return "Choose at least one weekday.";
  if (schedule.recurrence.kind === "one_time") {
    const resolvedStartMs = resolveLocalStartMs(start.date, start.time, start.timezone);
    if (resolvedStartMs !== null && resolvedStartMs < nowMs) return "Choose a future start time for a one-time recording.";
  }
  return null;
}
