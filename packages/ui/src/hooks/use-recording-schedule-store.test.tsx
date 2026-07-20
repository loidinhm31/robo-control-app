// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RecordingScheduleSocket } from "./use-recording-schedule-store";
import { useRecordingScheduleStore } from "./use-recording-schedule-store";
import { recordingScheduleConflictResult, recordingScheduleSnapshot } from "@robo-fleet/shared/types/recording-schedule-fixtures";

type Handler = (...args: unknown[]) => void;
class FakeSocket {
  connected = true; emitted: Array<[string, unknown]> = []; private handlers = new Map<string, Set<Handler>>();
  on(event: string, handler: Handler): this { const entries = this.handlers.get(event) ?? new Set(); entries.add(handler); this.handlers.set(event, entries); return this; }
  off(event: string, handler: Handler): this { this.handlers.get(event)?.delete(handler); return this; }
  emit(event: string, payload: unknown): boolean { this.emitted.push([event, payload]); return true; }
  dispatch(event: string, payload?: unknown): void { for (const handler of this.handlers.get(event) ?? []) handler(payload); }
}
afterEach(cleanup);

describe("useRecordingScheduleStore", () => {
  it("queries only the selected authenticated entity and drops stale entity state", () => {
    const fake = new FakeSocket();
    const { result, rerender, unmount } = renderHook(({ entity }) => useRecordingScheduleStore(fake as unknown as RecordingScheduleSocket, true, entity), { initialProps: { entity: "rover-a" } });
    const first = fake.emitted[fake.emitted.length - 1]?.[1] as { request_id: string; entity_id: string };
    expect(first.entity_id).toBe("rover-a");
    act(() => fake.dispatch("recording_schedule_snapshot", { ...recordingScheduleSnapshot, request_id: first.request_id }));
    expect(result.current.state.schedules.size).toBe(1);
    rerender({ entity: "rover-b" });
    expect(result.current.state.schedules.size).toBe(0);
    expect((fake.emitted[fake.emitted.length - 1]?.[1] as { entity_id: string }).entity_id).toBe("rover-b");
    unmount();
  });

  it("replaces a stale schedule with the authoritative CAS conflict", () => {
    const fake = new FakeSocket();
    const { result, unmount } = renderHook(() => useRecordingScheduleStore(fake as unknown as RecordingScheduleSocket, true, "rover-a"));
    const request = fake.emitted[fake.emitted.length - 1]?.[1] as { request_id: string };
    act(() => fake.dispatch("recording_schedule_snapshot", { ...recordingScheduleSnapshot, request_id: request.request_id }));
    const schedule = result.current.state.schedules.values().next().value!;
    act(() => result.current.update(schedule.schedule_id, schedule.revision, schedule));
    const command = fake.emitted[fake.emitted.length - 1]?.[1] as { request_id: string };
    act(() => fake.dispatch("recording_schedule_command_result", { ...recordingScheduleConflictResult, request_id: command.request_id }));
    expect(result.current.state.conflict?.revision).toBe(2);
    expect(result.current.state.schedules.values().next().value?.revision).toBe(2);
    unmount();
  });

  it("ignores a delayed command result after switching entities", () => {
    const fake = new FakeSocket();
    const { result, rerender, unmount } = renderHook(({ entity }) => useRecordingScheduleStore(fake as unknown as RecordingScheduleSocket, true, entity), { initialProps: { entity: "rover-a" } });
    const query = fake.emitted[fake.emitted.length - 1]?.[1] as { request_id: string };
    act(() => fake.dispatch("recording_schedule_snapshot", { ...recordingScheduleSnapshot, request_id: query.request_id }));
    const schedule = result.current.state.schedules.values().next().value!;
    act(() => result.current.setEnabled(schedule, false));
    const command = fake.emitted[fake.emitted.length - 1]?.[1] as { request_id: string };
    rerender({ entity: "rover-b" });
    act(() => fake.dispatch("recording_schedule_command_result", { ...recordingScheduleConflictResult, request_id: command.request_id }));
    expect(result.current.state.schedules.size).toBe(0);
    unmount();
  });

  it("uses the newly selected entity for commands after a switch", () => {
    const fake = new FakeSocket();
    const { result, rerender, unmount } = renderHook(({ entity }) => useRecordingScheduleStore(fake as unknown as RecordingScheduleSocket, true, entity), { initialProps: { entity: "rover-a" } });
    rerender({ entity: "rover-b" });
    act(() => result.current.create({ entity_id: "rover-b", title: "Rover B", enabled: true, recurrence: { kind: "daily", local_start: { date: "2026-07-21", time: "09:00", timezone: "UTC" } }, duration_ms: 60_000, relative_directory_template: "schedules/rover-b" }));
    const command = fake.emitted[fake.emitted.length - 1]?.[1] as { schedule: { entity_id: string } };
    expect(command.schedule.entity_id).toBe("rover-b");
    unmount();
  });

  it("uses CAS fields for enable and delete, then resynchronizes after reconnect", () => {
    const fake = new FakeSocket();
    const { result, unmount } = renderHook(() => useRecordingScheduleStore(fake as unknown as RecordingScheduleSocket, true, "rover-a"));
    const query = fake.emitted[fake.emitted.length - 1]?.[1] as { request_id: string };
    act(() => fake.dispatch("recording_schedule_snapshot", { ...recordingScheduleSnapshot, request_id: query.request_id }));
    const schedule = result.current.state.schedules.values().next().value!;
    act(() => { result.current.setEnabled(schedule, false); result.current.remove(schedule); fake.dispatch("disconnect"); fake.dispatch("connect"); });
    const commands = fake.emitted.filter(([event]) => event === "recording_schedule_command").map(([, payload]) => payload as { action: string; expected_revision: number });
    expect(commands).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "set_enabled", expected_revision: schedule.revision }),
      expect.objectContaining({ action: "delete", expected_revision: schedule.revision }),
    ]));
    expect((fake.emitted[fake.emitted.length - 1]?.[1] as { entity_id: string }).entity_id).toBe("rover-a");
    unmount();
  });

  it("clears a pending mutation after its bounded timeout", () => {
    vi.useFakeTimers();
    const fake = new FakeSocket();
    const { result, unmount } = renderHook(() => useRecordingScheduleStore(fake as unknown as RecordingScheduleSocket, true, "rover-a"));
    const query = fake.emitted[fake.emitted.length - 1]?.[1] as { request_id: string };
    act(() => fake.dispatch("recording_schedule_snapshot", { ...recordingScheduleSnapshot, request_id: query.request_id }));
    act(() => result.current.setEnabled(result.current.state.schedules.values().next().value!, false));
    expect(result.current.state.pendingRequestIds.size).toBe(1);
    act(() => vi.advanceTimersByTime(15_001));
    expect(result.current.state.pendingRequestIds.size).toBe(0);
    expect(result.current.state.error).toBe("schedule update timed out");
    unmount();
    vi.useRealTimers();
  });

  it("clears state while unauthenticated and never emits a scheduler query", () => {
    const fake = new FakeSocket();
    const { result, unmount } = renderHook(() => useRecordingScheduleStore(fake as unknown as RecordingScheduleSocket, false, "rover-a"));
    expect(fake.emitted).toEqual([]);
    expect(result.current.state.readiness).toBe("unauthenticated");
    unmount();
  });
});
