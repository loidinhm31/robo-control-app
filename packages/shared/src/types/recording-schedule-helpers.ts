import { isValidRelativeRecordingDirectory } from "./recording";
import type {
  RecordingScheduleDefinition,
  RecordingScheduleRecurrence,
} from "./recording-schedule";

export const SCHEDULE_MIN_DURATION_MS = 60_000;
export const SCHEDULE_MAX_DURATION_MS = 24 * 60 * 60 * 1_000;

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

/** Mirrors browser-safe portions of server validation; the server remains authoritative. */
export function recordingScheduleValidationError(schedule: RecordingScheduleDefinition): string | null {
  if (!schedule.entity_id.trim()) return "Select a rover before scheduling a recording.";
  if (schedule.title.trim().length < 1 || schedule.title.trim().length > 128) return "Title must be 1–128 characters.";
  if (schedule.duration_ms < SCHEDULE_MIN_DURATION_MS || schedule.duration_ms > SCHEDULE_MAX_DURATION_MS) return "Duration must be between 1 minute and 24 hours.";
  const directoryError = recordingScheduleDirectoryError(schedule.relative_directory_template);
  if (directoryError) return directoryError;
  const start = localStartOf(schedule.recurrence);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start.date) || !/^\d{2}:\d{2}$/.test(start.time)) return "Enter a valid local date and time.";
  if (!isSupportedTimeZone(start.timezone)) return "Select a supported IANA timezone.";
  if (schedule.recurrence.kind === "weekly" && schedule.recurrence.weekdays.length === 0) return "Choose at least one weekday.";
  return null;
}
