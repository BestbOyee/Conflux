"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { earthSurfaceEffectsForMode } from "@/lib/rendering/earthViewModes";
import { resolveEarthLodTier, earthLodState } from "@/lib/rendering/levelOfDetail";
import { createEarthSurfaceMaterial } from "@/lib/rendering/earthMaterials";
import type { EarthQuality } from "@/lib/rendering/renderingQuality";
import type { EarthTextureSet } from "@/lib/rendering/textureManager";
import { useEarthStore } from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";

interface EarthTerrainProps {
  textures: EarthTextureSet;
  quality: EarthQuality;
  sunDirection: THREE.Vector3;
  onSurfaceClick?: ((point: { x: number; y: number; z: number }) => void) | null;
}

/**
 * Earth surface mesh with day/night shading, ocean highlight, city lights,
 * and elevation-driven terrain relief. Mesh density and displacement follow
 * camera distance (level of detail); layer toggles only affect presentation.
 */
export function EarthTerrain({
  textures,
  quality,
  sunDirection,
  onSurfaceClick = null,
}: EarthTerrainProps) {
  const camera = useThree((state) => state.camera);
  const meshRef = useRef<THREE.Mesh>(null);
  const terrainVisible = useInterfaceStore((state) => state.layerVisibility.terrain);
  const nightLightsVisible = useInterfaceStore((state) => state.layerVisibility.nightLights);
  const mode = useEarthStore((state) => state.visualizationMode);
  const effects = useMemo(() => earthSurfaceEffectsForMode(mode), [mode]);

  const [tier, setTier] = useState<"far" | "medium" | "close">(() =>
    resolveEarthLodTier(camera.position.length(), null),
  );
  const lastCheckRef = useRef(0);

  const material = useMemo(
    () => createEarthSurfaceMaterial(textures, sunDirection),
    [textures, sunDirection],
  );
  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  const surfaceSegments = useMemo(
    () => earthLodState(1, quality, tier).surfaceSegments,
    [quality, tier],
  );
  const geometry = useMemo(() => {
    const [widthSegments, heightSegments] = surfaceSegments;
    return new THREE.SphereGeometry(1, widthSegments, heightSegments);
  }, [surfaceSegments]);
  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  // Update shader uniforms when presentation state changes.
  useEffect(() => {
    const mesh = meshRef.current;
    if (mesh === null) return;
    const shaderMaterial = mesh.material as THREE.ShaderMaterial;
    shaderMaterial.uniforms.uTerrainEnabled!.value = terrainVisible ? 1 : 0;
    shaderMaterial.uniforms.uNightLightsEnabled!.value = nightLightsVisible ? 1 : 0;
    shaderMaterial.uniforms.uElevationMode!.value = effects.elevationBlend;
    shaderMaterial.uniforms.uSurfaceExposure!.value = effects.surfaceExposure;
  }, [material, terrainVisible, nightLightsVisible, effects]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (mesh === null) return;
    // Level-of-detail updates are throttled to avoid state churn each frame.
    const now = performance.now();
    if (now - lastCheckRef.current > 250) {
      lastCheckRef.current = now;
      const nextTier = resolveEarthLodTier(camera.position.length(), tier);
      if (nextTier !== tier) {
        setTier(nextTier);
      }
    }
    const currentLod = earthLodState(camera.position.length(), quality, tier);
    const shaderMaterial = mesh.material as THREE.ShaderMaterial;
    shaderMaterial.uniforms.uDisplacementScale!.value = terrainVisible
      ? currentLod.terrainDisplacement
      : 0;
  });

  return (
    <mesh
      ref={meshRef}
      name="earth-surface"
      geometry={geometry}
      material={material}
      renderOrder={0}
      onClick={
        onSurfaceClick === null
          ? undefined
          : (event) => {
              if (event.delta > 5) return;
              event.stopPropagation();
              onSurfaceClick({ x: event.point.x, y: event.point.y, z: event.point.z });
            }
      }
    />
  );
}
