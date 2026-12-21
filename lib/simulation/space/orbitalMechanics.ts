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

import {
  EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2,
  EARTH_MEAN_RADIUS_METERS,
  MAX_SATELLITE_ALTITUDE_METERS,
  MIN_SATELLITE_ALTITUDE_METERS,
} from "@/lib/simulation/shared/constants";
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

/**
 * User-editable parameters of a circular orbit. All values are SI: meters and
 * radians. Angles are normalized when converted to orbital elements.
 */
export interface CircularOrbitConfiguration {
  /** Altitude above Earth's mean spherical surface. Meters. */
  altitudeMeters: number;
  /** Inclination to the equatorial plane, in [0, pi] radians (0 to 180 degrees). */
  inclinationRad: number;
  /** Right ascension of the ascending node. Radians; normalized to [0, 2*pi). */
  raanRad: number;
  /** Mean anomaly at the reference orbit's epoch. Radians; normalized to [0, 2*pi). */
  meanAnomalyAtEpochRad: number;
}

const MU = EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2;

/**
 * Convert an altitude above Earth's mean surface to an orbital radius measured
 * from Earth's center: r = R_E + h. Meters. Throws RangeError if the altitude
 * is not a finite positive value.
 */
export function altitudeToOrbitalRadiusMeters(altitudeMeters: number): number {
  assertFiniteNumber(altitudeMeters, "altitudeMeters");
  if (altitudeMeters <= 0) {
    throw new RangeError("altitudeMeters must be greater than zero for an orbit.");
  }
  return EARTH_MEAN_RADIUS_METERS + altitudeMeters;
}

/**
 * Convert an orbital radius from Earth's center to altitude above Earth's mean
 * surface: h = r - R_E. Meters. Requires a radius above Earth's mean radius.
 */
export function orbitalRadiusToAltitudeMeters(orbitalRadiusMeters: number): number {
  assertFiniteNumber(orbitalRadiusMeters, "orbitalRadiusMeters");
  if (orbitalRadiusMeters <= EARTH_MEAN_RADIUS_METERS) {
    throw new RangeError("orbitalRadiusMeters must be above Earth's mean radius.");
  }
  return orbitalRadiusMeters - EARTH_MEAN_RADIUS_METERS;
}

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
 * Build new circular orbital elements from an existing circular orbit and a
 * user-edited configuration. The orbit epoch and argument of periapsis are
 * kept; eccentricity is fixed at 0. Throws RangeError when a value is
 * non-finite, when the altitude leaves the supported range, or when the
 * inclination is outside [0, pi]. RAAN and mean anomaly are normalized to
 * [0, 2*pi).
 */
export function createConfiguredCircularOrbit(
  reference: OrbitalElements,
  configuration: CircularOrbitConfiguration,
): OrbitalElements {
  assertCircularOrbit(reference);
  const { altitudeMeters, inclinationRad, raanRad, meanAnomalyAtEpochRad } = configuration;

  assertFiniteNumber(altitudeMeters, "altitudeMeters");
  if (
    altitudeMeters < MIN_SATELLITE_ALTITUDE_METERS ||
    altitudeMeters > MAX_SATELLITE_ALTITUDE_METERS
  ) {
    throw new RangeError(
      `Altitude must be between ${(MIN_SATELLITE_ALTITUDE_METERS / 1_000).toLocaleString("en-US")} km and ${(MAX_SATELLITE_ALTITUDE_METERS / 1_000).toLocaleString("en-US")} km.`,
    );
  }
  assertFiniteNumber(inclinationRad, "inclinationRad");
  if (inclinationRad < 0 || inclinationRad > Math.PI) {
    throw new RangeError("Inclination must be between 0 and 180 degrees.");
  }
  assertFiniteNumber(raanRad, "raanRad");
  assertFiniteNumber(meanAnomalyAtEpochRad, "meanAnomalyAtEpochRad");

  return {
    semiMajorAxisMeters: altitudeToOrbitalRadiusMeters(altitudeMeters),
    eccentricity: 0,
    inclinationRad,
    raanRad: normalizeAngleRad(raanRad),
    argumentOfPeriapsisRad: reference.argumentOfPeriapsisRad,
    meanAnomalyAtEpochRad: normalizeAngleRad(meanAnomalyAtEpochRad),
    epochUnixSeconds: reference.epochUnixSeconds,
  };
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
