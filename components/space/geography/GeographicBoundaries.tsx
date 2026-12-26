"use client";

import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import {
  COUNTRIES,
  buildBoundaryLinePositions,
  parseCountryDataset,
  type CountryFeature,
} from "@/lib/geography/geographicData";
import { GEOGRAPHIC_OVERLAY_RADIUS } from "@/lib/geography/terrainConfig";
import { useEarthStore } from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";

/**
 * Country borders and coastlines from Natural Earth, drawn in the rotating
 * Earth-fixed group so they stay aligned with the surface texture and ground
 * stations. Uses the bundled 1:110m dataset immediately; at high quality it
 * progressively replaces it with the lazy-loaded 1:50m boundaries. Segments
 * crossing the antimeridian are omitted rather than drawn across the globe.
 */
export function GeographicBoundaries() {
  const visible = useInterfaceStore((state) => state.layerVisibility.geographicBoundaries);
  const quality = useEarthStore((state) => state.effectiveQuality);
  const [detailed, setDetailed] = useState<readonly CountryFeature[] | null>(null);

  useEffect(() => {
    if (quality !== "high") return;
    let cancelled = false;
    fetch("/geography/countries-50m.json")
      .then((response) => (response.ok ? response.json() : null))
      .then((json: unknown) => {
        if (cancelled) return;
        const parsed = parseCountryDataset(json);
        if (parsed !== null) setDetailed(parsed);
      })
      .catch(() => {
        // Keep the bundled 1:110m boundaries when the detail file is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [quality]);

  const geometry = useMemo(() => {
    if (!visible) return null;
    const positions = buildBoundaryLinePositions(detailed ?? COUNTRIES, GEOGRAPHIC_OVERLAY_RADIUS);
    if (positions.length === 0) return null;
    const next = new THREE.BufferGeometry();
    next.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return next;
  }, [visible, detailed]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  if (!visible || geometry === null) return null;

  return (
    <lineSegments geometry={geometry} name="geographic-boundaries" renderOrder={4}>
      <lineBasicMaterial
        color="#dbeafe"
        transparent
        opacity={0.24}
        depthWrite={false}
        toneMapped={false}
      />
    </lineSegments>
  );
}
