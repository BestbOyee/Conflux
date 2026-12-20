"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { eciToScene } from "@/lib/simulation/space/coordinateTransforms";
import { sampleCircularOrbitEci } from "@/lib/simulation/space/orbitalMechanics";
import type { OrbitalElements } from "@/types/space";

interface OrbitalPathProps {
  /** Representative orbit for the plane. Must be circular. */
  orbit: OrbitalElements;
  color: string;
  highlighted: boolean;
}

const ORBIT_SAMPLE_COUNT = 180;

/**
 * Closed orbital track for one circular orbital plane, sampled from the same
 * two-body model that moves the satellites. In the inertial scene the track is
 * static; the Earth rotates beneath it.
 */
export function OrbitalPath({ orbit, color, highlighted }: OrbitalPathProps) {
  const geometry = useMemo(() => {
    const points = sampleCircularOrbitEci(orbit, ORBIT_SAMPLE_COUNT).map((positionEciMeters) => {
      const scenePosition = eciToScene(positionEciMeters);
      return new THREE.Vector3(scenePosition.x, scenePosition.y, scenePosition.z);
    });
    return new THREE.BufferGeometry().setFromPoints(points);
  }, [orbit]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <lineLoop geometry={geometry} name="orbital-path" renderOrder={4}>
      <lineBasicMaterial
        color={color}
        transparent
        opacity={highlighted ? 0.78 : 0.36}
        depthWrite={false}
        toneMapped={false}
      />
    </lineLoop>
  );
}
