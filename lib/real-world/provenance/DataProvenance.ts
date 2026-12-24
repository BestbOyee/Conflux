/**
 * Provenance helpers. External records keep their source metadata, retrieval
 * timestamp, epoch, original record, validation status and transformations.
 */

import type {
  CatalogDataMode,
  DataFreshnessInfo,
  RealSatelliteRecord,
  RealWorldDataSourceId,
  SourceProvenance,
  SourceStamp,
} from "@/types/realWorld";
import { evaluateDataFreshness, FRESHNESS_THRESHOLDS } from "./DataFreshness";

export { FRESHNESS_THRESHOLDS };

export const CELESTRAK_SOURCE: SourceStamp = {
  id: "celestrak",
  name: "CelesTrak GP Data",
  url: "https://celestrak.org/NORAD/elements/",
  usageNote:
    "Public no-authentication GP data. CelesTrak asks users to retrieve only what they need once per update (roughly every 2 hours) and not to redistribute bulk data as their own.",
};

export const BUNDLED_SNAPSHOT_SOURCE: SourceStamp = {
  id: "bundled-snapshot",
  name: "Bundled CelesTrak snapshot (offline fallback)",
  url: "https://celestrak.org/NORAD/elements/gp.php",
  usageNote:
    "A small fixed snapshot of per-object CelesTrak GP JSON responses bundled for offline use and tests. It is not live data and is labeled bundled-fallback.",
};

export const SPACETRACK_SOURCE: SourceStamp = {
  id: "spacetrack",
  name: "Space-Track GP Data",
  url: "https://www.space-track.org/",
  usageNote:
    "Optional authenticated source. Credentials must be provided server-side only (SPACETRACK_USERNAME and SPACETRACK_PASSWORD) and the user must have an authorized Space-Track account. Space-Track usage rules apply.",
};

export const TLE_IMPORT_SOURCE: SourceStamp = {
  id: "tle-import",
  name: "User-imported TLE",
  url: "local://tle-import",
  usageNote:
    "TLE text imported by the user. No network request is made; validity is checked by the local TLE parser. TLE supports only 5-digit numeric NORAD catalog numbers.",
};

export const DATA_SOURCE_STAMPS: Record<RealWorldDataSourceId, SourceStamp> = {
  celestrak: CELESTRAK_SOURCE,
  spacetrack: SPACETRACK_SOURCE,
  "bundled-snapshot": BUNDLED_SNAPSHOT_SOURCE,
  "tle-import": TLE_IMPORT_SOURCE,
};

export function sourceStampFor(id: RealWorldDataSourceId): SourceStamp {
  return { ...DATA_SOURCE_STAMPS[id] };
}

export function createSourceProvenance(input: {
  source: SourceStamp;
  retrievedAtUnixSeconds: number;
  sourceEpochUnixSeconds: number;
  sourceEpochIso: string;
  originalRecord: SourceProvenance["originalRecord"];
  transformations?: string[];
  validationMessages?: string[];
  dataMode: CatalogDataMode;
}): SourceProvenance {
  const retrievedAtIso = new Date(input.retrievedAtUnixSeconds * 1_000).toISOString();
  return {
    source: { ...input.source },
    retrievedAtIso,
    retrievedAtUnixSeconds: input.retrievedAtUnixSeconds,
    sourceEpochIso: input.sourceEpochIso,
    sourceEpochUnixSeconds: input.sourceEpochUnixSeconds,
    originalRecord: input.originalRecord,
    parsingStatus: "valid",
    validationStatus: (input.validationMessages?.length ?? 0) > 0 ? "warning" : "valid",
    validationMessages: [...(input.validationMessages ?? [])],
    transformations: [...(input.transformations ?? [])],
    dataMode: input.dataMode,
  };
}

export function freshnessForRecord(record: RealSatelliteRecord, atUnixSeconds: number): DataFreshnessInfo {
  return evaluateDataFreshness({
    sourceEpochUnixSeconds: record.source.sourceEpochUnixSeconds,
    retrievedAtUnixSeconds: record.source.retrievedAtUnixSeconds,
    atUnixSeconds,
    dataMode: record.source.dataMode,
  });
}

export function freshnessForProvenance(provenance: SourceProvenance, atUnixSeconds: number): DataFreshnessInfo {
  return evaluateDataFreshness({
    sourceEpochUnixSeconds: provenance.sourceEpochUnixSeconds,
    retrievedAtUnixSeconds: provenance.retrievedAtUnixSeconds,
    atUnixSeconds,
    dataMode: provenance.dataMode,
  });
}
