// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { recordingClipFixture } from "@robo-fleet/shared/types/recording-fixtures";
import { RecordingPlaybackPanel } from "./recording-playback-panel";

afterEach(cleanup);

describe("recording playback panel", () => {
  it("keeps playback empty until a finalized clip is selected", () => {
    render(<RecordingPlaybackPanel clip={null} ticket={null} playbackOrigin="http://bridge.test:3030" loading={false} error={null} onRequest={() => undefined} onPlaybackReady={() => undefined} onPlaybackError={() => undefined} />);
    expect(screen.getByText("// select a finalized clip to play")).toBeTruthy();
    expect(screen.queryByTestId("recording-playback-video")).toBeNull();
  });

  it("uses the ticket URL and retries on media errors", () => {
    const onPlaybackError = vi.fn();
    const onPlaybackReady = vi.fn();
    render(<RecordingPlaybackPanel clip={recordingClipFixture} ticket={{ protocol_version: 1, request_id: "00000000-0000-4000-8000-000000000003", accepted: true, recording_id: recordingClipFixture.recording_id, ticket: "secret", url: "/recordings/playback/secret", expires_at_ms: Date.now() + 60_000 }} playbackOrigin="http://bridge.test:3030" loading={false} error={null} onRequest={() => undefined} onPlaybackReady={onPlaybackReady} onPlaybackError={onPlaybackError} />);
    const video = screen.getByTestId("recording-playback-video");
    expect(video.getAttribute("src")).toBe("http://bridge.test:3030/recordings/playback/secret");
    fireEvent.loadedMetadata(video);
    fireEvent.error(video);
    expect(onPlaybackReady).toHaveBeenCalledTimes(1);
    expect(onPlaybackError).toHaveBeenCalledTimes(1);
  });

  it("rejects ticket URLs that are not safe relative playback paths", () => {
    render(<RecordingPlaybackPanel clip={recordingClipFixture} ticket={{ protocol_version: 1, request_id: "00000000-0000-4000-8000-000000000003", accepted: true, recording_id: recordingClipFixture.recording_id, ticket: "secret", url: "https://untrusted.test/clip.mp4", expires_at_ms: Date.now() + 60_000 }} playbackOrigin="http://bridge.test:3030" loading={false} error={null} onRequest={() => undefined} onPlaybackReady={() => undefined} onPlaybackError={() => undefined} />);

    expect(screen.queryByTestId("recording-playback-video")).toBeNull();
    expect(screen.getByText("playback unavailable")).toBeTruthy();
  });
});
