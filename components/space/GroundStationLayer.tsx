"use client";

import { useCallback, useMemo } from "react";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { GroundStationMarker } from "./GroundStationMarker";

/**
 * Renders ground-station markers from the engine's simulation state. Marker
 * positions come from geodetic coordinates converted through the shared
 * geodetic → ECI → scene transform chain.
 */
export function GroundStationLayer() {
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const highlightAffected = useInterfaceStore((state) => state.highlightAffected);
  const eventHistory = useSimulationStore((state) => state.simulationState.eventHistory);

  const affectedNodeKeys = useMemo(() => {
    if (!highlightAffected || eventHistory.length === 0) {
      return new Set<string>();
    }
    const latest = eventHistory[eventHistory.length - 1]!;
    const keys = new Set(latest.affectedNodeKeys);
    if (latest.targetKind === "satellite" || latest.targetKind === "ground-station") {
      keys.add(`${latest.targetKind}:${latest.targetId}`);
    }
    return keys;
  }, [highlightAffected, eventHistory]);

  const handleSelect = useCallback(
    (stationId: string): void => {
      selectEntity({ kind: "ground-station", id: stationId });
    },
    [selectEntity],
  );

  const selectedStationId =
    selectedEntity?.kind === "ground-station" ? selectedEntity.id : null;

  return (
    <group name="ground-stations">
      {groundStations.map((station) => (
        <GroundStationMarker
          key={station.id}
          station={station}
          selected={selectedStationId === station.id}
          affected={affectedNodeKeys.has(`ground-station:${station.id}`)}
          onSelect={handleSelect}
        />
      ))}
    </group>
  );
}
