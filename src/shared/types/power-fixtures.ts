import rawFixture from "./power-v1.json";
import type {
  CommandRejectedPayload,
  PowerCommandReply,
  PowerCommandRequest,
  PowerMode,
  PowerStateSnapshot,
} from "./power";

interface PowerFixtureBundle {
  commands: {
    set_light_sleep: Extract<PowerCommandRequest, { action: "set_light_sleep" }>;
    set_standby: Extract<PowerCommandRequest, { action: "set_standby" }>;
    wake: Extract<PowerCommandRequest, { action: "wake" }>;
    set_cycle_interval: Extract<PowerCommandRequest, { action: "set_cycle_interval" }>;
  };
  snapshots: Record<PowerMode, PowerStateSnapshot>;
  results: {
    accepted_standby: PowerCommandReply;
    not_selected_rover: PowerCommandReply;
    busy_transition: PowerCommandReply;
  };
  command_rejected: CommandRejectedPayload[];
}

const powerFixture = rawFixture as unknown as PowerFixtureBundle;

export const powerCommandFixtures = powerFixture.commands;
export const powerStateFixtures = powerFixture.snapshots;
export const powerCommandResultFixtures = powerFixture.results;
export const commandRejectedFixtures = powerFixture.command_rejected;
