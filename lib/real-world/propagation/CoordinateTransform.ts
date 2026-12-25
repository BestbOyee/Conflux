/**
 * Explicit coordinate transformations for propagated real-world states.
 *
 * Frames
 * ------
 * - SGP4 native output: TEME (True Equator, Mean Equinox), position in meters
 *   after scaling from satellite.js km, velocity in m/s.
 * - CONFLUX ECI: the existing platform's right-handed Earth-centered inertial
 *   frame (meters), which is a GMST-rotated pseudo-inertial frame. TEME vectors
 *   are passed through unchanged as CONFLUX ECI. This is documented as an
 *   approximation: true TEME and J2000 differ by precession/nutation and frame
 *   bias (about 0.4 degrees in 2026). For Earth-fixed positions, ECEF is
 *   obtained with the standard GMST rotation of date, so Earth rotation stays
 *   consistent with the rest of CONFLUX.
 * - CONFLUX ECEF: Earth-centered, Earth-fixed, meters, +X at lat 0/lon 0,
 *   +Z at the north pole (spherical Earth model).
 * - Geodetic: spherical latitude/longitude (degrees for display) and altitude.
 * - Scene: Three.js right-handed Y-up, Earth radius 1 scene unit, using the
 *   existing `eciToScene` mapping.
 */

import {
  ecefToGeodetic,
  eciToEcef,
  eciToGeodetic,
  eciToScene,
  geodeticToEcef,
  gmstRadFromUnixSeconds,
} from "@/lib/simulation/space/coordinateTransforms";
import { SCENE_EARTH_RADIUS } from "@/lib/simulation/shared/constants";
import type { GeodeticCoordinates } from "@/lib/simulation/space/coordinateTransforms";
import type { Vec3 } from "@/types/space";
import type { GeodeticDegrees } from "@/types/realWorld";

export const FRAME_DOCUMENTATION = {
  sgp4Native: "TEME (True Equator, Mean Equinox); satellite.js returns km and km/s.",
  conflusEci:
    "CONFLUX ECI meters: SGP4 TEME vector × 1000, passed through unchanged. True TEME-to-J2000 precession/nutation/frame-bias corrections are not applied (approximately 0.4° difference in 2026).",
  ecef:
    "CONFLUX ECEF meters: ECI vector rotated about +Z by −GMST82 using the existing gmstRadFromUnixSeconds formula; polar motion, UT1−UTC and precession/nutation are neglected.",
  geodetic:
    "Spherical geodetic latitude/longitude on Earth mean radius 6,371,000 m; altitude above the sphere. Not WGS-84 ellipsoidal height.",
  scene:
    "Three.js Y-up scene via the existing eciToScene mapping: ECI x, z, −y map to scene x, y, z, scaled by sceneEarthRadius ÷ 6,371,000.",
} as const;

const RAD_TO_DEG = 180 / Math.PI;

export function temeKmToMeters(positionTemeKm: Vec3): Vec3 {
  return {
    x: positionTemeKm.x * 1_000,
    y: positionTemeKm.y * 1_000,
    z: positionTemeKm.z * 1_000,
  };
}

export function temeVelocityKmPerSecToMetersPerSec(velocityTemeKmPerSecond: Vec3): Vec3 {
  return {
    x: velocityTemeKmPerSecond.x * 1_000,
    y: velocityTemeKmPerSecond.y * 1_000,
    z: velocityTemeKmPerSecond.z * 1_000,
  };
}

/** TEME → CONFLUX ECI (meters). Identity after unit scaling; documented approximation. */
export function temeToConfluxEciMeters(positionTemeMeters: Vec3): Vec3 {
  return { ...positionTemeMeters };
}

/** TEME → ECEF (meters) at a Unix time using the platform GMST rotation. */
export function temeToEcefMeters(positionTemeMeters: Vec3, unixSeconds: number): Vec3 {
  return eciToEcef(positionTemeMeters, unixSeconds);
}

/** Geodetic spherical coordinates (radians) → ECEF meters. */
export function geodeticRadToEcefMeters(latitudeRad: number, longitudeRad: number, altitudeMeters: number): Vec3 {
  return geodeticToEcef({ latitudeRad, longitudeRad, altitudeMeters });
}

/** Geodetic degrees → ECEF meters. */
export function geodeticDegToEcefMeters(latitudeDeg: number, longitudeDeg: number, altitudeMeters: number): Vec3 {
  return geodeticRadToEcefMeters(latitudeDeg / RAD_TO_DEG, longitudeDeg / RAD_TO_DEG, altitudeMeters);
}

export function ecefMetersToGeodeticDegrees(positionEcefMeters: Vec3): GeodeticDegrees {
  const geodetic: GeodeticCoordinates = ecefToGeodetic(positionEcefMeters);
  return {
    latitudeDeg: geodetic.latitudeRad * RAD_TO_DEG,
    longitudeDeg: geodetic.longitudeRad * RAD_TO_DEG,
    altitudeMeters: geodetic.altitudeMeters,
  };
}

/** TEME → CONFLUX spherical geodetic degrees at a Unix time. */
export function temeToGeodeticDegrees(positionTemeMeters: Vec3, unixSeconds: number): GeodeticDegrees {
  const geodetic = eciToGeodetic(positionTemeMeters, unixSeconds);
  return {
    latitudeDeg: geodetic.latitudeRad * RAD_TO_DEG,
    longitudeDeg: geodetic.longitudeRad * RAD_TO_DEG,
    altitudeMeters: geodetic.altitudeMeters,
  };
}

/** TEME → Three.js scene coordinates (Y-up, Earth radius = sceneEarthRadius). */
export function temeToScene(
  positionTemeMeters: Vec3,
  sceneEarthRadius: number = SCENE_EARTH_RADIUS,
): Vec3 {
  return eciToScene(positionTemeMeters, sceneEarthRadius);
}

/** Expose GMST for diagnostics/tests of Earth-rotation consistency. */
export function gmstAtUnixSeconds(unixSeconds: number): number {
  return gmstRadFromUnixSeconds(unixSeconds);
}
