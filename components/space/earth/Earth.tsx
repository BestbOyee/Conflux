"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { gmstRadFromUnixSeconds } from "@/lib/simulation/space/coordinateTransforms";
import { useEarthTextures } from "@/hooks/useEarthTextures";
import { useEarthStore } from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import {
  SCENE_SUN_DIRECTION,
  type EarthClockOverride,
} from "../sceneConstants";
import { EarthAtmosphere } from "./EarthAtmosphere";
import { EarthLayerManager } from "./EarthLayerManager";
import { EarthLighting } from "./EarthLighting";

export type { EarthClockOverride };

/**
 * High-fidelity Earth rendering frame.
 *
 * The scene is inertial (ECI mapped to Y-up). The Earth group's local axes
 * match the ECEF frame at GMST = 0: local +X is longitude 0, local +Y is the
 * north pole, local +Z follows the ECEF right-hand rule. Each frame the group
 * is rotated about scene +Y by GMST(simulated UTC), so surface coordinates,
 * ground stations, satellites, and geographic overlays stay aligned.
 *
 * Sub-layers: EarthLayerManager (surface/terrain/day-night, clouds, geographic
 * boundaries, graticule, labels, selection marker), EarthAtmosphere (separate
 * outer shell), and EarthLighting (shared time-dependent sun direction).
 * Textures load per quality tier; 4096 px imagery is used only at High quality.
 */
export function Earth({
  clockOverride = null,
  onSurfaceClick = null,
}: {
  clockOverride?: EarthClockOverride | null;
  onSurfaceClick?: ((point: { x: number; y: number; z: number }) => void) | null;
} = {}) {
  const earthGroupRef = useRef<THREE.Group>(null);
  const quality = useEarthStore((state) => state.effectiveQuality);
  const showAtmosphere = useInterfaceStore((state) => state.layerVisibility.atmosphere);
  const textures = useEarthTextures(quality);

  // Shared sun direction vector updated each frame by EarthLighting. All
  // Earth shader materials reference this same Vector3 instance.
  const sunDirection = useMemo(
    () =>
      new THREE.Vector3(
        SCENE_SUN_DIRECTION.x,
        SCENE_SUN_DIRECTION.y,
        SCENE_SUN_DIRECTION.z,
      ),
    [],
  );

  useEffect(() => {
    useEarthStore.getState().refreshEffectiveQuality();
  }, []);

  useFrame(() => {
    const group = earthGroupRef.current;
    if (group === null) return;
    const clock = clockOverride ?? useSimulationStore.getState().clock;
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    group.rotation.set(0, gmstRadFromUnixSeconds(unixSeconds), 0);
  });

  if (textures === null) {
    return null;
  }

  return (
    <>
      <group ref={earthGroupRef} name="earth-fixed-frame">
        <EarthLayerManager
          textures={textures}
          quality={quality}
          sunDirection={sunDirection}
          clockOverride={clockOverride}
          onSurfaceClick={onSurfaceClick}
        />
      </group>

      {showAtmosphere ? <EarthAtmosphere sunDirection={sunDirection} /> : null}

      <EarthLighting sunDirection={sunDirection} clockOverride={clockOverride} />
    </>
  );
}
