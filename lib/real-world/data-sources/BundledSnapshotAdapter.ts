/**
 * Bundled offline snapshot adapter. Always labels its data as
 * `bundled-fallback` and uses the snapshot's fixed retrieval timestamp.
 */

import { parseOmmJsonRecord } from "../ingestion/GPParser";
import {
  BUNDLED_GP_SNAPSHOT_ENTRIES,
  BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX,
} from "./bundledSnapshot";
import type {
  DataSourceAdapter,
  DataSourceFetchOptions,
  RawCatalogFetchResult,
} from "./DataSourceAdapter";
import { DataSourceError } from "./DataSourceAdapter";

export const BUNDLED_SNAPSHOT_SOURCE_INFO = {
  id: "bundled-snapshot" as const,
  name: "Bundled CelesTrak snapshot (offline fallback)",
  url: "https://celestrak.org/NORAD/elements/gp.php",
  usageNote:
    "Fixed offline snapshot of public CelesTrak GP JSON records retrieved 2026-12-24. Not live data. Shown only when a live request and cache are unavailable, or explicitly selected.",
  provides:
    "A small representative set of 20 real cataloged objects across space stations, navigation, weather, Earth observation, scientific research and communication categories, each with its original OMM fields.",
  limitations: [
    "It is a fixed snapshot, not a live feed. Freshness is computed from the fixed retrieval and source epochs.",
    "It covers only 20 curated objects and is not a complete satellite catalog.",
    "Like all public GP data, it does not reveal operational status, capacity, power or failures.",
  ],
  retrievalMethod:
    "Bundled in the application from per-object CelesTrak GP JSON responses (gp.php?CATNR=<id>&FORMAT=json), retrieved 2026-12-24.",
} as const;

export class BundledSnapshotAdapter implements DataSourceAdapter {
  readonly id = "bundled-snapshot" as const;
  readonly sourceInfo = BUNDLED_SNAPSHOT_SOURCE_INFO;

  async fetchRecords(options: DataSourceFetchOptions = {}): Promise<RawCatalogFetchResult> {
    void options;
    const records: RawCatalogFetchResult["records"] = [];
    const rejected: RawCatalogFetchResult["rejected"] = [];
    const warnings: string[] = [];
    for (const entry of BUNDLED_GP_SNAPSHOT_ENTRIES) {
      const parsed = parseOmmJsonRecord(entry.raw);
      if (!parsed.ok) {
        rejected.push({
          raw: entry.raw,
          source: { ...BUNDLED_SNAPSHOT_SOURCE_INFO },
          reason: parsed.reason,
          retrievedAtIso: new Date(BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX * 1_000).toISOString(),
        });
        continue;
      }
      records.push({
        elements: parsed.record.elements,
        raw: parsed.record.raw,
        warnings: parsed.record.warnings,
      });
      warnings.push(...parsed.record.warnings);
    }
    if (records.length === 0) {
      throw new DataSourceError("bundled-snapshot", "The bundled snapshot contains no valid GP records.");
    }
    return {
      source: { ...BUNDLED_SNAPSHOT_SOURCE_INFO },
      dataMode: "bundled-fallback",
      retrievedAtUnixSeconds: BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX,
      records,
      rejected,
      errors: [],
      warnings,
      transformations: [
        "Loaded from the bundled offline CelesTrak snapshot.",
        "Category assigned from CONFLUX curated catalog grouping.",
      ],
    };
  }
}

export function createBundledSnapshotAdapter(): BundledSnapshotAdapter {
  return new BundledSnapshotAdapter();
}
