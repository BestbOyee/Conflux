/**
 * Low-precision solar direction from simulated UTC time.
 *
 * The simulation does not model solar ephemerides for physics or eclipse
 * calculations. This module provides one presentation-only solar direction
 * derived from the same simulation clock and coordinate conventions, so the
 * Earth's day/night terminator, city lights, clouds, and directional light all
 * agree and advance with simulated time.
 *
 * Model (standard low-precision astronomical formula, mean ecliptic/equinox):
 *   d = days since J2000.0 (UTC)
 *   mean longitude      L = 280.460° + 0.9856474° × d
 *   mean anomaly        g = 357.528° + 0.9856003° × d
 *   ecliptic longitude  λ = L + 1.915° sin g + 0.020° sin 2g
 *   obliquity           ε = 23.439° − 0.0000004° × d
 *   unit vector in ECI: (cos λ, cos ε sin λ, sin ε sin λ)
 *
 * The resulting vector points from Earth's center toward the Sun in ECI. It is
 * mapped to Three.js scene coordinates with the existing `eciToSceneDirection`
 * mapping (Y-up) and used as the world-space solar direction. Because the sun
 * vector is inertial and the Earth mesh rotates by GMST(simulated UTC), the
 * terminator moves correctly over the surface as time advances.
 *
 * Accuracy: typical error of a few hundredths of a degree for 1950–2050.
 * Assumptions: UT1 ≈ UTC, no precession/nutation/aberration/parallax, no
 * atmospheric refraction, no lunar/solar eclipse modeling. Presentation only:
 * no orbit, visibility, power, or communication calculation reads this module.
 */

import {
  EARTH_MEAN_RADIUS_METERS,
  J2000_UNIX_SECONDS,
  SECONDS_PER_DAY,
} from "@/lib/simulation/shared/constants";
import {
  eciToEcef,
  eciToGeodetic,
  eciToSceneDirection,
} from "@/lib/simulation/space/coordinateTransforms";
import type { Vec3 } from "@/types/space";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/** Direction from Earth's center toward the Sun in ECI. Unit length. */
export function solarDirectionEci(unixSeconds: number): Vec3 {
  if (!Number.isFinite(unixSeconds)) {
    throw new RangeError("unixSeconds must be finite.");
  }
  const daysSinceJ2000 = (unixSeconds - J2000_UNIX_SECONDS) / SECONDS_PER_DAY;
  const meanLongitudeDeg = normalizeDegrees(280.460 + 0.9856474 * daysSinceJ2000);
  const meanAnomalyDeg = normalizeDegrees(357.528 + 0.9856003 * daysSinceJ2000);
  const meanAnomalyRad = meanAnomalyDeg * DEG_TO_RAD;
  const eclipticLongitudeRad =
    (meanLongitudeDeg + 1.915 * Math.sin(meanAnomalyRad) + 0.020 * Math.sin(2 * meanAnomalyRad)) *
    DEG_TO_RAD;
  const obliquityRad = (23.439 - 0.0000004 * daysSinceJ2000) * DEG_TO_RAD;

  const x = Math.cos(eclipticLongitudeRad);
  const y = Math.cos(obliquityRad) * Math.sin(eclipticLongitudeRad);
  const z = Math.sin(obliquityRad) * Math.sin(eclipticLongitudeRad);
  const length = Math.hypot(x, y, z);
  return { x: x / length, y: y / length, z: z / length };
}

/** Direction toward the Sun in the inertial Three.js scene frame (Y-up). */
export function solarDirectionScene(unixSeconds: number): Vec3 {
  return eciToSceneDirection(solarDirectionEci(unixSeconds));
}

export interface SubsolarPoint {
  latitudeDeg: number;
  longitudeDeg: number;
}

/**
 * Geographic point where the Sun is directly overhead at the given Unix time.
 * Derived from the same solar vector and GMST Earth rotation used by the
 * scene, so the shader terminator and this point agree.
 */
export function subsolarPoint(unixSeconds: number): SubsolarPoint {
  const direction = solarDirectionEci(unixSeconds);
  const geodetic = eciToGeodetic(
    {
      x: direction.x * EARTH_MEAN_RADIUS_METERS,
      y: direction.y * EARTH_MEAN_RADIUS_METERS,
      z: direction.z * EARTH_MEAN_RADIUS_METERS,
    },
    unixSeconds,
  );
  return {
    latitudeDeg: geodetic.latitudeRad * RAD_TO_DEG,
    longitudeDeg: ((((geodetic.longitudeRad * RAD_TO_DEG + 180) % 360) + 360) % 360) - 180,
  };
}

/** Solar declination in radians (the Sun direction's ECI z component). */
export function solarDeclinationRad(unixSeconds: number): number {
  return Math.asin(Math.max(-1, Math.min(1, solarDirectionEci(unixSeconds).z)));
}

/**
 * Cosine of the angle between the local outward normal at a geographic point
 * and the Sun direction in the Earth-fixed frame at the given time. Positive
 * values are day side, negative values are night side. Display/tests only.
 */
export function solarInclinationAtPoint(
  latitudeDeg: number,
  longitudeDeg: number,
  unixSeconds: number,
): number {
  const sunEcef = eciToEcef(solarDirectionEci(unixSeconds), unixSeconds);
  const latitudeRad = latitudeDeg * DEG_TO_RAD;
  const longitudeRad = longitudeDeg * DEG_TO_RAD;
  const localNormal = {
    x: Math.cos(latitudeRad) * Math.cos(longitudeRad),
    y: Math.cos(latitudeRad) * Math.sin(longitudeRad),
    z: Math.sin(latitudeRad),
  };
  return localNormal.x * sunEcef.x + localNormal.y * sunEcef.y + localNormal.z * sunEcef.z;
}
