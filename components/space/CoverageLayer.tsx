"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  eciToScene,
  geodeticToEcef,
  gmstRadFromUnixSeconds,
} from "@/lib/simulation/space/coordinateTransforms";
import { evaluateGeographicCoveragePoints } from "@/lib/simulation/analysis/resilience";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";

const GRID_STEP_DEG = 30;
const SURFACE_RADIUS = 1.015;
const COVERED_COLOR = "#22d3ee";
const UNCOVERED_COLOR = "#64748b";

/**
 * Sampled geographic coverage layer. One point per 30° global grid cell,
 * evaluated with the same visibility, elevation, and ground-connectivity rules
 * used by the analysis score. Points are attached to the Earth-fixed frame and
 * only rendered while the "Geographic coverage" layer is enabled.
 */
export function CoverageLayer() {
  const enabled = useInterfaceStore((state) => state.layerVisibility.geographicCoverage);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);
  const simulationTimeSeconds = useSimulationStore((state) => state.simulationState.simulationTimeSeconds);
  const epochUnixSeconds = useSimulationStore((state) => state.simulationState.epochUnixSeconds);
  const clock = useSimulationStore((state) => state.clock);
  const groupRef = useRef<THREE.Group>(null);

  const geometry = useMemo(() => new THREE.SphereGeometry(0.0065, 8, 8), []);
  const coveredMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: COVERED_COLOR,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const uncoveredMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: UNCOVERED_COLOR,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      coveredMaterial.dispose();
      uncoveredMaterial.dispose();
    };
  }, [geometry, coveredMaterial, uncoveredMaterial]);

  const points = useMemo(() => {
    if (!enabled) return [];
    const unixSeconds = epochUnixSeconds + simulationTimeSeconds;
    const assessments = evaluateGeographicCoveragePoints({
      satellites,
      groundStations,
      links,
      unixSeconds,
      options: { samplingStepDeg: GRID_STEP_DEG, minimumElevationDeg: 10 },
    });
    return assessments.map((assessment) => {
      const scene = eciToScene(
        geodeticToEcef({
          latitudeRad: assessment.latitudeRad,
          longitudeRad: assessment.longitudeRad,
          altitudeMeters: 0,
        }),
        SURFACE_RADIUS,
      );
      return {
        id: assessment.id,
        x: scene.x,
        y: scene.y,
        z: scene.z,
        covered: assessment.operational,
        groundAccess: assessment.groundNetworkAccess,
      };
    });
  }, [enabled, satellites, groundStations, links, simulationTimeSeconds, epochUnixSeconds]);

  useFrame(() => {
    const group = groupRef.current;
    if (group === null) return;
    group.rotation.set(0, gmstRadFromUnixSeconds(clock.epochUnixSeconds + clock.timeSeconds), 0);
  });

  if (!enabled) return null;

  return (
    <group ref={groupRef} name="geographic-coverage-layer">
      {points.map((point) => (
        <mesh
          key={point.id}
          geometry={geometry}
          material={point.covered ? coveredMaterial : uncoveredMaterial}
          position={[point.x, point.y, point.z]}
          renderOrder={5}
          scale={point.groundAccess ? 1.25 : 1}
        />
      ))}
    </group>
  );
}
