export const RECORDING_SCHEDULE_PROTOCOL_VERSION = 1 as const;

export type RecordingSchedulerReadiness = "initializing" | "ready" | "degraded";

/** Operational status only. Manual recording remains available when this is degraded. */
export interface RecordingSchedulerStatus {
  protocol_version: typeof RECORDING_SCHEDULE_PROTOCOL_VERSION;
  readiness: RecordingSchedulerReadiness;
  detail: string | null;
}

export type IsoWeekday =
  | "monday" | "tuesday" | "wednesday" | "thursday"
  | "friday" | "saturday" | "sunday";

export type RecordingScheduleRecurrence =
  | { kind: "one_time"; local_start: RecordingLocalStart }
  | { kind: "daily"; local_start: RecordingLocalStart }
  | { kind: "weekly"; local_start: RecordingLocalStart; weekdays: IsoWeekday[] };

export interface RecordingLocalStart {
  date: string;
  time: string;
  timezone: string;
}

/** Browser-editable settings. Audit and occurrence state are scheduler-owned. */
export interface RecordingScheduleDefinition {
  entity_id: string;
  title: string;
  enabled: boolean;
  recurrence: RecordingScheduleRecurrence;
  duration_ms: number;
  relative_directory_template: string;
}

export interface RecordingSchedule extends RecordingScheduleDefinition {
  schedule_id: string;
  revision: number;
  created_at_ms: number;
  created_by: string;
  updated_at_ms: number;
  updated_by: string;
}

export type RecordingScheduleAction =
  | { action: "create"; schedule: RecordingScheduleDefinition }
  | { action: "update"; schedule_id: string; expected_revision: number; schedule: RecordingScheduleDefinition }
  | { action: "set_enabled"; schedule_id: string; expected_revision: number; enabled: boolean }
  | { action: "delete"; schedule_id: string; expected_revision: number };

/** Socket input. The authenticated web bridge supplies the audit actor separately. */
export type RecordingScheduleCommand = {
  protocol_version: typeof RECORDING_SCHEDULE_PROTOCOL_VERSION;
  request_id: string;
} & RecordingScheduleAction;

export interface RecordingScheduleQuery {
  protocol_version: typeof RECORDING_SCHEDULE_PROTOCOL_VERSION;
  request_id: string;
  entity_id: string;
}

export type RecordingScheduleReasonCode =
  | "invalid_request" | "unauthenticated" | "invalid_schedule"
  | "invalid_recurrence" | "invalid_timezone" | "invalid_directory"
  | "conflict" | "not_found" | "unavailable" | "internal";

export interface RecordingScheduleCommandResult {
  protocol_version: typeof RECORDING_SCHEDULE_PROTOCOL_VERSION;
  request_id: string;
  accepted: boolean;
  schedule: RecordingSchedule | null;
  current_schedule: RecordingSchedule | null;
  reason_code: RecordingScheduleReasonCode | null;
  detail: string | null;
}

export interface RecordingScheduleSnapshot {
  protocol_version: typeof RECORDING_SCHEDULE_PROTOCOL_VERSION;
  request_id: string;
  entity_id: string;
  schedules: RecordingSchedule[];
}

export type RecordingOccurrenceState =
  | "planned" | "due" | "start_pending" | "active" | "stop_pending"
  | "completed" | "suppressed" | "missed" | "failed" | "cancelled";

export type DstResolution = "exact" | "gap_shifted" | "fold_earlier";

export type RecordingAttemptState =
  | "started" | "partial" | "failed" | "recovered" | "completed";

export interface RecordingClipAttempt {
  recording_id: string;
  state: RecordingAttemptState;
  started_at_ms: number;
  ended_at_ms: number | null;
}

export interface RecordingOccurrenceError {
  reason_code: RecordingScheduleReasonCode;
  detail: string;
}

export interface RecordingOccurrence {
  occurrence_id: string;
  schedule_id: string;
  schedule_revision: number;
  entity_id: string;
  planned_start_ms: number;
  planned_end_ms: number;
  dst_resolution: DstResolution;
  state: RecordingOccurrenceState;
  retry_count: number;
  next_retry_at_ms: number | null;
  group_id: string | null;
  start_request_id: string;
  attempts: RecordingClipAttempt[];
  last_error: RecordingOccurrenceError | null;
  suppressed_by_manual: boolean;
  created_at_ms: number;
  updated_at_ms: number;
  terminal_at_ms: number | null;
  expires_at_ms: number | null;
}
