export type MediaControlState = "off" | "on" | "stopping" | "unconfirmed";

export const MEDIA_RELEASE_RETRY_DELAYS_MS = [250, 600] as const;
export const MEDIA_RELEASE_UNCONFIRMED_MS = 1_200;

export function isMediaReleasePending(state: MediaControlState): boolean {
  return state === "stopping" || state === "unconfirmed";
}
