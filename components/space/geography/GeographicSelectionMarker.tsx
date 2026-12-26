"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { geodeticDegreesToEarthLocal } from "@/lib/geography/coordinateTransforms";
import { GEOGRAPHIC_SELECTION_RADIUS } from "@/lib/geography/terrainConfig";
import { useEarthStore } from "@/store/earthStore";

const Z_AXIS = new THREE.Vector3(0, 0, 1);

/**
 * Small marker on the Earth-fixed frame at the selected geographic click
 * point. Geographic selection is independent of object selection; this marker
 * never intercepts pointer events.
 */
export function GeographicSelectionMarker() {
  const selection = useEarthStore((state) => state.selectedGeographicLocation);

  const marker = useMemo(() => {
    if (selection === null) return null;
    const local = geodeticDegreesToEarthLocal(
      selection.latitudeDeg,
      selection.longitudeDeg,
      0,
      GEOGRAPHIC_SELECTION_RADIUS,
    );
    const position = new THREE.Vector3(local.x, local.y, local.z);
    const direction = position.clone().normalize();
    const quaternion = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, direction);
    return { position, quaternion };
  }, [selection]);

  if (marker === null) return null;

  return (
    <group name="geographic-selection-marker" position={marker.position}>
      <mesh quaternion={marker.quaternion} renderOrder={16}>
        <torusGeometry args={[0.026, 0.004, 8, 28]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.95} depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh renderOrder={17}>
        <sphereGeometry args={[0.009, 12, 12]} />
        <meshBasicMaterial color="#fde68a" depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
