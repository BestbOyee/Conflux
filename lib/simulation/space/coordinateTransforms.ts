/**
 * Earth coordinate transforms.
 *
 * Frames and conventions
 * ----------------------
 * - **Geodetic (spherical)**: latitude and longitude in radians, altitude in
 *   meters above a sphere of radius EARTH_MEAN_RADIUS_METERS. Latitude is
 *   geocentric (equal to geographic latitude on a sphere). The WGS84 ellipsoid
 *   is intentionally not modeled yet.
 * - **ECEF** (Earth-centered, Earth-fixed): right-handed, meters. +X passes
 *   through latitude 0, longitude 0; +Y through latitude 0, longitude 90E;
 *   +Z through the north pole.
 * - **ECI** (Earth-centered inertial): right-handed, meters. Same axes as ECEF
 *   at GMST = 0. ECI and ECEF differ by a rotation of +GMST about +Z:
 *   r_ECI = Rz(GMST) * r_ECEF.
 * - **Scene**: Three.js right-handed, Y-up, Earth radius = 1 scene unit. The
 *   scene frame is the ECI frame mapped by (x, y, z)_scene = (x, z, -y)_ECI
 *   scaled by sceneEarthRadius / EARTH_MEAN_RADIUS_METERS.
 *
 * Time: Unix seconds (UTC). GMST is computed with the IAU 1982 linear formula
 * using UT1 ~= UTC. Precession, nutation, polar motion, and leap seconds are
 * neglected. See docs/SIMULATION_MODELS.md for the error discussion.
 */

import {
  EARTH_MEAN_RADIUS_METERS,
  GMST_DEGREES_AT_J2000,
  GMST_DEGREES_PER_DAY,
  J2000_UNIX_SECONDS,
  SCENE_EARTH_RADIUS,
  SECONDS_PER_DAY,
} from "@/lib/simulation/shared/constants";
import { normalizeAngleRad } from "@/lib/simulation/shared/units";
import { assertFiniteNumber, assertFinitePositive, assertValidVec3 } from "@/lib/simulation/shared/validation";
import type { Vec3 } from "@/types/space";

export interface GeodeticCoordinates {
  /** Geocentric latitude. Radians, in [-pi/2, pi/2]. */
  latitudeRad: number;
  /** Longitude, positive east. Radians. */
  longitudeRad: number;
  /** Height above the spherical Earth surface. Meters. */
  altitudeMeters: number;
}

const DEG_TO_RAD = Math.PI / 180;

/**
 * Greenwich Mean Sidereal Time in radians ([0, 2*pi)) for a Unix time.
 *
 * Formula: GMST degrees = 280.46061837 + 360.98564736629 × d,
 * where d is the number of 86,400-second days since J2000.0.
 */
export function gmstRadFromUnixSeconds(unixSeconds: number): number {
  assertFiniteNumber(unixSeconds, "unixSeconds");
  const daysSinceJ2000 = (unixSeconds - J2000_UNIX_SECONDS) / SECONDS_PER_DAY;
  const gmstDegrees = GMST_DEGREES_AT_J2000 + GMST_DEGREES_PER_DAY * daysSinceJ2000;
  return normalizeAngleRad(gmstDegrees * DEG_TO_RAD);
}

/**
 * Convert spherical geodetic coordinates to ECEF. Meters.
 * Longitude may be any finite value; the trig functions map it periodically.
 */
export function geodeticToEcef(position: GeodeticCoordinates): Vec3 {
  const { latitudeRad, longitudeRad, altitudeMeters } = position;
  assertFiniteNumber(latitudeRad, "latitudeRad");
  assertFiniteNumber(longitudeRad, "longitudeRad");
  assertFiniteNumber(altitudeMeters, "altitudeMeters");
  if (latitudeRad < -Math.PI / 2 || latitudeRad > Math.PI / 2) {
    throw new RangeError("latitudeRad must be in [-pi/2, pi/2].");
  }
  const radius = EARTH_MEAN_RADIUS_METERS + altitudeMeters;
  if (radius <= 0) {
    throw new RangeError("altitudeMeters places the point inside the Earth's center.");
  }
  const cosLatitude = Math.cos(latitudeRad);
  return {
    x: radius * cosLatitude * Math.cos(longitudeRad),
    y: radius * cosLatitude * Math.sin(longitudeRad),
    z: radius * Math.sin(latitudeRad),
  };
}

/**
 * Convert ECEF to spherical geodetic coordinates. Meters in, radians out.
 * At the poles longitude is returned as 0 because it is undefined there.
 */
export function ecefToGeodetic(positionEcefMeters: Vec3): GeodeticCoordinates {
  assertValidVec3(positionEcefMeters, "positionEcefMeters");
  const { x, y, z } = positionEcefMeters;
  const radius = Math.hypot(x, y, z);
  if (radius === 0) {
    throw new RangeError("The Earth's center has no geodetic coordinates.");
  }
  const horizontalRadius = Math.hypot(x, y);
  const sinLatitude = Math.max(-1, Math.min(1, z / radius));
  return {
    latitudeRad: Math.asin(sinLatitude),
    // Longitude is undefined at the poles. Treat a negligible horizontal
    // component (from floating-point cosine near +/-90 deg latitude) as a pole.
    longitudeRad: horizontalRadius <= radius * 1e-12 ? 0 : Math.atan2(y, x),
    altitudeMeters: radius - EARTH_MEAN_RADIUS_METERS,
  };
}

/**
 * Rotate a position from ECI to ECEF for a given Unix time.
 * r_ECEF = Rz(-GMST) * r_ECI.
 */
export function eciToEcef(positionEciMeters: Vec3, unixSeconds: number): Vec3 {
  assertValidVec3(positionEciMeters, "positionEciMeters");
  const theta = gmstRadFromUnixSeconds(unixSeconds);
  const cosTheta = Math.cos(theta);
  const sinTheta = Math.sin(theta);
  const { x, y, z } = positionEciMeters;
  return {
    x: cosTheta * x + sinTheta * y,
    y: -sinTheta * x + cosTheta * y,
    z,
  };
}

/**
 * Rotate a position from ECEF to ECI for a given Unix time.
 * r_ECI = Rz(GMST) * r_ECEF.
 */
export function ecefToEci(positionEcefMeters: Vec3, unixSeconds: number): Vec3 {
  assertValidVec3(positionEcefMeters, "positionEcefMeters");
  const theta = gmstRadFromUnixSeconds(unixSeconds);
  const cosTheta = Math.cos(theta);
  const sinTheta = Math.sin(theta);
  const { x, y, z } = positionEcefMeters;
  return {
    x: cosTheta * x - sinTheta * y,
    y: sinTheta * x + cosTheta * y,
    z,
  };
}

/** Convert spherical geodetic coordinates to ECI at a given Unix time. */
export function geodeticToEci(position: GeodeticCoordinates, unixSeconds: number): Vec3 {
  return ecefToEci(geodeticToEcef(position), unixSeconds);
}

/**
 * Convert an ECI position to spherical geodetic coordinates at a Unix time.
 * For a satellite this is its sub-satellite point: the latitude and longitude
 * directly below it, and its altitude above the spherical Earth surface.
 */
export function eciToGeodetic(positionEciMeters: Vec3, unixSeconds: number): GeodeticCoordinates {
  return ecefToGeodetic(eciToEcef(positionEciMeters, unixSeconds));
}

/**
 * Map an ECI position (meters) to scene coordinates (Three.js Y-up).
 *
 * The scale is `sceneEarthRadius / EARTH_MEAN_RADIUS_METERS`. With the default
 * sceneEarthRadius of 1, a point on the mean Earth surface is 1 unit from the
 * origin.
 */
export function eciToScene(
  positionEciMeters: Vec3,
  sceneEarthRadius: number = SCENE_EARTH_RADIUS,
): Vec3 {
  assertValidVec3(positionEciMeters, "positionEciMeters");
  assertFinitePositive(sceneEarthRadius, "sceneEarthRadius");
  const scale = sceneEarthRadius / EARTH_MEAN_RADIUS_METERS;
  return {
    x: positionEciMeters.x * scale,
    y: positionEciMeters.z * scale,
    z: -positionEciMeters.y * scale,
  };
}

/**
 * Map an ECI direction vector to scene coordinates. Same axis mapping as
 * `eciToScene`, without scaling or translation. Used for directional lighting
 * and other infinite-distance vectors such as the Sun direction.
 */
export function eciToSceneDirection(directionEci: Vec3): Vec3 {
  assertValidVec3(directionEci, "directionEci");
  return {
    x: directionEci.x,
    y: directionEci.z,
    z: -directionEci.y,
  };
}

/**
 * Map a scene-space direction (Y-up) back to ECI. Inverse of
 * `eciToSceneDirection`: (x, y, z)_scene -> (x, -z, y)_ECI.
 */
export function sceneToEciDirection(directionScene: Vec3): Vec3 {
  assertValidVec3(directionScene, "directionScene");
  return {
    x: directionScene.x,
    y: -directionScene.z,
    z: directionScene.y,
  };
}
