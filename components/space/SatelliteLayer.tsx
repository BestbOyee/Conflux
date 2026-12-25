"use client";

import { useCallback, useMemo } from "react";
import type { InfrastructureIntelligenceReport } from "@/types/intelligence";
import { getWeatherAffectedSatelliteIds } from "@/lib/simulation/environment/effects";
import { getGroundConnectivityHighlight } from "@/lib/simulation/network/connectivityHighlight";
import { getCircularOrbitPlaneKey } from "@/lib/simulation/space/orbitalMechanics";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { OrbitalElements } from "@/types/space";
import { OrbitalPath } from "./OrbitalPath";
import { Satellite } from "./Satellite";
import { ORBIT_PLANE_COLORS, SATELLITE_CATEGORY_COLORS } from "./satelliteVisuals";
import { getRecoveryHighlights } from "./stateVisuals";

interface PlaneGroup {
  key: string;
  orbit: OrbitalElements;
  color: string;
  /** First satellite in this plane, selected when the orbit path is clicked. */
  representativeSatelliteId: string;
}

/**
 * Renders all satellites in the simulation state, plus one deduplicated
 * orbital track per distinct circular orbital plane.
 *
 * Satellites in the same plane (same radius, inclination, and RAAN) share one
 * track even when their phases differ. Marker colours follow the satellite
 * category; track colours follow the plane. Positions are propagated per frame
 * in `Satellite` from the same orbital elements stored here; nothing is
 * animated or placed by hand. Layer toggles only affect visibility.
 */
export function SatelliteLayer({ intelligenceReport = null }: { intelligenceReport?: InfrastructureIntelligenceReport | null }) {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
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

  const environmentalSatelliteIds = useMemo(() => {
    if (!layers.environmentalEffects) return new Set<string>();
    return getWeatherAffectedSatelliteIds(environmentalEffects, satellites);
  }, [layers.environmentalEffects, environmentalEffects, satellites]);

  const disconnectedSatelliteIds = useMemo(() => {
    if (!layers.disconnectedComponents) return new Set<string>();
    const reachable = getGroundConnectivityHighlight(satellites, groundStations, links);
    const result = new Set<string>();
    for (const satellite of satellites) {
      if (
        (satellite.status === "operational" || satellite.status === "degraded") &&
        !reachable.satelliteIds.has(satellite.id)
      ) {
        result.add(satellite.id);
      }
    }
    return result;
  }, [layers.disconnectedComponents, satellites, groundStations, links]);

  const recoveredNodeKeys = useMemo(
    () => (layers.environmentalEffects ? getRecoveryHighlights(eventHistory).nodeKeys : new Set<string>()),
    [layers.environmentalEffects, eventHistory],
  );

  const handleSelect = useCallback(
    (satelliteId: string): void => {
      selectEntity({ kind: "satellite", id: satelliteId });
      setInspectorTab("inspect");
    },
    [selectEntity, setInspectorTab],
  );

  const groups = useMemo(() => {
    const planes = new Map<string, PlaneGroup>();
    const planeKeyBySatelliteId = new Map<string, string>();

    for (const satellite of satellites) {
      if (satellite.orbit.eccentricity !== 0) {
        // Unsupported orbits are rejected by the engine; skip defensively.
        continue;
      }
      let planeKey: string;
      try {
        planeKey = getCircularOrbitPlaneKey(satellite.orbit);
      } catch {
        continue;
      }

      planeKeyBySatelliteId.set(satellite.id, planeKey);

      if (!planes.has(planeKey)) {
        const color = ORBIT_PLANE_COLORS[planes.size % ORBIT_PLANE_COLORS.length] ?? ORBIT_PLANE_COLORS[0];
        planes.set(planeKey, {
          key: planeKey,
          orbit: satellite.orbit,
          color,
          representativeSatelliteId: satellite.id,
        });
      }
    }

    return { planes: [...planes.values()], planeKeyBySatelliteId };
  }, [satellites]);

  const selectedSatelliteId = selectedEntity?.kind === "satellite" ? selectedEntity.id : null;
  const selectedPlaneKey =
    selectedSatelliteId !== null ? (groups.planeKeyBySatelliteId.get(selectedSatelliteId) ?? null) : null;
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

  return (
    <group name="satellites">
      {layers.orbitalTrajectories
        ? groups.planes.map((plane) => (
            <OrbitalPath
              key={plane.key}
              orbit={plane.orbit}
              color={plane.color}
              highlighted={plane.key === selectedPlaneKey}
              onSelect={() => handleSelect(plane.representativeSatelliteId)}
            />
          ))
        : null}

      {layers.satelliteMarkers
        ? satellites.map((satellite) => {
            if (!layers.failedInfrastructure && satellite.status === "offline") {
              return null;
            }
            const planeKey = groups.planeKeyBySatelliteId.get(satellite.id);
            if (planeKey === undefined) {
              return null;
            }
            const color = SATELLITE_CATEGORY_COLORS[satellite.category];
            const nodeKeyValue = `satellite:${satellite.id}`;
            return (
              <Satellite
                key={satellite.id}
                satellite={satellite}
                color={color}
                selected={selectedSatelliteId === satellite.id}
                affected={showAnalytical && affectedNodeKeys.has(nodeKeyValue)}
                analysisHighlightColor={
                  showAnalytical && analysisNodeKeys.has(nodeKeyValue)
                    ? (analysisHighlight?.color ?? null)
                    : null
                }
                connectivityHighlighted={connectivity.satelliteIds.has(satellite.id)}
                environmentalAffected={environmentalSatelliteIds.has(satellite.id)}
                disconnected={disconnectedSatelliteIds.has(satellite.id)}
                recovered={recoveredNodeKeys.has(nodeKeyValue)}
                criticalInfrastructure={criticalNodeKeys.has(nodeKeyValue)}
                vulnerableInfrastructure={vulnerableNodeKeys.has(nodeKeyValue)}
                onSelect={handleSelect}
              />
            );
          })
        : null}
    </group>
  );
}
