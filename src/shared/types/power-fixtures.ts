import rawFixture from "./power-v1.json";
import type { PowerCommand, PowerCommandResult, PowerEvent, PowerStatus, PowerTransition } from "./power";

type PowerFixture = { command: PowerCommand; result: PowerCommandResult; status: PowerStatus; transition: PowerTransition; event: PowerEvent };
const powerFixture = rawFixture as unknown as PowerFixture;

export const powerCommandFixture = powerFixture.command;
export const powerCommandResultFixture = powerFixture.result;
export const powerStatusFixture = powerFixture.status;
export const powerTransitionFixture = powerFixture.transition;
export const powerEventFixture = powerFixture.event;
