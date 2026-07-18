import { useEffect, useState } from "react";
import type { RecordingSessionStatus } from "@robo-fleet/shared/types";

function isLiveState(status?: RecordingSessionStatus): boolean {
  return status?.state === "recording" || status?.state === "stopping";
}

/**
 * Keeps the active recording display moving between backend status events.
 * Backend duration remains authoritative whenever the session is not live.
 */
export function useRecordingElapsed(status?: RecordingSessionStatus): number {
  const [elapsedMs, setElapsedMs] = useState(() => status?.duration_ms ?? 0);

  useEffect(() => {
    const baseDurationMs = status?.duration_ms ?? 0;
    setElapsedMs(baseDurationMs);

    if (!isLiveState(status)) {
      return undefined;
    }

    const anchor = performance.now();
    const updateElapsed = () => {
      setElapsedMs(Math.max(0, baseDurationMs + performance.now() - anchor));
    };
    const timer = window.setInterval(updateElapsed, 1_000);

    return () => window.clearInterval(timer);
  }, [status?.recording_id, status?.state, status?.duration_ms]);

  return elapsedMs;
}
