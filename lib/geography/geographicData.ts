/**
 * Geographic datasets for rendering and inspection.
 *
 * Countries and populated places come from Natural Earth (public domain):
 * - `data/countries.json`: Natural Earth 1:110m Admin 0 Countries, compacted
 *   (name, ISO codes, continent/region, label point, polygons rounded to 0.01°).
 * - `public/geography/countries-50m.json`: the 1:50m version, lazy-loaded by
 *   the boundary renderer at high quality for finer coastlines and borders.
 * - `data/cities.json`: Natural Earth 1:110m Populated Places (major cities),
 *   sorted by population.
 *
 * All longitudes are degrees east in [-180, 180], latitudes are degrees north.
 * Geometry coordinates are stored as [longitude, latitude] pairs. Rendering
 * converts them to Earth-local scene coordinates through the same transform
 * chain used by simulation ground stations (`geodeticDegreesToEarthLocal`).
 */

import countriesJson from "./data/countries.json";
import citiesJson from "./data/cities.json";
import { geodeticDegreesToEarthLocal } from "./coordinateTransforms";

export interface CountryGeometry {
  type: "Polygon" | "MultiPolygon";
  coordinates: number[][][] | number[][][][];
}

export interface CountryFeature {
  name: string;
  iso2: string;
  iso3: string;
  continent: string;
  region: string;
  subregion: string;
  labelLat: number;
  labelLon: number;
  geometry: CountryGeometry;
}

export interface CityFeature {
  name: string;
  country: string;
  iso2: string;
  latitude: number;
  longitude: number;
  population: number;
  capital: boolean;
  rank: number;
}

export type LonLat = [number, number];

/** Raw JSON shape before validation. */
interface RawCountry {
  name?: unknown;
  iso2?: unknown;
  iso3?: unknown;
  continent?: unknown;
  region?: unknown;
  subregion?: unknown;
  labelLat?: unknown;
  labelLon?: unknown;
  geometry?: unknown;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseGeometry(value: unknown): CountryGeometry | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as { type?: unknown; coordinates?: unknown };
  if (candidate.type !== "Polygon" && candidate.type !== "MultiPolygon") return null;
  if (!Array.isArray(candidate.coordinates)) return null;
  if (candidate.type === "Polygon") {
    const rings = candidate.coordinates as unknown[];
    const valid = rings.every(
      (ring) =>
        Array.isArray(ring) &&
        ring.every(
          (point) =>
            Array.isArray(point) &&
            point.length >= 2 &&
            isFiniteNumber(point[0]) &&
            isFiniteNumber(point[1]),
        ),
    );
    if (!valid) return null;
    return {
      type: "Polygon",
      coordinates: candidate.coordinates as number[][][],
    };
  }
  const polygons = candidate.coordinates as unknown[];
  const valid = polygons.every(
    (polygon) =>
      Array.isArray(polygon) &&
      polygon.every(
        (ring) =>
          Array.isArray(ring) &&
          ring.every(
            (point) =>
              Array.isArray(point) &&
              point.length >= 2 &&
              isFiniteNumber(point[0]) &&
              isFiniteNumber(point[1]),
          ),
      ),
  );
  if (!valid) return null;
  return {
    type: "MultiPolygon",
    coordinates: candidate.coordinates as number[][][][],
  };
}

function parseCountries(raw: unknown): CountryFeature[] {
  if (!Array.isArray(raw)) return [];
  const result: CountryFeature[] = [];
  for (const item of raw as RawCountry[]) {
    const geometry = parseGeometry(item.geometry);
    const name = asString(item.name);
    if (geometry === null || name.length === 0) continue;
    result.push({
      name,
      iso2: asString(item.iso2),
      iso3: asString(item.iso3),
      continent: asString(item.continent),
      region: asString(item.region),
      subregion: asString(item.subregion),
      labelLat: isFiniteNumber(item.labelLat) ? item.labelLat : 0,
      labelLon: isFiniteNumber(item.labelLon) ? item.labelLon : 0,
      geometry,
    });
  }
  return result;
}

function parseCities(raw: unknown): CityFeature[] {
  if (!Array.isArray(raw)) return [];
  const result: CityFeature[] = [];
  for (const item of raw as Record<string, unknown>[]) {
    const name = asString(item.name);
    const latitude = item.latitude;
    const longitude = item.longitude;
    if (name.length === 0 || !isFiniteNumber(latitude) || !isFiniteNumber(longitude)) continue;
    result.push({
      name,
      country: asString(item.country),
      iso2: asString(item.iso2),
      latitude,
      longitude,
      population: isFiniteNumber(item.population) ? item.population : 0,
      capital: item.capital === true,
      rank: isFiniteNumber(item.rank) ? item.rank : 0,
    });
  }
  return result;
}

/** Natural Earth 1:110m countries, sorted by name. */
export const COUNTRIES: readonly CountryFeature[] = parseCountries(countriesJson);

/** Major cities from Natural Earth populated places, sorted by population. */
export const MAJOR_CITIES: readonly CityFeature[] = parseCities(citiesJson);

/** Validate a fetched country dataset (for example the lazy 1:50m boundaries). */
export function parseCountryDataset(raw: unknown): readonly CountryFeature[] | null {
  const parsed = parseCountries(raw);
  return parsed.length > 0 ? parsed : null;
}

/** All polygon rings for a country, each ring an array of [lon, lat] points. */
export function countryPolygonRings(country: CountryFeature): LonLat[][][] {
  const { geometry } = country;
  if (geometry.type === "Polygon") {
    return [geometry.coordinates as LonLat[][]];
  }
  const polygons = geometry.coordinates as LonLat[][][];
  return polygons.map((polygon) => polygon);
}

/** Every boundary ring (outer coastlines and interior borders) of a dataset. */
export function extractBoundaryRings(dataset: readonly CountryFeature[]): LonLat[][] {
  const rings: LonLat[][] = [];
  for (const country of dataset) {
    for (const polygon of countryPolygonRings(country)) {
      for (const ring of polygon) {
        if (ring.length >= 2) rings.push(ring);
      }
    }
  }
  return rings;
}

/**
 * Build a flat line-segment position buffer (x, y, z triples) in Earth-local
 * scene coordinates for every country boundary ring. Segments that would jump
 * across the antimeridian (|Δlongitude| > 180°) are skipped so lines never cut
 * across the globe; the geometry closes at the natural ±180° edge instead.
 */
const boundaryCache = new WeakMap<
  readonly CountryFeature[],
  Map<number, Float32Array>
>();

export function buildBoundaryLinePositions(
  dataset: readonly CountryFeature[],
  sceneEarthRadius: number,
): Float32Array {
  const cachedForDataset = boundaryCache.get(dataset) ?? new Map<number, Float32Array>();
  const cached = cachedForDataset.get(sceneEarthRadius);
  if (cached !== undefined) return cached;

  const rings = extractBoundaryRings(dataset);
  const positions: number[] = [];
  for (const ring of rings) {
    for (let index = 0; index < ring.length; index += 1) {
      const start = ring[index]!;
      const end = ring[(index + 1) % ring.length]!;
      if (Math.abs(end[0] - start[0]) > 180) continue;
      const a = geodeticDegreesToEarthLocal(start[1], start[0], 0, sceneEarthRadius);
      const b = geodeticDegreesToEarthLocal(end[1], end[0], 0, sceneEarthRadius);
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  const buffer = new Float32Array(positions);
  cachedForDataset.set(sceneEarthRadius, buffer);
  boundaryCache.set(dataset, cachedForDataset);
  return buffer;
}

/** Latitude/longitude reference grid lines (every `stepDeg`), Earth-local. */
export function buildGeographicGridPositions(
  stepDeg: number,
  sceneEarthRadius: number,
): Float32Array {
  const positions: number[] = [];
  const sampleStepDeg = 5;
  // Parallels, excluding the poles (where lines collapse to a point).
  for (let latitude = -90 + stepDeg; latitude < 90; latitude += stepDeg) {
    let previous: { x: number; y: number; z: number } | null = null;
    for (let longitude = -180; longitude <= 180; longitude += sampleStepDeg) {
      const point = geodeticDegreesToEarthLocal(latitude, longitude, 0, sceneEarthRadius);
      if (previous !== null) {
        positions.push(previous.x, previous.y, previous.z, point.x, point.y, point.z);
      }
      previous = point;
    }
  }
  // Meridians.
  for (let longitude = -180; longitude < 180; longitude += stepDeg) {
    let previous: { x: number; y: number; z: number } | null = null;
    for (let latitude = -90; latitude <= 90; latitude += sampleStepDeg) {
      const point = geodeticDegreesToEarthLocal(latitude, longitude, 0, sceneEarthRadius);
      if (previous !== null) {
        positions.push(previous.x, previous.y, previous.z, point.x, point.y, point.z);
      }
      previous = point;
    }
  }
  return new Float32Array(positions);
}
