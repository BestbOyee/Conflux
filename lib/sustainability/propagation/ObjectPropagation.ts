/**
 * Unified propagation for sustainability orbital objects.
 *
 * - Real catalog objects use the existing Phase 12 SGP4 propagator
 *   (`satellite.js` via `SGP4Propagator`) and the existing TEME -> CONFLUX ECI
 *   conversion. No second SGP4 implementation exists.
 * - Simulated fragments and user-created hypothetical objects use the
 *   documented elliptic two-body Kepler propagator from
 *   `lib/simulation/space/twoBodyKepler.ts`.
 * - Outputs are CALCULATED states, never live tracking measurements.
 */

import type { Vec3 } from "@/types/space";
import type { DerivedOrbitalElements, DataFreshness, DataFreshnessInfo } from "@/types/realWorld";
import type {
  OrbitalObject,
  OrbitalRegionId,
  OrbitalStateVector,
  PropagatedObjectState,
  TrajectorySample,
} from "@/types/sustainability";
import {
  SGP4PropagationError,
  getDefaultPropagator,
  type SGP4Propagator,
} from "@/lib/real-world/propagation/SGP4Propagator";
import {
  temeKmToMeters,
  temeVelocityKmPerSecToMetersPerSec,
} from "@/lib/real-world/propagation/CoordinateTransform";
import { freshnessForRecord } from "@/lib/real-world/provenance/DataProvenance";
import { FRESHNESS_THRESHOLDS } from "@/lib/real-world/provenance/DataFreshness";
import {
  createTwoBodyOrbit,
  derivedOrbitalElementsFromKeplerian,
  orbitalElementsSummaryFromKeplerian,
  propagateTwoBodyOrbit,
  periodSecondsForSemiMajorAxis,
  type KeplerianState,
} from "@/lib/simulation/space/twoBodyKepler";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { assignOrbitalRegion } from "@/lib/sustainability/environment/OrbitalRegions";

interface CachedTwoBodyData {
  orbit: KeplerianState;
  derived: DerivedOrbitalElements;
}

const twoBodyCache = new WeakMap<OrbitalObject, CachedTwoBodyData>();

function cachedTwoBody(object: OrbitalObject): CachedTwoBodyData {
  const cached = twoBodyCache.get(object);
  if (cached !== undefined) return cached;
  if (object.initialState === null) {
    throw new RangeError(`Object ${object.id} has no initial state.`);
  }
  const orbit = createTwoBodyOrbit(
    {
      positionEciMeters: object.initialState.positionEciMeters,
      velocityEciMetersPerSecond: object.initialState.velocityEciMetersPerSecond,
    },
    object.initialState.epochUnixSeconds,
  );
  const derived = derivedOrbitalElementsFromKeplerian(orbit);
  const data = { orbit, derived };
  twoBodyCache.set(object, data);
  return data;
}

export function objectTwoBodyOrbit(object: OrbitalObject): KeplerianState | null {
  if (object.initialState === null) return null;
  try {
    return cachedTwoBody(object).orbit;
  } catch {
    return null;
  }
}

export function objectPropagatesWithSGP4(object: OrbitalObject): boolean {
  return object.elements !== null;
}

export function propagateOrbitalObject(
  object: OrbitalObject,
  unixSeconds: number,
  propagator: SGP4Propagator = getDefaultPropagator(),
): PropagatedObjectState {
  if (!Number.isFinite(unixSeconds)) {
    return {
      objectId: object.id,
      unixSeconds,
      state: null,
      derived: null,
      error: "Requested time is not finite.",
      errorCode: "invalid-time",
      label: "CALCULATED",
    };
  }
  if (object.elements !== null) {
    try {
      const sgp4 = propagator.propagateAtUnixSeconds(object.elements, unixSeconds);
      const position = temeKmToMeters(sgp4.positionTemeKm);
      const velocity = temeVelocityKmPerSecToMetersPerSec(sgp4.velocityTemeKmPerSecond);
      return {
        objectId: object.id,
        unixSeconds,
        state: {
          positionEciMeters: position,
          velocityEciMetersPerSecond: velocity,
        },
        derived: object.derived,
        error: null,
        errorCode: null,
        label: "CALCULATED",
      };
    } catch (error) {
      if (error instanceof SGP4PropagationError) {
        return {
          objectId: object.id,
          unixSeconds,
          state: null,
          derived: null,
          error: error.message,
          errorCode: error.code,
          label: "CALCULATED",
        };
      }
      return {
        objectId: object.id,
        unixSeconds,
        state: null,
        derived: null,
        error: error instanceof Error ? error.message : "Unknown SGP4 propagation error.",
        errorCode: "propagation-error",
        label: "CALCULATED",
      };
    }
  }
  if (object.initialState !== null) {
    try {
      const cached = cachedTwoBody(object);
      const state = propagateTwoBodyOrbit(cached.orbit, unixSeconds);
      const radius = Math.hypot(
        state.positionEciMeters.x,
        state.positionEciMeters.y,
        state.positionEciMeters.z,
      );
      if (radius <= EARTH_MEAN_RADIUS_METERS) {
        return {
          objectId: object.id,
          unixSeconds,
          state: null,
          derived: cached.derived,
          error: "Simulated two-body trajectory intersects the spherical Earth.",
          errorCode: "decayed",
          label: "CALCULATED",
        };
      }
      return {
        objectId: object.id,
        unixSeconds,
        state,
        derived: cached.derived,
        error: null,
        errorCode: null,
        label: "CALCULATED",
      };
    } catch (error) {
      return {
        objectId: object.id,
        unixSeconds,
        state: null,
        derived: null,
        error: error instanceof Error ? error.message : "Unknown two-body propagation error.",
        errorCode: "two-body-error",
        label: "CALCULATED",
      };
    }
  }
  return {
    objectId: object.id,
    unixSeconds,
    state: null,
    derived: null,
    error: "Object has no propagatable orbital elements or initial state.",
    errorCode: "invalid-elements",
    label: "CALCULATED",
  };
}

/** Evaluate a Cartesian state at a time, regardless of whether the object is real or simulated. */
export function propagateObjectStateVector(
  object: OrbitalObject,
  unixSeconds: number,
  propagator: SGP4Propagator = getDefaultPropagator(),
): OrbitalStateVector | null {
  const result = propagateOrbitalObject(object, unixSeconds, propagator);
  return result.state;
}

export function freshnessForObjectAt(object: OrbitalObject, atUnixSeconds: number): DataFreshnessInfo {
  if (object.realRecord !== null) {
    return freshnessForRecord(object.realRecord, atUnixSeconds);
  }
  return {
    status: "unavailable",
    elementAgeSeconds: Number.POSITIVE_INFINITY,
    retrievalAgeSeconds: Number.POSITIVE_INFINITY,
    hasExpandedAccuracyWarning: true,
    isExpired: true,
    note: "Freshness does not apply to simulated hypothetical objects.",
  };
}

export function freshnessStatusForObjectAt(object: OrbitalObject, atUnixSeconds: number): DataFreshness {
  return freshnessForObjectAt(object, atUnixSeconds).status;
}

export interface ObjectOrbitalParameters {
  semiMajorAxisMeters: number;
  eccentricity: number;
  inclinationDeg: number;
  meanAltitudeKm: number;
  orbitalPeriodSeconds: number;
  apogeeAltitudeKm: number;
  perigeeAltitudeKm: number;
  regionId: OrbitalRegionId;
  sourceEpochUnixSeconds: number | null;
}

/** Static orbital parameters from elements (real) or initial state (simulated). */
export function objectOrbitalParameters(object: OrbitalObject): ObjectOrbitalParameters | null {
  if (object.elements !== null && object.derived !== null) {
    const elements = object.elements;
    return {
      semiMajorAxisMeters: object.derived.semiMajorAxisMeters,
      eccentricity: elements.eccentricity,
      inclinationDeg: elements.inclinationDeg,
      meanAltitudeKm: (object.derived.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS) / 1_000,
      orbitalPeriodSeconds: object.derived.orbitalPeriodSeconds,
      apogeeAltitudeKm: object.derived.apogeeAltitudeMeters / 1_000,
      perigeeAltitudeKm: object.derived.perigeeAltitudeMeters / 1_000,
      regionId: assignOrbitalRegion(object.derived),
      sourceEpochUnixSeconds: object.elements.epochUnixSeconds,
    };
  }
  if (object.initialState !== null) {
    try {
      const orbit = cachedTwoBody(object).orbit;
      const summary = orbitalElementsSummaryFromKeplerian(orbit);
      const derived: DerivedOrbitalElements = cachedTwoBody(object).derived;
      return {
        semiMajorAxisMeters: summary.semiMajorAxisMeters,
        eccentricity: summary.eccentricity,
        inclinationDeg: summary.inclinationDeg,
        meanAltitudeKm: (summary.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS) / 1_000,
        orbitalPeriodSeconds: periodSecondsForSemiMajorAxis(summary.semiMajorAxisMeters),
        apogeeAltitudeKm: summary.apogeeAltitudeMeters / 1_000,
        perigeeAltitudeKm: summary.perigeeAltitudeMeters / 1_000,
        regionId: assignOrbitalRegion(derived),
        sourceEpochUnixSeconds: object.initialState.epochUnixSeconds,
      };
    } catch {
      return null;
    }
  }
  return null;
}

/** Sample one orbital period of trajectory points around a reference time. */
export function sampleObjectTrajectory(
  object: OrbitalObject,
  referenceUnixSeconds: number,
  options: { points?: number } = {},
  propagator: SGP4Propagator = getDefaultPropagator(),
): TrajectorySample[] {
  const parameters = objectOrbitalParameters(object);
  if (parameters === null || parameters.orbitalPeriodSeconds <= 0) return [];
  const pointCount = Math.max(8, Math.min(360, Math.floor(options.points ?? 120)));
  const period = parameters.orbitalPeriodSeconds;
  const start = referenceUnixSeconds - period / 2;
  const samples: TrajectorySample[] = [];
  for (let index = 0; index <= pointCount; index += 1) {
    const unixSeconds = start + (period * index) / pointCount;
    const result = propagateOrbitalObject(object, unixSeconds, propagator);
    if (result.state !== null) {
      samples.push({ unixSeconds, positionEciMeters: result.state.positionEciMeters });
    }
  }
  return samples;
}

/** Age warning helper matching Phase 12 thresholds. */
export function propagationAgeWarningFor(object: OrbitalObject, unixSeconds: number): string | null {
  if (object.elements === null) return null;
  const ageSeconds = unixSeconds - object.elements.epochUnixSeconds;
  if (!Number.isFinite(ageSeconds)) return null;
  if (ageSeconds > FRESHNESS_THRESHOLDS.propagationWarningSeconds) {
    return `SGP4 elements are ${(ageSeconds / 86_400).toFixed(1)} days from epoch; accuracy is degraded.`;
  }
  return null;
}

export function stateVectorDistance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
