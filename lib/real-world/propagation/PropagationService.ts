/**
 * Higher-level propagation service turning catalog records into positioned
 * states for tracking, pass prediction, coverage comparison and the 3D scene.
 * All returned states are labeled CALCULATED.
 */

import type {
  PropagatedSatelliteState,
  RealSatelliteRecord,
} from "@/types/realWorld";
import type { Vec3 } from "@/types/space";
import { FRESHNESS_THRESHOLDS } from "@/lib/real-world/provenance/DataFreshness";
import {
  SGP4Propagator,
  SGP4PropagationError,
  getDefaultPropagator,
  type SGP4PropagationOptions,
} from "./SGP4Propagator";
import {
  temeKmToMeters,
  temeToConfluxEciMeters,
  temeToGeodeticDegrees,
  temeToScene,
  temeVelocityKmPerSecToMetersPerSec,
} from "./CoordinateTransform";
import type { GeodeticDegrees } from "@/types/realWorld";

export interface PropagateRecordOptions extends SGP4PropagationOptions {
  propagator?: SGP4Propagator;
}

export interface PropagatedRecordResult {
  record: RealSatelliteRecord;
  state: PropagatedSatelliteState | null;
  error: string | null;
  errorCode: SGP4PropagationError["code"] | null;
}

function accuracyWarningForAge(ageSeconds: number): string | null {
  if (!Number.isFinite(ageSeconds)) return "Element age is unknown.";
  if (ageSeconds > FRESHNESS_THRESHOLDS.propagationWarningSeconds) {
    const days = (ageSeconds / 86_400).toFixed(1);
    return `SGP4 elements are ${days} days from epoch; position accuracy is degraded (warning threshold 7 days).`;
  }
  return null;
}

/**
 * Propagate one catalog record at a Unix time. Throws SGP4PropagationError for
 * invalid, expired or unpropagatable records; callers that render many records
 * should use `propagateCatalogSafely`.
 */
export function propagateSatelliteRecord(
  record: RealSatelliteRecord,
  unixSeconds: number,
  options: PropagateRecordOptions = {},
): PropagatedSatelliteState {
  const propagator = options.propagator ?? getDefaultPropagator();
  const sgp4State = propagator.propagateAtUnixSeconds(record.elements, unixSeconds, {
    skipExpiryCheck: options.skipExpiryCheck,
  });
  const positionTemeMeters = temeKmToMeters(sgp4State.positionTemeKm);
  const velocityTemeMetersPerSecond = temeVelocityKmPerSecToMetersPerSec(sgp4State.velocityTemeKmPerSecond);
  const positionEciMeters = temeToConfluxEciMeters(positionTemeMeters);
  const geodetic: GeodeticDegrees = temeToGeodeticDegrees(positionTemeMeters, unixSeconds);
  const speedMetersPerSecond = Math.hypot(
    velocityTemeMetersPerSecond.x,
    velocityTemeMetersPerSecond.y,
    velocityTemeMetersPerSecond.z,
  );
  const ageSeconds = unixSeconds - record.elements.epochUnixSeconds;
  return {
    noradCatalogId: record.noradCatalogId,
    unixSeconds,
    temePositionMeters: positionTemeMeters,
    temeVelocityMetersPerSecond: velocityTemeMetersPerSecond,
    positionEciMeters,
    velocityEciMetersPerSecond: velocityTemeMetersPerSecond,
    geodetic,
    speedMetersPerSecond,
    label: "CALCULATED",
    accuracyWarning: accuracyWarningForAge(ageSeconds),
  };
}

/** Propagate many records without throwing; returns per-record state or error. */
export function propagateCatalogSafely(
  records: readonly RealSatelliteRecord[],
  unixSeconds: number,
  options: PropagateRecordOptions = {},
): PropagatedRecordResult[] {
  return records.map((record) => {
    try {
      return {
        record,
        state: propagateSatelliteRecord(record, unixSeconds, options),
        error: null,
        errorCode: null,
      };
    } catch (error) {
      if (error instanceof SGP4PropagationError) {
        return { record, state: null, error: error.message, errorCode: error.code };
      }
      return {
        record,
        state: null,
        error: error instanceof Error ? error.message : "Unknown propagation error.",
        errorCode: "propagation-error",
      };
    }
  });
}

/** Scene coordinates (Y-up, Earth radius = 1) for a propagated state. */
export function propagatedStateToScenePosition(
  state: PropagatedSatelliteState,
  sceneEarthRadius?: number,
): Vec3 {
  return temeToScene(state.temePositionMeters, sceneEarthRadius);
}

/** TEME position for a record at time t, suitable for coverage calculations. */
export function propagateRecordForCoverage(
  record: RealSatelliteRecord,
  unixSeconds: number,
  options: PropagateRecordOptions = {},
): { positionEciMeters: Vec3; geodetic: GeodeticDegrees } | null {
  try {
    const state = propagateSatelliteRecord(record, unixSeconds, options);
    return { positionEciMeters: state.positionEciMeters, geodetic: state.geodetic };
  } catch {
    return null;
  }
}

/** Human-readable propagation error for UI states (expired vs invalid). */
export function describePropagationError(code: SGP4PropagationError["code"] | null, message: string): string {
  switch (code) {
    case "expired-elements":
      return `Unavailable at this time: ${message}`;
    case "invalid-elements":
    case "satrec-initialization":
      return `Orbital elements cannot be propagated: ${message}`;
    case "propagation-error":
      return `SGP4 could not calculate a valid position: ${message}`;
    case "invalid-time":
    default:
      return message;
  }
}

export type { GeodeticDegrees };
