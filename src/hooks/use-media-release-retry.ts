import { useEffect, useRef } from "react";
import {
  MEDIA_RELEASE_RETRY_DELAYS_MS,
  MEDIA_RELEASE_UNCONFIRMED_MS,
  type MediaControlState,
} from "../lib";

export function useMediaReleaseRetry(
  state: MediaControlState,
  ready: boolean,
  onRetry: () => void,
  onUnconfirmed: () => void,
): void {
  const retryRef = useRef(onRetry);
  const unconfirmedRef = useRef(onUnconfirmed);
  retryRef.current = onRetry;
  unconfirmedRef.current = onUnconfirmed;

  useEffect(() => {
    if (state !== "stopping" || !ready) return;

    const retryTimers = MEDIA_RELEASE_RETRY_DELAYS_MS.map((delayMs) =>
      window.setTimeout(() => retryRef.current(), delayMs),
    );
    const unconfirmedTimer = window.setTimeout(
      () => unconfirmedRef.current(),
      MEDIA_RELEASE_UNCONFIRMED_MS,
    );

    return () => {
      for (const timer of retryTimers) window.clearTimeout(timer);
      window.clearTimeout(unconfirmedTimer);
    };
  }, [ready, state]);
}
