/**
 * Display-only geographic and unit formatting helpers.
 * No simulation decisions depend on these functions.
 */

const RAD_TO_DEG = 180 / Math.PI;

export function formatLatitudeDeg(latitudeRad: number): string {
  const degrees = latitudeRad * RAD_TO_DEG;
  return `${Math.abs(degrees).toFixed(2)}° ${degrees >= 0 ? "N" : "S"}`;
}

export function formatLongitudeDeg(longitudeRad: number): string {
  const degrees = longitudeRad * RAD_TO_DEG;
  return `${Math.abs(degrees).toFixed(2)}° ${degrees >= 0 ? "E" : "W"}`;
}

export function formatAngleDeg(angleRad: number, decimals = 1): string {
  return `${(angleRad * RAD_TO_DEG).toFixed(decimals)}°`;
}

export function formatKilometers(meters: number, decimals = 1): string {
  return `${(meters / 1_000).toFixed(decimals)} km`;
}

export function formatPercent(fraction: number, decimals = 0): string {
  return `${(fraction * 100).toFixed(decimals)}%`;
}

export function formatMegabitsPerSecond(mbps: number): string {
  return `${mbps.toLocaleString("en-US", { maximumFractionDigits: 0 })} Mbps`;
}
