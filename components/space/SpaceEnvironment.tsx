"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { createSeededRandom } from "@/lib/simulation/shared/random";
import { SCENE_SUN_DIRECTION } from "./sceneConstants";

/** Random points on a spherical shell, in scene units. */
function createStarGeometry(count: number, seed: number, minRadius: number, maxRadius: number): THREE.BufferGeometry {
  const random = createSeededRandom(seed);
  const positions = new Float32Array(count * 3);

  for (let index = 0; index < count; index += 1) {
    const cosTheta = random() * 2 - 1;
    const phi = random() * Math.PI * 2;
    const sinTheta = Math.sqrt(1 - cosTheta * cosTheta);
    const radius = minRadius + random() * (maxRadius - minRadius);

    positions[index * 3] = radius * sinTheta * Math.cos(phi);
    positions[index * 3 + 1] = radius * cosTheta;
    positions[index * 3 + 2] = radius * sinTheta * Math.sin(phi);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return geometry;
}

interface StarLayer {
  key: string;
  geometry: THREE.BufferGeometry;
  material: THREE.PointsMaterial;
}

/**
 * Scene lighting and a procedural starfield. The sun direction is illustrative
 * (fixed in scene space), not an ephemeris calculation; see
 * docs/SIMULATION_MODELS.md.
 */
export function SpaceEnvironment() {
  const starLayers = useMemo<StarLayer[]>(
    () => [
      {
        key: "dim-stars",
        geometry: createStarGeometry(1500, 0x51f15e, 45, 80),
        material: new THREE.PointsMaterial({
          color: new THREE.Color("#c6dcff"),
          size: 1.3,
          sizeAttenuation: false,
          transparent: true,
          opacity: 0.7,
          depthWrite: false,
          toneMapped: false,
        }),
      },
      {
        key: "bright-stars",
        geometry: createStarGeometry(170, 0x2f6b23, 45, 80),
        material: new THREE.PointsMaterial({
          color: new THREE.Color("#f2f7ff"),
          size: 2,
          sizeAttenuation: false,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          toneMapped: false,
        }),
      },
    ],
    [],
  );

  useEffect(() => {
    return () => {
      for (const layer of starLayers) {
        layer.geometry.dispose();
        layer.material.dispose();
      }
    };
  }, [starLayers]);

  const sunPosition: [number, number, number] = [
    SCENE_SUN_DIRECTION.x * 12,
    SCENE_SUN_DIRECTION.y * 12,
    SCENE_SUN_DIRECTION.z * 12,
  ];

  return (
    <>
      <ambientLight intensity={0.075} color="#8fb4e6" />
      <directionalLight position={sunPosition} intensity={2.9} color="#fff8ec" />

      {starLayers.map((layer) => (
        <points
          key={layer.key}
          geometry={layer.geometry}
          material={layer.material}
          frustumCulled={false}
        />
      ))}
    </>
  );
}
