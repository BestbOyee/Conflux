/**
 * Trajectory sampling and mission-impact helpers for maneuver evaluation.
 * Geometric coverage reuses the existing CONFLUX coverage model
 * (`calculateGeographicCoverage`); no second coverage model is created.
 */

import type { OrbitalObject, TrajectorySample } from "@/types/sustainability";
import type { Satellite } from "@/types/space";
import type { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";
import { calculateGeographicCoverage } from "@/lib/simulation/analysis/resilience";
import { propagateOrbitalObject } from "@/lib/sustainability/propagation/ObjectPropagation";
import { propagateTwoBodyOrbit, type KeplerianState } from "@/lib/simulation/space/twoBodyKepler";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import type { OrbitalStateVector } from "@/types/sustainability";

export const MANEUVER_COVERAGE_OPTIONS = {
  definition: "geometric-visibility" as const,
  minimumElevationDeg: 10,
  samplingStepDeg: 30,
  region: "global" as const,
};

function geometrySatelliteForState(id: string, state: OrbitalStateVector): Satellite {
  return {
    id,
    name: id,
    category: "communication",
    orbit: {
      semiMajorAxisMeters: 7_000_000,
      eccentricity: 0,
      inclinationRad: 0,
      raanRad: 0,
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: 0,
      epochUnixSeconds: 0,
    },
    communicationRangeMeters: 0,
    communicationCapacityMbps: 0,
    powerCapacityWh: 0,
    powerConsumptionRateWatts: 0,
    powerGenerationRateWatts: 0,
    operationalPowerThresholdWh: 0,
    status: "operational",
    currentPowerWh: 0,
    positionEciMeters: state.positionEciMeters,
    velocityEciMetersPerSecond: state.velocityEciMetersPerSecond,
  };
}

/**
 * Geometric global coverage fraction for one object at one snapshot time using
 * the existing coverage grid (30°, ≥10° elevation). Not an availability
 * prediction.
 */
export function geometricCoverageFractionForState(
  state: OrbitalStateVector | null,
  unixSeconds: number,
): number | null {
  if (state === null) return null;
  try {
    const metrics = calculateGeographicCoverage({
      satellites: [geometrySatelliteForState("object", state)],
      groundStations: [],
      links: [],
      unixSeconds,
      options: MANEUVER_COVERAGE_OPTIONS,
    });
    return metrics.geometricCoverageFraction;
  } catch {
    return null;
  }
}

export function propagateModifiedOrbitState(
  orbit: KeplerianState,
  unixSeconds: number,
): OrbitalStateVector | null {
  if (!Number.isFinite(unixSeconds)) return null;
  try {
    const state = propagateTwoBodyOrbit(orbit, unixSeconds);
    const radius = Math.hypot(
      state.positionEciMeters.x,
      state.positionEciMeters.y,
      state.positionEciMeters.z,
    );
    if (radius <= EARTH_MEAN_RADIUS_METERS) return null;
    return state;
  } catch {
    return null;
  }
}

/**
 * Sample original and modified trajectories over the same post-maneuver span.
 * Original samples use the object's real propagator; modified samples use the
 * two-body post-maneuver orbit.
 */
export function sampleManeuverTrajectories(args: {
  originalObject: OrbitalObject;
  modifiedOrbit: KeplerianState;
  maneuverTimeUnixSeconds: number;
  modifiedPeriodSeconds: number;
  originalPeriodSeconds: number;
  points?: number;
  propagator?: SGP4Propagator;
}): {
  originalSamples: TrajectorySample[];
  modifiedSamples: TrajectorySample[];
  note: string;
} {
  const pointCount = Math.max(16, Math.min(240, Math.floor(args.points ?? 120)));
  const spanSeconds = Math.max(
    args.originalPeriodSeconds,
    args.modifiedPeriodSeconds,
  );
  const originalSamples: TrajectorySample[] = [];
  const modifiedSamples: TrajectorySample[] = [];
  let originalStopped = false;
  for (let index = 0; index <= pointCount; index += 1) {
    const t = args.maneuverTimeUnixSeconds + (spanSeconds * index) / pointCount;
    if (!originalStopped) {
      const original = propagateOrbitalObject(args.originalObject, t, args.propagator);
      if (original.state !== null) {
        originalSamples.push({ unixSeconds: t, positionEciMeters: original.state.positionEciMeters });
      } else {
        originalStopped = true;
      }
    }
    const modified = propagateModifiedOrbitState(args.modifiedOrbit, t);
    if (modified !== null) {
      modifiedSamples.push({ unixSeconds: t, positionEciMeters: modified.positionEciMeters });
    }
  }
  return {
    originalSamples,
    modifiedSamples,
    note:
      "Both trajectories are sampled over the same post-maneuver time span of one orbital period (the longer of the original and modified periods). Original positions use the object's propagator; modified positions use the two-body post-maneuver orbit.",
  };
}
