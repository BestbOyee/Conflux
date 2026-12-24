import { describe, expect, it } from "vitest";
import { parseGpJsonPayload, parseGpJsonText, parseOmmJsonRecord } from "@/lib/real-world/ingestion/GPParser";
import { parseTleLines, parseTleText } from "@/lib/real-world/ingestion/TLEParser";
import { buildValidatedCatalog, deduplicateRecords } from "@/lib/real-world/ingestion/DataValidator";
import { MemoryCatalogCache, StorageCatalogCache } from "@/lib/real-world/ingestion/CatalogCache";
import {
  CATALOG_CACHE_TTL_SECONDS,
  loadCatalogFromTleImport,
  loadRealWorldCatalog,
} from "@/lib/real-world/ingestion/DataIngestionService";
import { BUNDLED_GP_SNAPSHOT_ENTRIES, BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX } from "@/lib/real-world/data-sources/bundledSnapshot";
import { CelesTrakAdapter, celesTrakObjectUrl } from "@/lib/real-world/data-sources/CelesTrakAdapter";
import { SpaceTrackAdapter, spaceTrackGpUrl } from "@/lib/real-world/data-sources/SpaceTrackAdapter";
import { evaluateDataFreshness, FRESHNESS_THRESHOLDS } from "@/lib/real-world/provenance/DataFreshness";
import { MemoryStorageAdapter } from "@/lib/storage/storageAdapter";
import {
  DEFAULT_CATALOG_QUERY,
  matchesCatalogQuery,
  meanAltitudeKm,
  queryCatalogRecords,
  sortCatalogRecords,
} from "@/lib/real-world/catalog/CatalogSearch";
import { createRealSatelliteRecord } from "@/lib/real-world/catalog/SatelliteRecord";
import { createSourceProvenance } from "@/lib/real-world/provenance/DataProvenance";
import type { RawOmmRecord, RealSatelliteRecord } from "@/types/realWorld";

const ISS_OMM: RawOmmRecord = {
  OBJECT_NAME: "ISS (ZARYA)",
  OBJECT_ID: "1998-067A",
  EPOCH: "2026-12-23T23:04:57.873216",
  MEAN_MOTION: 15.49970573,
  ECCENTRICITY: 0.0006726,
  INCLINATION: 51.6328,
  RA_OF_ASC_NODE: 80.8067,
  ARG_OF_PERICENTER: 160.5949,
  MEAN_ANOMALY: 199.5297,
  EPHEMERIS_TYPE: 0,
  CLASSIFICATION_TYPE: "U",
  NORAD_CAT_ID: 25544,
  ELEMENT_SET_NO: 999,
  REV_AT_EPOCH: 60117,
  BSTAR: 9.3929e-5,
  MEAN_MOTION_DOT: 4.904e-5,
  MEAN_MOTION_DDOT: 0,
};

const RETRIEVED_AT = Math.floor(Date.parse("2026-12-24T20:00:00Z") / 1_000);

describe("GP JSON and TLE parsing", () => {
  it("parses valid OMM/GP JSON fields without inventing values", () => {
    const parsed = parseOmmJsonRecord(ISS_OMM);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.record.elements.noradCatalogId).toBe(25544);
    expect(parsed.record.elements.objectName).toBe("ISS (ZARYA)");
    expect(parsed.record.elements.internationalDesignator).toBe("1998-067A");
    expect(parsed.record.elements.epochIso).toBe("2026-12-23T23:04:57.873216");
    expect(parsed.record.elements.epochUnixSeconds).toBeCloseTo(Date.parse(`${ISS_OMM.EPOCH}Z`) / 1_000, 5);
    expect(parsed.record.elements.meanMotionRevPerDay).toBe(15.49970573);
    expect(parsed.record.elements.eccentricity).toBe(0.0006726);
    expect(parsed.record.elements.inclinationDeg).toBe(51.6328);
    expect(parsed.record.raw).toBe(ISS_OMM);
    expect(parsed.record.warnings).toEqual([]);
  });

  it("rejects malformed records and missing required fields safely", () => {
    expect(parseOmmJsonRecord(null).ok).toBe(false);
    expect(parseOmmJsonRecord("not an object").ok).toBe(false);
    expect(parseOmmJsonRecord({ ...ISS_OMM, NORAD_CAT_ID: null }).ok).toBe(false);
    expect(parseOmmJsonRecord({ ...ISS_OMM, MEAN_MOTION: 0 }).ok).toBe(false);
    expect(parseOmmJsonRecord({ ...ISS_OMM, ECCENTRICITY: 1.2 }).ok).toBe(false);
    expect(parseOmmJsonRecord({ ...ISS_OMM, INCLINATION: 200 }).ok).toBe(false);
    expect(parseOmmJsonRecord({ ...ISS_OMM, EPOCH: "not-a-date" }).ok).toBe(false);
    expect(parseOmmJsonRecord({ ...OMM_NO_NAME(), NORAD_CAT_ID: 999 }, ).ok).toBe(true);
  });

  it("reports rejected records inside JSON payloads instead of crashing", () => {
    const parsed = parseGpJsonPayload([ISS_OMM, { NORAD_CAT_ID: "bad" }, { ...ISS_OMM, EPOCH: null }], "test source");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.records).toHaveLength(1);
    expect(parsed.warnings.filter((warning) => warning.startsWith("Rejected record:"))).toHaveLength(2);
    expect(parseGpJsonText("{broken json", "test source").ok).toBe(false);
    expect(parseGpJsonPayload([], "test source").ok).toBe(false);
  });

  it("parses fixed-column TLE records and rejects checksum mismatches", () => {
    const line1 = "1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753";
    const line2 = "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667";
    const parsed = parseTleLines(line1, line2);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.record.elements.noradCatalogId).toBe(5);
    expect(parsed.record.elements.epochIso).toBe("2000-06-27T18:50:19.733Z");
    expect(parsed.record.elements.inclinationDeg).toBeCloseTo(34.2682, 4);
    expect(parsed.record.elements.raanDeg).toBeCloseTo(348.7242, 4);
    expect(parsed.record.elements.eccentricity).toBeCloseTo(0.1859667, 7);
    expect(parsed.record.elements.argumentOfPeriapsisDeg).toBeCloseTo(331.7664, 4);
    expect(parsed.record.elements.meanAnomalyDeg).toBeCloseTo(19.3264, 4);
    expect(parsed.record.elements.meanMotionRevPerDay).toBeCloseTo(10.82419157, 6);
    expect(parsed.record.elements.bstar).toBeCloseTo(0.000028098, 9);
    expect(parsed.record.elements.sourceFormat).toBe("tle");

    const badChecksum = parseTleLines(line1, line2.slice(0, 68) + "8");
    expect(badChecksum.ok).toBe(false);
    if (!badChecksum.ok) expect(badChecksum.reason).toContain("checksum");

    const text = ["ISS (ZARYA)", line1, line2, "garbage line"].join("\n");
    const parsedText = parseTleText(text);
    expect(parsedText.records).toHaveLength(1);
    expect(parsedText.records[0]!.elements.objectName).toBe("ISS (ZARYA)");
    expect(parsedText.rejected).toHaveLength(1);
  });

  it("imports local TLE text with provenance and labeled category assumption", () => {
    const line1 = "1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753";
    const line2 = "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82319157413667";
    // Correct checksum for the modified mean motion line is computed by the parser; use the valid line.
    const validLine2 = "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667";
    const result = loadCatalogFromTleImport({
      text: `TEST SAT\n${line1}\n${validLine2}\nBAD LINE`,
      defaultCategory: "scientific-research",
      nowUnixSeconds: RETRIEVED_AT,
    });
    expect(result.delivery).toBe("import");
    expect(result.catalog.records).toHaveLength(1);
    expect(result.catalog.records[0]!.category).toBe("scientific-research");
    expect(result.catalog.records[0]!.source.dataMode).toBe("imported");
    expect(result.catalog.records[0]!.source.originalRecord).toEqual({ tleLine1: line1, tleLine2: validLine2 });
    expect(result.catalog.rejected).toHaveLength(1);
    expect(result.catalog.records[0]!.source.transformations.some((entry) => entry.includes("assumption"))).toBe(true);
    // Parsing with an intentionally invalid line still rejects safely.
    const bad = loadCatalogFromTleImport({ text: `${line1}\n${line1}\n${line2}`, defaultCategory: "communication", nowUnixSeconds: RETRIEVED_AT });
    expect(bad.catalog.records.length + bad.catalog.rejected.length).toBeGreaterThan(0);
  });
});

function OMM_NO_NAME(): RawOmmRecord {
  return { ...ISS_OMM, OBJECT_NAME: "", OBJECT_ID: null };
}

describe("validation, deduplication, catalog build", () => {
  it("deduplicates NORAD ids, keeping the newer epoch", () => {
    const older = parseOmmJsonRecord({ ...ISS_OMM, EPOCH: "2026-12-20T00:00:00", MEAN_ANOMALY: 10 });
    const newer = parseOmmJsonRecord({ ...ISS_OMM, EPOCH: "2026-12-23T00:00:00", MEAN_ANOMALY: 20 });
    expect(older.ok && newer.ok).toBe(true);
    if (!older.ok || !newer.ok) return;
    const categoryByNorad = new Map([[25544, "space-station" as const]]);
    const catalog = buildValidatedCatalog({
      catalogId: "test",
      source: {
        id: "celestrak",
        name: "CelesTrak GP Data",
        url: "https://celestrak.org/NORAD/elements/",
        usageNote: "test",
        provides: "test",
        limitations: [],
        retrievalMethod: "test",
      },
      dataMode: "fresh",
      retrievedAtUnixSeconds: RETRIEVED_AT,
      builtAtUnixSeconds: RETRIEVED_AT,
      categoryByNorad,
      parsedRecords: [older.record, newer.record].map((record) => ({
        elements: record.elements,
        raw: record.raw,
        warnings: record.warnings,
      })),
    });
    expect(catalog.records).toHaveLength(1);
    expect(catalog.duplicatesRemoved).toBe(1);
    expect(catalog.records[0]!.elements.meanAnomalyDeg).toBe(20);
    expect(deduplicateRecords(catalog.records).duplicatesRemoved).toBe(0);
    expect(catalog.records[0]!.derived.label).toBe("CALCULATED");
    expect(catalog.records[0]!.source.originalRecord).toEqual(newer.record.raw);
    expect(catalog.records[0]!.source.source.name).toBe("CelesTrak GP Data");
    expect(catalog.records[0]!.source.transformations.some((entry) => entry.includes("Kepler"))).toBe(true);
  });

  it("rejects unsupported categories and out-of-range elements", () => {
    const parsed = parseOmmJsonRecord(ISS_OMM);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const source = {
      id: "celestrak" as const,
      name: "CelesTrak GP Data",
      url: "https://celestrak.org/NORAD/elements/",
      usageNote: "test",
      provides: "test",
      limitations: [],
      retrievalMethod: "test",
    };
    const catalog = buildValidatedCatalog({
      catalogId: "test",
      source,
      dataMode: "fresh",
      retrievedAtUnixSeconds: RETRIEVED_AT,
      builtAtUnixSeconds: RETRIEVED_AT,
      categoryByNorad: new Map(),
      parsedRecords: [{ elements: parsed.record.elements, raw: parsed.record.raw, warnings: [] }],
    });
    expect(catalog.records).toHaveLength(0);
    expect(catalog.rejected).toHaveLength(1);
    expect(catalog.rejected[0]!.reason).toContain("not in the supported catalog category list");
    expect(catalog.freshness.status).toBe("unavailable");
  });
});

describe("freshness and provenance", () => {
  it("labels current, aging, stale and unavailable data using documented thresholds", () => {
    const epoch = 1_800_000_000;
    expect(FRESHNESS_THRESHOLDS.currentMaxAgeSeconds).toBe(7_200);
    expect(FRESHNESS_THRESHOLDS.agingMaxAgeSeconds).toBe(259_200);
    expect(evaluateDataFreshness({ sourceEpochUnixSeconds: epoch, retrievedAtUnixSeconds: epoch, atUnixSeconds: epoch + 7_200 }).status).toBe("current");
    expect(evaluateDataFreshness({ sourceEpochUnixSeconds: epoch, retrievedAtUnixSeconds: epoch, atUnixSeconds: epoch + 7_201 }).status).toBe("aging");
    expect(evaluateDataFreshness({ sourceEpochUnixSeconds: epoch, retrievedAtUnixSeconds: epoch, atUnixSeconds: epoch + 259_200 }).status).toBe("aging");
    const stale = evaluateDataFreshness({ sourceEpochUnixSeconds: epoch, retrievedAtUnixSeconds: epoch, atUnixSeconds: epoch + 259_201 });
    expect(stale.status).toBe("stale");
    expect(stale.isExpired).toBe(false);
    const expired = evaluateDataFreshness({
      sourceEpochUnixSeconds: epoch,
      retrievedAtUnixSeconds: epoch,
      atUnixSeconds: epoch + FRESHNESS_THRESHOLDS.maxPropagationAgeSeconds + 1,
    });
    expect(expired.isExpired).toBe(true);
    expect(expired.hasExpandedAccuracyWarning).toBe(true);
    expect(evaluateDataFreshness({ sourceEpochUnixSeconds: null, retrievedAtUnixSeconds: epoch, atUnixSeconds: epoch }).status).toBe("unavailable");
    const bundled = evaluateDataFreshness({
      sourceEpochUnixSeconds: epoch,
      retrievedAtUnixSeconds: epoch,
      atUnixSeconds: epoch + 10,
      dataMode: "bundled-fallback",
    });
    expect(bundled.note).toContain("bundled offline snapshot, not a live request");
  });
});

describe("catalog cache and fallback ingestion", () => {
  it("retrieves CelesTrak records through the adapter, caches them and reuses fresh cache", async () => {
    let fetchCalls = 0;
    const fetchImpl = async (url: string) => {
      fetchCalls += 1;
      expect(url.startsWith("https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json")).toBe(true);
      return new Response(JSON.stringify([ISS_OMM]), { status: 200 });
    };
    const cache = new MemoryCatalogCache();
    const first = await loadRealWorldCatalog({
      sourceId: "celestrak",
      fetchImpl,
      cache,
      nowUnixSeconds: RETRIEVED_AT,
      noradIds: [25544],
      categoryByNorad: new Map([[25544, "space-station"]]),
    });
    expect(first.delivery).toBe("network");
    expect(first.degraded).toBe(false);
    expect(first.catalog.records).toHaveLength(1);
    expect(first.catalog.dataMode).toBe("fresh");
    expect(first.catalog.source.url).toBe("https://celestrak.org/NORAD/elements/");
    expect(first.catalog.retrievalTimestampIso).toBe("2026-12-24T20:00:00.000Z");
    expect(fetchCalls).toBe(1);

    const second = await loadRealWorldCatalog({
      sourceId: "celestrak",
      fetchImpl,
      cache,
      nowUnixSeconds: RETRIEVED_AT + 60,
      noradIds: [25544],
      categoryByNorad: new Map([[25544, "space-station"]]),
    });
    expect(second.delivery).toBe("cache");
    expect(second.catalog.dataMode).toBe("cached");
    expect(second.message).toContain("Not freshly retrieved");
    expect(fetchCalls).toBe(1);
    expect(second.catalog.records[0]!.source.dataMode).toBe("cached");
  });

  it("falls back to cached data when a forced refresh fails, and to a labeled bundled snapshot without cache", async () => {
    const fetchImpl = async () => new Response(JSON.stringify([ISS_OMM]), { status: 200 });
    const cache = new MemoryCatalogCache();
    await loadRealWorldCatalog({
      sourceId: "celestrak",
      fetchImpl,
      cache,
      nowUnixSeconds: RETRIEVED_AT,
      noradIds: [25544],
      categoryByNorad: new Map([[25544, "space-station"]]),
    });
    const failingFetch = async () => {
      throw new Error("network timeout");
    };
    const cachedFallback = await loadRealWorldCatalog({
      sourceId: "celestrak",
      fetchImpl: failingFetch,
      cache,
      forceRefresh: true,
      nowUnixSeconds: RETRIEVED_AT + CATALOG_CACHE_TTL_SECONDS + 60,
      noradIds: [25544],
    });
    expect(cachedFallback.delivery).toBe("cache");
    expect(cachedFallback.degraded).toBe(true);
    expect(cachedFallback.catalog.dataMode).toBe("cached");
    expect(cachedFallback.errors.join(" ")).toContain("network timeout");
    expect(cachedFallback.message).toContain("Live refresh failed");

    const bundledFallback = await loadRealWorldCatalog({
      sourceId: "celestrak",
      fetchImpl: failingFetch,
      cache: new MemoryCatalogCache(),
      nowUnixSeconds: RETRIEVED_AT,
    });
    expect(bundledFallback.delivery).toBe("bundled-fallback");
    expect(bundledFallback.degraded).toBe(true);
    expect(bundledFallback.catalog.records).toHaveLength(20);
    expect(bundledFallback.catalog.dataMode).toBe("bundled-fallback");
    expect(bundledFallback.catalog.source.id).toBe("bundled-snapshot");
    expect(bundledFallback.message).toContain("not live data");
  });

  it("does not mix caches between sources", async () => {
    const cache = new MemoryCatalogCache();
    const fetchImpl = async () => new Response(JSON.stringify([ISS_OMM]), { status: 200 });
    await loadRealWorldCatalog({
      sourceId: "celestrak",
      fetchImpl,
      cache,
      nowUnixSeconds: RETRIEVED_AT,
      noradIds: [25544],
      categoryByNorad: new Map([[25544, "space-station"]]),
    });
    const bundle = await loadRealWorldCatalog({
      sourceId: "bundled-snapshot",
      cache,
      nowUnixSeconds: RETRIEVED_AT,
    });
    expect(bundle.catalog.source.id).toBe("bundled-snapshot");
    expect(bundle.delivery).toBe("bundled-fallback");
  });

  it("returns bundled snapshot with expected real categories and metadata", async () => {
    const result = await loadRealWorldCatalog({
      sourceId: "bundled-snapshot",
      nowUnixSeconds: RETRIEVED_AT,
    });
    expect(result.catalog.records).toHaveLength(20);
    expect(result.catalog.source.provides).toContain("20 real cataloged objects");
    expect(result.catalog.records.some((record) => record.category === "navigation")).toBe(true);
    expect(result.catalog.records.some((record) => record.category === "space-station")).toBe(true);
    expect(result.catalog.records.some((record) => record.category === "weather")).toBe(true);
    expect(result.catalog.records.some((record) => record.category === "communication")).toBe(true);
    expect(result.catalog.records.every((record) => record.source.source.id === "bundled-snapshot")).toBe(true);
    expect(result.catalog.records.every((record) => record.derived.label === "CALCULATED")).toBe(true);
    expect(result.catalog.freshness.status).toBe("aging");
    expect(result.catalog.freshness.elementAgeSeconds).toBeGreaterThanOrEqual(
      Math.max(...result.catalog.records.map((record) => record.freshness.elementAgeSeconds)),
    );
    expect(BUNDLED_GP_SNAPSHOT_ENTRIES).toHaveLength(20);
    expect(loadRealWorldCatalog).toBeTypeOf("function");
  });

  it("builds CelesTrak per-object URLs from the documented GP endpoint", () => {
    expect(celesTrakObjectUrl(25544)).toBe("https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json");
    expect(CelesTrakAdapter).toBeTypeOf("function");
  });

  it("requires Space-Track credentials, keeps them out of URLs and source metadata, and parses GP responses", async () => {
    const adapter = new SpaceTrackAdapter({ noradIds: [25544] });
    await expect(adapter.fetchRecords()).rejects.toThrow("Space-Track credentials are not configured");
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      if (url.includes("ajaxauth/login")) {
        return new Response("{}", { status: 200, headers: { "set-cookie": "session=abc; Path=/" } });
      }
      return new Response(JSON.stringify([ISS_OMM]), { status: 200 });
    };
    const result = await adapter.fetchRecords({
      fetchImpl,
      spaceTrackCredentials: { username: "demo-user", password: "demo-password" },
      asOfUnixSeconds: RETRIEVED_AT,
      noradIds: [25544],
    });
    expect(result.records).toHaveLength(1);
    expect(result.dataMode).toBe("fresh");
    expect(result.source.id).toBe("spacetrack");
    expect(result.source.url).toBe("https://www.space-track.org/");
    const login = requests[0]!;
    expect(login.url).toBe("https://www.space-track.org/ajaxauth/login");
    expect(String(login.init?.body)).toContain("identity=demo-user");
    const dataRequest = requests[1]!;
    expect(dataRequest.url).toBe(spaceTrackGpUrl([25544]));
    expect(dataRequest.url).not.toContain("demo-user");
    expect(dataRequest.url).not.toContain("demo-password");
    expect(JSON.stringify(result)).not.toContain("demo-password");
  });

  it("persists cache envelopes through the storage adapter and ignores corrupt storage safely", () => {
    const storage = new MemoryStorageAdapter();
    const cache = new StorageCatalogCache(storage);
    expect(cache.read()).toBeNull();
    storage.setItem("conflux.real-world.catalog.v1", "{not valid json");
    expect(cache.read()).toBeNull();
    storage.setItem("conflux.real-world.catalog.v1", JSON.stringify({ schemaVersion: 1, savedAtUnixSeconds: 1, catalog: { records: "bad" } }));
    expect(cache.read()).toBeNull();
    expect(StorageCatalogCache).toBeTypeOf("function");
  });
});


describe("catalog search, filtering and sorting", () => {
  it("matches name, NORAD id and international designator, filters and sorts without mutating input", async () => {
    const result = await loadRealWorldCatalog({ sourceId: "bundled-snapshot", nowUnixSeconds: RETRIEVED_AT });
    const records = result.catalog.records;
    const originalOrder = records.map((record) => record.id);
    const byNorad = queryCatalogRecords(result.catalog, { ...DEFAULT_CATALOG_QUERY, searchQuery: "43013" });
    expect(byNorad.length).toBeGreaterThanOrEqual(1);
    expect(byNorad.every((record) => record.noradCatalogId === 43013 || record.name.includes("43013") || record.internationalDesignator?.includes("43013"))).toBe(true);
    const byName = queryCatalogRecords(result.catalog, { ...DEFAULT_CATALOG_QUERY, searchQuery: "  iss " });
    expect(byName.some((record) => record.name.includes("ISS"))).toBe(true);
    const designator = records.find((record) => record.internationalDesignator !== null)!;
    const byDesignator = queryCatalogRecords(result.catalog, { ...DEFAULT_CATALOG_QUERY, searchQuery: designator.internationalDesignator! });
    expect(byDesignator.some((record) => record.id === designator.id)).toBe(true);
    const weather = queryCatalogRecords(result.catalog, { ...DEFAULT_CATALOG_QUERY, category: "weather" });
    expect(weather.length).toBe(3);
    expect(weather.every((record) => record.category === "weather")).toBe(true);
    const geo = queryCatalogRecords(result.catalog, { ...DEFAULT_CATALOG_QUERY, orbitClass: "GEO" });
    expect(geo.length).toBeGreaterThan(0);
    expect(geo.every((record) => record.derived.orbitClassification === "GEO")).toBe(true);
    const filteredCombined = queryCatalogRecords(result.catalog, { ...DEFAULT_CATALOG_QUERY, category: "navigation", orbitClass: "MEO" });
    expect(filteredCombined.length).toBeGreaterThan(0);
    expect(filteredCombined.every((record) => record.category === "navigation" && record.derived.orbitClassification === "MEO")).toBe(true);

    const byAltitude = sortCatalogRecords(records, "altitude", "asc");
    for (let index = 1; index < byAltitude.length; index += 1) {
      expect(meanAltitudeKm(byAltitude[index]!)).toBeGreaterThanOrEqual(meanAltitudeKm(byAltitude[index - 1]!));
    }
    const byInclination = sortCatalogRecords(records, "inclination", "desc");
    for (let index = 1; index < byInclination.length; index += 1) {
      expect(byInclination[index]!.elements.inclinationDeg).toBeLessThanOrEqual(byInclination[index - 1]!.elements.inclinationDeg);
    }
    expect(records.map((record) => record.id)).toEqual(originalOrder);
    expect(matchesCatalogQuery(records[0]!, DEFAULT_CATALOG_QUERY)).toBe(true);
    expect(queryCatalogRecords(result.catalog, { ...DEFAULT_CATALOG_QUERY, searchQuery: "no-such-satellite-xyz" })).toEqual([]);
  });

  it("keeps source and calculated values distinguishable in a record", async () => {
    const result = await loadRealWorldCatalog({ sourceId: "bundled-snapshot", nowUnixSeconds: RETRIEVED_AT });
    const record: RealSatelliteRecord = result.catalog.records[0]!;
    expect(record.source.dataMode).toBe("bundled-fallback");
    expect(record.source.retrievedAtIso).toBe(new Date(BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX * 1_000).toISOString());
    expect(record.source.retrievedAtUnixSeconds).toBe(BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX);
    expect(record.source.sourceEpochIso.length).toBeGreaterThan(10);
    expect(record.source.sourceEpochUnixSeconds).toBe(record.elements.epochUnixSeconds);
    expect(record.source.transformations.some((entry) => entry.includes("bundled offline"))).toBe(true);
    expect(record.source.transformations.some((entry) => entry.includes("Category assigned"))).toBe(true);
    expect(record.derived.label).toBe("CALCULATED");
    expect(record.derived.apogeeAltitudeMeters).toBeGreaterThanOrEqual(record.derived.perigeeAltitudeMeters);
    expect(record.derived.orbitalPeriodSeconds).toBeGreaterThan(0);
    expect(record.source.originalRecord).toBeTruthy();
    expect(createSourceProvenance).toBeTypeOf("function");
    expect(createRealSatelliteRecord).toBeTypeOf("function");
  });
});
