"use client";

import type * as THREE from "three";
import type { EarthQuality } from "@/lib/rendering/renderingQuality";
import type { EarthTextureSet } from "@/lib/rendering/textureManager";
import { useInterfaceStore } from "@/store/interfaceStore";
import type { EarthClockOverride } from "../sceneConstants";
import { GeographicBoundaries } from "../geography/GeographicBoundaries";
import { GeographicGrid } from "../geography/GeographicGrid";
import { GeographicLabels } from "../geography/GeographicLabels";
import { GeographicSelectionMarker } from "../geography/GeographicSelectionMarker";
import { EarthClouds } from "./EarthClouds";
import { EarthTerrain } from "./EarthTerrain";

interface EarthLayerManagerProps {
  textures: EarthTextureSet;
  quality: EarthQuality;
  sunDirection: THREE.Vector3;
  clockOverride?: EarthClockOverride | null;
  onSurfaceClick?: ((point: { x: number; y: number; z: number }) => void) | null;
}

/**
 * Composes the Earth-fixed presentation layers inside the rotating Earth group:
 * surface/terrain, clouds, geographic boundaries, graticule, labels, and the
 * geographic selection marker. Layer toggles read the presentation store and
 * never change simulation state. The atmosphere is a separate outer layer in
 * Earth.tsx so it stays independent of Earth rotation.
 */
export function EarthLayerManager({
  textures,
  quality,
  sunDirection,
  clockOverride = null,
  onSurfaceClick = null,
}: EarthLayerManagerProps) {
  const showSurface = useInterfaceStore((state) => state.layerVisibility.earthSurface);
  const showClouds = useInterfaceStore((state) => state.layerVisibility.clouds);

  return (
    <>
      {showSurface ? (
        <EarthTerrain
          textures={textures}
          quality={quality}
          sunDirection={sunDirection}
          onSurfaceClick={onSurfaceClick}
        />
      ) : null}
      {showSurface && showClouds ? (
        <EarthClouds
          cloudTexture={textures.clouds}
          sunDirection={sunDirection}
          clockOverride={clockOverride}
        />
      ) : null}
      <GeographicBoundaries />
      <GeographicGrid />
      <GeographicLabels clockOverride={clockOverride} />
      <GeographicSelectionMarker />
    </>
  );
}
