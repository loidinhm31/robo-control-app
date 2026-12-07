import React from "react";
import { Radio, Server } from "lucide-react";
import type { FleetStatus } from "../../shared/types";

interface FleetSelectorProps {
  fleetStatus: FleetStatus | null;
  globalSelectedEntity?: string | null;
  onSelectRover: (entityId: string) => void;
  className?: string;
}

export const FleetSelector: React.FC<FleetSelectorProps> = ({
  fleetStatus,
  globalSelectedEntity,
  onSelectRover,
  className = "",
}) => {
  if (!fleetStatus) {
    return (
      <div className={`p-4 bg-gray-800/50 rounded-lg ${className}`}>
        <div className="flex items-center gap-2 text-gray-400">
          <Server size={16} />
          <span className="text-sm">Loading fleet status...</span>
        </div>
      </div>
    );
  }

  const handleSelect = (entityId: string) => {
    const canReselectDisplayed = Boolean(
      globalSelectedEntity && globalSelectedEntity !== fleetStatus.selected_entity,
    );
    if (entityId !== fleetStatus.selected_entity || canReselectDisplayed) {
      onSelectRover(entityId);
    }
  };

  return (
    <div className={`p-4 bg-gray-800/50 rounded-lg ${className}`}>
      <div className="flex items-center gap-2 mb-3">
        <Server size={18} className="text-blue-400" />
        <h3 className="text-sm font-semibold text-gray-200">Fleet Control</h3>
        <span className="ml-auto text-xs text-gray-500">
          {fleetStatus.fleet_roster.length} {fleetStatus.fleet_roster.length === 1 ? "rover" : "rovers"}
        </span>
      </div>

      <div className="space-y-2">
        {fleetStatus.fleet_roster.map((entityId) => {
          const isSelected = entityId === fleetStatus.selected_entity;
          return (
            <button
              key={entityId}
              onClick={() => handleSelect(entityId)}
              className={`w-full p-3 rounded-lg transition-all ${
                isSelected
                  ? "bg-blue-600 hover:bg-blue-700 text-white"
                  : "bg-gray-700/50 hover:bg-gray-700 text-gray-300"
              }`}
            >
              {/* Top row: Name and status */}
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Radio
                    size={16}
                    className={isSelected ? "text-white" : "text-gray-400"}
                  />
                  <span className="text-sm font-medium">{entityId}</span>
                </div>

                <div className="flex items-center gap-2">
                  {/* Online status */}
                  {/* Active badge */}
                  {isSelected && (
                    <span className="text-xs bg-white/20 px-2 py-0.5 rounded">
                      Active
                    </span>
                  )}
                </div>
              </div>

            </button>
          );
        })}
      </div>

      {fleetStatus.fleet_roster.length === 0 && (
        <div className="text-center py-4">
          <p className="text-sm text-gray-400">No rovers available</p>
        </div>
      )}

      <div className="mt-3 pt-3 border-t border-gray-700">
        <p className="text-xs text-gray-500">
          Selected rover: <span className="text-gray-300">{fleetStatus.selected_entity}</span>
          {globalSelectedEntity && globalSelectedEntity !== fleetStatus.selected_entity && (
            <span className="ml-2 text-yellow-400">
              (Fleet default: {globalSelectedEntity})
            </span>
          )}
        </p>
      </div>
    </div>
  );
};
