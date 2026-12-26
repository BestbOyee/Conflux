"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";
import { createEarthAtmosphereMaterial } from "@/lib/rendering/earthMaterials";
import { useEarthStore } from "@/store/earthStore";
import { ATMOSPHERE_RADIUS } from "../sceneConstants";

/**
 * Separate atmospheric limb shell. Rendered as an additive back-side shell
 * around the Earth; it is symmetric and therefore outside the rotating Earth
 * group, so it stays visually stable during camera motion and never affects
 * infrastructure positioning. Intensity is adjustable from the layer panel.
 */
export function EarthAtmosphere({ sunDirection }: { sunDirection: THREE.Vector3 }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () => createEarthAtmosphereMaterial(sunDirection),
    [sunDirection],
  );
  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (mesh === null) return;
    const shaderMaterial = mesh.material as THREE.ShaderMaterial;
    shaderMaterial.uniforms.uIntensity!.value = useEarthStore.getState().atmosphereIntensity;
  });

  return (
    <mesh ref={meshRef} name="earth-atmosphere" scale={ATMOSPHERE_RADIUS} renderOrder={3}>
      <sphereGeometry args={[1, 64, 48]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
}
