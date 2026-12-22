"use client";

import { useCallback, useMemo } from "react";
import { getGroundConnectivityHighlight } from "@/lib/simulation/network/connectivityHighlight";
import { getCircularOrbitPlaneKey } from "@/lib/simulation/space/orbitalMechanics";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { OrbitalElements } from "@/types/space";
import { OrbitalPath } from "./OrbitalPath";
import { Satellite } from "./Satellite";
import { ORBIT_PLANE_COLORS, SATELLITE_CATEGORY_COLORS } from "./satelliteVisuals";

interface PlaneGroup {
  key: string;
  orbit: OrbitalElements;
  color: string;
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
export function SatelliteLayer() {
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
        planes.set(planeKey, { key: planeKey, orbit: satellite.orbit, color });
      }
    }

    return { planes: [...planes.values()], planeKeyBySatelliteId };
  }, [satellites]);

  const selectedSatelliteId = selectedEntity?.kind === "satellite" ? selectedEntity.id : null;
  const selectedPlaneKey =
    selectedSatelliteId !== null ? (groups.planeKeyBySatelliteId.get(selectedSatelliteId) ?? null) : null;
  const showAnalytical = layers.analyticalHighlights;

  return (
    <group name="satellites">
      {layers.orbitalTrajectories
        ? groups.planes.map((plane) => (
            <OrbitalPath
              key={plane.key}
              orbit={plane.orbit}
              color={plane.color}
              highlighted={plane.key === selectedPlaneKey}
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
                onSelect={handleSelect}
              />
            );
          })
        : null}
    </group>
  );
}
