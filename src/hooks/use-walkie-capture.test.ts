// @vitest-environment happy-dom

import { createElement, StrictMode } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserVoiceSocket } from "./use-browser-voice-capture";
import { useWalkieCapture } from "./use-walkie-capture";
import { walkieFrameSize } from "./walkie-capture-runtime";

class FakeSocket {
  connected = true;
  readonly emitted: Array<{ event: string; args: unknown[] }> = [];

  emit(event: string, ...args: unknown[]): this {
    this.emitted.push({ event, args });
    return this;
  }
}

class FakeTrack {
  stopCount = 0;
  stop(): void {
    this.stopCount += 1;
  }
}

class FakeMediaStream {
  readonly track = new FakeTrack();
  getTracks(): MediaStreamTrack[] {
    return [this.track as unknown as MediaStreamTrack];
  }
}

class FakeNode {
  disconnectCount = 0;
  connect(): void {}
  disconnect(): void {
    this.disconnectCount += 1;
  }
}

class FakeAnalyser extends FakeNode {
  fftSize = 0;
  frequencyBinCount = 16;
  getByteFrequencyData(data: Uint8Array): void {
    data.fill(64);
  }
}

class FakeMessagePort {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;

  sendAudio(samples: number[]): void {
    this.onmessage?.({
      data: { type: "audio-data", audioData: new Float32Array(samples) },
    } as MessageEvent);
  }
}

class FakeWorkletNode extends FakeNode {
  static instances: FakeWorkletNode[] = [];
  readonly port = new FakeMessagePort();

  constructor() {
    super();
    FakeWorkletNode.instances.push(this);
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  readonly sampleRate = 44_100;
  readonly audioWorklet = { addModule: vi.fn(async () => undefined) };
  readonly source = new FakeNode();
  readonly analyser = new FakeAnalyser();
  state: AudioContextState = "suspended";
  closeCount = 0;

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  createMediaStreamSource(): MediaStreamAudioSourceNode {
    return this.source as unknown as MediaStreamAudioSourceNode;
  }

  createAnalyser(): AnalyserNode {
    return this.analyser as unknown as AnalyserNode;
  }

  async resume(): Promise<void> {
    this.state = "running";
  }

  async close(): Promise<void> {
    this.closeCount += 1;
    this.state = "closed";
  }
}

describe("useWalkieCapture", () => {
  let mediaStream: FakeMediaStream;

  beforeEach(() => {
    mediaStream = new FakeMediaStream();
    FakeAudioContext.instances = [];
    FakeWorkletNode.instances = [];
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: true,
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => mediaStream as unknown as MediaStream),
      },
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:walkie-worklet"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 11));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    [16_000, 320],
    [44_100, 882],
    [48_000, 960],
  ])("uses 20 ms at the actual %i Hz context rate", (sampleRate, expected) => {
    expect(walkieFrameSize(sampleRate)).toBe(expected);
    expect(expected / sampleRate).toBeCloseTo(0.02, 8);
  });

  it("emits actual-rate metadata plus one binary Float32 attachment per frame", async () => {
    const socket = new FakeSocket();
    const randomUUID = vi
      .fn<() => string>()
      .mockReturnValue("550e8400-e29b-41d4-a716-446655440000");
    vi.stubGlobal("crypto", { randomUUID });
    const { result } = renderHook(() =>
      useWalkieCapture({
        socket: socket as unknown as BrowserVoiceSocket,
        enabled: true,
      }),
    );

    await act(async () => {
      expect(await result.current.start()).toBe(true);
    });
    act(() => {
      FakeWorkletNode.instances[0]?.port.sendAudio(new Array(882).fill(0.25));
      FakeWorkletNode.instances[0]?.port.sendAudio(new Array(882).fill(-0.25));
    });

    const frames = socket.emitted.filter((entry) => entry.event === "audio_stream");
    expect(frames).toHaveLength(2);
    expect(frames[0]?.args).toHaveLength(2);
    expect(frames[0]?.args[0]).toMatchObject({
      protocol_version: 1,
      stream_id: "550e8400-e29b-41d4-a716-446655440000",
      frame_id: 0,
      sample_rate: 44_100,
      sample_count: 882,
      channels: 1,
      format: "f32le",
    });
    expect(frames[0]?.args[1]).toBeInstanceOf(Float32Array);
    expect((frames[0]?.args[1] as Float32Array).length).toBe(882);
    expect(frames[1]?.args[0]).toMatchObject({
      stream_id: "550e8400-e29b-41d4-a716-446655440000",
      frame_id: 1,
      sample_rate: 44_100,
      sample_count: 882,
    });

    await act(async () => {
      await result.current.stop();
    });
    expect(mediaStream.track.stopCount).toBe(1);
    expect(FakeAudioContext.instances[0]?.closeCount).toBe(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:walkie-worklet");
  });

  it("starts a fresh session with a new stream id and frame sequence after restart", async () => {
    const socket = new FakeSocket();
    const randomUUID = vi
      .fn<() => string>()
      .mockReturnValueOnce("stream-a")
      .mockReturnValueOnce("stream-b");
    vi.stubGlobal("crypto", { randomUUID });
    const { result } = renderHook(() =>
      useWalkieCapture({
        socket: socket as unknown as BrowserVoiceSocket,
        enabled: true,
      }),
    );

    await act(async () => {
      await result.current.start();
    });
    act(() => {
      FakeWorkletNode.instances[0]?.port.sendAudio(new Array(882).fill(0.1));
    });
    await act(async () => {
      await result.current.stop();
      await result.current.start();
    });
    act(() => {
      FakeWorkletNode.instances[1]?.port.sendAudio(new Array(882).fill(0.2));
    });

    const metadata = socket.emitted
      .filter((entry) => entry.event === "audio_stream")
      .map((entry) => entry.args[0] as { stream_id: string; frame_id: number });
    expect(metadata).toHaveLength(2);
    expect(metadata[0]).toMatchObject({ stream_id: "stream-a", frame_id: 0 });
    expect(metadata[1]).toMatchObject({ stream_id: "stream-b", frame_id: 0 });
    expect(mediaStream.track.stopCount).toBe(1);
    expect(FakeAudioContext.instances).toHaveLength(2);
  });

  it("starts successfully under StrictMode without leaving startup stuck", async () => {
    const socket = new FakeSocket();
    vi.stubGlobal("crypto", {
      randomUUID: vi.fn<() => string>().mockReturnValue("strict-mode-stream"),
    });

    const { result } = renderHook(
      () =>
        useWalkieCapture({
          socket: socket as unknown as BrowserVoiceSocket,
          enabled: true,
        }),
      {
        wrapper: ({ children }) => createElement(StrictMode, null, children),
      },
    );

    await act(async () => {
      expect(await result.current.start()).toBe(true);
    });

    expect(result.current.isStarting).toBe(false);
    expect(result.current.isActive).toBe(true);
    expect(mediaStream.track.stopCount).toBe(0);
  });
});
