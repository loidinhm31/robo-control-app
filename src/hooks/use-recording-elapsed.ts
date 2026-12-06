import { useEffect, useState } from "react";
import type { RecordingSessionStatus } from "../shared/types";


/**
 * Keeps the active recording display moving between backend status events.
 * Backend duration remains authoritative whenever the session is not live.
 */
export function useRecordingElapsed(status?: RecordingSessionStatus): number {
  const [elapsedMs, setElapsedMs] = useState(() => status?.duration_ms ?? 0);
  const recordingId = status?.recording_id;
  const isLive = status?.state === "recording" || status?.state === "stopping";
  const baseDurationMs = status?.duration_ms ?? 0;

  useEffect(() => {
    setElapsedMs(baseDurationMs);

    if (!isLive) {
      return undefined;
    }

    const anchor = performance.now();
    const updateElapsed = () => {
      setElapsedMs(Math.max(0, baseDurationMs + performance.now() - anchor));
    };
    const timer = window.setInterval(updateElapsed, 1_000);

    return () => window.clearInterval(timer);
  }, [recordingId, isLive, baseDurationMs]);

  return elapsedMs;
}
