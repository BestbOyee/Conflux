/**
 * Orbital object registry.
 *
 * Combines immutable real catalog records with isolated hypothetical objects
 * and generated fragments. Real records are referenced, never mutated or
 * overwritten. Hypothetical objects carry SIMULATED provenance and never
 * appear in the real-world catalog.
 */

import type { RealSatelliteRecord, SatelliteCatalog } from "@/types/realWorld";
import type {
  OrbitalObject,
  OrbitalObjectFilter,
  OrbitalRegionId,
  SustainabilityObjectCategory,
} from "@/types/sustainability";
import {
  buildOrbitalObjectFromRecord,
  unavailableHypotheticalFreshness,
} from "@/lib/sustainability/catalog/ObjectClassification";
import { objectOrbitalParameters } from "@/lib/sustainability/propagation/ObjectPropagation";
import { assignOrbitalRegion } from "@/lib/sustainability/environment/OrbitalRegions";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import {
  derivedOrbitalElementsFromKeplerian,
  keplerianToStateVector,
  type KeplerianState,
} from "@/lib/simulation/space/twoBodyKepler";

export const DEFAULT_ORBITAL_OBJECT_FILTER: OrbitalObjectFilter = Object.freeze({
  searchQuery: "",
  categories: [],
  region: "all",
  origin: "all",
  minAltitudeKm: null,
  maxAltitudeKm: null,
  minInclinationDeg: null,
  maxInclinationDeg: null,
  maxEccentricity: null,
  minPeriodMinutes: null,
  maxPeriodMinutes: null,
});

export function buildOrbitalObjectsFromCatalog(
  catalog: SatelliteCatalog | null,
  atUnixSeconds?: number,
): OrbitalObject[] {
  if (catalog === null) return [];
  return catalog.records.map((record) => buildOrbitalObjectFromRecord(record, atUnixSeconds));
}

export interface CreateHypotheticalObjectInput {
  id: string;
  name: string;
  epochUnixSeconds: number;
  semiMajorAxisMeters: number;
  eccentricity: number;
  inclinationDeg: number;
  raanDeg: number;
  argumentOfPeriapsisDeg: number;
  meanAnomalyDeg: number;
  notes?: string[];
}

/**
 * Create a user-defined hypothetical satellite. Inputs are validated; nothing
 * is clamped silently. The state is generated from the requested Keplerian
 * elements with the documented two-body model at the object's epoch.
 */
export function createHypotheticalObject(input: CreateHypotheticalObjectInput): OrbitalObject {
  if (input.name.trim().length === 0) throw new RangeError("Hypothetical object name is required.");
  if (!Number.isFinite(input.epochUnixSeconds)) throw new RangeError("Epoch must be finite.");
  if (!Number.isFinite(input.semiMajorAxisMeters)) throw new RangeError("Semi-major axis must be finite.");
  const semiMajorAltitudeKm = (input.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS) / 1_000;
  if (semiMajorAltitudeKm < 160 || semiMajorAltitudeKm > 100_000) {
    throw new RangeError("Mean altitude must be between 160 km and 100,000 km.");
  }
  if (!Number.isFinite(input.eccentricity) || input.eccentricity < 0 || input.eccentricity > 0.9) {
    throw new RangeError("Eccentricity must be between 0 and 0.9.");
  }
  if (!Number.isFinite(input.inclinationDeg) || input.inclinationDeg < 0 || input.inclinationDeg > 180) {
    throw new RangeError("Inclination must be between 0 and 180 degrees.");
  }
  for (const [label, value] of [
    ["RAAN", input.raanDeg],
    ["Argument of periapsis", input.argumentOfPeriapsisDeg],
    ["Mean anomaly", input.meanAnomalyDeg],
  ] as const) {
    if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite.`);
  }
  const orbit: KeplerianState = {
    semiMajorAxisMeters: input.semiMajorAxisMeters,
    eccentricity: input.eccentricity,
    inclinationRad: (input.inclinationDeg * Math.PI) / 180,
    raanRad: (input.raanDeg * Math.PI) / 180,
    argumentOfPeriapsisRad: (input.argumentOfPeriapsisDeg * Math.PI) / 180,
    meanAnomalyAtEpochRad: (input.meanAnomalyDeg * Math.PI) / 180,
    epochUnixSeconds: input.epochUnixSeconds,
  };
  const initialState = keplerianToStateVector(orbit, input.epochUnixSeconds);
  const perigeeAltitudeMeters = input.semiMajorAxisMeters * (1 - input.eccentricity) - EARTH_MEAN_RADIUS_METERS;
  if (perigeeAltitudeMeters < 160_000) {
    throw new RangeError("Perigee altitude must be at least 160 km for a hypothetical object.");
  }
  const derived = derivedOrbitalElementsFromKeplerian(orbit);
  return {
    id: input.id,
    name: input.name.trim(),
    origin: "hypothetical",
    objectCategory: "hypothetical-satellite",
    operationalStatus: "not-applicable",
    operationalStatusSource: null,
    classificationSource: "User-created hypothetical object (SIMULATED)",
    noradCatalogId: null,
    internationalDesignator: null,
    elements: null,
    derived,
    source: null,
    hypotheticalProvenance: {
      kind: "hypothetical-simulated",
      generator: "user-hypothetical-object",
      seed: null,
      parentEventId: null,
      createdAtUnixSeconds: input.epochUnixSeconds,
      label: "SIMULATED",
      note: "User-created simulated object. It is not in any real catalog and does not affect real catalog records.",
    },
    freshness: unavailableHypotheticalFreshness(),
    propagationStatus: "ready",
    validationStatus: "valid",
    physicalProperties: null,
    realRecord: null,
    initialState: { ...initialState, epochUnixSeconds: input.epochUnixSeconds },
    parentEventId: null,
    sizeClass: null,
    notes: [
      "SIMULATED hypothetical object. Not real catalog data.",
      ...(input.notes ?? []),
    ],
  };
}

/**
 * Deterministic, clearly labeled hypothetical population for experiments and
 * visualization. This is NOT a real catalog sample; every object carries
 * SIMULATED provenance. Counts are small enough to propagate interactively.
 */
export function buildHypotheticalPopulation(
  epochUnixSeconds: number,
  options: { seed?: number; count?: number } = {},
): OrbitalObject[] {
  const objects: OrbitalObject[] = [];
  const count = Math.max(1, Math.min(200, Math.floor(options.count ?? 36)));
  const seed = (options.seed ?? 13013) >>> 0;
  let state = seed;
  const random = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Altitude bands and inclination ranges (SIMULATED exploration dataset).
  const bands: Array<{ altitudeKm: [number, number]; inclinationDeg: [number, number]; label: string }> = [
    { altitudeKm: [520, 580], inclinationDeg: [50, 55], label: "LEO" },
    { altitudeKm: [700, 820], inclinationDeg: [97, 99], label: "LEO" },
    { altitudeKm: [1_100, 1_400], inclinationDeg: [50, 75], label: "LEO" },
    { altitudeKm: [19_100, 20_300], inclinationDeg: [53, 57], label: "MEO" },
    { altitudeKm: [35_700, 35_880], inclinationDeg: [0, 2], label: "GEO" },
  ];
  const categories: Array<{ category: SustainabilityObjectCategory; weight: number }> = [
    { category: "hypothetical-satellite", weight: 0.55 },
    { category: "hypothetical-fragment", weight: 0.45 },
  ];
  for (let index = 0; index < count; index += 1) {
    const band = bands[Math.floor(random() * bands.length)] ?? bands[0]!;
    const altitudeKm = band.altitudeKm[0] + random() * (band.altitudeKm[1] - band.altitudeKm[0]);
    const inclinationDeg =
      band.inclinationDeg[0] + random() * (band.inclinationDeg[1] - band.inclinationDeg[0]);
    const isFragment = random() < (categories[1]?.weight ?? 0.45);
    const semiMajorAxisMeters = EARTH_MEAN_RADIUS_METERS + altitudeKm * 1_000;
    const eccentricity = isFragment ? 0.002 + random() * 0.03 : 0.0001 + random() * 0.0015;
    const safeEccentricity = Math.min(eccentricity, 0.2);
    const id = `hypo-pop-${index + 1}`;
    const object = createHypotheticalObject({
      id,
      name: `${isFragment ? "HYP fragment" : "HYP satellite"} ${String(index + 1).padStart(2, "0")}`,
      epochUnixSeconds,
      semiMajorAxisMeters,
      eccentricity: safeEccentricity,
      inclinationDeg,
      raanDeg: random() * 360,
      argumentOfPeriapsisDeg: random() * 360,
      meanAnomalyDeg: random() * 360,
      notes: ["Hypothetical exploration population; not real catalog data."],
    });
    if (isFragment) {
      object.objectCategory = "hypothetical-fragment";
      object.classificationSource = "CONFLUX deterministic hypothetical population (SIMULATED)";
      object.hypotheticalProvenance = {
        kind: "hypothetical-simulated",
        generator: "builtin-hypothetical-population",
        seed,
        parentEventId: null,
        createdAtUnixSeconds: epochUnixSeconds,
        label: "SIMULATED",
        note: "Generated by the deterministic hypothetical exploration population. Not a real catalog object.",
      };
    }
    objects.push(object);
  }
  return objects;
}

/** Immutable-by-convention registry with deterministic filtering. */
export class OrbitalObjectRegistry {
  private readonly objectsById: Map<string, OrbitalObject>;
  readonly objects: readonly OrbitalObject[];

  constructor(objects: readonly OrbitalObject[]) {
    const seen = new Set<string>();
    const unique: OrbitalObject[] = [];
    for (const object of objects) {
      if (seen.has(object.id)) continue;
      seen.add(object.id);
      unique.push(object);
    }
    this.objects = Object.freeze([...unique]);
    this.objectsById = new Map(unique.map((object) => [object.id, object]));
  }

  static fromCatalog(catalog: SatelliteCatalog | null, atUnixSeconds?: number): OrbitalObjectRegistry {
    return new OrbitalObjectRegistry(buildOrbitalObjectsFromCatalog(catalog, atUnixSeconds));
  }

  get(id: string): OrbitalObject | null {
    return this.objectsById.get(id) ?? null;
  }

  list(): readonly OrbitalObject[] {
    return this.objects;
  }

  withExtra(objects: readonly OrbitalObject[]): OrbitalObjectRegistry {
    return new OrbitalObjectRegistry([...this.objects, ...objects]);
  }

  filter(query: OrbitalObjectFilter): OrbitalObject[] {
    return filterOrbitalObjects(this.objects, query);
  }
}

function matchesNumberRange(value: number | null, minimum: number | null, maximum: number | null): boolean {
  if (value === null) return minimum === null && maximum === null;
  if (minimum !== null && value < minimum) return false;
  if (maximum !== null && value > maximum) return false;
  return true;
}

export function objectRegion(object: OrbitalObject): OrbitalRegionId {
  const derived = object.derived;
  if (derived !== null) return assignOrbitalRegion(derived);
  const parameters = objectOrbitalParameters(object);
  return parameters?.regionId ?? "unclassified";
}

export function filterOrbitalObjects(
  objects: readonly OrbitalObject[],
  query: OrbitalObjectFilter,
): OrbitalObject[] {
  const search = query.searchQuery.trim().toLowerCase();
  const categories = query.categories.length > 0 ? new Set(query.categories) : null;
  return objects.filter((object) => {
    if (categories !== null && !categories.has(object.objectCategory)) return false;
    if (query.origin !== "all" && object.origin !== query.origin) return false;
    if (search.length > 0) {
      const nameMatch = object.name.toLowerCase().includes(search);
      const idMatch = object.id.toLowerCase().includes(search);
      const noradMatch =
        object.noradCatalogId !== null && String(object.noradCatalogId).includes(search.replace(/^#/, ""));
      const designatorMatch = (object.internationalDesignator ?? "").toLowerCase().includes(search);
      const categoryMatch = object.objectCategory.toLowerCase().includes(search);
      if (!nameMatch && !idMatch && !noradMatch && !designatorMatch && !categoryMatch) return false;
    }
    const parameters = objectOrbitalParameters(object);
    if (query.region !== "all") {
      const region = assignOrbitalRegion(object.derived) ?? parameters?.regionId ?? "unclassified";
      const effectiveRegion =
        object.derived !== null ? assignOrbitalRegion(object.derived) : parameters?.regionId ?? region;
      if (effectiveRegion !== query.region) return false;
    }
    if (parameters === null) {
      if (
        query.minAltitudeKm !== null ||
        query.maxAltitudeKm !== null ||
        query.minInclinationDeg !== null ||
        query.maxInclinationDeg !== null ||
        query.maxEccentricity !== null ||
        query.minPeriodMinutes !== null ||
        query.maxPeriodMinutes !== null
      ) {
        return false;
      }
      return true;
    }
    if (!matchesNumberRange(parameters.meanAltitudeKm, query.minAltitudeKm, query.maxAltitudeKm)) return false;
    if (!matchesNumberRange(parameters.inclinationDeg, query.minInclinationDeg, query.maxInclinationDeg)) {
      return false;
    }
    if (query.maxEccentricity !== null && parameters.eccentricity > query.maxEccentricity) return false;
    const periodMinutes = parameters.orbitalPeriodSeconds / 60;
    if (!matchesNumberRange(periodMinutes, query.minPeriodMinutes, query.maxPeriodMinutes)) return false;
    return true;
  });
}

export function realRecordsFromObjects(objects: readonly OrbitalObject[]): RealSatelliteRecord[] {
  const records: RealSatelliteRecord[] = [];
  for (const object of objects) {
    if (object.realRecord !== null) records.push(object.realRecord);
  }
  return records;
}
