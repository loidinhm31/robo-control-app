import { AlertTriangle, Film, LoaderCircle, RotateCcw } from "lucide-react";
import type { RecordingClip, RecordingPlaybackTicketResult } from "@robo-fleet/shared/types";

interface RecordingPlaybackPanelProps {
  clip: RecordingClip | null;
  ticket: RecordingPlaybackTicketResult | null;
  playbackOrigin: string;
  loading: boolean;
  error: string | null;
  onRequest: () => void;
  onPlaybackReady: () => void;
  onPlaybackError: () => void;
}

function safeTicketUrl(url: string | undefined, playbackOrigin: string): string | undefined {
  if (!url || !url.startsWith("/") || url.startsWith("//") || url.includes("\\") || url.includes("\0")) return undefined;
  try {
    const origin = new URL(playbackOrigin);
    if (origin.protocol !== "http:" && origin.protocol !== "https:") return undefined;
    return new URL(url, origin.origin).href;
  } catch {
    return undefined;
  }
}

export function RecordingPlaybackPanel({ clip, ticket, playbackOrigin, loading, error, onRequest, onPlaybackReady, onPlaybackError }: RecordingPlaybackPanelProps) {
  const source = safeTicketUrl(ticket?.url, playbackOrigin);
  return (
    <section className="glass-card rounded-lg border-l-4 border-syntax-orange p-4" aria-labelledby="recording-playback-heading">
      <div className="flex items-center gap-2"><Film className="h-5 w-5 text-syntax-orange" aria-hidden="true" /><h2 id="recording-playback-heading" className="font-mono text-sm font-bold text-syntax-orange">playback</h2></div>
      {!clip ? <div className="flex min-h-64 items-center justify-center text-center font-mono text-xs text-slate-500">{"// select a finalized clip to play"}</div> : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-xs"><div><dt className="text-slate-500">rover</dt><dd className="truncate text-slate-200">{clip.entity_id}</dd></div><div><dt className="text-slate-500">format</dt><dd className="text-syntax-cyan">MP4 / H.264 + AAC</dd></div><div className="col-span-2"><dt className="text-slate-500">clip</dt><dd className="truncate text-slate-200" title={clip.relative_path}>{clip.relative_path}</dd></div></dl>
          {source ? <video className="mt-4 aspect-video w-full rounded border border-slate-700 bg-black" controls preload="metadata" src={source} onLoadedMetadata={onPlaybackReady} onError={onPlaybackError} data-testid="recording-playback-video">Your browser cannot play this recording.</video> : <div className="mt-4 flex aspect-video items-center justify-center rounded border border-slate-700 bg-black/60 text-center font-mono text-xs text-slate-500" role={loading ? undefined : "alert"}>{loading ? <span className="inline-flex items-center gap-2"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> loading playback...</span> : <span className="inline-flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-syntax-yellow" aria-hidden="true" /> {error ?? "playback unavailable"}</span>}</div>}
          <button type="button" onClick={onRequest} disabled={loading} className="btn-secondary mt-3 flex min-h-11 w-full items-center justify-center gap-2 font-mono text-xs"><RotateCcw className="h-4 w-4" aria-hidden="true" /> {source ? "REFRESH TICKET" : "REQUEST PLAYBACK"}</button>
        </>
      )}
    </section>
  );
}
