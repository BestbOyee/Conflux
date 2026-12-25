/**
 * Collision-avoidance maneuver model.
 *
 * This is an isolated educational planning model, not an operational maneuver
 * command or flight-dynamics tool. Two maneuver definitions are supported:
 *
 * 1. Impulsive RTN velocity change: an instantaneous velocity change applied
 *    at the maneuver time in the object's local radial / along-track /
 *    cross-track (RTN) frame. The post-burn Cartesian state is propagated with
 *    the documented elliptic two-body Kepler model.
 * 2. Element adjustment: small instantaneous changes to semi-major axis,
 *    eccentricity and inclination applied to the osculating elements at the
 *    maneuver time, then converted back to a Cartesian state. This is a
 *    simplified element-set edit that produces a real velocity change at the
 *    maneuver time; it is NOT a finite-thrust transfer or an operational
 *    maneuver plan.
 *
 * Real catalog records are never modified. The modified trajectory exists only
 * in this isolated evaluation.
 */

import type {
  ManeuverConfig,
  ManeuverValidation,
  OrbitalElementsSummary,
  OrbitalStateVector,
} from "@/types/sustainability";
import type { ConjunctionRecord, OrbitalObject } from "@/types/sustainability";
import type { Vec3 } from "@/types/space";
import {
  keplerianToStateVector,
  orbitalElementsSummaryFromKeplerian,
  radialTransverseNormalUnitVectors,
  stateVectorToKeplerian,
  type KeplerianState,
} from "@/lib/simulation/space/twoBodyKepler";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { vec3Magnitude, vec3Scale, vec3Add } from "@/lib/sustainability/conjunction/RelativeMotion";

export const MAX_MANEUVER_DELTA_V_MPS = 1_000;
export const MIN_SAFE_PERIGEE_ALTITUDE_METERS = 0;
export const MANEUVER_WARNING_PERIGEE_ALTITUDE_METERS = 160_000;
export const STANDARD_GRAVITY_MPS2 = 9.80665;

export const MANEUVER_LIMITATIONS: readonly string[] = [
  "Isolated educational simulation. No maneuver is sent to a spacecraft and no real catalog record or saved design is modified.",
  "After the maneuver time, the modified object is propagated with a two-body Kepler model (no drag, J2, third-body effects, solar radiation pressure or relativity).",
  "The unmodified catalog object may be propagated with SGP4, so small model differences between SGP4 and two-body propagation can contribute to the miss-distance change.",
  "Public orbital data has no covariance, so no collision probability is computed before or after the maneuver.",
  "Propellant mass is an ASSUMED estimate from user-supplied mass and specific impulse using the rocket equation; real spacecraft mass and propulsion performance are unknown.",
  "Geometric ground coverage is a single-snapshot calculation with a 30° grid at ≥10° elevation; it is not an operational coverage or availability prediction.",
  "This is not operational maneuver planning. Real avoidance decisions require certified conjunction assessment, covariance, tracking updates and mission constraints outside CONFLUX.",
];

export const MANEUVER_NOTES = {
  impulse:
    "Impulsive RTN maneuver: velocity change is applied at the maneuver time as Δv = radial Δv × r̂ + along-track Δv × t̂ + normal Δv × n̂, where r̂ is radial, n̂ is orbit normal and t̂ = n̂ × r̂ is along-track. The new state is propagated with the elliptic two-body Kepler model.",
  element:
    "Element adjustment: changes are applied instantaneously to the osculating semi-major axis, eccentricity and inclination at the maneuver time. The resulting state is propagated with the elliptic two-body Kepler model. This is a simplified element edit, not a transfer-orbit design.",
} as const;

export interface ManeuverContext {
  conjunction: ConjunctionRecord;
  targetObject: OrbitalObject;
  otherObject: OrbitalObject;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function validateManeuverConfig(config: ManeuverConfig, context: ManeuverContext): ManeuverValidation {
  const errors: string[] = [];
  const { conjunction, targetObject } = context;
  if (config.conjunctionId !== conjunction.id) {
    errors.push("Maneuver does not reference the selected conjunction.");
  }
  if (config.targetObjectId !== targetObject.id) {
    errors.push("Maneuver target does not match the supplied target object.");
  }
  if (config.targetObjectId !== conjunction.first.objectId && config.targetObjectId !== conjunction.second.objectId) {
    errors.push("Maneuver target must be one of the two objects in the conjunction.");
  }
  if (!isFiniteNumber(config.maneuverTimeUnixSeconds)) {
    errors.push("Maneuver time must be finite.");
  } else {
    if (config.maneuverTimeUnixSeconds < conjunction.screeningStartUnixSeconds) {
      errors.push("Maneuver time is before the conjunction screening interval.");
    }
    if (config.maneuverTimeUnixSeconds > conjunction.closestApproachUnixSeconds) {
      errors.push("Maneuver time must be at or before the original closest-approach time to change that encounter.");
    }
  }
  const types = ["along-track", "radial", "cross-track", "combined-rtn", "element-adjustment"] as const;
  if (!types.includes(config.maneuverType)) {
    errors.push(`Unsupported maneuver type "${String(config.maneuverType)}".`);
  }
  for (const [label, value] of [
    ["Along-track Δv", config.deltaVAlongTrackMps],
    ["Radial Δv", config.deltaVRadialMps],
    ["Cross-track Δv", config.deltaVCrossTrackMps],
    ["Δ semi-major axis", config.deltaSemiMajorAxisKm],
    ["Δ eccentricity", config.deltaEccentricity],
    ["Δ inclination", config.deltaInclinationDeg],
  ] as const) {
    if (!isFiniteNumber(value)) errors.push(`${label} must be a finite number.`);
  }
  if (!isFiniteNumber(config.assumedWetMassKg) || config.assumedWetMassKg < 1 || config.assumedWetMassKg > 1_000_000) {
    errors.push("Assumed wet mass must be between 1 kg and 1,000,000 kg.");
  }
  if (
    !isFiniteNumber(config.assumedSpecificImpulseSeconds) ||
    config.assumedSpecificImpulseSeconds < 1 ||
    config.assumedSpecificImpulseSeconds > 1_000
  ) {
    errors.push("Assumed specific impulse must be between 1 s and 1,000 s.");
  }
  if (
    config.operationalDeltaVBudgetMps !== null &&
    (!isFiniteNumber(config.operationalDeltaVBudgetMps) || config.operationalDeltaVBudgetMps < 0)
  ) {
    errors.push("Operational Δv budget must be zero or greater, or empty when not used.");
  }
  const dvAlong = config.deltaVAlongTrackMps;
  const dvRadial = config.deltaVRadialMps;
  const dvCross = config.deltaVCrossTrackMps;
  if (errors.length === 0) {
    if (config.maneuverType === "element-adjustment") {
      if (dvAlong !== 0 || dvRadial !== 0 || dvCross !== 0) {
        errors.push("Element adjustment requires zero RTN velocity-change components.");
      }
      if (
        config.deltaSemiMajorAxisKm === 0 &&
        config.deltaEccentricity === 0 &&
        config.deltaInclinationDeg === 0
      ) {
        errors.push("Element adjustment must change at least one of semi-major axis, eccentricity or inclination.");
      }
    } else {
      if (
        config.deltaSemiMajorAxisKm !== 0 ||
        config.deltaEccentricity !== 0 ||
        config.deltaInclinationDeg !== 0
      ) {
        errors.push("RTN velocity-change maneuvers require zero element-change fields.");
      }
      const magnitude = Math.hypot(dvAlong, dvRadial, dvCross);
      if (magnitude === 0) {
        errors.push("Maneuver must have a non-zero velocity change.");
      } else if (magnitude > MAX_MANEUVER_DELTA_V_MPS) {
        errors.push(`Velocity change magnitude must be at most ${MAX_MANEUVER_DELTA_V_MPS} m/s.`);
      }
      if (config.maneuverType === "along-track") {
        if (dvRadial !== 0 || dvCross !== 0) errors.push("Along-track maneuver requires zero radial and cross-track Δv.");
        if (dvAlong === 0) errors.push("Along-track maneuver requires a non-zero along-track Δv.");
      } else if (config.maneuverType === "radial") {
        if (dvAlong !== 0 || dvCross !== 0) errors.push("Radial maneuver requires zero along-track and cross-track Δv.");
        if (dvRadial === 0) errors.push("Radial maneuver requires a non-zero radial Δv.");
      } else if (config.maneuverType === "cross-track") {
        if (dvAlong !== 0 || dvRadial !== 0) errors.push("Cross-track maneuver requires zero along-track and radial Δv.");
        if (dvCross === 0) errors.push("Cross-track maneuver requires a non-zero cross-track Δv.");
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export interface BuiltManeuverState {
  burnStateBefore: OrbitalStateVector;
  burnStateAfter: OrbitalStateVector;
  deltaVVectorEciMetersPerSecond: Vec3;
  deltaVMagnitudeMps: number;
  modifiedOrbit: KeplerianState;
  originalElementsAtBurn: OrbitalElementsSummary;
  modifiedElementsAfterBurn: OrbitalElementsSummary;
  warnings: string[];
  modelNote: string;
}

/**
 * Build the post-maneuver state from the target's propagated state at the
 * maneuver time. Throws RangeError for invalid/unsafe results.
 */
export function buildManeuverState(
  config: ManeuverConfig,
  targetStateAtBurn: OrbitalStateVector,
): BuiltManeuverState {
  if (!Number.isFinite(config.maneuverTimeUnixSeconds)) {
    throw new RangeError("Maneuver time must be finite.");
  }
  const burnTime = config.maneuverTimeUnixSeconds;
  const originalOrbit = stateVectorToKeplerian(targetStateAtBurn, burnTime);
  const originalElementsAtBurn = orbitalElementsSummaryFromKeplerian(originalOrbit);
  const warnings: string[] = [];
  let burnStateAfter: OrbitalStateVector;
  let deltaVVectorEciMetersPerSecond: Vec3;
  let modifiedOrbit: KeplerianState;
  let modelNote: string;

  if (config.maneuverType === "element-adjustment") {
    const nextSemiMajorAxisMeters = originalOrbit.semiMajorAxisMeters + config.deltaSemiMajorAxisKm * 1_000;
    const nextEccentricity = originalOrbit.eccentricity + config.deltaEccentricity;
    const nextInclinationRad = originalOrbit.inclinationRad + (config.deltaInclinationDeg * Math.PI) / 180;
    if (!Number.isFinite(nextSemiMajorAxisMeters) || nextSemiMajorAxisMeters <= 0) {
      throw new RangeError("Element adjustment produces a non-positive semi-major axis.");
    }
    if (!Number.isFinite(nextEccentricity) || nextEccentricity < 0 || nextEccentricity >= 1) {
      throw new RangeError("Element adjustment must keep eccentricity in [0, 1).");
    }
    if (nextInclinationRad < 0 || nextInclinationRad > Math.PI) {
      throw new RangeError("Element adjustment must keep inclination in [0, 180] degrees.");
    }
    const perigeeAltitude =
      nextSemiMajorAxisMeters * (1 - nextEccentricity) - EARTH_MEAN_RADIUS_METERS;
    if (perigeeAltitude < MIN_SAFE_PERIGEE_ALTITUDE_METERS) {
      throw new RangeError("Element adjustment places the modified orbit's perigee below Earth's surface.");
    }
    const candidateOrbit: KeplerianState = {
      semiMajorAxisMeters: nextSemiMajorAxisMeters,
      eccentricity: nextEccentricity,
      inclinationRad: nextInclinationRad,
      raanRad: originalOrbit.raanRad,
      argumentOfPeriapsisRad: originalOrbit.argumentOfPeriapsisRad,
      meanAnomalyAtEpochRad: originalOrbit.meanAnomalyAtEpochRad,
      epochUnixSeconds: burnTime,
    };
    burnStateAfter = keplerianToStateVector(candidateOrbit, burnTime);
    modifiedOrbit = stateVectorToKeplerian(burnStateAfter, burnTime);
    deltaVVectorEciMetersPerSecond = {
      x: burnStateAfter.velocityEciMetersPerSecond.x - targetStateAtBurn.velocityEciMetersPerSecond.x,
      y: burnStateAfter.velocityEciMetersPerSecond.y - targetStateAtBurn.velocityEciMetersPerSecond.y,
      z: burnStateAfter.velocityEciMetersPerSecond.z - targetStateAtBurn.velocityEciMetersPerSecond.z,
    };
    const magnitude = vec3Magnitude(deltaVVectorEciMetersPerSecond);
    if (magnitude > MAX_MANEUVER_DELTA_V_MPS) {
      throw new RangeError(
        `Element adjustment requires an equivalent velocity change of ${magnitude.toFixed(1)} m/s, above the ${MAX_MANEUVER_DELTA_V_MPS} m/s model limit.`,
      );
    }
    modelNote = MANEUVER_NOTES.element;
    warnings.push(
      "Element adjustment is applied instantaneously at the maneuver time as an osculating-element change; it is not a finite-burn transfer.",
    );
  } else {
    const frame = radialTransverseNormalUnitVectors(targetStateAtBurn);
    const deltaVVector = vec3Add(
      vec3Add(
        vec3Scale(frame.radial, config.deltaVRadialMps),
        vec3Scale(frame.alongTrack, config.deltaVAlongTrackMps),
      ),
      vec3Scale(frame.crossTrack, config.deltaVCrossTrackMps),
    );
    const magnitude = vec3Magnitude(deltaVVector);
    if (!Number.isFinite(magnitude) || magnitude <= 0) {
      throw new RangeError("Maneuver must have a non-zero finite velocity change.");
    }
    if (magnitude > MAX_MANEUVER_DELTA_V_MPS) {
      throw new RangeError(`Velocity change magnitude must be at most ${MAX_MANEUVER_DELTA_V_MPS} m/s.`);
    }
    const newVelocity = vec3Add(targetStateAtBurn.velocityEciMetersPerSecond, deltaVVector);
    burnStateAfter = {
      positionEciMeters: { ...targetStateAtBurn.positionEciMeters },
      velocityEciMetersPerSecond: newVelocity,
    };
    modifiedOrbit = stateVectorToKeplerian(burnStateAfter, burnTime);
    deltaVVectorEciMetersPerSecond = deltaVVector;
    modelNote = MANEUVER_NOTES.impulse;
  }

  const modifiedElementsAfterBurn = orbitalElementsSummaryFromKeplerian(modifiedOrbit);
  if (modifiedElementsAfterBurn.perigeeAltitudeMeters < MIN_SAFE_PERIGEE_ALTITUDE_METERS) {
    throw new RangeError("Modified orbit intersects the spherical Earth.");
  }
  if (modifiedElementsAfterBurn.perigeeAltitudeMeters < MANEUVER_WARNING_PERIGEE_ALTITUDE_METERS) {
    warnings.push(
      `Modified orbit perigee altitude is ${(modifiedElementsAfterBurn.perigeeAltitudeMeters / 1_000).toFixed(1)} km, below 160 km. The modeled orbit would pass through the dense atmosphere.`,
    );
  }
  return {
    burnStateBefore: targetStateAtBurn,
    burnStateAfter,
    deltaVVectorEciMetersPerSecond,
    deltaVMagnitudeMps: vec3Magnitude(deltaVVectorEciMetersPerSecond),
    modifiedOrbit,
    originalElementsAtBurn,
    modifiedElementsAfterBurn,
    warnings,
    modelNote,
  };
}

export function estimatePropellantMassKg(
  deltaVMagnitudeMps: number,
  wetMassKg: number,
  specificImpulseSeconds: number,
): number | null {
  if (
    !Number.isFinite(deltaVMagnitudeMps) ||
    !Number.isFinite(wetMassKg) ||
    !Number.isFinite(specificImpulseSeconds) ||
    wetMassKg <= 0 ||
    specificImpulseSeconds <= 0 ||
    deltaVMagnitudeMps < 0
  ) {
    return null;
  }
  const exhaustVelocity = specificImpulseSeconds * STANDARD_GRAVITY_MPS2;
  const massRatio = Math.exp(deltaVMagnitudeMps / exhaustVelocity);
  if (!Number.isFinite(massRatio)) return null;
  const propellantKg = wetMassKg * (1 - 1 / massRatio);
  return Number.isFinite(propellantKg) ? propellantKg : null;
}
