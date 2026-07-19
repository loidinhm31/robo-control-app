// @vitest-environment happy-dom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { recordingClipFixture } from "@robo-fleet/shared/types/recording-fixtures";
import type { RecordingSocket } from "./use-recording-store";
import { useRecordingStore } from "./use-recording-store";

type Handler = (...args: unknown[]) => void;

class FakeSocket {
  connected = true;
  readonly emitted: Array<[string, unknown]> = [];
  private readonly handlers = new Map<string, Set<Handler>>();
  on(event: string, handler: Handler): this { const handlers = this.handlers.get(event) ?? new Set<Handler>(); handlers.add(handler); this.handlers.set(event, handlers); return this; }
  off(event: string, handler: Handler): this { this.handlers.get(event)?.delete(handler); return this; }
  emit(event: string, payload: unknown): boolean { this.emitted.push([event, payload]); return true; }
  dispatch(event: string, ...args: unknown[]): void { for (const handler of this.handlers.get(event) ?? []) handler(...args); }
}

afterEach(cleanup);

describe("useRecordingStore manual session contract", () => {
  it("gates commands before authentication and emits a relative-path start after auth", () => {
    const socket = new FakeSocket();
    const { result, rerender } = renderHook(({ authenticated }) => useRecordingStore(socket as unknown as RecordingSocket, authenticated), { initialProps: { authenticated: false } });
    expect(result.current.startRecording("rover-a", "runs/today")).toBeNull();
    rerender({ authenticated: true });
    act(() => result.current.startRecording("rover-a", "runs/today"));
    expect(socket.emitted.some(([event, payload]) => event === "recording_session_command" && (payload as { action?: string; relative_directory?: string }).action === "start" && (payload as { relative_directory?: string }).relative_directory === "runs/today")).toBe(true);
  });

  it("resolves ticket requests and clears ticket state after disconnect", async () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => useRecordingStore(socket as unknown as RecordingSocket, true));
    let ticket: Promise<unknown> | undefined;
    act(() => { ticket = result.current.requestPlaybackTicket("00000000-0000-4000-8000-000000000002"); });
    const request = socket.emitted.find(([event]) => event === "recording_playback_ticket")?.[1] as { request_id: string };
    act(() => socket.dispatch("recording_playback_ticket_result", { protocol_version: 1, request_id: request.request_id, accepted: true, recording_id: "00000000-0000-4000-8000-000000000002", ticket: "secret", url: "/recordings/playback/secret", expires_at_ms: Date.now() + 60_000 }));
    await expect(ticket).resolves.toMatchObject({ accepted: true });
    expect(result.current.state.tickets.size).toBe(1);
    act(() => socket.dispatch("disconnect", "transport close"));
    act(() => socket.dispatch("recording_playback_ticket_result", { protocol_version: 1, request_id: request.request_id, accepted: true, recording_id: "00000000-0000-4000-8000-000000000002", ticket: "stale-secret", url: "/recordings/playback/stale-secret", expires_at_ms: Date.now() + 60_000 }));
    expect(result.current.state.tickets.size).toBe(0);
  });

  it("surfaces a timed-out playback request", async () => {
    vi.useFakeTimers();
    try {
      const socket = new FakeSocket();
      const { result } = renderHook(() => useRecordingStore(socket as unknown as RecordingSocket, true));
      let ticket: Promise<unknown> | undefined;
      act(() => { ticket = result.current.requestPlaybackTicket("00000000-0000-4000-8000-000000000002"); vi.advanceTimersByTime(15_001); });
      await expect(ticket).rejects.toThrow("timed out");
    } finally { vi.useRealTimers(); }
  });

  it("rejects an in-flight playback request when the store unmounts", async () => {
    const socket = new FakeSocket();
    const { result, unmount } = renderHook(() => useRecordingStore(socket as unknown as RecordingSocket, true));
    let ticket: Promise<unknown> | undefined;
    act(() => { ticket = result.current.requestPlaybackTicket("00000000-0000-4000-8000-000000000002"); });
    unmount();
    await expect(ticket).rejects.toThrow("cleaned up");
  });

  it("permanently deletes a finalized clip and refreshes the catalog", () => {
    const socket = new FakeSocket();
    const { result } = renderHook(() => useRecordingStore(socket as unknown as RecordingSocket, true));
    const initialList = socket.emitted.find(([event]) => event === "recording_clip_list")?.[1] as { request_id: string };
    act(() => socket.dispatch("recording_clip_list_result", {
      protocol_version: 1,
      request_id: initialList.request_id,
      accepted: true,
      clips: [recordingClipFixture],
      reason_code: null,
      detail: null,
    }));

    let deleteRequestId: string | null = null;
    act(() => { deleteRequestId = result.current.deleteRecording(recordingClipFixture.recording_id); });
    expect(socket.emitted).toContainEqual(["recording_delete", {
      protocol_version: 1,
      request_id: deleteRequestId,
      recording_id: recordingClipFixture.recording_id,
    }]);

    act(() => socket.dispatch("recording_delete_result", {
      protocol_version: 1,
      request_id: deleteRequestId,
      accepted: true,
      recording_id: recordingClipFixture.recording_id,
      reason_code: null,
      detail: null,
    }));

    expect(result.current.state.clips).toEqual([]);
    expect(result.current.state.deletedRecordingId).toBe(recordingClipFixture.recording_id);
    expect(socket.emitted.filter(([event]) => event === "recording_clip_list")).toHaveLength(2);
  });
});
