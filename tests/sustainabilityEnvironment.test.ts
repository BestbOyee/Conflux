import { describe, expect, it } from "vitest";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import {
  DEFAULT_ORBITAL_OBJECT_FILTER,
  OrbitalObjectRegistry,
  buildHypotheticalPopulation,
  buildOrbitalObjectsFromCatalog,
  createHypotheticalObject,
  filterOrbitalObjects,
} from "@/lib/sustainability/catalog/OrbitalObjectRegistry";
import {
  buildOrbitalObjectFromRecord,
  categoryFromMissionCategory,
  isHypotheticalCategory,
} from "@/lib/sustainability/catalog/ObjectClassification";
import {
  assignOrbitalRegion,
  ORBITAL_REGION_DEFINITIONS,
  regionLabel,
} from "@/lib/sustainability/environment/OrbitalRegions";
import {
  buildPopulationCountsFromObjects,
  totalObjectsInCounts,
  summarizeOrbitalEnvironment,
  catalogIsSampled,
} from "@/lib/sustainability/environment/OrbitalEnvironment";
import {
  ALTITUDE_SHELLS,
  computeOrbitalDensity,
  objectsPerMillionKm3,
  shellVolumeKm3,
} from "@/lib/sustainability/environment/OrbitalDensity";
import { parseTleLines } from "@/lib/real-world/ingestion/TLEParser";
import { classificationForCategory, createRealSatelliteRecord } from "@/lib/real-world/catalog/SatelliteRecord";
import { buildValidatedCatalog } from "@/lib/real-world/ingestion/DataValidator";
import { CELESTRAK_SOURCE, createSourceProvenance } from "@/lib/real-world/provenance/DataProvenance";
import type { GpElements, RealSatelliteRecord } from "@/types/realWorld";

const EPOCH = 1_800_000_000;

function hypothetical(
  id: string,
  altitudeKm: number,
  inclinationDeg: number,
  overrides: { eccentricity?: number; meanAnomalyDeg?: number; raanDeg?: number; epoch?: number } = {},
) {
  return createHypotheticalObject({
    id,
    name: `Hypothetical ${id}`,
    epochUnixSeconds: overrides.epoch ?? EPOCH,
    semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS + altitudeKm * 1_000,
    eccentricity: overrides.eccentricity ?? 0,
    inclinationDeg,
    raanDeg: overrides.raanDeg ?? 0,
    argumentOfPeriapsisDeg: 0,
    meanAnomalyDeg: overrides.meanAnomalyDeg ?? 0,
  });
}

function realRecordFromTle(category: RealSatelliteRecord["category"], tleOverride?: { line1: string; line2: string }): RealSatelliteRecord {
  const line1 = tleOverride?.line1 ?? "1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753";
  const line2 = tleOverride?.line2 ?? "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667";
  const parsed = parseTleLines(line1, line2);
  if (!parsed.ok) throw new Error(parsed.reason);
  const elements: GpElements = parsed.record.elements;
  const provenance = createSourceProvenance({
    source: { ...CELESTRAK_SOURCE },
    retrievedAtUnixSeconds: elements.epochUnixSeconds + 120,
    sourceEpochUnixSeconds: elements.epochUnixSeconds,
    sourceEpochIso: elements.epochIso,
    originalRecord: { tleLine1: line1, tleLine2: line2 },
    transformations: ["test fixture"],
    dataMode: "fresh",
  });
  return createRealSatelliteRecord({
    elements,
    category,
    provenance,
    builtAtUnixSeconds: elements.epochUnixSeconds + 120,
    objectCategory: classificationForCategory(category, {}).objectCategory,
    operationalStatus:
      category === "cataloged-debris" || category === "rocket-body"
        ? "not-applicable"
        : "active",
    operationalStatusSource: "test source classification",
    classificationSource: "test source classification",
  });
}

describe("Phase 13 orbital object classification and regions", () => {
  it("assigns documented exploration regions from orbital geometry", () => {
    const leo = hypothetical("leo", 500, 51.6);
    const meo = hypothetical("meo", 20_200, 55);
    const geo = hypothetical("geo", 35_786, 0.05);
    const highCircular = hypothetical("high", 45_000, 30);
    const highEccentric = hypothetical("ecc", 10_000, 30, { eccentricity: 0.3 });
    expect(leo.derived).not.toBeNull();
    expect(assignOrbitalRegion(leo.derived)).toBe("leo");
    expect(assignOrbitalRegion(meo.derived)).toBe("meo");
    expect(assignOrbitalRegion(geo.derived)).toBe("geo");
    expect(assignOrbitalRegion(highCircular.derived)).toBe("high");
    expect(assignOrbitalRegion(highEccentric.derived)).toBe("high");
    expect(assignOrbitalRegion(null)).toBe("unclassified");
    expect(regionLabel("leo")).toContain("low Earth orbit");
    expect(ORBITAL_REGION_DEFINITIONS.find((entry) => entry.id === "geo")?.approximationMinKm).toBe(35_586);
    expect(ORBITAL_REGION_DEFINITIONS.find((entry) => entry.id === "geo")?.approximationMaxKm).toBe(35_986);
  });

  it("creates hypothetical objects with SIMULATED provenance and rejects unsafe inputs", () => {
    const object = hypothetical("hyp-1", 500, 53);
    expect(object.origin).toBe("hypothetical");
    expect(object.objectCategory).toBe("hypothetical-satellite");
    expect(isHypotheticalCategory(object.objectCategory)).toBe(true);
    expect(object.hypotheticalProvenance?.label).toBe("SIMULATED");
    expect(object.realRecord).toBeNull();
    expect(object.operationalStatus).toBe("not-applicable");
    expect(object.freshness.status).toBe("unavailable");

    expect(() => hypothetical("bad-alt", 50, 0)).toThrow(/Mean altitude/);
    expect(() => hypothetical("bad-ecc", 1_000, 0, { eccentricity: 0.95 })).toThrow(/Eccentricity/);
    expect(() =>
      createHypotheticalObject({
        id: "bad-perigee",
        name: "Low perigee",
        epochUnixSeconds: EPOCH,
        semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS + 1_000_000,
        eccentricity: 0.5,
        inclinationDeg: 0,
        raanDeg: 0,
        argumentOfPeriapsisDeg: 0,
        meanAnomalyDeg: 0,
      }),
    ).toThrow(/Perigee altitude/);
  });

  it("maps extended real catalog categories to object categories and preserves classification source fields", () => {
    expect(categoryFromMissionCategory("cataloged-debris")).toBe("cataloged-debris");
    expect(categoryFromMissionCategory("rocket-body")).toBe("rocket-body");
    expect(categoryFromMissionCategory("inactive-satellite")).toBe("inactive-satellite");
    expect(categoryFromMissionCategory("other-object")).toBe("other-object");

    const debrisRecord = realRecordFromTle("cataloged-debris");
    const debrisObject = buildOrbitalObjectFromRecord(debrisRecord, debrisRecord.elements.epochUnixSeconds + 60);
    expect(debrisObject.origin).toBe("real-catalog");
    expect(debrisObject.objectCategory).toBe("cataloged-debris");
    expect(debrisObject.operationalStatus).toBe("not-applicable");
    expect(debrisObject.operationalStatusSource).toBe("test source classification");
    expect(debrisObject.realRecord).toBe(debrisRecord);
    expect(debrisObject.hypotheticalProvenance).toBeNull();
    expect(debrisObject.freshness.status).toBe("current");

    const rocketRecord = realRecordFromTle("rocket-body");
    const rocketObject = buildOrbitalObjectFromRecord(rocketRecord, rocketRecord.elements.epochUnixSeconds + 60);
    expect(rocketObject.objectCategory).toBe("rocket-body");
    expect(rocketObject.operationalStatus).toBe("not-applicable");
  });

  it("builds read-only catalog objects and keeps the source catalog unchanged", () => {
    const line1 = "1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753";
    const line2 = "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667";
    const parsed = parseTleLines(line1, line2);
    if (!parsed.ok) throw new Error(parsed.reason);
    const retrievedAt = parsed.record.elements.epochUnixSeconds + 120;
    const catalog = buildValidatedCatalog({
      catalogId: "test-group-catalog",
      source: {
        id: "celestrak",
        name: "CelesTrak GP Data",
        url: "https://celestrak.org/NORAD/elements/",
        usageNote: "test",
        provides: "test",
        limitations: ["test limitation"],
        retrievalMethod: "test",
      },
      dataMode: "fresh",
      retrievedAtUnixSeconds: retrievedAt,
      builtAtUnixSeconds: retrievedAt,
      categoryByNorad: new Map([[5, "inactive-satellite" as const]]),
      parsedRecords: [{ elements: parsed.record.elements, raw: parsed.record.raw, warnings: parsed.record.warnings }],
      defaultCategory: "inactive-satellite",
      extraWarnings: ["Sampled dataset: test group response was capped at 1 record."],
      classificationSource: "Test source group classification",
    });
    const before = JSON.stringify(catalog);
    const objects = buildOrbitalObjectsFromCatalog(catalog, parsed.record.elements.epochUnixSeconds + 60);
    expect(objects).toHaveLength(1);
    expect(objects[0]!.objectCategory).toBe("inactive-satellite");
    expect(objects[0]!.realRecord).toBe(catalog.records[0]);
    expect(JSON.stringify(catalog)).toBe(before);
    expect(catalogIsSampled(catalog)).toBe(true);
  });

  it("deduplicates ids deterministically and filters by search, category, origin, region and ranges", () => {
    const leo = hypothetical("leo-1", 500, 51.6);
    const leoDebris = hypothetical("leo-2", 800, 98);
    leoDebris.objectCategory = "hypothetical-fragment";
    const meo = hypothetical("meo-1", 20_200, 55);
    const registry = new OrbitalObjectRegistry([leo, leo, meo, leoDebris]);
    expect(registry.objects).toHaveLength(3);
    expect(registry.get("leo-1")?.id).toBe("leo-1");
    expect(registry.get("missing")).toBeNull();

    expect(filterOrbitalObjects(registry.objects, { ...DEFAULT_ORBITAL_OBJECT_FILTER, searchQuery: "meo-1" }).map((o) => o.id)).toEqual(["meo-1"]);
    expect(filterOrbitalObjects(registry.objects, { ...DEFAULT_ORBITAL_OBJECT_FILTER, categories: ["hypothetical-fragment"] }).map((o) => o.id)).toEqual(["leo-2"]);
    expect(filterOrbitalObjects(registry.objects, { ...DEFAULT_ORBITAL_OBJECT_FILTER, region: "leo" }).map((o) => o.id).sort()).toEqual(["leo-1", "leo-2"]);
    expect(filterOrbitalObjects(registry.objects, { ...DEFAULT_ORBITAL_OBJECT_FILTER, minAltitudeKm: 1_000, maxAltitudeKm: 25_000 }).map((o) => o.id)).toEqual(["meo-1"]);
    expect(filterOrbitalObjects(registry.objects, { ...DEFAULT_ORBITAL_OBJECT_FILTER, minInclinationDeg: 90, maxInclinationDeg: 110 }).map((o) => o.id)).toEqual(["leo-2"]);
    expect(filterOrbitalObjects(registry.objects, { ...DEFAULT_ORBITAL_OBJECT_FILTER, maxEccentricity: 0.01 }).map((o) => o.id)).toHaveLength(3);
    expect(filterOrbitalObjects(registry.objects, { ...DEFAULT_ORBITAL_OBJECT_FILTER, origin: "real-catalog" })).toHaveLength(0);
  });

  it("generates a deterministic hypothetical population isolated from real catalog data", () => {
    const first = buildHypotheticalPopulation(EPOCH, { seed: 42, count: 12 });
    const second = buildHypotheticalPopulation(EPOCH, { seed: 42, count: 12 });
    expect(first).toHaveLength(12);
    expect(first.map((o) => o.id)).toEqual(second.map((o) => o.id));
    expect(first.map((o) => o.initialState?.positionEciMeters.x)).toEqual(second.map((o) => o.initialState?.positionEciMeters.x));
    for (const object of first) {
      expect(object.origin).toBe("hypothetical");
      expect(object.realRecord).toBeNull();
      expect(object.hypotheticalProvenance?.label).toBe("SIMULATED");
      expect(object.hypotheticalProvenance?.seed).toBe(object.objectCategory === "hypothetical-fragment" ? 42 : null);
      expect(["hypothetical-satellite", "hypothetical-fragment"]).toContain(object.objectCategory);
    }
    const limited = buildHypotheticalPopulation(EPOCH, { seed: 42, count: 12 });
    expect(limited.map((o) => o.id)).toEqual(first.map((o) => o.id));
  });
});

describe("Phase 13 orbital environment and density calculations", () => {
  it("computes density from actual selected objects with documented shells and missing-data handling", () => {
    const leoA = hypothetical("leo-a", 500, 51.6);
    const leoB = hypothetical("leo-b", 520, 98);
    const meo = hypothetical("meo-a", 20_200, 55);
    const missing = { ...hypothetical("missing", 600, 0), derived: null, initialState: null };
    const objects = [leoA, leoB, meo, missing];
    const density = computeOrbitalDensity(objects);
    expect(density.label).toBe("CALCULATED");
    expect(density.definitionNote).toMatch(/Objects per million/i);
    expect(density.totalObjects).toBe(4);
    expect(density.objectsWithOrbitalData).toBe(3);
    expect(density.objectsWithoutOrbitalData).toBe(1);

    const shell500 = ALTITUDE_SHELLS.findIndex((shell) => shell.minAltitudeKm === 500);
    expect(shell500).toBeGreaterThanOrEqual(0);
    const shell = ALTITUDE_SHELLS[shell500]!;
    const expectedShell = density.altitudeShells.find((entry) => entry.label === shell.label)!;
    expect(expectedShell.count).toBe(2);
    expect(expectedShell.objectIds.sort()).toEqual(["leo-a", "leo-b"]);
    const expectedDensity = 2 / (shellVolumeKm3(shell.minAltitudeKm, shell.maxAltitudeKm) / 1_000_000);
    expect(expectedShell.objectsPerMillionKm3).toBeCloseTo(expectedDensity, 12);
    expect(expectedDensity).toBeCloseTo(objectsPerMillionKm3(2, shell.minAltitudeKm, shell.maxAltitudeKm), 12);
    const cellTotal = density.cells.reduce((sum, entry) => sum + entry.count, 0);
    expect(cellTotal).toBe(3);
    const shellCountTotal = density.altitudeShells.reduce((sum, entry) => sum + entry.count, 0);
    expect(shellCountTotal).toBe(3);
    const inclinationTotal = density.inclinationBands.reduce((sum, entry) => sum + entry.count, 0);
    expect(inclinationTotal).toBe(3);
    expect(density.densityByRegion.find((entry) => entry.regionId === "leo")?.count).toBe(2);
    expect(density.densityByRegion.find((entry) => entry.regionId === "meo")?.count).toBe(1);

    const empty = computeOrbitalDensity([]);
    expect(empty.totalObjects).toBe(0);
    expect(empty.altitudeShells.every((entry) => entry.count === 0 && entry.objectsPerMillionKm3 === 0)).toBe(true);
  });

  it("summarizes environment and builds baseline counts from selected objects only", () => {
    const leo = hypothetical("leo", 500, 51);
    const leoFragment = hypothetical("frag", 700, 98);
    leoFragment.objectCategory = "hypothetical-fragment";
    const geo = hypothetical("geo", 35_786, 0.1);
    const missing = { ...hypothetical("missing", 600, 0), derived: null, initialState: null };
    const environment = summarizeOrbitalEnvironment([leo, leoFragment, geo, missing]);
    expect(environment.label).toBe("CALCULATED");
    expect(environment.totalObjects).toBe(4);
    expect(environment.realCatalogObjects).toBe(0);
    expect(environment.hypotheticalObjects).toBe(4);
    expect(environment.unclassifiedObjects).toBe(1);
    expect(environment.regionCounts.find((entry) => entry.regionId === "leo")?.count).toBe(2);
    expect(environment.regionCounts.find((entry) => entry.regionId === "geo")?.count).toBe(1);
    expect(environment.categoryCounts.find((entry) => entry.category === "hypothetical-fragment")?.count).toBe(1);
    expect(environment.freshnessCounts.unavailable).toBe(4);

    const baseline = buildPopulationCountsFromObjects([leo, leoFragment, geo, missing]);
    expect(baseline.includedObjectCount).toBe(3);
    expect(baseline.excludedObjectIds).toEqual(["missing"]);
    expect(baseline.counts.leo.activeSatellites).toBe(1);
    expect(baseline.counts.leo.debris).toBe(1);
    expect(baseline.counts.geo.activeSatellites).toBe(1);
    expect(baseline.counts.meo.activeSatellites).toBe(0);
    expect(totalObjectsInCounts(baseline.counts)).toBe(3);
    expect(baseline.regionByObjectId.missing).toBe("unclassified");
  });
});
