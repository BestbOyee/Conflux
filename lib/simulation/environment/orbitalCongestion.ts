/**
 * Orbital congestion indicators (pure TypeScript, Phase 7).
 *
 * Simplified engineering approximation:
 * - Satellites are assigned to altitude shells (regions) from their orbital
 *   radius and Earth's mean spherical radius.
 * - Region density = satellite count divided by the spherical-shell volume.
 * - Plane occupancy counts satellites that share the same circular orbital
 *   plane (radius, inclination, RAAN) within a region.
 * - A region is flagged when user-defined density or plane thresholds are met.
 *
 * LIMITATION: These are density-based congestion indicators only. CONFLUX does
 * not model collision probability, conjunction screening, or debris dynamics.
 * A dense region indicator must never be read as a collision prediction.
 */

import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { getCircularOrbitPlaneKey } from "@/lib/simulation/space/orbitalMechanics";
import type {
  CongestionStatus,
  OrbitalCongestionAssessment,
  OrbitalCongestionConfig,
  OrbitalCongestionPlaneOccupancy,
  OrbitalCongestionRegionAssessment,
  OrbitalCongestionThresholds,
} from "@/types/environment";
import type { SatelliteDefinition } from "@/types/space";

export const DEFAULT_ORBITAL_CONGESTION_THRESHOLDS: Readonly<OrbitalCongestionThresholds> =
  Object.freeze({
    densityWarningPerBillionKm3: 0.05,
    densityHighPerBillionKm3: 0.15,
    planeWarningSatellites: 6,
    planeHighSatellites: 10,
  });

/** Default simplified altitude shells for congestion indicators. Meters. */
export const DEFAULT_ORBITAL_CONGESTION_REGIONS: OrbitalCongestionConfig["regions"] = [
  { id: "shell-300-700", label: "300–700 km", minAltitudeMeters: 300_000, maxAltitudeMeters: 700_000 },
  { id: "shell-700-1000", label: "700–1,000 km", minAltitudeMeters: 700_000, maxAltitudeMeters: 1_000_000 },
  { id: "shell-1000-1500", label: "1,000–1,500 km", minAltitudeMeters: 1_000_000, maxAltitudeMeters: 1_500_000 },
  { id: "shell-1500-2000", label: "1,500–2,000 km", minAltitudeMeters: 1_500_000, maxAltitudeMeters: 2_000_000 },
];

export const DEFAULT_ORBITAL_CONGESTION_CONFIG: Readonly<OrbitalCongestionConfig> = Object.freeze({
  ...DEFAULT_ORBITAL_CONGESTION_THRESHOLDS,
  regions: DEFAULT_ORBITAL_CONGESTION_REGIONS,
});

export const ORBITAL_CONGESTION_LIMITATIONS =
  "Congestion indicators count satellites per simplified altitude shell and per shared orbital plane. They are not collision probability, conjunction, or debris-risk predictions.";

export function validateOrbitalCongestionConfig(config: OrbitalCongestionConfig): void {
  const requireNonNegative = (value: number, label: string): void => {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`${label} must be a finite non-negative number.`);
    }
  };
  requireNonNegative(config.densityWarningPerBillionKm3, "densityWarningPerBillionKm3");
  requireNonNegative(config.densityHighPerBillionKm3, "densityHighPerBillionKm3");
  requireNonNegative(config.planeWarningSatellites, "planeWarningSatellites");
  requireNonNegative(config.planeHighSatellites, "planeHighSatellites");
  if (config.densityHighPerBillionKm3 < config.densityWarningPerBillionKm3) {
    throw new RangeError("densityHighPerBillionKm3 must be at least densityWarningPerBillionKm3.");
  }
  if (config.planeHighSatellites < config.planeWarningSatellites) {
    throw new RangeError("planeHighSatellites must be at least planeWarningSatellites.");
  }
  if (config.regions.length === 0) {
    throw new RangeError("At least one orbital congestion region is required.");
  }
  const ids = new Set<string>();
  for (const region of config.regions) {
    if (region.id.trim().length === 0 || region.label.trim().length === 0) {
      throw new RangeError("Orbital congestion regions require an id and label.");
    }
    if (ids.has(region.id)) {
      throw new RangeError(`Duplicate orbital congestion region id "${region.id}".`);
    }
    ids.add(region.id);
    if (
      !Number.isFinite(region.minAltitudeMeters) ||
      !Number.isFinite(region.maxAltitudeMeters) ||
      region.minAltitudeMeters < 0 ||
      region.maxAltitudeMeters <= region.minAltitudeMeters
    ) {
      throw new RangeError(
        `Orbital congestion region "${region.id}" needs 0 <= minAltitudeMeters < maxAltitudeMeters.`,
      );
    }
  }
}

function shellVolumeKm3(minAltitudeMeters: number, maxAltitudeMeters: number): number {
  const innerRadiusKm = (EARTH_MEAN_RADIUS_METERS + minAltitudeMeters) / 1_000;
  const outerRadiusKm = (EARTH_MEAN_RADIUS_METERS + maxAltitudeMeters) / 1_000;
  return (4 / 3) * Math.PI * (outerRadiusKm ** 3 - innerRadiusKm ** 3);
}

function statusForRegion(
  satelliteCount: number,
  densityPerBillionKm3: number,
  busiestPlaneSatelliteCount: number,
  thresholds: OrbitalCongestionThresholds,
): CongestionStatus {
  if (
    densityPerBillionKm3 >= thresholds.densityHighPerBillionKm3 ||
    busiestPlaneSatelliteCount >= thresholds.planeHighSatellites
  ) {
    return "high";
  }
  if (
    densityPerBillionKm3 >= thresholds.densityWarningPerBillionKm3 ||
    busiestPlaneSatelliteCount >= thresholds.planeWarningSatellites
  ) {
    return "moderate";
  }
  return satelliteCount > 0 ? "low" : "low";
}

export function assessOrbitalCongestion(
  satellites: readonly Pick<SatelliteDefinition, "id" | "orbit">[],
  config: OrbitalCongestionConfig = DEFAULT_ORBITAL_CONGESTION_CONFIG,
): OrbitalCongestionAssessment {
  validateOrbitalCongestionConfig(config);
  const thresholds: OrbitalCongestionThresholds = {
    densityWarningPerBillionKm3: config.densityWarningPerBillionKm3,
    densityHighPerBillionKm3: config.densityHighPerBillionKm3,
    planeWarningSatellites: config.planeWarningSatellites,
    planeHighSatellites: config.planeHighSatellites,
  };

  const regions: OrbitalCongestionRegionAssessment[] = config.regions.map((region) => {
    const volumeKm3 = shellVolumeKm3(region.minAltitudeMeters, region.maxAltitudeMeters);
    const planeCounts = new Map<string, number>();
    let satelliteCount = 0;
    for (const satellite of satellites) {
      if (satellite.orbit.eccentricity !== 0) continue;
      const altitudeMeters = satellite.orbit.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS;
      if (
        altitudeMeters < region.minAltitudeMeters ||
        altitudeMeters >= region.maxAltitudeMeters
      ) {
        continue;
      }
      satelliteCount += 1;
      let planeKey: string;
      try {
        planeKey = getCircularOrbitPlaneKey(satellite.orbit);
      } catch {
        planeKey = `unknown-${satellite.id}`;
      }
      planeCounts.set(planeKey, (planeCounts.get(planeKey) ?? 0) + 1);
    }
    const planes: OrbitalCongestionPlaneOccupancy[] = [...planeCounts.entries()]
      .map(([planeKey, count]) => ({ planeKey, satelliteCount: count }))
      .sort((left, right) =>
        right.satelliteCount - left.satelliteCount || left.planeKey.localeCompare(right.planeKey),
      );
    const densityPerBillionKm3 =
      volumeKm3 > 0 ? (satelliteCount / volumeKm3) * 1_000_000_000 : 0;
    const busiestPlaneSatelliteCount = planes[0]?.satelliteCount ?? 0;
    const densityExceeded = densityPerBillionKm3 >= thresholds.densityWarningPerBillionKm3;
    const planeExceeded = busiestPlaneSatelliteCount >= thresholds.planeWarningSatellites;
    return {
      id: region.id,
      label: region.label,
      minAltitudeMeters: region.minAltitudeMeters,
      maxAltitudeMeters: region.maxAltitudeMeters,
      satelliteCount,
      volumeKm3,
      densityPerBillionKm3,
      planeCount: planes.length,
      busiestPlaneSatelliteCount,
      planes,
      status: statusForRegion(
        satelliteCount,
        densityPerBillionKm3,
        busiestPlaneSatelliteCount,
        thresholds,
      ),
      densityExceeded,
      planeExceeded,
    };
  });

  const congestedRegionIds = regions
    .filter((region) => region.densityExceeded || region.planeExceeded)
    .map((region) => region.id);
  let highestDensityRegionId: string | null = null;
  let highestDensityPerBillionKm3 = 0;
  for (const region of regions) {
    if (
      highestDensityRegionId === null ||
      region.densityPerBillionKm3 > highestDensityPerBillionKm3
    ) {
      highestDensityRegionId = region.id;
      highestDensityPerBillionKm3 = region.densityPerBillionKm3;
    }
  }

  return {
    regions,
    thresholds,
    totalSatellitesAssessed: satellites.length,
    congestedRegionIds,
    highestDensityRegionId,
    highestDensityPerBillionKm3,
    collisionRiskModeled: false,
    limitations: ORBITAL_CONGESTION_LIMITATIONS,
  };
}
