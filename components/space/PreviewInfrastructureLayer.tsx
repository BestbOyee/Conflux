"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { eciToScene, geodeticToEci } from "@/lib/simulation/space/coordinateTransforms";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { SatelliteDefinition } from "@/types/space";
import { PROPOSED_SATELLITE_COLOR, PROPOSED_STATION_COLOR } from "./networkVisuals";

function PreviewSatellite({ satellite }: { satellite: SatelliteDefinition }) {
  const groupRef = useRef<THREE.Group>(null);
  const clock = useSimulationStore((state) => state.clock);
  useFrame(() => {
    const group = groupRef.current;
    if (group === null) return;
    const { positionEciMeters } = propagateOrbit(
      satellite.orbit,
      clock.epochUnixSeconds + clock.timeSeconds,
    );
    const scene = eciToScene(positionEciMeters);
    group.position.set(scene.x, scene.y, scene.z);
  });
  return (
    <group ref={groupRef} name={`proposed-satellite-${satellite.id}`}>
      <mesh renderOrder={15}>
        <sphereGeometry args={[0.012, 14, 14]} />
        <meshBasicMaterial color={PROPOSED_SATELLITE_COLOR} transparent opacity={0.95} toneMapped={false} />
      </mesh>
      <mesh renderOrder={15}>
        <sphereGeometry args={[0.03, 18, 18]} />
        <meshBasicMaterial
          color={PROPOSED_SATELLITE_COLOR}
          transparent
          opacity={0.32}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function PreviewStation({
  station,
}: {
  station: {
    id: string;
    name: string;
    latitudeRad: number;
    longitudeRad: number;
    altitudeMeters: number;
  };
}) {
  const groupRef = useRef<THREE.Group>(null);
  const clock = useSimulationStore((state) => state.clock);
  useFrame(() => {
    const group = groupRef.current;
    if (group === null) return;
    const eci = geodeticToEci(
      {
        latitudeRad: station.latitudeRad,
        longitudeRad: station.longitudeRad,
        altitudeMeters: station.altitudeMeters,
      },
      clock.epochUnixSeconds + clock.timeSeconds,
    );
    const scene = eciToScene(eci);
    group.position.set(scene.x, scene.y, scene.z);
  });
  return (
    <group ref={groupRef} name={`proposed-station-${station.id}`}>
      <mesh renderOrder={15}>
        <octahedronGeometry args={[0.019, 0]} />
        <meshBasicMaterial color={PROPOSED_STATION_COLOR} transparent opacity={0.95} toneMapped={false} />
      </mesh>
      <mesh renderOrder={15}>
        <octahedronGeometry args={[0.048, 0]} />
        <meshBasicMaterial
          color={PROPOSED_STATION_COLOR}
          transparent
          opacity={0.36}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/** Renders proposed/optimizer infrastructure as non-simulated cyan/teal ghosts. */
export function PreviewInfrastructureLayer() {
  const preview = useInterfaceStore((state) => state.previewInfrastructure);
  const showAnalytical = useInterfaceStore((state) => state.layerVisibility.analyticalHighlights);
  if (preview === null || !showAnalytical) {
    return null;
  }
  return (
    <group name="proposed-infrastructure">
      {preview.satellites.map((satellite) => (
        <PreviewSatellite key={satellite.id} satellite={satellite} />
      ))}
      {preview.groundStations.map((station) => (
        <PreviewStation key={station.id} station={station} />
      ))}
    </group>
  );
}
