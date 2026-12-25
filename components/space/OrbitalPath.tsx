"use client";

import { useEffect, useMemo, useState } from "react";
import { useCursor } from "@react-three/drei";
import * as THREE from "three";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { sampleCircularOrbitEci } from "@/lib/simulation/space/orbitalMechanics";
import type { OrbitalElements } from "@/types/space";

interface OrbitalPathProps {
  /** Representative orbit for the plane. Must be circular. */
  orbit: OrbitalElements;
  color: string;
  highlighted: boolean;
  /** Select a representative satellite in this orbital plane. */
  onSelect?: () => void;
}

const ORBIT_SAMPLE_COUNT = 180;
/** Invisible tube radius for generous orbit-path picking. */
const ORBIT_HIT_RADIUS = 0.03;

/**
 * Closed orbital track for one circular orbital plane, sampled from the same
 * two-body model that moves the satellites. In the inertial scene the track is
 * static; the Earth rotates beneath it. Selected satellites add a thin white
 * overlay track so the active orbital plane is distinct without hiding its
 * plane colour.
 */
export function OrbitalPath({ orbit, color, highlighted, onSelect }: OrbitalPathProps) {
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);
  const { geometry, hitGeometry } = useMemo(() => {
    const points = sampleCircularOrbitEci(orbit, ORBIT_SAMPLE_COUNT).map((positionEciMeters) => {
      const scenePosition = eciToScene(positionEciMeters);
      return new THREE.Vector3(scenePosition.x, scenePosition.y, scenePosition.z);
    });
    const curve = new THREE.CatmullRomCurve3(points, true, "centripetal");
    return {
      geometry: new THREE.BufferGeometry().setFromPoints(points),
      hitGeometry: new THREE.TubeGeometry(curve, ORBIT_SAMPLE_COUNT, ORBIT_HIT_RADIUS, 6, true),
    };
  }, [orbit]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      hitGeometry.dispose();
    };
  }, [geometry, hitGeometry]);

  return (
    <>
      <lineLoop geometry={geometry} name="orbital-path" renderOrder={4}>
        <lineBasicMaterial
          color={color}
          transparent
          opacity={highlighted || hovered ? 0.86 : 0.3}
          depthWrite={false}
          toneMapped={false}
        />
      </lineLoop>
      {highlighted ? (
        <lineLoop geometry={geometry} name="orbital-path-selected" renderOrder={4}>
          <lineBasicMaterial
            color="#e0f2fe"
            transparent
            opacity={0.35}
            depthWrite={false}
            toneMapped={false}
          />
        </lineLoop>
      ) : null}
      {onSelect !== undefined ? (
        /* Invisible tube along the track for generous orbit-path picking. */
        <mesh
          geometry={hitGeometry}
          name="orbital-path-hit"
          renderOrder={14}
          onClick={(event) => {
            event.stopPropagation();
            onSelect();
          }}
          onPointerOver={(event) => {
            event.stopPropagation();
            setHovered(true);
          }}
          onPointerOut={() => {
            setHovered(false);
          }}
        >
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      ) : null}
    </>
  );
}
