"use client";

import { useCallback, useMemo } from "react";
import type { InfrastructureIntelligenceReport } from "@/types/intelligence";
import { getEnvironmentAffectedStationIds } from "@/lib/simulation/environment/effects";
import { getGroundConnectivityHighlight } from "@/lib/simulation/network/connectivityHighlight";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { GroundStationMarker } from "./GroundStationMarker";
import { getRecoveryHighlights } from "./stateVisuals";

/**
 * Renders ground-station markers from the engine's simulation state. Marker
 * positions come from geodetic coordinates converted through the shared
 * geodetic → ECI → scene transform chain. Layer toggles only affect visibility.
 */
export function GroundStationLayer({ intelligenceReport = null }: { intelligenceReport?: InfrastructureIntelligenceReport | null }) {
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const links = useSimulationStore((state) => state.simulationState.links);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const highlightAffected = useInterfaceStore((state) => state.highlightAffected);
  const analysisHighlight = useInterfaceStore((state) => state.analysisHighlight);
  const layers = useInterfaceStore((state) => state.layerVisibility);
  const eventHistory = useSimulationStore((state) => state.simulationState.eventHistory);
  const environmentalEffects = useSimulationStore((state) => state.simulationState.environmentalEffects);

  const analysisNodeKeys = useMemo(
    () => new Set(analysisHighlight?.nodeKeys ?? []),
    [analysisHighlight],
  );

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

  const connectivity = useMemo(() => {
    if (!layers.networkConnectivity) {
      return { satelliteIds: new Set<string>(), groundStationIds: new Set<string>() };
    }
    return getGroundConnectivityHighlight(satellites, groundStations, links);
  }, [layers.networkConnectivity, satellites, groundStations, links]);

  const environmentalStationIds = useMemo(() => {
    if (!layers.environmentalEffects) return new Set<string>();
    return getEnvironmentAffectedStationIds(environmentalEffects, groundStations);
  }, [layers.environmentalEffects, environmentalEffects, groundStations]);

  const recoveredNodeKeys = useMemo(
    () => (layers.environmentalEffects ? getRecoveryHighlights(eventHistory).nodeKeys : new Set<string>()),
    [layers.environmentalEffects, eventHistory],
  );

  const handleSelect = useCallback(
    (stationId: string): void => {
      selectEntity({ kind: "ground-station", id: stationId });
      setInspectorTab("inspect");
    },
    [selectEntity, setInspectorTab],
  );

  const selectedStationId =
    selectedEntity?.kind === "ground-station" ? selectedEntity.id : null;

  const showAnalytical = layers.analyticalHighlights;

  const criticalNodeKeys = useMemo(() => {
    if (!layers.criticalInfrastructure || intelligenceReport === null) return new Set<string>();
    return new Set(
      intelligenceReport.criticality.nodes
        .filter(
          (entry) =>
            entry.singlePointOfFailure ||
            entry.measures.articulationPoint ||
            entry.measures.removalScore >= 0.25,
        )
        .map((entry) => entry.key),
    );
  }, [layers.criticalInfrastructure, intelligenceReport]);

  const vulnerableNodeKeys = useMemo(() => {
    if (!layers.vulnerableInfrastructure || intelligenceReport === null) return new Set<string>();
    return new Set(
      intelligenceReport.vulnerabilities.vulnerabilities
        .filter((vulnerability) => vulnerability.severity !== "low")
        .flatMap((vulnerability) => vulnerability.affectedNodeKeys),
    );
  }, [layers.vulnerableInfrastructure, intelligenceReport]);

  if (!layers.groundStationMarkers) {
    return null;
  }

  return (
    <group name="ground-stations">
      {groundStations.map((station) => {
        if (!layers.failedInfrastructure && station.status === "offline") {
          return null;
        }
        return (
          <GroundStationMarker
            key={station.id}
            station={station}
            selected={selectedStationId === station.id}
            affected={showAnalytical && affectedNodeKeys.has(`ground-station:${station.id}`)}
            analysisHighlightColor={
              showAnalytical && analysisNodeKeys.has(`ground-station:${station.id}`)
                ? (analysisHighlight?.color ?? null)
                : null
            }
            connectivityHighlighted={connectivity.groundStationIds.has(station.id)}
            environmentalAffected={environmentalStationIds.has(station.id)}
            recovered={recoveredNodeKeys.has(`ground-station:${station.id}`)}
            criticalInfrastructure={criticalNodeKeys.has(`ground-station:${station.id}`)}
            vulnerableInfrastructure={vulnerableNodeKeys.has(`ground-station:${station.id}`)}
            onSelect={handleSelect}
          />
        );
      })}
    </group>
  );
}
