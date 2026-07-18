import type { SchedulerMediaOverrideCommand } from "@robo-fleet/shared/types";

export type { SchedulerMediaOverrideCommand } from "@robo-fleet/shared/types";

export function buildCameraOverrideCommand(entityId: string, enabled: boolean): SchedulerMediaOverrideCommand {
  return { kind: "set_camera_override", entity_id: entityId, enabled, requested_by: "authenticated-user" };
}

export function buildAudioOverrideCommand(entityId: string, enabled: boolean): SchedulerMediaOverrideCommand {
  return { kind: "set_audio_override", entity_id: entityId, enabled, requested_by: "authenticated-user" };
}
