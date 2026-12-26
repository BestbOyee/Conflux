"use client";

import { useRef, useState } from "react";
import { Html, useCursor } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { useSimulationStore } from "@/store/simulationStore";
import type { Satellite as SatelliteModel } from "@/types/space";
import {
  AFFECTED_HIGHLIGHT_COLOR,
  DISCONNECTED_NODE_COLOR,
  ENVIRONMENT_SATELLITE_COLOR,
  NETWORK_CONNECTIVITY_COLOR,
  RECOVERY_COLOR,
} from "./networkVisuals";
import { DEGRADED_SATELLITE_COLOR, OFFLINE_SATELLITE_COLOR } from "./satelliteVisuals";

interface SatelliteProps {
  satellite: SatelliteModel;
  color: string;
  selected: boolean;
  /** True when touched by the latest event and affected highlighting is enabled. */
  affected: boolean;
  /** Analysis highlight colour when this satellite is selected in Phase 5 analysis. */
  analysisHighlightColor?: string | null;
  /** True when the connectivity layer is on and this satellite reaches a station. */
  connectivityHighlighted?: boolean;
  /** True when an active environmental effect targets this satellite. */
  environmentalAffected?: boolean;
  /** True when this operational satellite has no path to an operational station. */
  disconnected?: boolean;
  /** True when this node just recovered to normal operation. */
  recovered?: boolean;
  /** Phase 8 intelligence layer: highlighted as critical infrastructure. */
  criticalInfrastructure?: boolean;
  /** Phase 8 intelligence layer: affected by a current vulnerability finding. */
  vulnerableInfrastructure?: boolean;
  onSelect: (satelliteId: string) => void;
}

/**
 * One satellite marker in the inertial (ECI) scene.
 *
 * Position is propagated every frame from the satellite's orbital elements and
 * the simulation clock, using the same analytic two-body model as the engine.
 * This keeps motion smooth between the 10 Hz React snapshots while staying a
 * pure function of simulated time (no animation or interpolation). Markers are
 * enlarged relative to true scale for visibility.
 */
export function Satellite({
  satellite,
  color,
  selected,
  affected,
  analysisHighlightColor = null,
  connectivityHighlighted = false,
  environmentalAffected = false,
  disconnected = false,
  recovered = false,
  criticalInfrastructure = false,
  vulnerableInfrastructure = false,
  onSelect,
}: SatelliteProps) {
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

  const coreColor = offline
    ? OFFLINE_SATELLITE_COLOR
    : selected
      ? "#ffffff"
      : satellite.status === "degraded"
        ? DEGRADED_SATELLITE_COLOR
        : color;
  const coreScale = hovered || selected ? 1.35 : 1;

  return (
    <group ref={groupRef} name={`satellite-${satellite.id}`}>
      {/* Dark contrast backing keeps the marker readable over bright terrain and clouds. */}
      <mesh renderOrder={9}>
        <sphereGeometry args={[0.021, 12, 12]} />
        <meshBasicMaterial color="#020617" transparent opacity={0.55} depthWrite={false} toneMapped={false} />
      </mesh>

      {/* Core marker. Disabled satellites stay visible in failure red. */}
      <mesh scale={coreScale} renderOrder={12}>
        <sphereGeometry args={[0.014, 16, 16]} />
        <meshBasicMaterial color={coreColor} transparent opacity={offline ? 0.8 : 1} toneMapped={false} />
      </mesh>

      {offline ? (
        /* Failure ring makes disabled satellites clear without relying on colour alone. */
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={15}>
          <torusGeometry args={[0.058, 0.0034, 6, 28]} />
          <meshBasicMaterial color={OFFLINE_SATELLITE_COLOR} transparent opacity={0.95} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}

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

      {/* Network connectivity layer: ring on ground-reachable operational nodes. */}
      {connectivityHighlighted ? (
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={10}>
          <torusGeometry args={[0.044, 0.0032, 6, 28]} />
          <meshBasicMaterial
            color={NETWORK_CONNECTIVITY_COLOR}
            transparent
            opacity={0.82}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

      {/* Environmental-effect ring: active space weather affecting this satellite. */}
      {environmentalAffected ? (
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={11}>
          <torusGeometry args={[0.05, 0.003, 6, 28]} />
          <meshBasicMaterial
            color={ENVIRONMENT_SATELLITE_COLOR}
            transparent
            opacity={0.9}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

      {/* Disconnected layer: operational satellite with no ground path. */}
      {disconnected ? (
        <mesh rotation={[Math.PI / 2, 0, 0.55]} renderOrder={11}>
          <torusGeometry args={[0.056, 0.0032, 6, 28, Math.PI * 1.45]} />
          <meshBasicMaterial
            color={DISCONNECTED_NODE_COLOR}
            transparent
            opacity={0.9}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

      {/* Recovery ring: green halo after an effect or outage ends. */}
      {recovered ? (
        <mesh renderOrder={12}>
          <sphereGeometry args={[0.05, 18, 18]} />
          <meshBasicMaterial
            color={RECOVERY_COLOR}
            transparent
            opacity={0.34}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}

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

      {/* Phase 5 analytical highlight halo (critical, articulation, overloaded, etc.). */}
      {analysisHighlightColor !== null ? (
        <mesh renderOrder={14}>
          <sphereGeometry args={[0.06, 20, 20]} />
          <meshBasicMaterial
            color={analysisHighlightColor}
            transparent
            opacity={0.55}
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

      {selected || hovered ? (
        <Html position={[0, 0.07, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
          <div className="pointer-events-none whitespace-nowrap rounded border border-accent/45 bg-abyss/95 px-1.5 py-0.5 text-[9px] font-medium leading-none text-accent-strong shadow-md shadow-black/50">
            {satellite.name}
            {offline ? " · offline" : satellite.status === "degraded" ? " · degraded" : ""}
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
        <sphereGeometry args={[0.1, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {/* Phase 8 critical infrastructure layer: restrained gold outline ring. */}
      {criticalInfrastructure ? (
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={12}>
          <torusGeometry args={[0.053, 0.0036, 6, 28]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.92} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}

      {/* Phase 8 vulnerable infrastructure layer: restrained rose warning ring. */}
      {vulnerableInfrastructure ? (
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={12}>
          <torusGeometry args={[0.064, 0.0028, 6, 28]} />
          <meshBasicMaterial color="#fb7185" transparent opacity={0.86} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}
