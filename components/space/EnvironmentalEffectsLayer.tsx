"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";

/**
 * Visual marker for active external environmental events.
 *
 * Space weather is shown as a faint amber shell around Earth. Affected
 * satellites and stations get their own rings in their layer components.
 * Presentation only: toggling this layer never changes simulation state.
 */
export function EnvironmentalEffectsLayer() {
  const enabled = useInterfaceStore((state) => state.layerVisibility.environmentalEffects);
  const effects = useSimulationStore((state) => state.simulationState.environmentalEffects);
  const spaceWeatherActive = useMemo(
    () => effects.some((effect) => effect.kind === "space-weather"),
    [effects],
  );

  if (!enabled || !spaceWeatherActive) {
    return null;
  }

  return (
    <group name="environmental-effects-layer">
      <mesh renderOrder={2}>
        <sphereGeometry args={[1.16, 32, 20]} />
        <meshBasicMaterial
          color="#fbbf24"
          wireframe
          transparent
          opacity={0.08}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
