/**
 * Two-body orbital mechanics.
 *
 * Model
 * -----
 * A satellite moves under Earth's gravity alone, modeled as a point mass with
 * standard gravitational parameter mu = 3.986004418e14 m^3/s^2. For a circular
 * orbit of radius r from Earth's center:
 *
 *   angular rate:  n = sqrt(mu / r^3)        (rad/s)
 *   orbital period: T = 2*pi * sqrt(r^3 / mu) (s)
 *   orbital speed:  v = sqrt(mu / r)          (m/s)
 *
 * Position and velocity are analytic functions of absolute time, so they do not
 * depend on how simulation time is stepped. No drag, J2 oblateness, third-body
 * gravity, solar radiation pressure, or maneuvers are modeled.
 *
 * Frames
 * ------
 * Orbital elements are converted from the perifocal frame to ECI with the
 * standard rotation Rz(RAAN) * Rx(inclination) * Rz(argumentOfPeriapsis).
 * For a circular orbit, true anomaly equals mean anomaly and the argument of
 * latitude is u(t) = argumentOfPeriapsis + meanAnomalyAtEpoch + n * (t - epoch).
 *
 * Scope in Phase 2
 * ----------------
 * Only circular orbits (eccentricity exactly 0) are supported. The element
 * model and rotation math already carry eccentricity and argument of periapsis
 * so elliptical propagation (Kepler's equation) can be added behind the same
 * `propagateOrbit` entry point without changing callers.
 */

import { EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2 } from "@/lib/simulation/shared/constants";
import { normalizeAngleRad } from "@/lib/simulation/shared/units";
import {
  assertFiniteNumber,
  assertFinitePositive,
  assertValidOrbitalElements,
} from "@/lib/simulation/shared/validation";
import type { OrbitalElements, Vec3 } from "@/types/space";

export interface OrbitState {
  /** Position in the Earth-centered inertial frame. Meters. */
  positionEciMeters: Vec3;
  /** Velocity in the Earth-centered inertial frame. Meters per second. */
  velocityEciMetersPerSecond: Vec3;
}

const MU = EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2;

/**
 * Orbital period for a Keplerian orbit with the given semi-major axis.
 * T = 2*pi * sqrt(a^3 / mu). Seconds.
 */
export function computeOrbitalPeriodSeconds(semiMajorAxisMeters: number): number {
  assertFinitePositive(semiMajorAxisMeters, "semiMajorAxisMeters");
  return 2 * Math.PI * Math.sqrt(semiMajorAxisMeters ** 3 / MU);
}

/**
 * Mean motion n = sqrt(mu / a^3). Radians per second.
 * For a circular orbit this equals the orbital angular rate.
 */
export function computeMeanMotionRadPerSecond(semiMajorAxisMeters: number): number {
  assertFinitePositive(semiMajorAxisMeters, "semiMajorAxisMeters");
  return Math.sqrt(MU / semiMajorAxisMeters ** 3);
}

/**
 * Speed of a body on a circular orbit of the given radius: v = sqrt(mu / r).
 * For the circular orbits supported in Phase 2, the radius equals the
 * semi-major axis. Meters per second.
 */
export function computeCircularOrbitSpeedMetersPerSecond(circularRadiusMeters: number): number {
  assertFinitePositive(circularRadiusMeters, "circularRadiusMeters");
  return Math.sqrt(MU / circularRadiusMeters);
}

/** True when the orbit is circular (eccentricity exactly 0). */
export function isCircularOrbit(elements: OrbitalElements): boolean {
  return elements.eccentricity === 0;
}

/**
 * Validate the elements and require a circular orbit. Throws RangeError for
 * invalid elements or for elliptical orbits, which are not implemented yet.
 */
export function assertCircularOrbit(elements: OrbitalElements): void {
  assertValidOrbitalElements(elements);
  if (!isCircularOrbit(elements)) {
    throw new RangeError(
      "Elliptical orbit propagation is not implemented yet. Phase 2 supports circular orbits (eccentricity = 0).",
    );
  }
}

/**
 * Propagate a circular orbit to an absolute Unix time. Returns ECI position and
 * velocity. The result is an analytic function of `targetUnixSeconds`, so
 * equivalent times (t, t + T, t - T) give equivalent states.
 */
export function propagateCircularOrbit(
  elements: OrbitalElements,
  targetUnixSeconds: number,
): OrbitState {
  assertCircularOrbit(elements);
  assertFiniteNumber(targetUnixSeconds, "targetUnixSeconds");

  const radius = elements.semiMajorAxisMeters;
  const meanMotion = Math.sqrt(MU / radius ** 3);
  const speed = Math.sqrt(MU / radius);
  const elapsedSeconds = targetUnixSeconds - elements.epochUnixSeconds;
  const argumentOfLatitude = normalizeAngleRad(
    elements.argumentOfPeriapsisRad +
      elements.meanAnomalyAtEpochRad +
      meanMotion * elapsedSeconds,
  );

  const cosU = Math.cos(argumentOfLatitude);
  const sinU = Math.sin(argumentOfLatitude);
  const cosInclination = Math.cos(elements.inclinationRad);
  const sinInclination = Math.sin(elements.inclinationRad);
  const cosRaan = Math.cos(elements.raanRad);
  const sinRaan = Math.sin(elements.raanRad);

  // In-plane (after the argument-of-periapsis rotation) position and velocity.
  const xPlane = radius * cosU;
  const yPlane = radius * sinU;
  const vxPlane = -speed * sinU;
  const vyPlane = speed * cosU;

  // Rotate by inclination about +X: Rx(i).
  const xAfterInclination = xPlane;
  const yAfterInclination = yPlane * cosInclination;
  const zAfterInclination = yPlane * sinInclination;
  const vxAfterInclination = vxPlane;
  const vyAfterInclination = vyPlane * cosInclination;
  const vzAfterInclination = vyPlane * sinInclination;

  // Rotate by RAAN about +Z: Rz(RAAN).
  return {
    positionEciMeters: {
      x: cosRaan * xAfterInclination - sinRaan * yAfterInclination,
      y: sinRaan * xAfterInclination + cosRaan * yAfterInclination,
      z: zAfterInclination,
    },
    velocityEciMetersPerSecond: {
      x: cosRaan * vxAfterInclination - sinRaan * vyAfterInclination,
      y: sinRaan * vxAfterInclination + cosRaan * vyAfterInclination,
      z: vzAfterInclination,
    },
  };
}

/**
 * Propagate any supported orbit to an absolute Unix time.
 *
 * Phase 2 dispatches circular orbits (eccentricity = 0) to the analytic
 * circular model. Elliptical orbits are rejected with a clear RangeError until
 * the Kepler solver is implemented.
 */
export function propagateOrbit(elements: OrbitalElements, targetUnixSeconds: number): OrbitState {
  assertValidOrbitalElements(elements);
  assertFiniteNumber(targetUnixSeconds, "targetUnixSeconds");
  if (!isCircularOrbit(elements)) {
    throw new RangeError(
      "Elliptical orbit propagation is not implemented yet. Phase 2 supports circular orbits (eccentricity = 0).",
    );
  }
  return propagateCircularOrbit(elements, targetUnixSeconds);
}

/**
 * Sample one full closed path of a circular orbit in ECI, starting at the
 * orbit epoch. Returns `sampleCount` points (the loop closes from the last point
 * back to the first). Used to render orbital tracks from the same model that
 * moves the satellites.
 */
export function sampleCircularOrbitEci(elements: OrbitalElements, sampleCount = 128): Vec3[] {
  assertCircularOrbit(elements);
  if (!Number.isInteger(sampleCount) || sampleCount < 3) {
    throw new RangeError("sampleCount must be an integer of at least 3.");
  }
  const periodSeconds = computeOrbitalPeriodSeconds(elements.semiMajorAxisMeters);
  const points: Vec3[] = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const timeSeconds = elements.epochUnixSeconds + (index * periodSeconds) / sampleCount;
    points.push(propagateCircularOrbit(elements, timeSeconds).positionEciMeters);
  }
  return points;
}

/**
 * Stable key for the geometric plane and ring of a circular orbit. Two
 * circular orbits with the same radius, inclination, and RAAN share one path,
 * even when their phase (mean anomaly at epoch) differs.
 */
export function getCircularOrbitPlaneKey(elements: OrbitalElements): string {
  assertCircularOrbit(elements);
  const inclinationRad = normalizeAngleRad(elements.inclinationRad);
  const raanRad = normalizeAngleRad(elements.raanRad);
  return [
    elements.semiMajorAxisMeters.toFixed(4),
    inclinationRad.toFixed(9),
    raanRad.toFixed(9),
  ].join("|");
}
