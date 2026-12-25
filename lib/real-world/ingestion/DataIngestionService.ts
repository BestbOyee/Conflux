/**
 * Catalog ingestion orchestration.
 *
 * - Adapters retrieve and parse source-specific records.
 * - This service validates categories/orbits, deduplicates, preserves
 *   provenance and builds a fresh catalog.
 * - A cache is reused for one CelesTrak update window (2 hours) and as an
 *   offline fallback when refresh fails.
 * - If no cache exists, a clearly labeled bundled snapshot is returned with
 *   `delivery: "bundled-fallback"` and `degraded: true`.
 */

import type {
  CatalogDataMode,
  CatalogGroupId,
  CatalogLoadResult,
  CatalogSourceInfo,
  OperationalStatus,
  OrbitalObjectCategory,
  RealSatelliteCategory,
  RealSatelliteRecord,
  RealWorldDataSourceId,
  SatelliteCatalog,
} from "@/types/realWorld";
import { buildValidatedCatalog } from "./DataValidator";
import { CATEGORY_BY_NORAD } from "../data-sources/bundledSnapshot";
import { createDataSourceAdapter, isNetworkDataSource } from "../data-sources/DataSourceRegistry";
import type { RawCatalogFetchResult, RealWorldFetch } from "../data-sources/DataSourceAdapter";
import { DataSourceError } from "../data-sources/DataSourceAdapter";
import type { CatalogCache } from "./CatalogCache";
import { evaluateDataFreshness } from "../provenance/DataFreshness";
import { parseTleText } from "./TLEParser";

export const CATALOG_CACHE_TTL_SECONDS = 2 * 3_600;

export interface GroupClassificationOverride {
  category: RealSatelliteCategory;
  objectCategory: OrbitalObjectCategory;
  operationalStatus: OperationalStatus;
  categorySource: RealSatelliteRecord["categorySource"];
  classificationSource: string;
}

export const CELESTRAK_GROUP_CLASSIFICATIONS: Record<CatalogGroupId, GroupClassificationOverride> = {
  active: {
    category: "other-object",
    objectCategory: "active-satellite",
    operationalStatus: "active",
    categorySource: "source-group-classification",
    classificationSource: "CelesTrak GP group 'active' (source classification, not independently verified)",
  },
  debris: {
    category: "cataloged-debris",
    objectCategory: "cataloged-debris",
    operationalStatus: "not-applicable",
    categorySource: "source-group-classification",
    classificationSource: "CelesTrak GP group 'debris'",
  },
  "rocket-bodies": {
    category: "rocket-body",
    objectCategory: "rocket-body",
    operationalStatus: "not-applicable",
    categorySource: "source-group-classification",
    classificationSource: "CelesTrak GP group 'rocket-bodies'",
  },
  "cosmos-2251-debris": {
    category: "cataloged-debris",
    objectCategory: "cataloged-debris",
    operationalStatus: "not-applicable",
    categorySource: "source-group-classification",
    classificationSource: "CelesTrak GP group 'cosmos-2251-debris'",
  },
  "iridium-33-debris": {
    category: "cataloged-debris",
    objectCategory: "cataloged-debris",
    operationalStatus: "not-applicable",
    categorySource: "source-group-classification",
    classificationSource: "CelesTrak GP group 'iridium-33-debris'",
  },
  "fengyun-1c-debris": {
    category: "cataloged-debris",
    objectCategory: "cataloged-debris",
    operationalStatus: "not-applicable",
    categorySource: "source-group-classification",
    classificationSource: "CelesTrak GP group 'fengyun-1c-debris'",
  },
};

export interface LoadCatalogOptions {
  sourceId?: Extract<RealWorldDataSourceId, "celestrak" | "spacetrack" | "bundled-snapshot">;
  fetchImpl?: RealWorldFetch;
  cache?: CatalogCache;
  forceRefresh?: boolean;
  nowUnixSeconds?: number;
  timeoutMs?: number;
  noradIds?: readonly number[];
  /** Optional CelesTrak group query. Requires sourceId celestrak. */
  group?: CatalogGroupId;
  /** Classification applied to every record returned by a group query. */
  groupClassification?: GroupClassificationOverride;
  /** Optional deterministic cap on records kept from a large response. */
  maxRecords?: number;
  spaceTrackCredentials?: { username: string; password: string };
  /** Test-only category map override. Defaults to the curated catalog map. */
  categoryByNorad?: ReadonlyMap<number, RealSatelliteCategory>;
}

function buildCatalogFromRaw(
  result: RawCatalogFetchResult,
  options: {
    nowUnixSeconds: number;
    categoryByNorad: ReadonlyMap<number, RealSatelliteCategory>;
    dataMode: CatalogDataMode;
    catalogId: string;
    groupClassification?: GroupClassificationOverride;
    maxRecords?: number;
  },
): SatelliteCatalog {
  return buildValidatedCatalog({
    catalogId: options.catalogId,
    source: result.source,
    dataMode: options.dataMode,
    retrievedAtUnixSeconds: result.retrievedAtUnixSeconds,
    builtAtUnixSeconds: options.nowUnixSeconds,
    categoryByNorad: options.categoryByNorad,
    defaultCategory: options.groupClassification?.category,
    categorySource: options.groupClassification?.categorySource,
    classificationSource: options.groupClassification?.classificationSource,
    objectCategory: options.groupClassification?.objectCategory,
    operationalStatus: options.groupClassification?.operationalStatus,
    operationalStatusSource: options.groupClassification?.classificationSource ?? null,
    maxRecords: options.maxRecords,
    parsedRecords: result.records.map((record) => ({
      elements: record.elements,
      raw: record.raw,
      warnings: record.warnings,
    })),
    rejected: result.rejected,
    extraWarnings: [...result.errors, ...result.warnings],
    transformations: result.transformations,
  });
}

function withDeliveryMode(
  catalog: SatelliteCatalog,
  dataMode: CatalogDataMode,
  nowUnixSeconds: number,
): SatelliteCatalog {
  const records = catalog.records.map((record) => ({
    ...record,
    source: { ...record.source, dataMode },
    freshness: evaluateDataFreshness({
      sourceEpochUnixSeconds: record.source.sourceEpochUnixSeconds,
      retrievedAtUnixSeconds: record.source.retrievedAtUnixSeconds,
      atUnixSeconds: nowUnixSeconds,
      dataMode,
    }),
  }));
  // Dataset freshness is conservative: it reflects the oldest element epoch in
  // the loaded catalog, so one fresh record cannot hide stale records.
  const oldestEpoch =
    records.length > 0 ? Math.min(...records.map((record) => record.elements.epochUnixSeconds)) : null;
  const freshness = evaluateDataFreshness({
    sourceEpochUnixSeconds: oldestEpoch,
    retrievedAtUnixSeconds: catalog.retrievedAtUnixSeconds,
    atUnixSeconds: nowUnixSeconds,
    dataMode,
  });
  return { ...catalog, dataMode, records, freshness };
}

function errorLines(error: unknown): string[] {
  if (error instanceof DataSourceError) return [error.message, ...error.details];
  if (error instanceof Error) return [error.message];
  return ["Unknown data source error."];
}

/**
 * Load the catalog using the cache/network/bundled fallback chain. This
 * function never throws for ordinary network or source failures; it returns a
 * usable bundled fallback with explicit degraded status instead.
 */
export async function loadRealWorldCatalog(options: LoadCatalogOptions = {}): Promise<CatalogLoadResult> {
  const nowUnixSeconds = options.nowUnixSeconds ?? Math.floor(Date.now() / 1_000);
  const sourceId = options.sourceId ?? "celestrak";
  const categoryByNorad = options.categoryByNorad ?? CATEGORY_BY_NORAD;
  const cache = options.cache;
  const errors: string[] = [];
  const groupClassification =
    options.groupClassification ?? (options.group ? CELESTRAK_GROUP_CLASSIFICATIONS[options.group] : undefined);
  const catalogIdFor = (): string =>
    sourceId === "spacetrack"
      ? "spacetrack-gp-catalog"
      : options.group
        ? `celestrak-group-${options.group}`
        : "celestrak-gp-catalog";

  if (sourceId === "bundled-snapshot") {
    const adapter = createDataSourceAdapter("bundled-snapshot");
    if (adapter === null) throw new Error("Bundled snapshot adapter is unavailable.");
    const raw = await adapter.fetchRecords({ asOfUnixSeconds: nowUnixSeconds });
    const catalog = buildCatalogFromRaw(raw, {
      nowUnixSeconds,
      categoryByNorad,
      dataMode: "bundled-fallback",
      catalogId: "celestrak-offline-snapshot",
    });
    return {
      catalog,
      delivery: "bundled-fallback",
      degraded: false,
      message: "Loaded the bundled offline CelesTrak snapshot. This is fixed sample data, not a live request.",
      errors: [],
    };
  }

  const cachedEnvelope = cache?.read() ?? null;
  const cachedCatalog =
    cachedEnvelope !== null &&
    cachedEnvelope.catalog.source.id === sourceId &&
    cachedEnvelope.catalog.catalogId === catalogIdFor()
      ? cachedEnvelope.catalog
      : null;
  const cacheAgeSeconds =
    cachedEnvelope === null || cachedCatalog === null
      ? null
      : Math.max(0, nowUnixSeconds - cachedEnvelope.savedAtUnixSeconds);
  const cacheIsFresh = cacheAgeSeconds !== null && cacheAgeSeconds <= CATALOG_CACHE_TTL_SECONDS;

  if (!options.forceRefresh && cachedCatalog !== null && cacheIsFresh) {
    const catalog = withDeliveryMode(cachedCatalog, "cached", nowUnixSeconds);
    return {
      catalog,
      delivery: "cache",
      degraded: false,
      message: `Using cached ${catalog.source.name} data retrieved at ${catalog.retrievalTimestampIso}. Not freshly retrieved.`,
      errors: [],
    };
  }

  const adapter = createDataSourceAdapter(sourceId, {
    noradIds: options.noradIds,
    group: options.group,
    spaceTrackCredentials: options.spaceTrackCredentials,
  });
  if (adapter === null || !isNetworkDataSource(sourceId)) {
    throw new Error(`No network adapter is available for source "${sourceId}".`);
  }

  try {
    const raw = await adapter.fetchRecords({
      fetchImpl: options.fetchImpl,
      asOfUnixSeconds: nowUnixSeconds,
      timeoutMs: options.timeoutMs,
      noradIds: options.noradIds,
      spaceTrackCredentials: options.spaceTrackCredentials,
    });
    const catalog = buildCatalogFromRaw(raw, {
      nowUnixSeconds,
      categoryByNorad,
      dataMode: "fresh",
      catalogId: catalogIdFor(),
      groupClassification,
      maxRecords: options.maxRecords,
    });
    if (catalog.records.length > 0) cache?.write(catalog, nowUnixSeconds);
    return {
      catalog,
      delivery: "network",
      degraded: raw.errors.length > 0,
      message:
        raw.errors.length > 0
          ? `Fresh ${catalog.source.name} data loaded with ${raw.errors.length} partial request error(s).`
          : `Fresh ${catalog.source.name} data retrieved for ${catalog.records.length} objects.`,
      errors: [...raw.errors, ...raw.rejected.map((entry) => entry.reason)],
    };
  } catch (error) {
    errors.push(...errorLines(error));
  }

  if (cachedCatalog !== null) {
    const catalog = withDeliveryMode(cachedCatalog, "cached", nowUnixSeconds);
    return {
      catalog,
      delivery: "cache",
      degraded: true,
      message: `Live refresh failed. Showing cached data retrieved at ${cachedCatalog.retrievalTimestampIso}. This is not a fresh update.`,
      errors,
    };
  }

  const bundledAdapter = createDataSourceAdapter("bundled-snapshot");
  if (bundledAdapter === null) throw new Error("Bundled snapshot adapter is unavailable.");
  const raw = await bundledAdapter.fetchRecords({ asOfUnixSeconds: nowUnixSeconds });
  const catalog = buildCatalogFromRaw(raw, {
    nowUnixSeconds,
    categoryByNorad,
    dataMode: "bundled-fallback",
    catalogId: "celestrak-offline-snapshot",
  });
  return {
    catalog,
    delivery: "bundled-fallback",
    degraded: true,
    message:
      sourceId === "spacetrack"
        ? "Live Space-Track data is unavailable (credentials may be missing or unauthorized, or the network failed). Showing the bundled offline CelesTrak snapshot retrieved 2026-12-24. This is not live data."
        : options.group
          ? `Live CelesTrak group "${options.group}" is unavailable from this environment. Showing the bundled offline CelesTrak satellite snapshot retrieved 2026-12-24 instead; it does not contain the requested group. This is not live data.`
          : "Live CelesTrak data is unavailable from this environment. Showing the bundled offline CelesTrak snapshot retrieved 2026-12-24. This is not live data.",
    errors,
  };
}

export const TLE_IMPORT_SOURCE_INFO: CatalogSourceInfo = {
  id: "tle-import",
  name: "User-imported TLE",
  url: "local://tle-import",
  usageNote: "TLE text imported locally by the user; no external request was made.",
  provides:
    "Two-line element sets provided by the user (2LE or 3LE text with optional name lines). The user-supplied category is an assumption, not sourced metadata.",
  limitations: [
    "TLE supports only 5-digit numeric NORAD catalog numbers; GP objects above 99999 require OMM JSON.",
    "The user is responsible for the accuracy and provenance of imported elements.",
    "Operational status, capacity, power and failures are not available from TLE data.",
  ],
  retrievalMethod: "Local fixed-column parse with checksum validation.",
};

/** Load catalog data from a local TLE text import (no network). */
export function loadCatalogFromTleImport(input: {
  text: string;
  categoryByNorad?: ReadonlyMap<number, RealSatelliteCategory>;
  defaultCategory?: RealSatelliteCategory;
  nowUnixSeconds?: number;
  retrievedAtUnixSeconds?: number;
}): CatalogLoadResult {
  const nowUnixSeconds = input.nowUnixSeconds ?? Math.floor(Date.now() / 1_000);
  const retrievedAtUnixSeconds = input.retrievedAtUnixSeconds ?? nowUnixSeconds;
  const parsed = parseTleText(input.text);
  const categoryByNorad = new Map<number, RealSatelliteCategory>(input.categoryByNorad ?? []);
  for (const record of parsed.records) {
    if (!categoryByNorad.has(record.elements.noradCatalogId)) {
      categoryByNorad.set(record.elements.noradCatalogId, input.defaultCategory ?? "communication");
    }
  }
  const retrievedAtIso = new Date(retrievedAtUnixSeconds * 1_000).toISOString();
  const catalog = buildValidatedCatalog({
    catalogId: "tle-import-catalog",
    source: TLE_IMPORT_SOURCE_INFO,
    dataMode: "imported",
    retrievedAtUnixSeconds,
    builtAtUnixSeconds: nowUnixSeconds,
    categoryByNorad,
    categorySource: "user-import-assumption",
    parsedRecords: parsed.records.map((record) => ({
      elements: record.elements,
      raw: record.raw,
      warnings: record.warnings,
    })),
    rejected: parsed.rejected.map((entry) => ({
      raw: entry.raw,
      source: { ...TLE_IMPORT_SOURCE_INFO },
      reason: entry.reason,
      retrievedAtIso,
    })),
    extraWarnings: parsed.warnings,
    transformations: [
      "Parsed fixed-column TLE text.",
      "Category assigned by the importer selection (an assumption, not sourced data).",
    ],
  });
  const imported = withDeliveryMode(catalog, "imported", nowUnixSeconds);
  return {
    catalog: imported,
    delivery: "import",
    degraded: false,
    message: `Imported ${imported.records.length} TLE record(s) from local text${imported.rejected.length > 0 ? `; ${imported.rejected.length} line(s) rejected` : ""}.`,
    errors: imported.rejected.map((entry) => entry.reason),
  };
}
