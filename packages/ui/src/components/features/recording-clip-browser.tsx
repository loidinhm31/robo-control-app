import { RefreshCw, Trash2, Video, LoaderCircle } from "lucide-react";
import type { RecordingClip } from "@robo-fleet/shared/types";

interface RecordingClipBrowserProps {
  clips: RecordingClip[];
  roverFilter: string;
  roverIds: string[];
  loading: boolean;
  error: string | null;
  selectedClipId: string | null;
  onFilterChange: (entityId: string) => void;
  onRefresh: () => void;
  onSelect: (clip: RecordingClip) => void;
  onDelete: (clip: RecordingClip, trigger: HTMLButtonElement) => void;
  deletingRecordingId: string | null;
}

function formatDuration(durationMs: number): string {
  const seconds = Math.floor(durationMs / 1000);
  return `${Math.floor(seconds / 60)}m ${(seconds % 60).toString().padStart(2, "0")}s`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RecordingClipBrowser({
  clips,
  roverFilter,
  roverIds,
  loading,
  error,
  selectedClipId,
  onFilterChange,
  onRefresh,
  onSelect,
  onDelete,
  deletingRecordingId,
}: RecordingClipBrowserProps) {
  return (
    <section className="glass-card rounded-lg border-l-4 border-syntax-purple p-4" aria-labelledby="recording-clips-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><Video className="h-5 w-5 text-syntax-purple" aria-hidden="true" /><h2 id="recording-clips-heading" className="font-mono text-sm font-bold text-syntax-purple">finalized_clips</h2></div>
        <div className="flex items-center gap-2">
          <label htmlFor="recording-rover-filter" className="sr-only">Filter clips by rover</label>
          <select id="recording-rover-filter" value={roverFilter} onChange={(event) => onFilterChange(event.target.value)} className="glass-input min-h-11 font-mono text-xs">
            <option value="">all rovers</option>
            {roverIds.map((roverId) => <option key={roverId} value={roverId}>{roverId}</option>)}
          </select>
          <button type="button" onClick={onRefresh} disabled={loading} className="btn-secondary min-h-11 px-3" aria-label="Refresh finalized clips" title="Refresh finalized clips">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          </button>
        </div>
      </div>
      {error && <p className="mt-3 text-xs text-syntax-red" role="alert">{error}</p>}
      {loading ? <p className="py-10 text-center font-mono text-xs text-slate-500">{"// loading clips..."}</p> : clips.length === 0 ? <p className="py-10 text-center font-mono text-xs text-slate-500">{"// no finalized clips"}</p> : (
        <div className="mt-4 space-y-2">
          {clips.map((clip) => <article key={clip.recording_id} className={`w-full rounded border p-3 transition-colors ${selectedClipId === clip.recording_id ? "border-syntax-cyan bg-slate-900" : "border-slate-700 bg-slate-950/50"}`}>
            <button type="button" onClick={() => onSelect(clip)} className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-syntax-cyan" aria-label={`Select recording ${clip.relative_path}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs"><span className="truncate text-slate-100">{clip.relative_path}</span><span className="text-syntax-green">[FINALIZED]</span></div>
              <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px] text-slate-500 sm:grid-cols-4"><span>{clip.entity_id}</span><span>{formatDuration(clip.duration_ms)}</span><span>{formatBytes(clip.bytes_written)}</span><span>{clip.video_codec}/{clip.audio_codec}</span></div>
            </button>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={(event) => onDelete(clip, event.currentTarget)} disabled={deletingRecordingId !== null} className="btn-destructive min-h-11 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-syntax-red" aria-label={`Delete recording ${clip.relative_path}`}>
                {deletingRecordingId === clip.recording_id ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </article>)}
        </div>
      )}
    </section>
  );
}
