// Versioned lifecycle-control contracts. Rust `robo_rover_lib` is the wire source of truth.

export const LIFECYCLE_PROTOCOL_VERSION = 1 as const;

export type LifecycleRole = "orchestra" | "rover";

export type LifecycleDesiredState = "running" | "quiesced";

export type LifecycleEffectiveState =
  | "running"
  | "cancelling"
  | "quiescing"
  | "quiesced"
  | "resuming"
  | "degraded"
  | "failed"
  | "superseded";

export type LifecycleComponentState =
  | "running"
  | "cancelling"
  | "quiescing"
  | "quiesced"
  | "resuming"
  | "degraded"
  | "failed"
  | "unsupported";

export type LifecycleReasonCode =
  | "invalid_request"
  | "invalid_target"
  | "unsupported"
  | "conflict"
  | "expired"
  | "stale_epoch"
  | "duplicate_mismatch"
  | "timeout"
  | "internal";

export interface LifecycleTarget {
  role: LifecycleRole;
  entity_id: string;
  node_id: string;
}

export interface LifecycleCapability {
  target: LifecycleTarget;
  supported: boolean;
  always_on: boolean;
}

export type LifecycleCapabilitiesPayload =
  | LifecycleCapability[]
  | { capabilities: LifecycleCapability[] };

export interface LifecycleComponentStatus {
  node_id: string;
  state: LifecycleComponentState;
  reason_code?: LifecycleReasonCode;
}

export interface LifecycleCommand {
  protocol_version: typeof LIFECYCLE_PROTOCOL_VERSION;
  request_id: string;
  manager_epoch: number;
  target: LifecycleTarget;
  desired_state: LifecycleDesiredState;
  expected_revision: number;
  issued_at_ms: number;
  expires_at_ms: number;
}

export interface LifecycleCommandResult {
  protocol_version: typeof LIFECYCLE_PROTOCOL_VERSION;
  request_id: string;
  accepted: boolean;
  manager_epoch: number;
  revision: number;
  reason_code: LifecycleReasonCode | null;
  detail?: string;
}

export interface LifecycleStatus {
  protocol_version: typeof LIFECYCLE_PROTOCOL_VERSION;
  manager_epoch: number;
  target: LifecycleTarget;
  revision: number;
  desired_state: LifecycleDesiredState;
  effective_state: LifecycleEffectiveState;
  components: LifecycleComponentStatus[];
  updated_at_ms: number;
}
