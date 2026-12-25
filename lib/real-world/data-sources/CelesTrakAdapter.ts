/**
 * CelesTrak GP adapter.
 *
 * Public, no-authentication endpoint:
 *   https://celestrak.org/NORAD/elements/gp.php?CATNR=<id>&FORMAT=json
 *
 * Only the curated NORAD ids are requested. Responses are OMM-compatible GP
 * JSON records. Requests are made server-side with a timeout and the ingestion
 * service caches results for roughly one CelesTrak update period (2 hours).
 * Source-specific URL building and JSON decoding remain here.
 */

import type { CatalogGroupId, SourceStamp } from "@/types/realWorld";
import { CELESTRAK_SOURCE } from "@/lib/real-world/provenance/DataProvenance";
import { CURATED_NORAD_IDS } from "./bundledSnapshot";
import { parseGpJsonText } from "../ingestion/GPParser";
import type {
  DataSourceAdapter,
  DataSourceFetchOptions,
  RawCatalogFetchResult,
  RawSourceRecord,
} from "./DataSourceAdapter";
import { DataSourceError, fetchWithTimeout, type RealWorldFetch } from "./DataSourceAdapter";

export const CELESTRAK_GP_BASE_URL = "https://celestrak.org/NORAD/elements/gp.php";
export const CELESTRAK_DEFAULT_TIMEOUT_MS = 5_000;

export const CELESTRAK_SOURCE_INFO = {
  ...CELESTRAK_SOURCE,
  provides:
    "Public GP mean orbital elements (OMM JSON fields) for cataloged Earth-orbiting objects, with source epoch, mean motion, eccentricity, inclination, RAAN, argument of perigee, mean anomaly and drag terms.",
  limitations: [
    "Public orbital elements describe orbital motion only. They do not report operational status, communication capacity, power reserves, mission priorities, failures or internal telemetry.",
    "SGP4 accuracy degrades away from the source epoch. Freshness and age warnings are shown in the workspace.",
    "CelesTrak updates GP data roughly every 2 hours and asks clients to download each object/group only when needed. CONFLUX caches results and shows cached or bundled data separately.",
    "TLE format cannot represent catalog numbers above 99999; this adapter requests OMM JSON, which supports modern catalog ids.",
  ],
  retrievalMethod:
    "Server-side HTTPS GET per curated catalog object with FORMAT=JSON; the ingestion service validates records and caches successful results for 2 hours.",
} as const;

export const CELESTRAK_GROUP_METADATA: Record<
  CatalogGroupId,
  { label: string; description: string; classificationNote: string }
> = {
  active: {
    label: "CelesTrak active satellites",
    description: "GP records in CelesTrak's active payload group.",
    classificationNote: "Object type comes from the CelesTrak GP group name; operation status is not independently verified.",
  },
  debris: {
    label: "CelesTrak cataloged debris",
    description: "GP records in CelesTrak's debris group. The full group is large and may be sampled.",
    classificationNote: "Object type comes from the CelesTrak GP debris group name.",
  },
  "rocket-bodies": {
    label: "CelesTrak rocket bodies",
    description: "GP records in CelesTrak's rocket-bodies group.",
    classificationNote: "Object type comes from the CelesTrak GP rocket-bodies group name.",
  },
  "cosmos-2251-debris": {
    label: "Cosmos 2251 debris (cataloged)",
    description: "GP records in CelesTrak's Cosmos 2251 fragmentation-debris group.",
    classificationNote: "Object type comes from the CelesTrak GP group name.",
  },
  "iridium-33-debris": {
    label: "Iridium 33 debris (cataloged)",
    description: "GP records in CelesTrak's Iridium 33 fragmentation-debris group.",
    classificationNote: "Object type comes from the CelesTrak GP group name.",
  },
  "fengyun-1c-debris": {
    label: "Fengyun-1C debris (cataloged)",
    description: "GP records in CelesTrak's Fengyun-1C fragmentation-debris group.",
    classificationNote: "Object type comes from the CelesTrak GP group name.",
  },
};

export function celesTrakObjectUrl(noradId: number): string {
  return `${CELESTRAK_GP_BASE_URL}?CATNR=${noradId}&FORMAT=json`;
}

export function celesTrakGroupUrl(group: CatalogGroupId): string {
  return `${CELESTRAK_GP_BASE_URL}?GROUP=${encodeURIComponent(group)}&FORMAT=json`;
}

const defaultFetch: RealWorldFetch = (input, init) => fetch(input, init);

export class CelesTrakAdapter implements DataSourceAdapter {
  readonly id = "celestrak" as const;
  readonly sourceInfo = CELESTRAK_SOURCE_INFO;

  private readonly explicitIds: readonly number[] | null;
  private readonly batchSize: number;
  private readonly group: CatalogGroupId | null;

  constructor(options: { noradIds?: readonly number[]; batchSize?: number; group?: CatalogGroupId } = {}) {
    this.explicitIds = options.noradIds ?? null;
    this.batchSize = Math.max(1, options.batchSize ?? 10);
    this.group = options.group ?? null;
  }

  async fetchRecords(options: DataSourceFetchOptions = {}): Promise<RawCatalogFetchResult> {
    const fetchImpl = options.fetchImpl ?? defaultFetch;
    const timeoutMs = options.timeoutMs ?? CELESTRAK_DEFAULT_TIMEOUT_MS;
    const retrievedAtUnixSeconds = options.asOfUnixSeconds ?? Math.floor(Date.now() / 1_000);
    const records: RawSourceRecord[] = [];
    const rejected: RawCatalogFetchResult["rejected"] = [];
    const errors: string[] = [];
    const warnings: string[] = [];
    const source: SourceStamp = { ...CELESTRAK_SOURCE };

    if (this.group !== null && (options.noradIds ?? this.explicitIds) === null) {
      const groupUrl = celesTrakGroupUrl(this.group);
      try {
        const response = await fetchWithTimeout(
          fetchImpl,
          groupUrl,
          {
            method: "GET",
            headers: {
              Accept: "application/json",
              "User-Agent": "CONFLUX educational simulation (CelesTrak GP client)",
            },
          },
          Math.max(timeoutMs, 12_000),
        );
        if (!response.ok) {
          throw new DataSourceError("celestrak", `CelesTrak returned HTTP ${response.status} for group ${this.group}.`);
        }
        const text = await response.text();
        const parsed = parseGpJsonText(text, `CelesTrak group ${this.group}`);
        if (!parsed.ok) {
          rejected.push({
            raw: { group: this.group, response: text.slice(0, 500) },
            source,
            reason: parsed.reason,
            retrievedAtIso: new Date(retrievedAtUnixSeconds * 1_000).toISOString(),
          });
        } else {
          for (const parsedRecord of parsed.records) {
            records.push({
              elements: parsedRecord.elements,
              raw: parsedRecord.raw,
              warnings: parsedRecord.warnings,
            });
          }
          warnings.push(...parsed.warnings);
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : `CelesTrak group ${this.group} request failed.`);
      }
      if (records.length === 0) {
        throw new DataSourceError(
          "celestrak",
          `No valid CelesTrak GP records were retrieved for group ${this.group}.`,
          [...errors, ...rejected.map((entry) => entry.reason)],
        );
      }
      return {
        source: { ...CELESTRAK_SOURCE_INFO },
        dataMode: "fresh",
        retrievedAtUnixSeconds,
        records,
        rejected,
        errors,
        warnings,
        transformations: [
          `Retrieved OMM-compatible GP JSON from CelesTrak gp.php GROUP=${this.group}.`,
          `Object classification assigned from the CelesTrak group name (${CELESTRAK_GROUP_METADATA[this.group].label}).`,
        ],
      };
    }

    const ids = [...new Set(options.noradIds ?? this.explicitIds ?? CURATED_NORAD_IDS)];
    if (ids.length === 0) {
      throw new DataSourceError("celestrak", "No NORAD catalog ids were requested from CelesTrak.");
    }
    for (let start = 0; start < ids.length; start += this.batchSize) {
      const batch = ids.slice(start, start + this.batchSize);
      const results = await Promise.all(
        batch.map(async (noradId) => {
          const url = celesTrakObjectUrl(noradId);
          try {
            const response = await fetchWithTimeout(
              fetchImpl,
              url,
              {
                method: "GET",
                headers: {
                  Accept: "application/json",
                  "User-Agent": "CONFLUX educational simulation (CelesTrak GP client)",
                },
              },
              timeoutMs,
            );
            if (!response.ok) {
              return {
                ok: false as const,
                noradId,
                error: `CelesTrak returned HTTP ${response.status} for NORAD ${noradId}.`,
              };
            }
            const text = await response.text();
            if (text.trim().length === 0) {
              return { ok: false as const, noradId, error: `CelesTrak returned an empty response for NORAD ${noradId}.` };
            }
            return { ok: true as const, noradId, text };
          } catch (error) {
            const detail = error instanceof Error ? error.message : "network error";
            return { ok: false as const, noradId, error: `CelesTrak request failed for NORAD ${noradId}: ${detail}` };
          }
        }),
      );
      for (const result of results) {
        if (!result.ok) {
          errors.push(result.error);
          continue;
        }
        const parsed = parseGpJsonText(result.text, `CelesTrak NORAD ${result.noradId}`);
        if (!parsed.ok) {
          rejected.push({
            raw: { noradId: result.noradId, response: result.text.slice(0, 500) },
            source,
            reason: parsed.reason,
            retrievedAtIso: new Date(retrievedAtUnixSeconds * 1_000).toISOString(),
          });
          continue;
        }
        for (const parsedRecord of parsed.records) {
          records.push({
            elements: parsedRecord.elements,
            raw: parsedRecord.raw,
            warnings: parsedRecord.warnings,
          });
        }
        warnings.push(...parsed.warnings);
      }
    }

    if (records.length === 0) {
      throw new DataSourceError(
        "celestrak",
        `No valid CelesTrak GP records were retrieved (${errors.length} request error(s), ${rejected.length} rejected response(s)).`,
        [...errors, ...rejected.map((entry) => entry.reason)],
      );
    }
    return {
      source: { ...CELESTRAK_SOURCE_INFO },
      dataMode: "fresh",
      retrievedAtUnixSeconds,
      records,
      rejected,
      errors,
      warnings,
      transformations: ["Retrieved OMM-compatible GP JSON from CelesTrak gp.php.", "Category assigned from CONFLUX curated catalog grouping."],
    };
  }
}

export function createCelesTrakAdapter(options: { noradIds?: readonly number[]; batchSize?: number; group?: CatalogGroupId } = {}): CelesTrakAdapter {
  return new CelesTrakAdapter(options);
}
