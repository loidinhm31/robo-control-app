// Versioned workload-power contracts. Rust `robo_rover_lib` is the wire source of truth.

export const POWER_PROTOCOL_VERSION = 1 as const;

export type PowerRole = "orchestra" | "rover";
export type PowerPolicy = "awake" | "auto" | "sleep";
export type PowerProfile = "dormant" | "idle_listening" | "scheduled_capture" | "normal_rover" | "orchestra_idle" | "orchestra_speech";
export type PowerState = "authority_unknown" | "active" | "idle_pending" | "quiescing" | "idle_listening" | "dormant" | "prewarming" | "waking" | "degraded" | "failed";
export type PowerReasonCode = "invalid_request" | "invalid_target" | "invalid_authority" | "unsupported" | "conflict" | "expired" | "stale_authority" | "duplicate_mismatch" | "snapshot_missing" | "snapshot_stale" | "capacity_exceeded" | "timeout" | "internal";
export type PowerDemandAction = "acquire" | "renew" | "release";
export type PowerDemandSource = "ui" | "scheduler" | "kws" | "media" | "safety" | "maintenance";
export type PowerDemandPriority = "low" | "normal" | "high" | "emergency";
export type PowerEventType = "policy_changed" | "demand_changed" | "command_applied" | "transition_requested" | "transition_applied" | "transition_failed" | "snapshot_observed";

export interface PowerAuthority { epoch: number; sequence: number; }

export interface PowerDemand {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  demand_id: string;
  action: PowerDemandAction;
  source: PowerDemandSource;
  priority: PowerDemandPriority;
  role: PowerRole;
  entity_id: string;
  required_profile: PowerProfile;
  authority: PowerAuthority;
  issued_at_ms: number;
  not_before_ms: number;
  expires_at_ms: number;
  renew_sequence: number;
}

export type PowerCommandAction =
  | { kind: "set_policy"; policy: PowerPolicy }
  | { kind: "register_demand"; demand: PowerDemand }
  | { kind: "release_demand"; demand_id: string }
  | { kind: "register_reservation"; reservation: unknown }
  | { kind: "release_reservation"; reservation_id: string };

export interface PowerCommand {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  command_id: string;
  role: PowerRole;
  entity_id: string;
  authority: PowerAuthority;
  action: PowerCommandAction;
  issued_at_ms: number;
  not_before_ms: number;
  expires_at_ms: number;
  detail?: string;
}

export interface PowerCommandResult {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  command_id: string;
  accepted: boolean;
  authority: PowerAuthority;
  reason_code?: PowerReasonCode;
  detail?: string;
}

/** Browser delivery adds the client request correlation; the coordinator result remains unchanged. */
export type PowerCommandSocketResult = PowerCommandResult & { request_id?: string };

export interface PowerAuthoritySnapshot {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  snapshot_id: string;
  role: PowerRole;
  entity_id: string;
  authority: PowerAuthority;
  state: PowerState;
  effective_profile: PowerProfile;
  captured_at_ms: number;
  expires_at_ms: number;
}

export interface PowerStatus {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  role: PowerRole;
  entity_id: string;
  authority: PowerAuthority;
  policy: PowerPolicy;
  requested_profile: PowerProfile;
  effective_profile: PowerProfile;
  state: PowerState;
  transition_id?: string;
  reason_code?: PowerReasonCode;
  detail?: string;
  active_reservations?: Array<{ reservation_id: string; activation_started_at_ms: number }>;
  updated_at_ms: number;
}

export interface PowerTransition {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  transition_id: string;
  role: PowerRole;
  entity_id: string;
  authority: PowerAuthority;
  requested_profile: PowerProfile;
  effective_profile: PowerProfile;
  state: PowerState;
  issued_at_ms: number;
  deadline_at_ms: number;
}

export interface PowerEvent {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  event_id: string;
  role: PowerRole;
  entity_id: string;
  authority: PowerAuthority;
  transition_id?: string;
  event_type: PowerEventType;
  reason_code?: PowerReasonCode;
  detail?: string;
  context?: Record<string, unknown>;
  occurred_at_ms: number;
}

/** Browser input only; target, authority, TTL, and actor are server-owned. */
export interface PowerPolicyRequest {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  request_id: string;
  policy: PowerPolicy;
}

/** Wake changes Sleep to Auto and acquires a server-owned 120-second UI demand. */
export interface PowerWakeRequest {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  request_id: string;
}

export interface PowerWakeResult {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  request_id: string;
  accepted: boolean;
  reason_code?: PowerReasonCode;
  detail?: string;
}

export interface PowerHistoryQuery {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  request_id: string;
  cursor?: string;
  limit?: number;
  from_ms?: number;
  to_ms?: number;
  event_type?: PowerEventType;
  reason_code?: PowerReasonCode;
}

export interface PowerHistoryResult {
  protocol_version: typeof POWER_PROTOCOL_VERSION;
  request_id: string;
  accepted: boolean;
  events: PowerEvent[];
  /** Read-only projection from persistence; never treated as live authority. */
  historical_status?: PowerStatus;
  next_cursor?: string;
  reason_code?: PowerReasonCode;
  detail?: string;
}
