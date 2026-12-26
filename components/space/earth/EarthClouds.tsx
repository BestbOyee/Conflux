"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { createEarthCloudMaterial } from "@/lib/rendering/earthMaterials";
import { useEarthStore } from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import {
  CLOUD_DRIFT_RAD_PER_SIM_SECOND,
  CLOUD_LAYER_RADIUS,
  type EarthClockOverride,
} from "../sceneConstants";

interface EarthCloudsProps {
  cloudTexture: THREE.Texture;
  sunDirection: THREE.Vector3;
  clockOverride?: EarthClockOverride | null;
}

/**
 * Independent cloud sphere. The layer rotates with the Earth group (GMST) plus
 * a slow relative drift driven by simulated time, so clouds pause when the
 * simulation pauses and never advance from uncontrolled frame deltas. The
 * texture is a static visual approximation, not live weather. Opacity is
 * adjustable from the layer panel; clouds are presentation only and never
 * affect communication links.
 */
export function EarthClouds({ cloudTexture, sunDirection, clockOverride = null }: EarthCloudsProps) {
  const visible = useInterfaceStore((state) => state.layerVisibility.clouds);
  const meshRef = useRef<THREE.Mesh>(null);

  const material = useMemo(
    () => createEarthCloudMaterial(cloudTexture, sunDirection),
    [cloudTexture, sunDirection],
  );
  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (mesh === null) return;
    const clock = clockOverride ?? useSimulationStore.getState().clock;
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    // Relative drift is a pure function of simulated time (no frame delta).
    mesh.rotation.y = (unixSeconds * CLOUD_DRIFT_RAD_PER_SIM_SECOND) % (Math.PI * 2);
    const shaderMaterial = mesh.material as THREE.ShaderMaterial;
    shaderMaterial.uniforms.uOpacity!.value = useEarthStore.getState().cloudOpacity;
  });

  if (!visible) return null;

  return (
    <mesh
      ref={meshRef}
      name="earth-clouds"
      scale={CLOUD_LAYER_RADIUS}
      material={material}
      renderOrder={2}
    >
      <sphereGeometry args={[1, 64, 48]} />
    </mesh>
  );
}
