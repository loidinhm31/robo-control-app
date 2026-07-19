// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RecordingSocket } from "../../hooks";
import { recordingClipFixture } from "@robo-fleet/shared/types/recording-fixtures";
import { MediaRecordingPage } from "./media-recording-page";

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

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("MediaRecordingPage", () => {
  it("keeps concurrent rover cards independent and sends only relative start paths", () => {
    const socket = new FakeSocket();
    render(<MediaRecordingPage socket={socket as unknown as RecordingSocket} playbackOrigin="http://bridge.test:3030" isConnected isAuthenticated fleetStatus={{ selected_entity: "rover-a", fleet_roster: ["rover-a", "rover-b"], timestamp: 1 }} />);
    expect(screen.getAllByText("rover-a").length).toBeGreaterThan(0);
    expect(screen.getAllByText("rover-b").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: "START RECORDING" })[0]);
    const command = socket.emitted.find(([event]) => event === "recording_session_command")?.[1] as { action: string; entity_id: string; relative_directory: string };
    expect(command).toMatchObject({ action: "start", entity_id: "rover-a", relative_directory: "manual" });
    expect(command.relative_directory).not.toContain("/");
  });

  it("only exposes finalized clips to the ticketed player", () => {
    const socket = new FakeSocket();
    render(<MediaRecordingPage socket={socket as unknown as RecordingSocket} playbackOrigin="http://bridge.test:3030" isConnected isAuthenticated fleetStatus={{ selected_entity: "rover-a", fleet_roster: ["rover-a"], timestamp: 1 }} />);
    const listRequest = socket.emitted.find(([event]) => event === "recording_clip_list")?.[1] as { request_id: string };
    act(() => socket.dispatch("recording_clip_list_result", { protocol_version: 1, request_id: listRequest.request_id, accepted: true, clips: [recordingClipFixture], reason_code: null, detail: null }));
    fireEvent.click(screen.getByText(recordingClipFixture.relative_path));
    expect(socket.emitted.some(([event]) => event === "recording_playback_ticket")).toBe(true);
    expect(screen.queryByTestId("recording-playback-video")).toBeNull();
  });

  it("waits for an explicit retry after a playback media error", async () => {
    const socket = new FakeSocket();
    render(<MediaRecordingPage socket={socket as unknown as RecordingSocket} playbackOrigin="http://bridge.test:3030" isConnected isAuthenticated fleetStatus={{ selected_entity: "rover-a", fleet_roster: ["rover-a"], timestamp: 1 }} />);
    const listRequest = socket.emitted.find(([event]) => event === "recording_clip_list")?.[1] as { request_id: string };
    act(() => socket.dispatch("recording_clip_list_result", { protocol_version: 1, request_id: listRequest.request_id, accepted: true, clips: [recordingClipFixture], reason_code: null, detail: null }));
    fireEvent.click(screen.getByText(recordingClipFixture.relative_path));
    const playbackRequest = socket.emitted.find(([event]) => event === "recording_playback_ticket")?.[1] as { request_id: string };
    await act(async () => {
      socket.dispatch("recording_playback_ticket_result", { protocol_version: 1, request_id: playbackRequest.request_id, accepted: true, recording_id: recordingClipFixture.recording_id, ticket: "secret", url: "/recordings/playback/secret", expires_at_ms: Date.now() + 60_000 });
      await Promise.resolve();
    });

    fireEvent.error(screen.getByTestId("recording-playback-video"));

    await waitFor(() => expect(screen.getByText("playback ticket expired or media is unavailable")).toBeTruthy());
    expect(socket.emitted.filter(([event]) => event === "recording_playback_ticket")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "REQUEST PLAYBACK" }));
    expect(socket.emitted.filter(([event]) => event === "recording_playback_ticket")).toHaveLength(2);
  });

  it("requires Radix confirmation before sending a clip delete", async () => {
    const socket = new FakeSocket();
    render(<MediaRecordingPage socket={socket as unknown as RecordingSocket} playbackOrigin="http://bridge.test:3030" isConnected isAuthenticated fleetStatus={{ selected_entity: "rover-a", fleet_roster: ["rover-a"], timestamp: 1 }} />);
    const listRequest = socket.emitted.find(([event]) => event === "recording_clip_list")?.[1] as { request_id: string };
    act(() => socket.dispatch("recording_clip_list_result", { protocol_version: 1, request_id: listRequest.request_id, accepted: true, clips: [recordingClipFixture], reason_code: null, detail: null }));

    const deleteButton = screen.getByRole("button", { name: `Delete recording ${recordingClipFixture.relative_path}` });
    fireEvent.click(deleteButton);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.getByText("Delete recording?")).toBeTruthy();
    expect(screen.getByText(`Delete ${recordingClipFixture.relative_path} permanently? This cannot be undone.`)).toBeTruthy();
    expect(socket.emitted.some(([event]) => event === "recording_delete")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(deleteButton));
    expect(socket.emitted.some(([event]) => event === "recording_delete")).toBe(false);

    fireEvent.click(deleteButton);
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(socket.emitted.some(([event]) => event === "recording_delete")).toBe(false);

    fireEvent.click(deleteButton);
    fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));
    const deleteRequests = socket.emitted.filter(([event]) => event === "recording_delete");
    expect(deleteRequests).toHaveLength(1);
    expect(deleteRequests[0]?.[1]).toMatchObject({
      protocol_version: 1,
      request_id: expect.any(String),
      recording_id: recordingClipFixture.recording_id,
    });
  });
});
