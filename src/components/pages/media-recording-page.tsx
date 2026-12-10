import { useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  FleetStatus,
  PowerStateSnapshot,
  RecordingClip,
  ServerToClientEvents,
} from "../../shared/types";
import { isRoverInteractive, powerModeLabel } from "../../lib";
import {
  RecordingClipBrowser,
  RecordingOutputPathControl,
  RecordingPlaybackPanel,
  RecordingSessionControl,
  recordingDirectoryError,
} from "../features";
import { ConfirmationDialog } from "../molecules";
import { selectRecordingStatusForEntity, useRecordingStore, type UseRecordingStoreResult } from "../../hooks";

type RecordingPageSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface MediaRecordingPageProps {
  socket: RecordingPageSocket | null;
  playbackOrigin: string;
  isConnected: boolean;
  isAuthenticated: boolean;
  fleetStatus: FleetStatus | null;
  recordingStore?: UseRecordingStoreResult;
  powerSnapshotsByEntity?: ReadonlyMap<string, PowerStateSnapshot>;
}

export function MediaRecordingPage({ socket, playbackOrigin, isConnected, isAuthenticated, fleetStatus, recordingStore: providedStore, powerSnapshotsByEntity }: MediaRecordingPageProps) {
  const [outputDirectory, setOutputDirectory] = useState("manual");
  const [roverFilter, setRoverFilter] = useState("");
  const [selectedClip, setSelectedClip] = useState<RecordingClip | null>(null);
  const [playbackLoading, setPlaybackLoading] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [playbackTick, setPlaybackTick] = useState(0);
  const [deletingRecordingId, setDeletingRecordingId] = useState<string | null>(null);
  const [pendingDeleteClip, setPendingDeleteClip] = useState<RecordingClip | null>(null);
  const playbackFailureRecordingIdRef = useRef<string | null>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const localRecordingStore = useRecordingStore(socket, isAuthenticated, !providedStore);
  const {
    state: recordingState,
    startRecording,
    stopRecording,
    deleteRecording,
    requestClipList,
    requestPlaybackTicket,
    clearTicket,
    clearError,
  } = providedStore ?? localRecordingStore;
  const statusMap = recordingState.statuses;
  const roverIds = useMemo(() => {
    const ids = new Set(fleetStatus?.fleet_roster ?? []);
    for (const status of statusMap.values()) ids.add(status.entity_id);
    return [...ids].sort();
  }, [fleetStatus?.fleet_roster, statusMap]);
  const selectedEntityId = fleetStatus?.selected_entity ?? roverIds[0] ?? null;
  const visibleClips = useMemo(() => {
    if (!roverFilter) return recordingState.clips;
    return recordingState.clips.filter((clip) => clip.entity_id === roverFilter);
  }, [roverFilter, recordingState.clips]);
  const selectedTicket = selectedClip ? recordingState.tickets.get(selectedClip.recording_id) ?? null : null;
  const ticketExpiresAt = selectedTicket?.expires_at_ms;
  const ticketIsValid = ticketExpiresAt !== undefined && ticketExpiresAt > Date.now();

  useEffect(() => {
    if (!selectedClip || playbackFailureRecordingIdRef.current === selectedClip.recording_id || (selectedTicket && ticketIsValid) || !isAuthenticated || playbackError) return;
    let cancelled = false;
    setPlaybackLoading(true);
    setPlaybackError(null);
    void requestPlaybackTicket(selectedClip.recording_id).catch((error: unknown) => {
      if (!cancelled) setPlaybackError(error instanceof Error ? error.message : "playback unavailable");
    }).finally(() => {
      if (!cancelled) setPlaybackLoading(false);
    });
    return () => { cancelled = true; };
  }, [isAuthenticated, playbackError, playbackTick, requestPlaybackTicket, selectedClip, selectedTicket, ticketIsValid]);

  useEffect(() => {
    if (ticketExpiresAt === undefined || !ticketIsValid) return;
    const timer = window.setTimeout(() => setPlaybackTick((value) => value + 1), Math.max(0, ticketExpiresAt - Date.now()) + 1);
    return () => window.clearTimeout(timer);
  }, [ticketExpiresAt, ticketIsValid]);

  useEffect(() => {
    if (isAuthenticated) return;
    setSelectedClip(null);
    setPlaybackError(null);
  }, [isAuthenticated]);

  useEffect(() => {
    if (recordingState.deletedRecordingId || recordingState.deleteError) setDeletingRecordingId(null);
    if (recordingState.deletedRecordingId && selectedClip?.recording_id === recordingState.deletedRecordingId) {
      clearTicket(recordingState.deletedRecordingId);
      setSelectedClip(null);
      setPlaybackError(null);
    }
  }, [clearTicket, recordingState.deleteError, recordingState.deletedRecordingId, selectedClip]);

  const handleStart = (entityId: string) => {
    if (!isConnected || !isAuthenticated || recordingDirectoryError(outputDirectory)) return;
    const requestId = startRecording(entityId, outputDirectory.trim());
    if (!requestId) return;
  };

  const handleStop = (recordingId: string, entityId: string) => {
    stopRecording(recordingId, entityId);
  };

  const handleDelete = () => {
    if (!pendingDeleteClip) return;
    const clip = pendingDeleteClip;
    setPendingDeleteClip(null);
    if (deleteRecording(clip.recording_id)) setDeletingRecordingId(clip.recording_id);
  };

  const statuses = useMemo(() => {
    return roverIds.map((entityId) => ({ entityId, status: selectRecordingStatusForEntity(statusMap.values(), entityId) }));
  }, [roverIds, statusMap]);

  const refreshClips = () => {
    requestClipList({ entity_id: roverFilter || null });
  };

  return (
    <main className="space-y-4" data-testid="media-recording-page">
      <div className="glass-card rounded-lg border-b-2 border-syntax-cyan/40 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="font-mono text-xs text-slate-500">{"// manual fleet media"}</p><h1 className="font-mono text-xl font-bold text-syntax-cyan">RECORDING_CONTROL</h1></div><p className="font-mono text-xs text-slate-500">new sessions target: <span className="text-syntax-orange">{selectedEntityId ?? "none"}</span></p></div>
      </div>
      <RecordingOutputPathControl value={outputDirectory} onChange={setOutputDirectory} disabled={!isAuthenticated} />
      <section aria-labelledby="active-recordings-heading"><div className="mb-3 flex items-center justify-between"><h2 id="active-recordings-heading" className="font-mono text-sm font-bold text-syntax-green">active_sessions</h2><span className="font-mono text-xs text-slate-500">{isAuthenticated ? "signed-in" : "sign-in required"}</span></div><div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{statuses.length === 0 ? <p className="col-span-full rounded border border-slate-700 p-6 text-center font-mono text-xs text-slate-500">{"// no active rovers"}</p> : statuses.map(({ entityId, status }) => {
        const entityPowerMode = powerSnapshotsByEntity?.get(entityId)?.mode ?? null;
        const entityInteractive = isRoverInteractive(entityPowerMode);
        const disabledReason = !entityInteractive
          ? `Start disabled in ${powerModeLabel(entityPowerMode)} mode; clip playback remains available.`
          : null;
        return <RecordingSessionControl key={entityId} entityId={entityId} status={status} pending={recordingState.pendingSessions.has(entityId)} canStart={Boolean(isConnected && isAuthenticated && selectedEntityId === entityId && !recordingDirectoryError(outputDirectory) && entityInteractive)} disabledReason={disabledReason} onStart={() => handleStart(entityId)} onStop={() => status?.recording_id && handleStop(status.recording_id, entityId)} />;
      })}</div></section>
      {recordingState.error && <p className="rounded border border-syntax-red/50 bg-syntax-red/10 p-3 font-mono text-xs text-syntax-red" role="alert">{recordingState.error}<button type="button" onClick={clearError} className="ml-3 underline">dismiss</button></p>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <RecordingClipBrowser clips={visibleClips} roverFilter={roverFilter} roverIds={roverIds} loading={recordingState.clipListState === "loading"} error={recordingState.clipListError ?? recordingState.deleteError} selectedClipId={selectedClip?.recording_id ?? null} deletingRecordingId={deletingRecordingId} onFilterChange={(entityId) => { setRoverFilter(entityId); requestClipList({ entity_id: entityId || null }); }} onRefresh={refreshClips} onSelect={(clip) => { playbackFailureRecordingIdRef.current = null; setSelectedClip(clip); setPlaybackError(null); }} onDelete={(clip, trigger) => { deleteTriggerRef.current = trigger; setPendingDeleteClip(clip); }} />
        <RecordingPlaybackPanel clip={selectedClip} ticket={ticketIsValid ? selectedTicket : null} playbackOrigin={playbackOrigin} loading={playbackLoading} error={playbackError} onRequest={() => { if (selectedClip) { playbackFailureRecordingIdRef.current = null; clearTicket(selectedClip.recording_id); } setPlaybackError(null); setPlaybackTick((value) => value + 1); }} onPlaybackReady={() => setPlaybackError(null)} onPlaybackError={() => { if (selectedClip) { playbackFailureRecordingIdRef.current = selectedClip.recording_id; clearTicket(selectedClip.recording_id); } setPlaybackError("playback ticket expired or media is unavailable"); }} />
      </div>
      <ConfirmationDialog open={Boolean(pendingDeleteClip)} onOpenChange={(open) => { if (!open) setPendingDeleteClip(null); }} onCloseAutoFocus={(event) => { event.preventDefault(); deleteTriggerRef.current?.focus(); }} title="Delete recording?" description={`Delete ${pendingDeleteClip?.relative_path ?? "this recording"} permanently? This cannot be undone.`} confirmLabel="Delete permanently" onConfirm={handleDelete} />
    </main>
  );
}
