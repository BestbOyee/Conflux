"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { DEFAULT_ORBITAL_CONGESTION_CONFIG, assessOrbitalCongestion } from "@/lib/simulation/environment/orbitalCongestion";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import {
  CONGESTION_HIGH_COLOR,
  CONGESTION_LOW_COLOR,
  CONGESTION_MODERATE_COLOR,
} from "./networkVisuals";

/**
 * Simplified orbital-region shells coloured by density-based congestion
 * indicator. Radius and occupancy come from the live constellation and the
 * shared assessOrbitalCongestion calculation. These shells are NOT collision
 * probability or conjunction prediction visuals.
 */
export function CongestedOrbitalLayer() {
  const enabled = useInterfaceStore((state) => state.layerVisibility.congestedOrbitalRegions);
  const overrides = useInterfaceStore((state) => state.congestionThresholds);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const activeScenario = useSimulationStore((state) => state.activeScenario);

  const config = useMemo(() => {
    const base = activeScenario.advancedScenario?.congestion ?? DEFAULT_ORBITAL_CONGESTION_CONFIG;
    return { ...base, ...(overrides ?? {}) };
  }, [activeScenario, overrides]);

  const assessment = useMemo(() => {
    if (!enabled) return null;
    return assessOrbitalCongestion(satellites, config);
  }, [enabled, satellites, config]);

  if (!enabled || assessment === null) {
    return null;
  }

  const regions = assessment.regions.filter((region) => region.satelliteCount > 0);

  return (
    <group name="congested-orbital-regions">
      {regions.map((region) => {
        const midpointAltitude = (region.minAltitudeMeters + region.maxAltitudeMeters) / 2;
        const radius = 1 + midpointAltitude / EARTH_MEAN_RADIUS_METERS;
        const color =
          region.status === "high"
            ? CONGESTION_HIGH_COLOR
            : region.status === "moderate"
              ? CONGESTION_MODERATE_COLOR
              : CONGESTION_LOW_COLOR;
        const opacity = region.status === "high" ? 0.1 : region.status === "moderate" ? 0.055 : 0.028;
        const wireOpacity = region.status === "high" ? 0.2 : region.status === "moderate" ? 0.1 : 0.04;
        return (
          <group key={region.id} name={`congested-region-${region.id}`}>
            <mesh renderOrder={1}>
              <sphereGeometry args={[radius, 32, 20]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={opacity}
                depthWrite={false}
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
                toneMapped={false}
              />
            </mesh>
            <mesh renderOrder={2}>
              <sphereGeometry args={[radius, 24, 12]} />
              <meshBasicMaterial
                color={color}
                wireframe
                transparent
                opacity={wireOpacity}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
