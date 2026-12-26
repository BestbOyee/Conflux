"use client";

import { useRef, useState } from "react";
import { Html, useCursor } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { groundStationEciMeters } from "@/lib/simulation/space/groundStations";
import { useSimulationStore } from "@/store/simulationStore";
import type { GroundStation } from "@/types/space";
import {
  AFFECTED_HIGHLIGHT_COLOR,
  DEGRADED_GROUND_STATION_COLOR,
  ENVIRONMENT_STATION_COLOR,
  GROUND_STATION_COLOR,
  GROUND_STATION_SELECTED_COLOR,
  NETWORK_CONNECTIVITY_COLOR,
  OFFLINE_GROUND_STATION_COLOR,
  RECOVERY_COLOR,
} from "./networkVisuals";

interface GroundStationMarkerProps {
  station: GroundStation;
  selected: boolean;
  /** True when touched by the latest event and affected highlighting is enabled. */
  affected: boolean;
  /** Analysis highlight colour when this station is selected in Phase 5 analysis. */
  analysisHighlightColor?: string | null;
  /** True when the connectivity layer is on and this station reaches a satellite. */
  connectivityHighlighted?: boolean;
  /** True when an active environmental effect targets this station. */
  environmentalAffected?: boolean;
  /** True when this node just recovered to normal operation. */
  recovered?: boolean;
  /** Phase 8 intelligence layer: highlighted as critical infrastructure. */
  criticalInfrastructure?: boolean;
  /** Phase 8 intelligence layer: affected by a current vulnerability finding. */
  vulnerableInfrastructure?: boolean;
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
  analysisHighlightColor = null,
  connectivityHighlighted = false,
  environmentalAffected = false,
  recovered = false,
  criticalInfrastructure = false,
  vulnerableInfrastructure = false,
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

  const color = offline
    ? OFFLINE_GROUND_STATION_COLOR
    : selected
      ? GROUND_STATION_SELECTED_COLOR
      : station.status === "degraded"
        ? DEGRADED_GROUND_STATION_COLOR
        : GROUND_STATION_COLOR;
  const scale = hovered || selected ? 1.3 : 1;

  return (
    <group ref={groupRef} name={`ground-station-${station.id}`}>
      {/* Dark contrast backing keeps the diamond readable over bright surface detail. */}
      <mesh renderOrder={9}>
        <octahedronGeometry args={[0.03, 0]} />
        <meshBasicMaterial color="#020617" transparent opacity={0.55} depthWrite={false} toneMapped={false} />
      </mesh>

      {/* Diamond marker: distinct from the spherical satellite markers. */}
      <mesh scale={scale} renderOrder={12}>
        <octahedronGeometry args={[0.021, 0]} />
        <meshBasicMaterial color={color} transparent opacity={offline ? 0.8 : 1} toneMapped={false} />
      </mesh>

      {offline ? (
        /* Failure ring so disabled stations are clear without relying on colour alone. */
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={15}>
          <torusGeometry args={[0.05, 0.003, 6, 24]} />
          <meshBasicMaterial color={OFFLINE_GROUND_STATION_COLOR} transparent opacity={0.95} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : (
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

      {connectivityHighlighted ? (
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={10}>
          <torusGeometry args={[0.052, 0.0032, 6, 28]} />
          <meshBasicMaterial
            color={NETWORK_CONNECTIVITY_COLOR}
            transparent
            opacity={0.82}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

      {environmentalAffected ? (
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={11}>
          <torusGeometry args={[0.05, 0.003, 6, 24]} />
          <meshBasicMaterial
            color={ENVIRONMENT_STATION_COLOR}
            transparent
            opacity={0.9}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

      {recovered ? (
        <mesh renderOrder={12}>
          <octahedronGeometry args={[0.055, 0]} />
          <meshBasicMaterial
            color={RECOVERY_COLOR}
            transparent
            opacity={0.36}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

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

      {analysisHighlightColor !== null ? (
        <mesh renderOrder={14}>
          <octahedronGeometry args={[0.07, 0]} />
          <meshBasicMaterial
            color={analysisHighlightColor}
            transparent
            opacity={0.6}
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

      {selected || hovered ? (
        <Html position={[0, 0.075, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
          <div className="pointer-events-none whitespace-nowrap rounded border border-pink-300/45 bg-abyss/95 px-1.5 py-0.5 text-[9px] font-medium leading-none text-pink-200 shadow-md shadow-black/50">
            {station.name}
            {offline ? " · offline" : station.status === "degraded" ? " · degraded" : ""}
            {criticalInfrastructure ? " · critical" : ""}
            {vulnerableInfrastructure ? " · vulnerable" : ""}
          </div>
        </Html>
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
        <sphereGeometry args={[0.1, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {criticalInfrastructure ? (
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={12}>
          <torusGeometry args={[0.075, 0.004, 6, 28]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.92} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}

      {vulnerableInfrastructure ? (
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={12}>
          <torusGeometry args={[0.088, 0.003, 6, 28]} />
          <meshBasicMaterial color="#fb7185" transparent opacity={0.86} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}
