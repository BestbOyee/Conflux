"use client";

import { useCallback, useMemo } from "react";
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
 * animated or placed by hand.
 */
export function SatelliteLayer() {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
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
    (satelliteId: string): void => {
      selectEntity({ kind: "satellite", id: satelliteId });
    },
    [selectEntity],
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

  return (
    <group name="satellites">
      {groups.planes.map((plane) => (
        <OrbitalPath
          key={plane.key}
          orbit={plane.orbit}
          color={plane.color}
          highlighted={plane.key === selectedPlaneKey}
        />
      ))}

      {satellites.map((satellite) => {
        const planeKey = groups.planeKeyBySatelliteId.get(satellite.id);
        if (planeKey === undefined) {
          return null;
        }
        const color = SATELLITE_CATEGORY_COLORS[satellite.category];
        return (
          <Satellite
            key={satellite.id}
            satellite={satellite}
            color={color}
            selected={selectedSatelliteId === satellite.id}
            affected={affectedNodeKeys.has(`satellite:${satellite.id}`)}
            onSelect={handleSelect}
          />
        );
      })}
    </group>
  );
}
