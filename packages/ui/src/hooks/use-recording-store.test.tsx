// @vitest-environment happy-dom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { RecordingSocket } from "./use-recording-store";
import { useRecordingStore } from "./use-recording-store";
import {
  recordingClipFixture,
  recordingSessionStatusFixture,
} from "@robo-fleet/shared/types/recording-fixtures";

type Handler = (...args: unknown[]) => void;

class FakeSocket {
  connected = true;
  readonly emitted: Array<[string, unknown]> = [];
  private readonly handlers = new Map<string, Set<Handler>>();

  on(event: string, handler: Handler): this {
    const handlers = this.handlers.get(event) ?? new Set<Handler>();
    handlers.add(handler);
    this.handlers.set(event, handlers);
    return this;
  }

  off(event: string, handler: Handler): this {
    this.handlers.get(event)?.delete(handler);
    return this;
  }

  emit(event: string, payload: unknown): boolean {
    this.emitted.push([event, payload]);
    return true;
  }

  dispatch(event: string, ...args: unknown[]): void {
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }
}

afterEach(cleanup);

describe("useRecordingStore reconnect", () => {
  it("does not request recording data before authentication", () => {
    const fakeSocket = new FakeSocket();
    const { result, unmount } = renderHook(() =>
      useRecordingStore(fakeSocket as unknown as RecordingSocket, false),
    );

    act(() => fakeSocket.dispatch("connect"));
    result.current.requestClipList({});

    expect(fakeSocket.emitted).toEqual([]);
    unmount();
  });

  it("clears stale media state and requests a fresh clip snapshot", async () => {
    const fakeSocket = new FakeSocket();
    const socket = fakeSocket as unknown as RecordingSocket;
    const { result, unmount } = renderHook(() => useRecordingStore(socket, true));
    const listRequest = [...fakeSocket.emitted]
      .reverse()
      .find(([event]) => event === "recording_clip_list")?.[1] as { request_id: string };
    let ticketPromise: Promise<unknown> | undefined;

    act(() => {
      fakeSocket.dispatch("recording_session_status", recordingSessionStatusFixture);
      fakeSocket.dispatch("recording_clip_list_result", {
        protocol_version: 1,
        request_id: listRequest.request_id,
        accepted: true,
        result: "ok",
        clips: [recordingClipFixture],
        reason_code: null,
        detail: null,
      });
      ticketPromise = result.current.requestPlaybackTicket(recordingClipFixture.recording_id);
      const ticketRequest = [...fakeSocket.emitted]
        .reverse()
        .find(([event]) => event === "recording_playback_ticket")?.[1] as { request_id: string };
      fakeSocket.dispatch("recording_playback_ticket_result", {
        protocol_version: 1,
        request_id: ticketRequest.request_id,
        accepted: true,
        recording_id: recordingClipFixture.recording_id,
        ticket: "secret",
        url: "/recordings/playback/secret",
        expires_at_ms: 9_999_000,
      });
    });
    await expect(ticketPromise).resolves.toMatchObject({ recording_id: recordingClipFixture.recording_id });
    expect(result.current.state.clips).toHaveLength(1);
    expect(result.current.state.tickets.size).toBe(1);

    act(() => fakeSocket.dispatch("connect"));

    expect(result.current.state.statuses.size).toBe(0);
    expect(result.current.state.clips).toEqual([]);
    expect(result.current.state.tickets.size).toBe(0);
    expect(result.current.state.clipListState).toBe("loading");
    expect(fakeSocket.emitted).toContainEqual([
      "recording_clip_list",
      { protocol_version: 1, request_id: expect.any(String), entity_id: null, relative_directory: null },
    ]);
    unmount();
  });

  it("refreshes clips after a completed recording status", () => {
    const fakeSocket = new FakeSocket();
    const { unmount } = renderHook(() =>
      useRecordingStore(fakeSocket as unknown as RecordingSocket, true),
    );

    act(() => {
      fakeSocket.dispatch("recording_session_status", {
        ...recordingSessionStatusFixture,
        state: "completed",
      });
    });

    expect(fakeSocket.emitted).toContainEqual([
      "recording_clip_list",
      { protocol_version: 1, request_id: expect.any(String), entity_id: null, relative_directory: null },
    ]);
    unmount();
  });
});
