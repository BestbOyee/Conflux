"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { solarDirectionScene } from "@/lib/geography/solarPosition";
import { createSeededRandom } from "@/lib/simulation/shared/random";
import { useSimulationStore } from "@/store/simulationStore";
import { SCENE_SUN_DIRECTION, type EarthClockOverride } from "./sceneConstants";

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

interface SpaceEnvironmentProps {
  /**
   * Presentation surfaces that reuse the Earth at a fixed epoch pass the same
   * override here so the directional light matches the Earth's Sun direction.
   */
  clockOverride?: EarthClockOverride | null;
}

/**
 * Scene lighting and a procedural starfield. The directional light direction
 * comes from the same time-dependent solar presentation model as the Earth
 * shader (lib/geography/solarPosition.ts), so lit surfaces agree with the
 * day/night terminator. It remains illustrative for physics: orbital and link
 * calculations do not use it.
 */
export function SpaceEnvironment({ clockOverride = null }: SpaceEnvironmentProps = {}) {
  const lightRef = useRef<THREE.DirectionalLight>(null);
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

  useFrame(() => {
    const light = lightRef.current;
    if (light === null) return;
    const clock = clockOverride ?? useSimulationStore.getState().clock;
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    const direction = solarDirectionScene(unixSeconds);
    light.position.set(direction.x * 12, direction.y * 12, direction.z * 12);
  });

  const initialSunPosition: [number, number, number] = [
    SCENE_SUN_DIRECTION.x * 12,
    SCENE_SUN_DIRECTION.y * 12,
    SCENE_SUN_DIRECTION.z * 12,
  ];

  return (
    <>
      <ambientLight intensity={0.08} color="#8fb4e6" />
      <directionalLight
        ref={lightRef}
        position={initialSunPosition}
        intensity={2.55}
        color="#fff8ec"
      />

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
