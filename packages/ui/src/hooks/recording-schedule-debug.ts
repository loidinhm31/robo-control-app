export function logRecordingSchedulerEvent(event: string, details: Record<string, unknown>): void {
  console.info("[recording-scheduler]", event, details);
}
