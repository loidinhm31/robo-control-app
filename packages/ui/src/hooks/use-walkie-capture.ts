import { useCallback, useEffect, useRef, useState } from "react";
import {
  assertWalkieMicrophoneContext,
  averageAudioLevel,
  createWalkieFrameMetadata,
  createWalkieProcessorUrl,
  isWalkieAudioFrame,
  releasePartialWalkieResources,
  releaseWalkieResources,
  requestWalkieMediaStream,
  WALKIE_PROCESSOR_NAME,
  walkieFrameSize,
  type UseWalkieCaptureOptions,
  type UseWalkieCaptureReturn,
  type WalkieResources,
} from "./walkie-capture-runtime";

export function useWalkieCapture({
  socket,
  enabled,
  onLog,
}: UseWalkieCaptureOptions): UseWalkieCaptureReturn {
  const [isActive, setIsActive] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const resourcesRef = useRef<WalkieResources | null>(null);
  const generationRef = useRef(0);
  const startPendingRef = useRef(false);
  const mountedRef = useRef(true);

  const stop = useCallback(async (): Promise<void> => {
    generationRef.current += 1;
    const resources = resourcesRef.current;
    resourcesRef.current = null;
    if (resources) await releaseWalkieResources(resources);
    if (mountedRef.current) {
      setIsActive(false);
      setIsStarting(false);
      setAudioLevel(0);
    }
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    if (!enabled || !socket?.connected) {
      onLog?.("Cannot start walkie-talkie - not connected", "error");
      return false;
    }
    if (startPendingRef.current || resourcesRef.current) return false;
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const startIsCurrent = (): boolean =>
      mountedRef.current &&
      generationRef.current === generation &&
      socket.connected;
    startPendingRef.current = true;
    setIsStarting(true);
    setError(null);
    let mediaStream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    let sourceNode: MediaStreamAudioSourceNode | null = null;
    let analyserNode: AnalyserNode | null = null;
    let workletNode: AudioWorkletNode | null = null;
    let resources: WalkieResources | null = null;
    try {
      assertWalkieMicrophoneContext();
      mediaStream = await requestWalkieMediaStream();
      if (!startIsCurrent()) {
        mediaStream.getTracks().forEach((track) => track.stop());
        return false;
      }
      audioContext = new AudioContext({ sampleRate: 16_000 });
      sourceNode = audioContext.createMediaStreamSource(mediaStream);
      analyserNode = audioContext.createAnalyser();
      analyserNode.fftSize = 256;
      const sampleRate = audioContext.sampleRate;
      const frameSize = walkieFrameSize(sampleRate);
      const processorUrl = createWalkieProcessorUrl(frameSize);
      try {
        await audioContext.audioWorklet.addModule(processorUrl);
      } finally {
        URL.revokeObjectURL(processorUrl);
      }
      if (!startIsCurrent()) {
        sourceNode.disconnect();
        analyserNode.disconnect();
        mediaStream.getTracks().forEach((track) => track.stop());
        await audioContext.close();
        return false;
      }
      workletNode = new AudioWorkletNode(audioContext, WALKIE_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        channelCount: 1,
      });
      resources = {
        audioContext,
        mediaStream,
        sourceNode,
        analyserNode,
        workletNode,
        animationFrameId: null,
      };
      const activeResources = resources;
      const streamId = crypto.randomUUID();
      let nextFrameId = 0;
      workletNode.port.onmessage = (event: MessageEvent<unknown>): void => {
        if (
          resourcesRef.current !== activeResources ||
          !socket.connected ||
          !isWalkieAudioFrame(event.data)
        )
          return;
        const metadata = createWalkieFrameMetadata(
          streamId,
          nextFrameId,
          sampleRate,
          event.data.audioData.length,
        );
        nextFrameId += 1;
        socket.emit("audio_stream", metadata, event.data.audioData);
      };
      resourcesRef.current = resources;
      sourceNode.connect(analyserNode);
      analyserNode.connect(workletNode);
      await audioContext.resume();
      if (
        !mountedRef.current ||
        generationRef.current !== generation ||
        resourcesRef.current !== resources ||
        !socket.connected
      ) {
        if (resourcesRef.current === resources) {
          resourcesRef.current = null;
          await releaseWalkieResources(resources);
        }
        return false;
      }
      const levelData = new Uint8Array(analyserNode.frequencyBinCount);
      const updateLevel = (): void => {
        if (resourcesRef.current !== activeResources) return;
        analyserNode?.getByteFrequencyData(levelData);
        setAudioLevel(averageAudioLevel(levelData));
        activeResources.animationFrameId = requestAnimationFrame(updateLevel);
      };
      activeResources.animationFrameId = requestAnimationFrame(updateLevel);
      setIsActive(true);
      setIsStarting(false);
      onLog?.("Walkie-talkie started", "success");
      return true;
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : "Failed to start walkie-talkie";
      if (resources && resourcesRef.current === resources) {
        resourcesRef.current = null;
        await releaseWalkieResources(resources);
      } else if (!resources) {
        await releasePartialWalkieResources(
          mediaStream,
          audioContext,
          sourceNode,
          analyserNode,
          workletNode,
        );
      }
      if (mountedRef.current && generationRef.current === generation) {
        setError(message);
        setIsActive(false);
        setIsStarting(false);
        onLog?.(message, "error");
      }
      return false;
    } finally {
      startPendingRef.current = false;
      if (
        mountedRef.current &&
        generationRef.current === generation &&
        resourcesRef.current === null
      )
        setIsStarting(false);
    }
  }, [enabled, onLog, socket]);

  useEffect(() => {
    if (!enabled || !socket?.connected) void stop();
  }, [enabled, socket?.connected, stop]);

  useEffect(
    () => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        void stop();
      };
    },
    [stop],
  );

  return { isActive, isStarting, audioLevel, error, start, stop };
}
