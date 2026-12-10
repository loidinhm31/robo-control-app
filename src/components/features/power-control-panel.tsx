import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Clock,
  LoaderCircle,
  Moon,
  Power,
  PowerOff,
  Radio,
  Sun,
  X,
} from "lucide-react";
import {
  DEFAULT_STANDBY_CYCLE_INTERVAL_SECS,
  MAX_STANDBY_CYCLE_INTERVAL_SECS,
  MIN_STANDBY_CYCLE_INTERVAL_SECS,
  type CommandRejectedPayload,
  type PowerMode,
  type PowerStateSnapshot,
} from "../../shared/types";
import {
  formatCountdownMs,
  validateCycleIntervalSeconds,
} from "../../lib/power-state";
import { StatusBadge, type StatusVariant } from "../atoms";

export interface PowerControlPanelProps {
  entityId: string | null;
  selectedEntityId: string | null;
  snapshot: PowerStateSnapshot | null;
  isConnected: boolean;
  isAuthenticated: boolean;
  isPending: boolean;
  lastError: string | null;
  lastRejectedCommand: CommandRejectedPayload | null;
  onSetLightSleep: () => boolean;
  onSetStandby: (cycleIntervalSeconds?: number) => boolean;
  onWake: () => boolean;
  onSetCycleInterval: (seconds: number, targetEntityId?: string) => boolean;
  onClearError?: () => void;
  className?: string;
}

const MODE_BADGE_MAP: Record<
  PowerMode,
  { variant: StatusVariant; label: string; animated?: boolean }
> = {
  active: { variant: "online", label: "ACTIVE" },
  light_sleep: { variant: "warning", label: "LIGHT SLEEP" },
  standby: { variant: "disabled", label: "STANDBY" },
  cycle_clip: { variant: "tracking", label: "CYCLE CLIP", animated: true },
  waking: { variant: "warning", label: "WAKING", animated: true },
  unreachable: { variant: "offline", label: "UNREACHABLE" },
  error: { variant: "warning", label: "ERROR" },
};

const INTERVAL_PRESETS: ReadonlyArray<{ label: string; seconds: number }> = [
  { label: "5m", seconds: 300 },
  { label: "15m", seconds: 900 },
  { label: "30m", seconds: 1800 },
  { label: "1h", seconds: 3600 },
];

export const PowerControlPanel: React.FC<PowerControlPanelProps> = ({
  entityId,
  selectedEntityId,
  snapshot,
  isConnected,
  isAuthenticated,
  isPending,
  lastError,
  lastRejectedCommand,
  onSetLightSleep,
  onSetStandby,
  onWake,
  onSetCycleInterval,
  onClearError,
  className = "",
}) => {
  const mode = snapshot?.mode ?? null;
  const activeIntervalSecs =
    snapshot?.cycle_interval_s ?? DEFAULT_STANDBY_CYCLE_INTERVAL_SECS;

  const [intervalInput, setIntervalInput] = useState<string>(() =>
    String(activeIntervalSecs),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setIntervalInput(String(activeIntervalSecs));
  }, [activeIntervalSecs, entityId]);

  const nextCycleAtMs = snapshot?.next_cycle_at_ms ?? null;
  const showCountdown =
    (mode === "standby" || mode === "cycle_clip") && nextCycleAtMs !== null;

  useEffect(() => {
    if (!showCountdown) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [nextCycleAtMs, showCountdown]);

  const badgeConfig = mode
    ? MODE_BADGE_MAP[mode]
    : { variant: "offline" as StatusVariant, label: "AWAITING STATE" };

  const isSelectedRover = Boolean(
    entityId && selectedEntityId && entityId === selectedEntityId,
  );
  const oq1Mismatch = Boolean(entityId && entityId !== selectedEntityId);
  const canOperatePower =
    isConnected && isAuthenticated && isSelectedRover && !isPending;
  const canConfigureInterval =
    isConnected && isAuthenticated && Boolean(entityId) && !isPending;

  const lightSleepDisabled =
    !canOperatePower ||
    mode === "light_sleep" ||
    mode === "standby" ||
    mode === "cycle_clip" ||
    mode === "waking";
  const standbyDisabled =
    !canOperatePower ||
    mode === "standby" ||
    mode === "cycle_clip" ||
    mode === "waking";
  const wakeDisabled = !canOperatePower || mode === "active";

  const parsedInterval = Number(intervalInput.trim());
  const intervalError =
    intervalInput.trim() === ""
      ? "Enter cycle interval in seconds."
      : validateCycleIntervalSeconds(parsedInterval);

  const handleApplyInterval = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canConfigureInterval || intervalError) return;
    onSetCycleInterval(parsedInterval, entityId ?? undefined);
  };

  const handlePresetClick = (seconds: number) => {
    setIntervalInput(String(seconds));
    if (!canConfigureInterval) return;
    onSetCycleInterval(seconds, entityId ?? undefined);
  };

  const snapshotError = snapshot?.last_error ?? null;
  const hasAlert = Boolean(lastError || snapshotError || lastRejectedCommand);

  return (
    <section
      className={`glass-card rounded-lg border-l-4 border-syntax-orange p-4 space-y-3 ${className}`}
      aria-labelledby="power-control-heading"
      aria-busy={isPending}
      data-testid="power-control-panel"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Power className="h-4 w-4 text-syntax-orange" aria-hidden="true" />
          <h2
            id="power-control-heading"
            className="font-mono text-sm font-bold text-syntax-orange"
          >
            POWER_CONTROL
          </h2>
          <span
            className="rounded border border-slate-700 bg-slate-900/70 px-2 py-0.5 font-mono text-xs text-syntax-cyan"
            data-testid="power-entity-id"
          >
            {entityId ?? "none"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {oq1Mismatch && (
            <span
              className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300"
              data-testid="power-oq1-badge"
              title={`Power sleep/standby/wake only support selected rover (${selectedEntityId ?? "none"})`}
            >
              Selected rover only (OQ1)
            </span>
          )}
          <div data-testid="power-mode-badge">
            <StatusBadge
              variant={badgeConfig.variant}
              label={badgeConfig.label}
              animated={badgeConfig.animated}
            />
          </div>
        </div>
      </div>

      {/* Mode action buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={onSetLightSleep}
          disabled={lightSleepDisabled}
          className="btn-warning flex min-h-10 items-center justify-center gap-2 font-mono text-xs disabled:cursor-not-allowed disabled:opacity-40"
          data-testid="power-light-sleep-btn"
        >
          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          Light Sleep
        </button>

        <button
          type="button"
          onClick={() => onSetStandby()}
          disabled={standbyDisabled}
          className="btn-secondary flex min-h-10 items-center justify-center gap-2 font-mono text-xs disabled:cursor-not-allowed disabled:opacity-40"
          data-testid="power-standby-btn"
        >
          <PowerOff className="h-3.5 w-3.5" aria-hidden="true" />
          Standby
        </button>

        <button
          type="button"
          onClick={onWake}
          disabled={wakeDisabled}
          className="btn-success flex min-h-10 items-center justify-center gap-2 font-mono text-xs disabled:cursor-not-allowed disabled:opacity-40"
          data-testid="power-wake-btn"
        >
          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
          Wake
        </button>
      </div>

      {/* Pending / transition indicator */}
      {isPending && (
        <div
          className="flex items-center gap-2 rounded border border-syntax-blue/40 bg-syntax-blue/10 px-3 py-2 font-mono text-xs text-syntax-cyan"
          role="status"
          aria-live="polite"
          data-testid="power-pending-indicator"
        >
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>Power transition pending — waiting for server confirmation...</span>
        </div>
      )}

      {/* Standby countdown & cycle clip indicator */}
      {(showCountdown || mode === "cycle_clip") && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded border border-slate-700/80 bg-slate-900/60 px-3 py-2 font-mono text-xs">
          {showCountdown && nextCycleAtMs !== null && (
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-slate-400">
                <Clock className="h-3.5 w-3.5 text-syntax-cyan" aria-hidden="true" />
                next_cycle
              </span>
              <span
                className="font-bold text-syntax-cyan"
                data-testid="power-next-cycle-countdown"
              >
                {formatCountdownMs(nextCycleAtMs - nowMs)}
              </span>
            </div>
          )}

          {mode === "cycle_clip" && (
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-cyan-300">
                <Radio className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                Cycle clip recording active
              </span>
              <span
                className="truncate text-syntax-orange"
                data-testid="power-cycle-clip-id"
              >
                {snapshot?.active_cycle_id ?? "active"}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Cycle interval configuration (allowed for any roster rover) */}
      <div className="glass-card-light rounded-lg p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
          <span className="text-slate-300">Standby Cycle Interval</span>
          <span
            className="text-syntax-cyan"
            data-testid="power-active-cycle-interval"
          >
            {Math.round(activeIntervalSecs / 60)}m ({activeIntervalSecs}s)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {INTERVAL_PRESETS.map((preset) => {
            const isActive = activeIntervalSecs === preset.seconds;
            return (
              <button
                key={preset.seconds}
                type="button"
                disabled={!canConfigureInterval}
                onClick={() => handlePresetClick(preset.seconds)}
                className={`rounded border px-2.5 py-1 font-mono text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  isActive
                    ? "border-syntax-cyan bg-syntax-cyan/20 text-syntax-cyan"
                    : "border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500"
                }`}
                data-testid={`power-interval-preset-${preset.label}`}
              >
                {preset.label}
              </button>
            );
          })}

          <form
            onSubmit={handleApplyInterval}
            className="ml-auto flex items-center gap-1.5"
          >
            <label htmlFor="power-cycle-interval-input" className="sr-only">
              Cycle interval in seconds (300 to 86400)
            </label>
            <input
              id="power-cycle-interval-input"
              type="number"
              min={MIN_STANDBY_CYCLE_INTERVAL_SECS}
              max={MAX_STANDBY_CYCLE_INTERVAL_SECS}
              step={1}
              value={intervalInput}
              onChange={(event) => setIntervalInput(event.target.value)}
              disabled={!canConfigureInterval}
              className="glass-input w-24 rounded px-2 py-1 text-xs"
              data-testid="power-cycle-interval-input"
            />
            <span className="font-mono text-[11px] text-slate-500">s</span>
            <button
              type="submit"
              disabled={!canConfigureInterval || Boolean(intervalError)}
              className="btn-primary px-2.5 py-1 font-mono text-xs disabled:cursor-not-allowed disabled:opacity-40"
              data-testid="power-cycle-interval-apply"
            >
              Apply
            </button>
          </form>
        </div>

        {intervalError && (
          <p
            className="font-mono text-[11px] text-amber-300"
            data-testid="power-interval-error"
          >
            {intervalError}
          </p>
        )}
      </div>

      {/* Feedback / error / command_rejected alert region */}
      {hasAlert && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded border border-red-500/40 bg-red-500/10 px-3 py-2 font-mono text-xs text-red-200"
          data-testid="power-alert"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-red-400 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              {lastRejectedCommand && (
                <p data-testid="power-rejected-command">
                  Rejected {lastRejectedCommand.command} (
                  {lastRejectedCommand.reason_code}):{" "}
                  {lastRejectedCommand.detail}
                </p>
              )}
              {lastError &&
                lastError !== lastRejectedCommand?.detail && (
                  <p data-testid="power-last-error">{lastError}</p>
                )}
              {snapshotError && snapshotError !== lastError && (
                <p data-testid="power-snapshot-error">{snapshotError}</p>
              )}
            </div>
          </div>
          {onClearError && (lastError || lastRejectedCommand) && (
            <button
              type="button"
              onClick={onClearError}
              className="rounded p-0.5 text-red-300 hover:bg-red-500/20"
              aria-label="Dismiss power error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </section>
  );
};

export default PowerControlPanel;
