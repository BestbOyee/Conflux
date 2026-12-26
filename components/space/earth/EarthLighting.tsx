"use client";

import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";
import { solarDirectionScene } from "@/lib/geography/solarPosition";
import { useSimulationStore } from "@/store/simulationStore";
import type { EarthClockOverride } from "../sceneConstants";

/**
 * Headless lighting driver for the Earth layers. Each frame it updates the
 * shared sun-direction vector from the same time-dependent presentation model
 * used by the directional light (lib/geography/solarPosition.ts). All Earth
 * shader materials hold a reference to the same Vector3, so updating it once
 * keeps the surface terminator, city lights, clouds, and atmosphere in sync.
 */
export function EarthLighting({
  sunDirection,
  clockOverride = null,
}: {
  sunDirection: THREE.Vector3;
  clockOverride?: EarthClockOverride | null;
}) {
  useFrame(() => {
    const clock = clockOverride ?? useSimulationStore.getState().clock;
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    const direction = solarDirectionScene(unixSeconds);
    sunDirection.set(direction.x, direction.y, direction.z);
  });
  return null;
}
