/**
 * Unit conversion and angle helpers.
 *
 * Internal simulation values use radians, meters, and seconds. These helpers
 * exist so that conversions are explicit and never duplicated.
 */

const TWO_PI = 2 * Math.PI;

/** Convert degrees to radians. */
export function degToRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Convert radians to degrees. */
export function radToDeg(radians: number): number {
  return (radians * 180) / Math.PI;
}

/** Convert kilometers to meters. */
export function kmToMeters(kilometers: number): number {
  return kilometers * 1_000;
}

/** Convert meters to kilometers. */
export function metersToKm(meters: number): number {
  return meters / 1_000;
}

/** Normalize an angle to the half-open interval [0, 2*pi). */
export function normalizeAngleRad(angleRad: number): number {
  const wrapped = angleRad % TWO_PI;
  if (wrapped < 0) {
    return wrapped + TWO_PI;
  }
  return wrapped === 0 ? 0 : wrapped;
}

/** Normalize a longitude to the half-open interval [-pi, pi). */
export function wrapLongitudeRad(longitudeRad: number): number {
  return normalizeAngleRad(longitudeRad + Math.PI) - Math.PI;
}
