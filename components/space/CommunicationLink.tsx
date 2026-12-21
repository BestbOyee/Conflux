"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { groundStationEciMeters } from "@/lib/simulation/space/groundStations";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { useSimulationStore } from "@/store/simulationStore";
import type { CommunicationLink as CommunicationLinkModel } from "@/types/network";
import type { GroundStation, OrbitalElements } from "@/types/space";
import {
  INTER_SATELLITE_LINK_COLOR,
  SATELLITE_GROUND_LINK_COLOR,
} from "./networkVisuals";

export type LinkEndpoint =
  | { kind: "satellite"; orbit: OrbitalElements }
  | { kind: "ground-station"; station: GroundStation };

interface CommunicationLinkProps {
  link: CommunicationLinkModel;
  source: LinkEndpoint;
  destination: LinkEndpoint;
  /** True when the link touches the selected satellite or ground station. */
  highlighted: boolean;
  /** True when some infrastructure node is selected, so other links dim. */
  dimmed: boolean;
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
 * One active communication link drawn as a thin tube between its real
 * endpoints. Endpoint positions are recomputed each frame from the same
 * propagation/transform functions used by satellites and ground stations, so
 * the line tracks the entities between network rebuilds. The link exists only
 * while the engine's graph contains it; no decorative connections are drawn.
 */
export function CommunicationLink({
  link,
  source,
  destination,
  highlighted,
  dimmed,
}: CommunicationLinkProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const clock = useSimulationStore((state) => state.clock);

  const isSatelliteGround = link.type === "satellite-ground";
  const color = isSatelliteGround
    ? SATELLITE_GROUND_LINK_COLOR
    : INTER_SATELLITE_LINK_COLOR;
  const opacity = highlighted ? 0.95 : dimmed ? 0.12 : 0.55;
  const radius = highlighted ? 0.0042 : dimmed ? 0.0014 : 0.0022;
  const geometryArgs = useMemo<[number, number, number, number, number, boolean]>(
    () => [1, 1, 1, 6, 1, true],
    [],
  );

  useFrame(() => {
    const mesh = meshRef.current;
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
      return;
    }
    mesh.visible = true;
    midpoint.addVectors(sourceScene, destinationScene).multiplyScalar(0.5);
    mesh.position.copy(midpoint);
    direction.normalize();
    mesh.quaternion.setFromUnitVectors(Y_AXIS, direction);
    mesh.scale.set(radius, length, radius);
  });

  return (
    <mesh ref={meshRef} name={`communication-link-${link.id}`} renderOrder={9}>
      <cylinderGeometry args={geometryArgs} />
      <meshBasicMaterial
        color={color}
        transparent
        opacity={opacity}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}
