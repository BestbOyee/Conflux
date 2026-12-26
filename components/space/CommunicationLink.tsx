"use client";

import { useMemo, useRef, useState } from "react";
import { useCursor } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { groundStationEciMeters } from "@/lib/simulation/space/groundStations";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { useSimulationStore } from "@/store/simulationStore";
import type { CommunicationLink as CommunicationLinkModel } from "@/types/network";
import type { GroundStation, OrbitalElements } from "@/types/space";
import {
  AFFECTED_HIGHLIGHT_COLOR,
  DEGRADED_LINK_COLOR,
  FAILED_LINK_COLOR,
  INTER_SATELLITE_LINK_COLOR,
  OVERLOADED_LINK_COLOR,
  RECOVERY_COLOR,
  SATELLITE_GROUND_LINK_COLOR,
  TEMPORARY_UNAVAILABLE_LINK_COLOR,
} from "./networkVisuals";

export type LinkEndpoint =
  | { kind: "satellite"; orbit: OrbitalElements }
  | { kind: "ground-station"; station: GroundStation };

interface CommunicationLinkProps {
  link: CommunicationLinkModel;
  source: LinkEndpoint;
  destination: LinkEndpoint;
  /** True when the link touches the selected satellite/station or is selected. */
  highlighted: boolean;
  /** True when this exact link is selected. */
  selected: boolean;
  /** True when this link is touched by the latest event and highlighting is enabled. */
  affected: boolean;
  /** True when active offered demand exceeds effective capacity or leaves unserved demand. */
  overloaded?: boolean;
  /** True when this link just recovered to normal operation. */
  recovered?: boolean;
  /** Analysis highlight colour for overloaded/selected analytical links. */
  analysisHighlightColor?: string | null;
  /** True when some other entity is selected, so other links dim. */
  dimmed: boolean;
  onSelect: (linkId: string) => void;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const sourceScene = new THREE.Vector3();
const destinationScene = new THREE.Vector3();
const direction = new THREE.Vector3();
const midpoint = new THREE.Vector3();

function resolveEndpointPosition(
  endpoint: LinkEndpoint,
  unixSeconds: number,
  target: THREE.Vector3,
): THREE.Vector3 {
  if (endpoint.kind === "satellite") {
    const { positionEciMeters } = propagateOrbit(endpoint.orbit, unixSeconds);
    const scene = eciToScene(positionEciMeters);
    return target.set(scene.x, scene.y, scene.z);
  }
  const eciMeters = groundStationEciMeters(endpoint.station, unixSeconds);
  const scene = eciToScene(eciMeters);
  return target.set(scene.x, scene.y, scene.z);
}

/**
 * One communication link drawn as a thin tube between its real endpoints.
 * Active links use cyan (satellite-ground) or amber (inter-satellite); failed
 * links use red. Endpoint positions are recomputed each frame from the same
 * propagation/transform functions used by satellites and ground stations.
 * The link exists only while the engine's link record contains it; no
 * decorative connections are drawn. Clicking selects the link.
 */
export function CommunicationLink({
  link,
  source,
  destination,
  highlighted,
  selected,
  affected,
  overloaded = false,
  recovered = false,
  analysisHighlightColor = null,
  dimmed,
  onSelect,
}: CommunicationLinkProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const underlayRef = useRef<THREE.Mesh>(null);
  const hitRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);
  const clock = useSimulationStore((state) => state.clock);

  const failed = link.status === "failed";
  const temporaryFailure = failed && link.failureKind === "temporary";
  const degraded = !failed && link.degraded === true;
  const analysisHighlighted = analysisHighlightColor !== null;
  const color = analysisHighlighted
    ? analysisHighlightColor
    : failed
      ? temporaryFailure
        ? TEMPORARY_UNAVAILABLE_LINK_COLOR
        : FAILED_LINK_COLOR
      : overloaded
        ? OVERLOADED_LINK_COLOR
        : degraded
          ? DEGRADED_LINK_COLOR
          : recovered
            ? RECOVERY_COLOR
            : affected
              ? AFFECTED_HIGHLIGHT_COLOR
              : link.type === "satellite-ground"
                ? SATELLITE_GROUND_LINK_COLOR
                : INTER_SATELLITE_LINK_COLOR;
  const opacity = selected
    ? 1
    : analysisHighlighted
      ? 1
      : highlighted
        ? 0.95
        : overloaded
          ? 0.9
          : degraded
            ? 0.76
            : recovered
              ? 0.8
              : affected
                ? 0.9
                : dimmed
                  ? 0.1
                  : failed
                    ? 0.42
                    : 0.55;
  const radius = selected
    ? 0.0052
    : analysisHighlighted
      ? 0.005
      : highlighted
        ? 0.0042
        : overloaded
          ? 0.0034
          : affected
            ? 0.0036
            : degraded
              ? 0.0027
              : recovered
                ? 0.0026
                : dimmed
                  ? 0.0014
                  : failed
                    ? temporaryFailure
                      ? 0.002
                      : 0.0016
                    : 0.0022;
  const geometryArgs = useMemo<[number, number, number, number, number, boolean]>(
    () => [1, 1, 1, 6, 1, true],
    [],
  );

  useFrame(() => {
    const mesh = meshRef.current;
    const underlay = underlayRef.current;
    const hit = hitRef.current;
    if (mesh === null) {
      return;
    }
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    resolveEndpointPosition(source, unixSeconds, sourceScene);
    resolveEndpointPosition(destination, unixSeconds, destinationScene);
    direction.subVectors(destinationScene, sourceScene);
    const length = direction.length();
    if (length <= 1e-9) {
      mesh.visible = false;
      if (underlay !== null) underlay.visible = false;
      if (hit !== null) hit.visible = false;
      return;
    }
    mesh.visible = true;
    midpoint.addVectors(sourceScene, destinationScene).multiplyScalar(0.5);
    mesh.position.copy(midpoint);
    direction.normalize();
    mesh.quaternion.setFromUnitVectors(Y_AXIS, direction);
    mesh.scale.set(radius, length, radius);
    if (underlay !== null) {
      underlay.visible = true;
      underlay.position.copy(midpoint);
      underlay.quaternion.copy(mesh.quaternion);
      underlay.scale.set(radius * 2.1, length, radius * 2.1);
    }
    if (hit !== null) {
      hit.visible = true;
      hit.position.copy(midpoint);
      hit.quaternion.copy(mesh.quaternion);
      hit.scale.set(Math.max(0.04, radius * 5), length, Math.max(0.04, radius * 5));
    }
  });

  return (
    <group name={`communication-link-${link.id}`}>
      {/* Thin dark casing keeps coloured links readable over bright surface regions. */}
      <mesh ref={underlayRef} renderOrder={8}>
        <cylinderGeometry args={geometryArgs} />
        <meshBasicMaterial
          color="#020617"
          transparent
          opacity={dimmed ? 0.05 : 0.32}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={meshRef} renderOrder={9}>
        <cylinderGeometry args={geometryArgs} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={opacity}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* Invisible larger cylinder for reliable link picking. */}
      <mesh
        ref={hitRef}
        renderOrder={14}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(link.id);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => {
          setHovered(false);
        }}
      >
        <cylinderGeometry args={geometryArgs} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
}
