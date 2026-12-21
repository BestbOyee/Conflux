"use client";

import { useRef, useState } from "react";
import { useCursor } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { groundStationEciMeters } from "@/lib/simulation/space/groundStations";
import { useSimulationStore } from "@/store/simulationStore";
import type { GroundStation } from "@/types/space";
import {
  AFFECTED_HIGHLIGHT_COLOR,
  DEGRADED_GROUND_STATION_COLOR,
  GROUND_STATION_COLOR,
  GROUND_STATION_SELECTED_COLOR,
  OFFLINE_GROUND_STATION_COLOR,
} from "./networkVisuals";

interface GroundStationMarkerProps {
  station: GroundStation;
  selected: boolean;
  /** True when touched by the latest event and affected highlighting is enabled. */
  affected: boolean;
  onSelect: (stationId: string) => void;
}

/**
 * One ground-station marker in the inertial ECI scene.
 *
 * Position is the station's geodetic coordinate converted to ECI at the
 * simulated time (`geodeticToEci`, including GMST Earth rotation) and mapped
 * with `eciToScene`. It is therefore fixed to the rotating Earth surface and
 * stays aligned with the Earth mesh.
 */
export function GroundStationMarker({
  station,
  selected,
  affected,
  onSelect,
}: GroundStationMarkerProps) {
  const groupRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);

  const clock = useSimulationStore((state) => state.clock);
  const offline = station.status === "offline";

  useFrame(() => {
    const group = groupRef.current;
    if (group === null) {
      return;
    }
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    const stationEci = groundStationEciMeters(station, unixSeconds);
    const scenePosition = eciToScene(stationEci);
    group.position.set(scenePosition.x, scenePosition.y, scenePosition.z);
  });

  const color = selected
    ? GROUND_STATION_SELECTED_COLOR
    : offline
      ? OFFLINE_GROUND_STATION_COLOR
      : station.status === "degraded"
        ? DEGRADED_GROUND_STATION_COLOR
        : GROUND_STATION_COLOR;
  const scale = hovered || selected ? 1.3 : 1;

  return (
    <group ref={groupRef} name={`ground-station-${station.id}`}>
      {/* Diamond marker: distinct from the spherical satellite markers. */}
      <mesh scale={scale} renderOrder={12}>
        <octahedronGeometry args={[0.021, 0]} />
        <meshBasicMaterial color={color} transparent opacity={offline ? 0.45 : 1} toneMapped={false} />
      </mesh>

      {offline ? null : (
        <mesh renderOrder={11}>
          <octahedronGeometry args={[0.038, 0]} />
          <meshBasicMaterial
            color={GROUND_STATION_COLOR}
            transparent
            opacity={hovered ? 0.3 : 0.16}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {affected ? (
        <mesh renderOrder={13}>
          <octahedronGeometry args={[0.058, 0]} />
          <meshBasicMaterial
            color={AFFECTED_HIGHLIGHT_COLOR}
            transparent
            opacity={0.45}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

      {selected ? (
        <mesh renderOrder={13}>
          <octahedronGeometry args={[0.052, 0]} />
          <meshBasicMaterial
            color="#ffffff"
            transparent
            opacity={0.28}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

      {/* Invisible, larger hit target for pointer selection. */}
      <mesh
        renderOrder={14}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(station.id);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => {
          setHovered(false);
        }}
      >
        <sphereGeometry args={[0.07, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
}
