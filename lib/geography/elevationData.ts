/**
 * Coarse global elevation lookup for geographic inspection.
 *
 * The grid is a small 360 × 180 approximation derived offline from the same
 * NASA/USGS-derived relief map used by the terrain shader. It is intentionally
 * low-resolution (≈1° cells, 50 m steps) and is only used to show an
 * approximate elevation for a clicked point. It is never used by simulation,
 * visibility, communication, or coverage calculations.
 */

import {
  ELEVATION_GRID_BASE64,
  ELEVATION_GRID_HEIGHT,
  ELEVATION_GRID_STEP_METERS,
  ELEVATION_GRID_WIDTH,
} from "./data/elevationGrid";
import { clampLatitudeDeg, normalizeLongitudeDeg } from "./coordinateTransforms";

export {
  ELEVATION_GRID_HEIGHT,
  ELEVATION_GRID_STEP_METERS,
  ELEVATION_GRID_WIDTH,
};

let cachedGrid: Uint8Array | null = null;

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** Decoded 360 × 180 elevation grid (row 0 = north). Each byte is 50 m steps. */
export function getElevationGrid(): Uint8Array {
  if (cachedGrid === null) {
    cachedGrid = decodeBase64(ELEVATION_GRID_BASE64);
  }
  return cachedGrid;
}

function gridSample(grid: Uint8Array, row: number, col: number): number {
  const wrappedCol = ((col % ELEVATION_GRID_WIDTH) + ELEVATION_GRID_WIDTH) % ELEVATION_GRID_WIDTH;
  const clampedRow = Math.max(0, Math.min(ELEVATION_GRID_HEIGHT - 1, row));
  return grid[clampedRow * ELEVATION_GRID_WIDTH + wrappedCol]! * ELEVATION_GRID_STEP_METERS;
}

/**
 * Approximate land elevation above sea level at a geographic position, in
 * meters. Ocean cells return 0. Bilinear interpolation between grid cells.
 */
export function sampleElevationMeters(latitudeDeg: number, longitudeDeg: number): number {
  if (!Number.isFinite(latitudeDeg) || !Number.isFinite(longitudeDeg)) {
    return 0;
  }
  const grid = getElevationGrid();
  const lat = clampLatitudeDeg(latitudeDeg);
  const lon = normalizeLongitudeDeg(longitudeDeg);

  const columnFloat = ((lon + 180) / 360) * ELEVATION_GRID_WIDTH - 0.5;
  const rowFloat = ((90 - lat) / 180) * ELEVATION_GRID_HEIGHT - 0.5;

  const col0 = Math.floor(columnFloat);
  const row0 = Math.floor(rowFloat);
  const tx = columnFloat - col0;
  const ty = rowFloat - row0;

  const topLeft = gridSample(grid, row0, col0);
  const topRight = gridSample(grid, row0, col0 + 1);
  const bottomLeft = gridSample(grid, row0 + 1, col0);
  const bottomRight = gridSample(grid, row0 + 1, col0 + 1);

  const top = topLeft * (1 - tx) + topRight * tx;
  const bottom = bottomLeft * (1 - tx) + bottomRight * tx;
  return top * (1 - ty) + bottom * ty;
}

/** Short display label for an approximate elevation. */
export function formatElevationMeters(meters: number): string {
  if (meters <= 0) {
    return "Sea level (ocean elevation not modeled)";
  }
  return `~${Math.round(meters / 10) * 10} m above sea level (approximate)`;
}
