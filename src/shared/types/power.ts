// Versioned standby power contracts. Rust `robo_rover_lib` & `common/web_bridge` are the wire source of truth.

export const POWER_PROTOCOL_VERSION = 1 as const;
export const DEFAULT_STANDBY_CYCLE_INTERVAL_SECS = 900;
export const MIN_STANDBY_CYCLE_INTERVAL_SECS = 300;
export const MAX_STANDBY_CYCLE_INTERVAL_SECS = 86_400;
export const DEFAULT_CYCLE_CLIP_SECONDS = 10;
export const MAX_CYCLE_ID_LEN = 128;

export type PowerRole = "orchestra" | "rover";

export type PowerMode =
  | "active"
  | "light_sleep"
  | "standby"
  | "cycle_clip"
  | "waking"
  | "unreachable"
  | "error";

export type PowerReason =
  | "manual"
  | "standby_cycle"
  | "partition_auto_wake"
  | "startup_restore"
  | "error_recovery";

export type PowerReasonCode =
  | "invalid_request"
  | "invalid_entity"
  | "invalid_interval"
  | "busy_transition"
  | "already_in_state"
  | "not_selected_rover"
  | "rover_unreachable"
  | "dora_cli_error"
  | "timeout"
  | "rover_in_standby"
  | "rover_in_light_sleep";

export type BrowserPowerAction =
  | { action: "set_light_sleep" }
  | { action: "set_standby"; cycle_interval_s?: number | null }
  | { action: "wake" }
  | { action: "set_cycle_interval"; cycle_interval_s: number }
  | { action: "get_state" };

export type PowerAction = BrowserPowerAction;

export type PowerCommandRequest = {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  request_id: string;
  entity_id: string;
  reason?: PowerReason | null;
} & BrowserPowerAction;

export interface PowerStateSnapshot {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  entity_id: string;
  role: PowerRole;
  mode: PowerMode;
  reason: PowerReason;
  cycle_interval_s: number;
  next_cycle_at_ms: number | null;
  active_cycle_id: string | null;
  last_error: string | null;
  updated_at_ms: number;
  boot_id?: string | null;
}

export interface PowerCommandReply {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  request_id: string;
  accepted: boolean;
  reason_code: PowerReasonCode | null;
  detail: string | null;
  snapshot: PowerStateSnapshot | null;
}

export type GatedSocketCommand =
  | "rover_command"
  | "arm_command"
  | "tracking_command"
  | "tts_command"
  | "audio_stream"
  | "voice_command_control"
  | "voice_command_audio"
  | "camera_control"
  | "audio_control"
  | "stream_control"
  | "recording_session_command";

export interface CommandRejectedPayload {
  command: GatedSocketCommand | string;
  entity_id: string;
  reason_code: PowerReasonCode;
  detail: string;
}
