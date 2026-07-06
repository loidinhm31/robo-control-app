import type { BrowserVoiceSocket } from "./use-browser-voice-capture";
import type { WalkieAudioFrameMetadata } from "@robo-fleet/shared/types";

const FRAME_DURATION_SECONDS = 0.02;
export const WALKIE_PROCESSOR_NAME = "walkie-talkie-capture";

export interface WalkieResources {
  audioContext: AudioContext;
  mediaStream: MediaStream;
  sourceNode: MediaStreamAudioSourceNode;
  analyserNode: AnalyserNode;
  workletNode: AudioWorkletNode;
  animationFrameId: number | null;
}

export interface UseWalkieCaptureOptions {
  socket: BrowserVoiceSocket | null;
  enabled: boolean;
  onLog?: (
    message: string,
    type?: "info" | "success" | "error" | "warning",
  ) => void;
}

export interface UseWalkieCaptureReturn {
  isActive: boolean;
  isStarting: boolean;
  audioLevel: number;
  error: string | null;
  start: () => Promise<boolean>;
  stop: () => Promise<void>;
}

export function walkieFrameSize(sampleRate: number): number {
  return Math.max(1, Math.round(sampleRate * FRAME_DURATION_SECONDS));
}

export function requestWalkieMediaStream(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      sampleRate: 16_000,
      channelCount: 1,
    },
  });
}

export function assertWalkieMicrophoneContext(): void {
  if (!window.isSecureContext && window.location.hostname !== "localhost") {
    throw new Error("Microphone requires HTTPS or localhost");
  }
}

export function createWalkieFrameMetadata(
  streamId: string,
  frameId: number,
  sampleRate: number,
  sampleCount: number,
): WalkieAudioFrameMetadata {
  return {
    protocol_version: 1,
    stream_id: streamId,
    frame_id: frameId,
    capture_timestamp_ms: Date.now(),
    sample_rate: sampleRate,
    channels: 1,
    sample_count: sampleCount,
    format: "f32le",
  };
}

export function averageAudioLevel(data: Uint8Array): number {
  return (
    data.reduce((sum, value) => sum + value, 0) / Math.max(1, data.length) / 255
  );
}

export function createWalkieProcessorUrl(frameSize: number): string {
  const processorCode = `
    class WalkieTalkieCaptureProcessor extends AudioWorkletProcessor {
      constructor() {
        super();
        this.frameSize = ${frameSize};
        this.buffer = new Float32Array(this.frameSize);
        this.index = 0;
      }
      process(inputs) {
        const channel = inputs[0] && inputs[0][0];
        if (!channel) return true;
        for (let index = 0; index < channel.length; index += 1) {
          this.buffer[this.index] = channel[index];
          this.index += 1;
          if (this.index === this.frameSize) {
            const frame = this.buffer;
            this.port.postMessage(
              { type: "audio-data", audioData: frame },
              [frame.buffer],
            );
            this.buffer = new Float32Array(this.frameSize);
            this.index = 0;
          }
        }
        return true;
      }
    }
    registerProcessor("${WALKIE_PROCESSOR_NAME}", WalkieTalkieCaptureProcessor);
  `;
  return URL.createObjectURL(
    new Blob([processorCode], { type: "application/javascript" }),
  );
}

export async function releaseWalkieResources(
  resources: WalkieResources,
): Promise<void> {
  if (resources.animationFrameId !== null) {
    cancelAnimationFrame(resources.animationFrameId);
    resources.animationFrameId = null;
  }
  resources.workletNode.port.onmessage = null;
  resources.sourceNode.disconnect();
  resources.analyserNode.disconnect();
  resources.workletNode.disconnect();
  resources.mediaStream.getTracks().forEach((track) => track.stop());
  if (resources.audioContext.state !== "closed") {
    await resources.audioContext.close().catch(() => undefined);
  }
}

export async function releasePartialWalkieResources(
  mediaStream: MediaStream | null,
  audioContext: AudioContext | null,
  sourceNode: MediaStreamAudioSourceNode | null,
  analyserNode: AnalyserNode | null,
  workletNode: AudioWorkletNode | null,
): Promise<void> {
  workletNode?.disconnect();
  analyserNode?.disconnect();
  sourceNode?.disconnect();
  mediaStream?.getTracks().forEach((track) => track.stop());
  if (audioContext && audioContext.state !== "closed") {
    await audioContext.close().catch(() => undefined);
  }
}

export function isWalkieAudioFrame(
  value: unknown,
): value is { type: "audio-data"; audioData: Float32Array } {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    value.type === "audio-data" &&
    "audioData" in value &&
    value.audioData instanceof Float32Array
  );
}
