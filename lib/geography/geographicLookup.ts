/**
 * Geographic lookup: country polygons, nearest major cities, coordinate search,
 * and region classification. Display-only helpers; no simulation result reads
 * these values.
 */

import {
  COUNTRIES,
  MAJOR_CITIES,
  countryPolygonRings,
  type CityFeature,
  type CountryFeature,
  type LonLat,
} from "./geographicData";
import {
  clampLatitudeDeg,
  greatCircleDistanceMeters,
  normalizeLongitudeDeg,
} from "./coordinateTransforms";

export interface GeographicLookupResult {
  country: CountryFeature | null;
  nearestCity: { city: CityFeature; distanceKm: number } | null;
  /** Continent for land locations, otherwise "Ocean" or "Polar region". */
  region: string;
  subregion: string | null;
}

export interface ParsedCoordinates {
  latitudeDeg: number;
  longitudeDeg: number;
}

export type PlaceSearchResult =
  | {
      kind: "country";
      name: string;
      detail: string;
      latitudeDeg: number;
      longitudeDeg: number;
    }
  | {
      kind: "city";
      name: string;
      detail: string;
      latitudeDeg: number;
      longitudeDeg: number;
    };

interface RingBounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

const ringBoundsCache = new WeakMap<LonLat[], RingBounds>();
const polygonBoundsCache = new WeakMap<LonLat[][], RingBounds>();

function boundsForRing(ring: LonLat[]): RingBounds {
  let cached = ringBoundsCache.get(ring);
  if (cached !== undefined) return cached;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const point of ring) {
    if (point[0] < minLon) minLon = point[0];
    if (point[0] > maxLon) maxLon = point[0];
    if (point[1] < minLat) minLat = point[1];
    if (point[1] > maxLat) maxLat = point[1];
  }
  cached = { minLon, maxLon, minLat, maxLat };
  ringBoundsCache.set(ring, cached);
  return cached;
}

function unwrapRingLongitudes(ring: LonLat[]): LonLat[] {
  const unwrapped: LonLat[] = [];
  let previousLon = ring[0]?.[0] ?? 0;
  for (let index = 0; index < ring.length; index += 1) {
    const point = ring[index]!;
    let lon = point[0];
    if (index > 0) {
      while (lon - previousLon > 180) lon -= 360;
      while (lon - previousLon < -180) lon += 360;
    }
    previousLon = lon;
    unwrapped.push([lon, point[1]]);
  }
  return unwrapped;
}

const unwrappedRingCache = new WeakMap<LonLat[], LonLat[]>();

function getUnwrappedRing(ring: LonLat[]): LonLat[] {
  let cached = unwrappedRingCache.get(ring);
  if (cached === undefined) {
    cached = unwrapRingLongitudes(ring);
    unwrappedRingCache.set(ring, cached);
  }
  return cached;
}

function pointInRing(latitudeDeg: number, longitudeDeg: number, ring: LonLat[]): boolean {
  const unwrapped = getUnwrappedRing(ring);
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const point of unwrapped) {
    if (point[0] < minLon) minLon = point[0];
    if (point[0] > maxLon) maxLon = point[0];
    if (point[1] < minLat) minLat = point[1];
    if (point[1] > maxLat) maxLat = point[1];
  }
  let inside = false;
  // Test the query longitude and its ±360° copies so polygons crossing the
  // antimeridian work with a query longitude in [-180, 180).
  for (const offset of [0, 360, -360]) {
    const x = longitudeDeg + offset;
    if (x < minLon || x > maxLon) continue;
    if (latitudeDeg < minLat || latitudeDeg > maxLat) continue;
    let isInside = false;
    for (let i = 0, j = unwrapped.length - 1; i < unwrapped.length; j = i, i += 1) {
      const xi = unwrapped[i]![0];
      const yi = unwrapped[i]![1];
      const xj = unwrapped[j]![0];
      const yj = unwrapped[j]![1];
      const intersects =
        yi > latitudeDeg !== yj > latitudeDeg &&
        x < ((xj - xi) * (latitudeDeg - yi)) / (yj - yi) + xi;
      if (intersects) isInside = !isInside;
    }
    if (isInside) inside = true;
  }
  return inside;
}

function pointInPolygon(
  latitudeDeg: number,
  longitudeDeg: number,
  polygon: LonLat[][],
): boolean {
  const outer = polygon[0];
  if (outer === undefined) return false;
  if (!pointInRing(latitudeDeg, longitudeDeg, outer)) return false;
  for (let index = 1; index < polygon.length; index += 1) {
    const hole = polygon[index];
    if (hole !== undefined && pointInRing(latitudeDeg, longitudeDeg, hole)) return false;
  }
  return true;
}

function polygonBounds(polygon: LonLat[][]): RingBounds {
  let cached = polygonBoundsCache.get(polygon);
  if (cached !== undefined) return cached;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const ring of polygon) {
    const bounds = boundsForRing(ring);
    minLon = Math.min(minLon, bounds.minLon);
    maxLon = Math.max(maxLon, bounds.maxLon);
    minLat = Math.min(minLat, bounds.minLat);
    maxLat = Math.max(maxLat, bounds.maxLat);
  }
  cached = { minLon, maxLon, minLat, maxLat };
  polygonBoundsCache.set(polygon, cached);
  return cached;
}

/** Find the country whose polygon contains the given coordinates. */
export function findCountryAt(
  latitudeDeg: number,
  longitudeDeg: number,
  dataset: readonly CountryFeature[] = COUNTRIES,
): CountryFeature | null {
  if (!Number.isFinite(latitudeDeg) || !Number.isFinite(longitudeDeg)) return null;
  if (latitudeDeg < -90 || latitudeDeg > 90) return null;
  const lon = normalizeLongitudeDeg(longitudeDeg);
  for (const country of dataset) {
    for (const polygon of countryPolygonRings(country)) {
      const bounds = polygonBounds(polygon);
      // Allow a small longitude pad for polygons crossing the antimeridian.
      const spansDateline = bounds.maxLon - bounds.minLon > 180;
      const lonMatches =
        spansDateline || (lon >= bounds.minLon - 0.01 && lon <= bounds.maxLon + 0.01);
      if (!lonMatches) continue;
      if (latitudeDeg < bounds.minLat - 0.01 || latitudeDeg > bounds.maxLat + 0.01) continue;
      if (pointInPolygon(latitudeDeg, lon, polygon)) {
        return country;
      }
    }
  }
  return null;
}

/** Nearest major city from the bundled Natural Earth populated places. */
export function findNearestCity(
  latitudeDeg: number,
  longitudeDeg: number,
  dataset: readonly CityFeature[] = MAJOR_CITIES,
): { city: CityFeature; distanceKm: number } | null {
  let best: CityFeature | null = null;
  let bestDistance = Infinity;
  for (const city of dataset) {
    const distance = greatCircleDistanceMeters(
      latitudeDeg,
      longitudeDeg,
      city.latitude,
      city.longitude,
    );
    if (distance < bestDistance) {
      bestDistance = distance;
      best = city;
    }
  }
  return best === null ? null : { city: best, distanceKm: bestDistance / 1000 };
}

function inferRegion(latitudeDeg: number, longitudeDeg: number): string {
  void longitudeDeg;
  if (Math.abs(latitudeDeg) >= 66.5) return "Polar region";
  return "Ocean";
}

/** Country, major region, and nearest major city for a geographic point. */
export function lookupGeographicLocation(
  latitudeDeg: number,
  longitudeDeg: number,
): GeographicLookupResult {
  const lat = clampLatitudeDeg(latitudeDeg);
  const lon = normalizeLongitudeDeg(longitudeDeg);
  const country = findCountryAt(lat, lon);
  const nearestCity = findNearestCity(lat, lon);
  return {
    country,
    nearestCity,
    region: country !== null ? country.continent || "Land" : inferRegion(lat, lon),
    subregion: country !== null && country.subregion.length > 0 ? country.subregion : null,
  };
}

/**
 * Parse coordinate search input such as "48.86, 2.35", "48.86 2.35",
 * "48.86N 2.35E", or "-33.87, 151.21". Returns null when invalid.
 */
export function parseCoordinateQuery(query: string): ParsedCoordinates | null {
  const trimmed = query.trim();
  if (trimmed.length === 0) return null;
  const match =
    /^([+-]?\d+(?:\.\d+)?)\s*°?\s*([NS])?\s*(?:,|\s)\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([EW])?$/i.exec(
      trimmed,
    );
  if (match === null) return null;
  const rawLat = Number(match[1]);
  const rawLon = Number(match[3]);
  if (!Number.isFinite(rawLat) || !Number.isFinite(rawLon)) return null;
  const latHemisphere = match[2]?.toUpperCase();
  const lonHemisphere = match[4]?.toUpperCase();
  let latitudeDeg = rawLat;
  let longitudeDeg = rawLon;
  if (latHemisphere === "S") latitudeDeg = -Math.abs(rawLat);
  if (latHemisphere === "N") latitudeDeg = Math.abs(rawLat);
  if (lonHemisphere === "W") longitudeDeg = -Math.abs(rawLon);
  if (lonHemisphere === "E") longitudeDeg = Math.abs(rawLon);
  if (latitudeDeg < -90 || latitudeDeg > 90) return null;
  if (longitudeDeg < -180 || longitudeDeg > 180) return null;
  return { latitudeDeg, longitudeDeg };
}

/** Search countries and major cities by name. Case-insensitive prefix/substring. */
export function searchPlaces(query: string, limit = 8): PlaceSearchResult[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [];
  const results: PlaceSearchResult[] = [];
  for (const country of COUNTRIES) {
    if (country.name.toLowerCase().includes(needle)) {
      results.push({
        kind: "country",
        name: country.name,
        detail: country.subregion || country.continent || "Country",
        latitudeDeg: country.labelLat,
        longitudeDeg: country.labelLon,
      });
    }
  }
  for (const city of MAJOR_CITIES) {
    if (results.length >= limit * 2) break;
    if (city.name.toLowerCase().includes(needle)) {
      results.push({
        kind: "city",
        name: city.name,
        detail: city.country || "City",
        latitudeDeg: city.latitude,
        longitudeDeg: city.longitude,
      });
    }
  }
  results.sort((a, b) => {
    const aStarts = a.name.toLowerCase().startsWith(needle) ? 0 : 1;
    const bStarts = b.name.toLowerCase().startsWith(needle) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    if (a.kind !== b.kind) return a.kind === "country" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return results.slice(0, limit);
}
