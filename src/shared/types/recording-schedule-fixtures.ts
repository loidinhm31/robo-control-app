import rawFixture from "./recording-schedule-v1.json";
import type {
  RecordingScheduleCommand,
  RecordingScheduleCommandResult,
  RecordingScheduleSnapshot,
} from "./recording-schedule";

type RecordingScheduleFixture = {
  accepted_command: RecordingScheduleCommand;
  accepted_result: RecordingScheduleCommandResult;
  rejected_result: RecordingScheduleCommandResult;
  conflict_result: RecordingScheduleCommandResult;
  snapshot: RecordingScheduleSnapshot;
};

/** Runtime fixture checked byte-for-byte against the Rust canonical fixture. */
const recordingScheduleFixture = rawFixture as unknown as RecordingScheduleFixture;

export const recordingScheduleAcceptedCommand = recordingScheduleFixture.accepted_command;
export const recordingScheduleAcceptedResult = recordingScheduleFixture.accepted_result;
export const recordingScheduleRejectedResult = recordingScheduleFixture.rejected_result;
export const recordingScheduleConflictResult = recordingScheduleFixture.conflict_result;
export const recordingScheduleSnapshot = recordingScheduleFixture.snapshot;
