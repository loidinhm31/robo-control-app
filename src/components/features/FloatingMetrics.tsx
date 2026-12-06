import React, { useState } from "react";
import { Activity, ChevronUp, Cpu, HardDrive, Pause, Play, X, Zap } from "lucide-react";
import type { ResourceSnapshot } from "../../shared/types";
import { StatPanel } from "../molecules";
import {
  formatMetricValue, formatRoverLabel, getCpuTextColor, getMaxMetricValue,
  getMemoryPercent, getMetricBarColor, getNodeMetricValue, resolveActiveRoverKey,
  type TabType,
} from "./floating-metrics-helpers";

export interface PerformanceControlEmitter {
  emit(event: "performance_control", payload: { enabled: boolean }): unknown;
}

interface FloatingMetricsProps {
  metrics: Map<string, ResourceSnapshot>;
  socket: PerformanceControlEmitter | null;
}

export const FloatingMetrics: React.FC<FloatingMetricsProps> = ({ metrics, socket }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMonitoringEnabled, setIsMonitoringEnabled] = useState(true);
  const [activeTab, setActiveTab] = useState<TabType>("cpu");
  const [selectedRover, setSelectedRover] = useState<string | null>(null);

  const toggleMonitoring = () => {
    if (!socket) return;
    const newState = !isMonitoringEnabled;
    socket.emit("performance_control", { enabled: newState });
    setIsMonitoringEnabled(newState);
  };

  const activeRoverKey = resolveActiveRoverKey(metrics, selectedRover);
  const currentMetrics = activeRoverKey ? (metrics.get(activeRoverKey) ?? null) : null;
  const totalCpuPercent = currentMetrics?.cpu_usage_percent ?? 0;
  const totalMemPercent = currentMetrics ? getMemoryPercent(currentMetrics) : 0;

  if (!isExpanded) {
    return (
      <div className="fixed bottom-6 left-6 z-50">
        <button
          type="button"
          aria-label="Open system metrics"
          data-testid="floating-metrics-toggle"
          onClick={() => setIsExpanded(true)}
          className="group relative flex items-center gap-2.5 px-4 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-full shadow-2xl border border-blue-500/40 glow-fab transition-all duration-300 hover:scale-105 cursor-pointer"
        >
          <Activity className="w-5 h-5 animate-pulse" />
          {currentMetrics ? (
            <div className="flex items-center gap-3 font-mono text-sm font-bold">
              <span className={getCpuTextColor(totalCpuPercent)}>{totalCpuPercent.toFixed(0)}%</span>
              <span className="text-cyan-300">{totalMemPercent.toFixed(0)}%</span>
            </div>
          ) : (
            <span className="text-sm font-semibold">Metrics</span>
          )}
          {metrics.size > 1 && <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">{metrics.size} robots</span>}
          <ChevronUp className="w-4 h-4 opacity-60" />
        </button>
      </div>
    );
  }

  const maxNodeValue = getMaxMetricValue(currentMetrics, activeTab);
  const nodeEntries = currentMetrics
    ? Object.entries(currentMetrics.nodes).sort(([a], [b]) => a.localeCompare(b))
    : [];

  return (
    <div
      data-testid="floating-metrics-panel"
      className="fixed bottom-24 sm:bottom-6 left-6 z-50 w-96 max-w-[calc(100vw-3rem)] glass-card-blur bg-slate-900/95 rounded-2xl border border-blue-500/40 shadow-2xl overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 bg-slate-950/70 border-b border-slate-700/80">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-blue-400" />
          <h3 className="font-bold text-slate-100 text-sm">System Metrics</h3>
          {currentMetrics && <span className="text-xs text-slate-400 font-mono">({nodeEntries.length} nodes)</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!socket}
            aria-disabled={!socket}
            aria-label={isMonitoringEnabled ? "Pause monitoring" : "Resume monitoring"}
            title={isMonitoringEnabled ? "Pause Monitoring" : "Resume Monitoring"}
            onClick={toggleMonitoring}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isMonitoringEnabled ? "bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30" : "bg-slate-800 text-slate-400 hover:bg-slate-700"
            }`}
          >
            {isMonitoringEnabled ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            type="button"
            aria-label="Minimize system metrics"
            title="Minimize"
            onClick={() => setIsExpanded(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {metrics.size > 1 && (
        <div className="px-3 py-2 bg-slate-950/70 border-b border-slate-700/80 flex items-center gap-2 overflow-x-auto">
          <span className="text-xs text-slate-400 whitespace-nowrap">Robot:</span>
          {Array.from(metrics.entries()).map(([roverId, snapshot]) => (
            <button
              key={roverId}
              type="button"
              onClick={() => setSelectedRover(roverId)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeRoverKey === roverId ? "bg-blue-600 text-white" : "bg-slate-800/80 text-slate-300 hover:text-slate-100"
              }`}
            >
              {formatRoverLabel(roverId, snapshot)}
            </button>
          ))}
        </div>
      )}

      <div className="p-4 space-y-4 max-h-96 overflow-y-auto">
        {!currentMetrics ? (
          <div className="text-center py-8 text-slate-400 text-sm">
            {isMonitoringEnabled ? "Waiting for metrics..." : "Monitoring paused"}
          </div>
        ) : (
          <>
            {!isMonitoringEnabled && (
              <div
                role="status"
                className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300"
              >
                Monitoring paused
              </div>
            )}
            <StatPanel
              columns={2}
              stats={[
                { label: "CPU", value: `${totalCpuPercent.toFixed(1)}%`, color: "text-blue-400" },
                { label: "Memory", value: `${totalMemPercent.toFixed(0)}%`, color: "text-cyan-300" },
              ]}
            />
            <div className="flex gap-1 p-1 bg-slate-950/70 rounded-lg border border-slate-700/80">
              {(["cpu", "memory"] as TabType[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    activeTab === tab ? "bg-blue-600 text-white shadow-sm" : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70"
                  }`}
                >
                  {tab === "cpu" ? <Cpu className="w-3.5 h-3.5" /> : <HardDrive className="w-3.5 h-3.5" />}
                  <span>{tab === "cpu" ? "CPU" : "MEM"}</span>
                </button>
              ))}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-blue-400" />
                  Node {activeTab === "cpu" ? "CPU" : "MEM"}
                </span>
                <span>{nodeEntries.length} active</span>
              </div>
              <div className="space-y-1.5">
                {nodeEntries.map(([nodeId]) => {
                  const value = getNodeMetricValue(currentMetrics, nodeId, activeTab);
                  const percentage = Math.min(100, (value / maxNodeValue) * 100);
                  const barColor = getMetricBarColor(value, activeTab);
                  return (
                    <div key={nodeId} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-100 truncate max-w-[160px]" title={nodeId}>{nodeId}</span>
                        <span className="font-mono font-semibold text-blue-400">{formatMetricValue(value, activeTab)}</span>
                      </div>
                      <div className="h-2 bg-slate-950/70 rounded-full overflow-hidden">
                        <div className={`h-full ${barColor} transition-all duration-300 rounded-full`} style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
