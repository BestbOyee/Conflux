/**
 * Geometric visibility and line-of-sight rules.
 *
 * All positions are ECI meters. Ground stations are converted from geodetic
 * coordinates at the evaluation Unix time with `groundStationEciMeters`, which
 * applies Earth rotation through GMST. Inter-satellite links use the same ECI
 * frame and the same Earth-obstruction test, so there is one consistent
 * geometry model.
 *
 * Earth is a sphere of radius EARTH_MEAN_RADIUS_METERS. The obstruction test
 * finds the closest point of the station-satellite or satellite-satellite
 * segment to Earth's center. A segment whose closest approach is less than the
 * Earth radius intersects the solid body. A tangent (closest approach equal to
 * the radius) is treated as clear. Station elevation is included because the
 * station position is R_E + elevation.
 *
 * Status precedence for satellite-ground pairs:
 *   1. invalid position
 *   2. ground station offline
 *   3. satellite offline
 *   4. elevation below 0 (below-horizon; earthObstructed is still reported)
 *   5. Earth obstruction (earth-obstructed)
 *   6. elevation below the station minimum (below-minimum-elevation)
 *   7. distance beyond the station or satellite range (out-of-range)
 *   8. visible
 *
 * On a spherical Earth with a station outside the surface, an elevation of zero
 * or more cannot pass through the Earth, so earth-obstructed is mainly
 * reachable for inter-satellite links and as a defensive case.
 */

import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import {
  assertFiniteNumber,
  assertValidVec3,
  isValidGroundStation,
} from "@/lib/simulation/shared/validation";
import { groundStationEciMeters, groundStationLocalUpEci } from "./groundStations";
import { geodeticToEci } from "./coordinateTransforms";
import type { GroundStation, Satellite, Vec3 } from "@/types/space";

/** Numerical slack for tangency at the Earth's surface. Meters. */
const EARTH_OCCLUSION_EPSILON_METERS = 1e-3;

export type VisibilityStatus =
  | "visible"
  | "below-horizon"
  | "below-minimum-elevation"
  | "out-of-range"
  | "earth-obstructed"
  | "satellite-offline"
  | "ground-station-offline"
  | "invalid-position";

export interface VisibilityResult {
  status: VisibilityStatus;
  /** True only when all constraints pass and a link is allowed. */
  visible: boolean;
  /** Satellite elevation above the station horizon. Null for inter-satellite checks. Radians. */
  elevationRad: number | null;
  /** Straight-line distance between endpoints. Meters. */
  distanceMeters: number;
  /** True when the straight segment intersects Earth's solid body. */
  earthObstructed: boolean;
  /** Human-readable explanation when not visible; null when visible. */
  reason: string | null;
}

function isFiniteVec3(vector: Vec3): boolean {
  return (
    Number.isFinite(vector.x) && Number.isFinite(vector.y) && Number.isFinite(vector.z)
  );
}

function isAvailableStatus(status: GroundStation["status"]): boolean {
  return status === "operational" || status === "degraded";
}

function distanceBetween(a: Vec3, b: Vec3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

/**
 * Closest distance from Earth's center to the closed segment a–b. Used by the
 * obstruction test and exported so tests can check grazing geometry directly.
 */
export function minimumDistanceToEarthCenterMeters(a: Vec3, b: Vec3): number {
  assertValidVec3(a, "a");
  assertValidVec3(b, "b");
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  if (lengthSquared === 0) {
    return Math.hypot(a.x, a.y, a.z);
  }
  const t = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy + a.z * dz) / lengthSquared));
  const closestX = a.x + t * dx;
  const closestY = a.y + t * dy;
  const closestZ = a.z + t * dz;
  return Math.hypot(closestX, closestY, closestZ);
}

/**
 * True when the straight segment between two ECI points passes through the
 * spherical Earth. A tangent segment (closest approach equal to R_E within
 * numerical tolerance) is not obstructed.
 */
export function isLineOfSightBlockedByEarth(a: Vec3, b: Vec3): boolean {
  return minimumDistanceToEarthCenterMeters(a, b) < EARTH_MEAN_RADIUS_METERS - EARTH_OCCLUSION_EPSILON_METERS;
}

function result(
  status: VisibilityStatus,
  elevationRad: number | null,
  distanceMeters: number,
  earthObstructed: boolean,
  reason: string | null,
): VisibilityResult {
  return {
    status,
    visible: status === "visible",
    elevationRad,
    distanceMeters,
    earthObstructed,
    reason: status === "visible" ? null : reason,
  };
}

interface GroundGeometry {
  elevationRad: number;
  distanceMeters: number;
  earthObstructed: boolean;
}

function computeGroundGeometry(
  station: GroundStation,
  satellitePositionEciMeters: Vec3,
  unixSeconds: number,
): GroundGeometry {
  const stationPosition = groundStationEciMeters(station, unixSeconds);
  const up = groundStationLocalUpEci(station, unixSeconds);
  const dx = satellitePositionEciMeters.x - stationPosition.x;
  const dy = satellitePositionEciMeters.y - stationPosition.y;
  const dz = satellitePositionEciMeters.z - stationPosition.z;
  const distanceMeters = Math.hypot(dx, dy, dz);
  const sinElevation =
    distanceMeters === 0 ? 0 : (dx * up.x + dy * up.y + dz * up.z) / distanceMeters;
  const elevationRad = Math.asin(Math.max(-1, Math.min(1, sinElevation)));
  return {
    elevationRad,
    distanceMeters,
    earthObstructed: isLineOfSightBlockedByEarth(stationPosition, satellitePositionEciMeters),
  };
}

/**
 * Evaluate satellite-to-ground visibility at an absolute Unix time.
 *
 * The local station geometry (position and up vector) rotates with Earth via
 * GMST at `unixSeconds`; satellite positions are inertial ECI.
 */
export function evaluateSatelliteGroundVisibility(
  satellite: Satellite,
  station: GroundStation,
  unixSeconds: number,
): VisibilityResult {
  assertFiniteNumber(unixSeconds, "unixSeconds");

  if (!isValidGroundStation(station) || !isFiniteVec3(satellite.positionEciMeters)) {
    return result("invalid-position", null, 0, false, "Satellite or ground-station position is invalid.");
  }

  const geometry = computeGroundGeometry(station, satellite.positionEciMeters, unixSeconds);

  if (!isAvailableStatus(station.status)) {
    return result(
      "ground-station-offline",
      geometry.elevationRad,
      geometry.distanceMeters,
      geometry.earthObstructed,
      `Ground station ${station.name} is offline.`,
    );
  }
  if (!isAvailableStatus(satellite.status)) {
    return result(
      "satellite-offline",
      geometry.elevationRad,
      geometry.distanceMeters,
      geometry.earthObstructed,
      `Satellite ${satellite.name} is offline.`,
    );
  }

  if (geometry.elevationRad < 0) {
    return result(
      "below-horizon",
      geometry.elevationRad,
      geometry.distanceMeters,
      geometry.earthObstructed,
      "Satellite is below the local horizon.",
    );
  }
  if (geometry.earthObstructed) {
    return result(
      "earth-obstructed",
      geometry.elevationRad,
      geometry.distanceMeters,
      true,
      "Earth obstructs the satellite-to-ground line of sight.",
    );
  }
  if (geometry.elevationRad < station.minimumElevationRad) {
    return result(
      "below-minimum-elevation",
      geometry.elevationRad,
      geometry.distanceMeters,
      false,
      "Satellite elevation is below the station minimum elevation.",
    );
  }
  const maximumRangeMeters = Math.min(
    station.communicationRangeMeters,
    satellite.communicationRangeMeters,
  );
  if (geometry.distanceMeters > maximumRangeMeters) {
    return result(
      "out-of-range",
      geometry.elevationRad,
      geometry.distanceMeters,
      false,
      "Satellite is beyond the permitted communication range.",
    );
  }

  return result("visible", geometry.elevationRad, geometry.distanceMeters, false, null);
}

/**
 * Elevation and Earth-line-of-sight test from a bare geodetic point to a
 * satellite ECI position. Used by geographic coverage sampling. This is pure
 * geometry and ignores operational status; callers apply the coverage
 * definition (operational satellite, ground-connected network access).
 */
export function evaluateGeodeticPointVisibility(
  point: { latitudeRad: number; longitudeRad: number; altitudeMeters: number },
  satellitePositionEciMeters: Vec3,
  unixSeconds: number,
  minimumElevationRad: number,
): { visible: boolean; elevationRad: number; distanceMeters: number; earthObstructed: boolean } {
  assertFiniteNumber(unixSeconds, "unixSeconds");
  assertFiniteNumber(minimumElevationRad, "minimumElevationRad");
  const pointPosition = geodeticToEci(
    {
      latitudeRad: point.latitudeRad,
      longitudeRad: point.longitudeRad,
      altitudeMeters: point.altitudeMeters,
    },
    unixSeconds,
  );
  const radius = Math.hypot(pointPosition.x, pointPosition.y, pointPosition.z);
  const up =
    radius === 0
      ? { x: 0, y: 0, z: 1 }
      : { x: pointPosition.x / radius, y: pointPosition.y / radius, z: pointPosition.z / radius };
  const dx = satellitePositionEciMeters.x - pointPosition.x;
  const dy = satellitePositionEciMeters.y - pointPosition.y;
  const dz = satellitePositionEciMeters.z - pointPosition.z;
  const distanceMeters = Math.hypot(dx, dy, dz);
  const sinElevation =
    distanceMeters === 0 ? 0 : (dx * up.x + dy * up.y + dz * up.z) / distanceMeters;
  const elevationRad = Math.asin(Math.max(-1, Math.min(1, sinElevation)));
  const earthObstructed = isLineOfSightBlockedByEarth(pointPosition, satellitePositionEciMeters);
  return {
    visible:
      !earthObstructed &&
      elevationRad >= 0 &&
      elevationRad >= minimumElevationRad,
    elevationRad,
    distanceMeters,
    earthObstructed,
  };
}

/**
 * True when the geometry is usable for visibility (above minimum elevation,
 * clear line of sight) even if the distance exceeds the communication range.
 * Used for "visible satellites" lists; links still require status "visible".
 */
export function isGeometricallyVisible(resultValue: VisibilityResult): boolean {
  return resultValue.status === "visible" || resultValue.status === "out-of-range";
}

/**
 * Evaluate satellite-to-satellite visibility using the same ECI positions and
 * Earth-obstruction test as satellite-ground links. Range must satisfy both
 * satellites' communication ranges.
 */
export function evaluateSatelliteSatelliteVisibility(
  source: Satellite,
  destination: Satellite,
): VisibilityResult {
  if (!isFiniteVec3(source.positionEciMeters) || !isFiniteVec3(destination.positionEciMeters)) {
    return result("invalid-position", null, 0, false, "Satellite position is invalid.");
  }

  const distanceMeters = distanceBetween(source.positionEciMeters, destination.positionEciMeters);
  const earthObstructed = isLineOfSightBlockedByEarth(
    source.positionEciMeters,
    destination.positionEciMeters,
  );

  if (!isAvailableStatus(source.status) || !isAvailableStatus(destination.status)) {
    const offlineName = !isAvailableStatus(source.status) ? source.name : destination.name;
    return result(
      "satellite-offline",
      null,
      distanceMeters,
      earthObstructed,
      `Satellite ${offlineName} is offline.`,
    );
  }
  if (earthObstructed) {
    return result(
      "earth-obstructed",
      null,
      distanceMeters,
      true,
      "Earth obstructs the inter-satellite line of sight.",
    );
  }
  const maximumRangeMeters = Math.min(
    source.communicationRangeMeters,
    destination.communicationRangeMeters,
  );
  if (distanceMeters > maximumRangeMeters) {
    return result(
      "out-of-range",
      null,
      distanceMeters,
      false,
      "Satellites are beyond the permitted communication range.",
    );
  }

  return result("visible", null, distanceMeters, false, null);
}
