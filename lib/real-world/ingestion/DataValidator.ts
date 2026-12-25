/**
 * Catalog validation rules: orbital bounds, freshness, duplicates and safe
 * record construction. Invalid records are rejected with explicit reasons.
 */

import type {
  CatalogDataMode,
  CatalogSourceInfo,
  DataFreshnessInfo,
  GpElements,
  OperationalStatus,
  OrbitClassification,
  OrbitalObjectCategory,
  RealSatelliteCategory,
  RealSatelliteRecord,
  RejectedCatalogRecord,
  SatelliteCatalog,
  SourceStamp,
} from "@/types/realWorld";
import { createRealSatelliteRecord, realSatelliteIdForNorad } from "@/lib/real-world/catalog/SatelliteRecord";
import { createSourceProvenance } from "@/lib/real-world/provenance/DataProvenance";
import { evaluateDataFreshness } from "@/lib/real-world/provenance/DataFreshness";

export const VALID_CATEGORIES: readonly RealSatelliteCategory[] = [
  "communication",
  "navigation",
  "earth-observation",
  "weather",
  "scientific-research",
  "space-station",
];

export function validateGpElements(elements: GpElements): string[] {
  const issues: string[] = [];
  if (!Number.isInteger(elements.noradCatalogId) || elements.noradCatalogId <= 0) {
    issues.push("NORAD catalog id must be a positive integer.");
  }
  if (elements.objectName.trim().length === 0) issues.push("Object name is empty.");
  if (!Number.isFinite(elements.epochUnixSeconds)) issues.push("Epoch time is invalid.");
  if (!Number.isFinite(elements.meanMotionRevPerDay) || elements.meanMotionRevPerDay <= 0) {
    issues.push("Mean motion must be positive.");
  }
  if (!Number.isFinite(elements.eccentricity) || elements.eccentricity < 0 || elements.eccentricity >= 1) {
    issues.push("Eccentricity must be in [0, 1).");
  }
  if (!Number.isFinite(elements.inclinationDeg) || elements.inclinationDeg < 0 || elements.inclinationDeg > 180) {
    issues.push("Inclination must be in [0, 180] degrees.");
  }
  for (const [label, value] of [
    ["RAAN", elements.raanDeg],
    ["Argument of periapsis", elements.argumentOfPeriapsisDeg],
    ["Mean anomaly", elements.meanAnomalyDeg],
  ] as const) {
    if (!Number.isFinite(value)) issues.push(`${label} must be finite.`);
  }
  return issues;
}

export function isValidCategory(value: unknown): value is RealSatelliteCategory {
  return typeof value === "string" && (VALID_CATEGORIES as readonly string[]).includes(value);
}

export interface CatalogSourceInfoInput {
  sourceInfo: CatalogSourceInfo;
  categoryByNorad: ReadonlyMap<number, RealSatelliteCategory>;
  dataMode: CatalogDataMode;
  retrievedAtUnixSeconds: number;
  builtAtUnixSeconds: number;
  transformations?: string[];
}

/** Deduplicate records by NORAD id, keeping the record with the newer epoch. */
export function deduplicateRecords(records: readonly RealSatelliteRecord[]): {
  records: RealSatelliteRecord[];
  duplicatesRemoved: number;
  warnings: string[];
} {
  const byNorad = new Map<number, RealSatelliteRecord>();
  const warnings: string[] = [];
  let duplicatesRemoved = 0;
  for (const record of records) {
    const existing = byNorad.get(record.noradCatalogId);
    if (existing === undefined) {
      byNorad.set(record.noradCatalogId, record);
      continue;
    }
    duplicatesRemoved += 1;
    if (record.elements.epochUnixSeconds > existing.elements.epochUnixSeconds) {
      byNorad.set(record.noradCatalogId, record);
      warnings.push(`Duplicate NORAD ${record.noradCatalogId}: kept newer epoch record.`);
    } else {
      warnings.push(`Duplicate NORAD ${record.noradCatalogId}: kept existing epoch record.`);
    }
  }
  return {
    records: [...byNorad.values()].sort((left, right) => left.noradCatalogId - right.noradCatalogId),
    duplicatesRemoved,
    warnings,
  };
}

export function buildValidatedCatalog(input: {
  catalogId: string;
  source: CatalogSourceInfo;
  dataMode: CatalogDataMode;
  retrievedAtUnixSeconds: number;
  builtAtUnixSeconds: number;
  categoryByNorad: ReadonlyMap<number, RealSatelliteCategory>;
  parsedRecords: Array<{
    elements: GpElements;
    raw: unknown;
    warnings: string[];
  }>;
  rejected?: Array<{ raw: unknown; source: SourceStamp; reason: string; retrievedAtIso?: string }>;
  extraWarnings?: string[];
  transformations?: string[];
  /** Used for source-group queries where every record shares one classification. */
  defaultCategory?: RealSatelliteCategory;
  categorySource?: RealSatelliteRecord["categorySource"];
  classificationSource?: string;
  objectCategory?: OrbitalObjectCategory;
  operationalStatus?: OperationalStatus;
  operationalStatusSource?: string | null;
  /** Optional deterministic cap for large group responses; a warning is recorded. */
  maxRecords?: number;
}): SatelliteCatalog {
  const builtIso = new Date(input.builtAtUnixSeconds * 1_000).toISOString();
  const rejected: RejectedCatalogRecord[] = (input.rejected ?? []).map((entry) => ({
    raw: entry.raw,
    source: entry.source,
    reason: entry.reason,
    retrievedAtIso: entry.retrievedAtIso ?? builtIso,
  }));
  const warnings: string[] = [...(input.extraWarnings ?? [])];
  const records: RealSatelliteRecord[] = [];

  for (const parsed of input.parsedRecords) {
    const validationIssues = validateGpElements(parsed.elements);
    if (validationIssues.length > 0) {
      rejected.push({
        raw: parsed.raw,
        source: input.source,
        reason: validationIssues.join(" "),
        retrievedAtIso: builtIso,
      });
      continue;
    }
    const norad = parsed.elements.noradCatalogId;
    const category = input.categoryByNorad.get(norad) ?? input.defaultCategory;
    if (category === undefined) {
      rejected.push({
        raw: parsed.raw,
        source: input.source,
        reason: `NORAD ${norad} is not in the supported catalog category list.`,
        retrievedAtIso: builtIso,
      });
      continue;
    }
    const provenance = createSourceProvenance({
      source: input.source,
      retrievedAtUnixSeconds: input.retrievedAtUnixSeconds,
      sourceEpochUnixSeconds: parsed.elements.epochUnixSeconds,
      sourceEpochIso: parsed.elements.epochIso,
      originalRecord: parsed.raw as never,
      validationMessages: parsed.warnings,
      transformations: [
        "Parsed external GP record into typed orbital elements.",
        ...(input.transformations ?? []),
      ],
      dataMode: input.dataMode,
    });
    const record = createRealSatelliteRecord({
      elements: parsed.elements,
      category,
      provenance,
      builtAtUnixSeconds: input.builtAtUnixSeconds,
      categorySource: input.categorySource ?? "curated-catalog-grouping",
      classificationSource: input.classificationSource,
      objectCategory: input.objectCategory,
      operationalStatus: input.operationalStatus,
      operationalStatusSource: input.operationalStatusSource,
    });
    records.push(record);
    warnings.push(...parsed.warnings.map((warning) => `${record.name}: ${warning}`));
  }

  const deduplicated = deduplicateRecords(records);
  warnings.push(...deduplicated.warnings);
  let finalRecords = deduplicated.records;
  let sampledFromCount: number | null = null;
  if (input.maxRecords !== undefined && finalRecords.length > input.maxRecords) {
    sampledFromCount = finalRecords.length;
    finalRecords = finalRecords.slice(0, input.maxRecords);
    warnings.push(
      `Source returned ${sampledFromCount} valid records; CONFLUX kept the first ${input.maxRecords} for this workspace. This is a sampled dataset, not the complete catalog.`,
    );
  }

  const freshness: DataFreshnessInfo =
    finalRecords.length === 0
      ? {
          status: "unavailable",
          elementAgeSeconds: Number.POSITIVE_INFINITY,
          retrievalAgeSeconds: Number.POSITIVE_INFINITY,
          hasExpandedAccuracyWarning: true,
          isExpired: true,
          note: "No valid catalog records are available.",
        }
      : evaluateDataFreshness({
          // Conservative dataset freshness: the oldest element epoch governs so
          // newer records cannot make stale records look current.
          sourceEpochUnixSeconds: Math.min(...finalRecords.map((record) => record.elements.epochUnixSeconds)),
          retrievedAtUnixSeconds: input.retrievedAtUnixSeconds,
          atUnixSeconds: input.builtAtUnixSeconds,
          dataMode: input.dataMode,
        });

  return {
    schemaVersion: 1,
    catalogId: input.catalogId,
    loadedAtIso: builtIso,
    loadedAtUnixSeconds: input.builtAtUnixSeconds,
    retrievalTimestampIso: new Date(input.retrievedAtUnixSeconds * 1_000).toISOString(),
    retrievedAtUnixSeconds: input.retrievedAtUnixSeconds,
    dataMode: input.dataMode,
    source: input.source,
    freshness,
    records: finalRecords,
    rejected,
    warnings: [...new Set(warnings)],
    duplicatesRemoved: deduplicated.duplicatesRemoved,
  };
}

export function findRecordById(catalog: SatelliteCatalog | null, id: string | null): RealSatelliteRecord | null {
  if (catalog === null || id === null) return null;
  return catalog.records.find((record) => record.id === id) ?? null;
}

export function findRecordByNorad(catalog: SatelliteCatalog | null, norad: number): RealSatelliteRecord | null {
  if (catalog === null) return null;
  return catalog.records.find((record) => record.noradCatalogId === norad) ?? null;
}

export function orbitClassColor(orbitClass: OrbitClassification): string {
  switch (orbitClass) {
    case "LEO":
      return "#4ade80";
    case "MEO":
      return "#facc15";
    case "GEO":
      return "#f472b6";
    case "HEO":
      return "#c084fc";
    case "UNKNOWN":
    default:
      return "#94a3b8";
  }
}

export function recordId(norad: number): string {
  return realSatelliteIdForNorad(norad);
}
