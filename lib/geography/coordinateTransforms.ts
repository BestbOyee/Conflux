/**
 * Geographic coordinate helpers for Phase 16 rendering and inspection.
 *
 * These helpers wrap the existing simulation transforms in
 * `lib/simulation/space/coordinateTransforms.ts`. They do not define a new
 * coordinate convention and never replace simulation math:
 *
 * - Simulation geodetic coordinates are spherical (latitude geocentric on a
 *   sphere of radius EARTH_MEAN_RADIUS_METERS), radians, altitude in meters.
 * - ECEF: +X at (0 N, 0 E), +Y at (0 N, 90 E), +Z at the north pole, meters.
 * - ECI: ECEF rotated by +GMST about +Z at the evaluation Unix time, meters.
 * - Earth-local Three.js coordinates (the rotating Earth group's local frame):
 *   the ECEF frame at GMST = 0 mapped to Y-up with Earth radius = 1 scene unit.
 *   A point (x, y, z)_ECEF becomes (x, z, -y)_local.
 * - World Three.js scene coordinates: the ECI frame mapped to Y-up with Earth
 *   radius = 1 scene unit (`eciToScene`). The Earth group is rotated about
 *   scene +Y by GMST(simulated time), which makes local Earth-fixed overlays
 *   line up with geodetic → ECI → scene positions of stations and satellites.
 *
 * The default SphereGeometry UV layout of Three.js places longitude −180° at
 * u = 0, longitude 0° at u = 0.5, and latitude +90° at v = 1. The local
 * mapping above matches that layout exactly, so geographic overlays and the
 * surface texture share one convention.
 */

import {
  EARTH_MEAN_RADIUS_METERS,
  SCENE_EARTH_RADIUS,
} from "@/lib/simulation/shared/constants";
import {
  ecefToGeodetic,
  eciToGeodetic,
  eciToScene,
  geodeticToEcef,
  geodeticToEci,
  gmstRadFromUnixSeconds,
} from "@/lib/simulation/space/coordinateTransforms";
import type { Vec3 } from "@/types/space";

export {
  ecefToGeodetic,
  eciToGeodetic,
  eciToScene,
  geodeticToEcef,
  geodeticToEci,
  gmstRadFromUnixSeconds,
};

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface GeographicPointDegrees {
  latitudeDeg: number;
  longitudeDeg: number;
}

export function clampLatitudeDeg(latitudeDeg: number): number {
  return Math.max(-90, Math.min(90, latitudeDeg));
}

/** Normalize longitude to [-180, 180). In-range values are returned unchanged. */
export function normalizeLongitudeDeg(longitudeDeg: number): number {
  if (longitudeDeg >= -180 && longitudeDeg < 180) return longitudeDeg;
  let shifted = longitudeDeg % 360;
  if (shifted < -180) shifted += 360;
  if (shifted >= 180) shifted -= 360;
  return shifted === -180 ? 180 : shifted;
}

/**
 * Convert latitude/longitude degrees to the rotating Earth group's local
 * Three.js coordinates. `sceneEarthRadius` defaults to 1 scene Earth radius.
 */
export function geodeticDegreesToEarthLocal(
  latitudeDeg: number,
  longitudeDeg: number,
  altitudeMeters = 0,
  sceneEarthRadius: number = SCENE_EARTH_RADIUS,
): Vec3 {
  const ecef = geodeticToEcef({
    latitudeRad: latitudeDeg * DEG_TO_RAD,
    longitudeRad: longitudeDeg * DEG_TO_RAD,
    altitudeMeters,
  });
  // ECI at GMST = 0 equals ECEF; eciToScene maps it into the Y-up Earth frame.
  return eciToScene(ecef, sceneEarthRadius);
}

/**
 * Inverse of `geodeticDegreesToEarthLocal` for the angular coordinates. The
 * input is treated as a direction; altitude is ignored.
 */
export function earthLocalToGeodeticDegrees(point: Vec3): GeographicPointDegrees {
  const radius = Math.hypot(point.x, point.y, point.z);
  if (radius === 0) {
    throw new RangeError("The Earth's center has no geographic coordinates.");
  }
  // Scale back to physical length and invert eciToScene's (x, z, -y) mapping.
  const scale = EARTH_MEAN_RADIUS_METERS / SCENE_EARTH_RADIUS;
  const ecef = {
    x: (point.x / radius) * scale,
    y: (-point.z / radius) * scale,
    z: (point.y / radius) * scale,
  };
  const geodetic = ecefToGeodetic(ecef);
  return {
    latitudeDeg: geodetic.latitudeRad * RAD_TO_DEG,
    longitudeDeg: geodetic.longitudeRad * RAD_TO_DEG,
  };
}

/**
 * Convert a latitude/longitude position to world scene coordinates at a given
 * simulated Unix time (geodetic → ECI → scene). This is the same chain used
 * for ground stations and for satellites' sub-satellite points.
 */
export function geodeticDegreesToSceneAtTime(
  latitudeDeg: number,
  longitudeDeg: number,
  unixSeconds: number,
  altitudeMeters = 0,
  sceneEarthRadius: number = SCENE_EARTH_RADIUS,
): Vec3 {
  const eci = geodeticToEci(
    {
      latitudeRad: latitudeDeg * DEG_TO_RAD,
      longitudeRad: longitudeDeg * DEG_TO_RAD,
      altitudeMeters,
    },
    unixSeconds,
  );
  return eciToScene(eci, sceneEarthRadius);
}

/**
 * Convert a world scene position (for example a raycast hit on the globe) to
 * geographic coordinates at a simulated Unix time. Only the direction from
 * Earth's center is used, so the result is the sub-point on the mean sphere.
 */
export function scenePointToGeodeticAtTime(
  point: Vec3,
  unixSeconds: number,
): GeographicPointDegrees {
  const radius = Math.hypot(point.x, point.y, point.z);
  if (radius === 0) {
    throw new RangeError("The Earth's center has no geographic coordinates.");
  }
  // Invert eciToScene: (x, y, z)_scene -> (x, -z, y)_ECI.
  const scale = (EARTH_MEAN_RADIUS_METERS / SCENE_EARTH_RADIUS) * (SCENE_EARTH_RADIUS / radius);
  const eci = {
    x: point.x * scale,
    y: -point.z * scale,
    z: point.y * scale,
  };
  const geodetic = eciToGeodetic(eci, unixSeconds);
  return {
    latitudeDeg: clampLatitudeDeg(geodetic.latitudeRad * RAD_TO_DEG),
    longitudeDeg: normalizeLongitudeDeg(geodetic.longitudeRad * RAD_TO_DEG),
  };
}

/** Great-circle distance on the mean spherical Earth. Meters. */
export function greatCircleDistanceMeters(
  latitudeDegA: number,
  longitudeDegA: number,
  latitudeDegB: number,
  longitudeDegB: number,
): number {
  const latA = latitudeDegA * DEG_TO_RAD;
  const latB = latitudeDegB * DEG_TO_RAD;
  const deltaLat = (latitudeDegB - latitudeDegA) * DEG_TO_RAD;
  const deltaLon = (longitudeDegB - longitudeDegA) * DEG_TO_RAD;
  const sinLat = Math.sin(deltaLat / 2);
  const sinLon = Math.sin(deltaLon / 2);
  const h = Math.max(0, Math.min(1, sinLat * sinLat + Math.cos(latA) * Math.cos(latB) * sinLon * sinLon));
  return 2 * EARTH_MEAN_RADIUS_METERS * Math.asin(Math.sqrt(h));
}
