import rawFixture from "./lifecycle-v1.json";
import type {
  LifecycleCapability,
  LifecycleCommand,
  LifecycleCommandResult,
  LifecycleStatus,
} from "./lifecycle";

type LifecycleFixture = {
  capabilities: LifecycleCapability[];
  accepted_command: LifecycleCommand;
  accepted_result: LifecycleCommandResult;
  conflict_result: LifecycleCommandResult;
  status: LifecycleStatus;
};

/** Runtime fixture checked byte-for-byte against the Rust canonical fixture. */
const lifecycleFixture = rawFixture as unknown as LifecycleFixture;

export const lifecycleCapabilitiesFixture = lifecycleFixture.capabilities;
export const lifecycleAcceptedCommandFixture = lifecycleFixture.accepted_command;
export const lifecycleAcceptedResultFixture = lifecycleFixture.accepted_result;
export const lifecycleConflictResultFixture = lifecycleFixture.conflict_result;
export const lifecycleStatusFixture = lifecycleFixture.status;
