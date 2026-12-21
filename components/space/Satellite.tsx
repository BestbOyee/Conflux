"use client";

import { useRef, useState } from "react";
import { useCursor } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { useSimulationStore } from "@/store/simulationStore";
import type { Satellite as SatelliteModel } from "@/types/space";
import { AFFECTED_HIGHLIGHT_COLOR } from "./networkVisuals";
import { DEGRADED_SATELLITE_COLOR, OFFLINE_SATELLITE_COLOR } from "./satelliteVisuals";

interface SatelliteProps {
  satellite: SatelliteModel;
  color: string;
  selected: boolean;
  /** True when touched by the latest event and affected highlighting is enabled. */
  affected: boolean;
  onSelect: (satelliteId: string) => void;
}

/**
 * One satellite marker in the inertial (ECI) scene.
 *
 * Position is propagated every frame from the satellite's orbital elements and
 * the simulation clock, using the same analytic two-body model as the engine.
 * This keeps motion smooth between the 10 Hz React snapshots while staying a
 * pure function of simulated time (no animation or interpolation).
 */
export function Satellite({ satellite, color, selected, affected, onSelect }: SatelliteProps) {
  const groupRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);

  const clock = useSimulationStore((state) => state.clock);
  const offline = satellite.status === "offline";

  useFrame(() => {
    const group = groupRef.current;
    if (group === null) {
      return;
    }
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    const { positionEciMeters } = propagateOrbit(satellite.orbit, unixSeconds);
    const scenePosition = eciToScene(positionEciMeters);
    group.position.set(scenePosition.x, scenePosition.y, scenePosition.z);
  });

  const coreColor = selected
    ? "#ffffff"
    : offline
      ? OFFLINE_SATELLITE_COLOR
      : satellite.status === "degraded"
        ? DEGRADED_SATELLITE_COLOR
        : color;
  const coreScale = hovered || selected ? 1.35 : 1;

  return (
    <group ref={groupRef} name={`satellite-${satellite.id}`}>
      {/* Core marker. Disabled satellites stay visible but dimmed. */}
      <mesh scale={coreScale} renderOrder={12}>
        <sphereGeometry args={[0.014, 16, 16]} />
        <meshBasicMaterial color={coreColor} transparent opacity={offline ? 0.45 : 1} toneMapped={false} />
      </mesh>

      {/* Soft additive glow so small markers remain visible over the Earth. */}
      {offline ? null : (
        <mesh renderOrder={11}>
          <sphereGeometry args={[0.032, 16, 16]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={hovered ? 0.34 : 0.2}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* Latest-event affected highlight; enabled from disruption controls. */}
      {affected ? (
        <mesh renderOrder={13}>
          <sphereGeometry args={[0.05, 20, 20]} />
          <meshBasicMaterial
            color={AFFECTED_HIGHLIGHT_COLOR}
            transparent
            opacity={0.4}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

      {/* Selection halo. */}
      {selected ? (
        <mesh renderOrder={13}>
          <sphereGeometry args={[0.044, 20, 20]} />
          <meshBasicMaterial
            color="#ffffff"
            transparent
            opacity={0.3}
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
          onSelect(satellite.id);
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
