/**
 * Distance-based level of detail for the Earth scene.
 *
 * Camera distance is measured from Earth's center in scene units (Earth radius
 * = 1). LOD choices only affect mesh density, terrain displacement, label
 * counts, and texture tier; they never alter simulation geometry.
 */

import {
  EARTH_TERRAIN_LOD_CLOSE_DISTANCE,
  EARTH_TERRAIN_LOD_MEDIUM_DISTANCE,
  terrainDisplacementForCameraDistance,
} from "@/lib/geography/terrainConfig";
import type { EarthQuality } from "./renderingQuality";

export type EarthLodTier = "far" | "medium" | "close";

export interface EarthLodState {
  tier: EarthLodTier;
  /** SphereGeometry width/height segments for the surface mesh. */
  surfaceSegments: [number, number];
  /** Visual terrain displacement in scene units (terrain layer on). */
  terrainDisplacement: number;
  /** Whether geographic labels are worth showing at this distance. */
  labelsEnabled: boolean;
  maxCountryLabels: number;
  maxCityLabels: number;
}

const SEGMENTS: Record<EarthQuality, Record<EarthLodTier, [number, number]>> = {
  low: {
    far: [32, 16],
    medium: [48, 24],
    close: [64, 32],
  },
  medium: {
    far: [64, 32],
    medium: [96, 48],
    close: [128, 64],
  },
  high: {
    far: [96, 48],
    medium: [160, 80],
    close: [256, 128],
  },
};

export function earthLodTierForDistance(distance: number): EarthLodTier {
  if (!Number.isFinite(distance) || distance <= 0) return "far";
  if (distance <= EARTH_TERRAIN_LOD_CLOSE_DISTANCE) return "close";
  if (distance <= EARTH_TERRAIN_LOD_MEDIUM_DISTANCE) return "medium";
  return "far";
}

/**
 * Resolve an LOD tier with hysteresis to avoid frequent switching when the
 * camera sits near a threshold. Returns the previous tier unless the distance
 * has crossed by at least `hysteresis` scene units.
 */
export function resolveEarthLodTier(
  distance: number,
  previous: EarthLodTier | null,
  hysteresis = 0.12,
): EarthLodTier {
  if (!Number.isFinite(distance) || distance <= 0) return "far";
  if (previous === null) return earthLodTierForDistance(distance);

  const closeUpper = EARTH_TERRAIN_LOD_CLOSE_DISTANCE + hysteresis;
  const closeLower = EARTH_TERRAIN_LOD_CLOSE_DISTANCE - hysteresis;
  const mediumUpper = EARTH_TERRAIN_LOD_MEDIUM_DISTANCE + hysteresis;
  const mediumLower = EARTH_TERRAIN_LOD_MEDIUM_DISTANCE - hysteresis;

  if (previous === "close") {
    if (distance <= closeUpper) return "close";
    return distance <= mediumUpper ? "medium" : "far";
  }
  if (previous === "medium") {
    if (distance < closeLower) return "close";
    if (distance <= mediumUpper) return "medium";
    return "far";
  }
  // previous === "far"
  if (distance < closeLower) return "close";
  if (distance <= mediumLower) return "medium";
  return "far";
}

export function earthLodState(
  distance: number,
  quality: EarthQuality,
  tierOverride?: EarthLodTier,
): EarthLodState {
  const tier = tierOverride ?? earthLodTierForDistance(distance);
  const labelsEnabled = quality !== "low" && distance < 3.6;
  let maxCountryLabels = 0;
  let maxCityLabels = 0;
  if (labelsEnabled) {
    if (quality === "high") {
      maxCountryLabels = distance < 2.6 ? 5 : 6;
      maxCityLabels = distance < 2.7 ? 7 : 0;
    } else {
      maxCountryLabels = distance < 2.3 ? 4 : 5;
      maxCityLabels = distance < 2.3 ? 5 : 0;
    }
  }
  return {
    tier,
    surfaceSegments: SEGMENTS[quality][tier],
    terrainDisplacement: terrainDisplacementForCameraDistance(distance),
    labelsEnabled,
    maxCountryLabels,
    maxCityLabels,
  };
}

/**
 * Geographic label visibility thresholds. Labels appear only when the camera is
 * close enough for readable screen space. Low quality skips labels.
 */
export function labelVisibilityForView(
  distance: number,
  quality: EarthQuality,
): { showCountries: boolean; showCities: boolean } {
  const lod = earthLodState(distance, quality);
  return {
    showCountries: lod.labelsEnabled && lod.maxCountryLabels > 0,
    showCities: lod.labelsEnabled && lod.maxCityLabels > 0,
  };
}
