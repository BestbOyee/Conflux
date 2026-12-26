"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { buildGeographicGridPositions } from "@/lib/geography/geographicData";
import { GEOGRAPHIC_GRID_RADIUS } from "@/lib/geography/terrainConfig";
import { useInterfaceStore } from "@/store/interfaceStore";

const GRID_STEP_DEG = 30;

/**
 * Latitude/longitude reference graticule every 30 degrees, constructed with
 * the same geodetic → Earth-local transform chain as the boundaries. Off by
 * default so the default natural view does not show decorative lines.
 */
export function GeographicGrid() {
  const visible = useInterfaceStore((state) => state.layerVisibility.latitudeLongitudeGrid);

  const geometry = useMemo(() => {
    if (!visible) return null;
    const positions = buildGeographicGridPositions(GRID_STEP_DEG, GEOGRAPHIC_GRID_RADIUS);
    if (positions.length === 0) return null;
    const next = new THREE.BufferGeometry();
    next.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return next;
  }, [visible]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  if (!visible || geometry === null) return null;

  return (
    <lineSegments geometry={geometry} name="latitude-longitude-grid" renderOrder={4}>
      <lineBasicMaterial
        color="#93c5fd"
        transparent
        opacity={0.22}
        depthWrite={false}
        toneMapped={false}
      />
    </lineSegments>
  );
}
