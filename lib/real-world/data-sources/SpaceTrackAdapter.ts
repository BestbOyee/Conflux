/**
 * Optional Space-Track adapter.
 *
 * Space-Track requires an authorized account. Credentials are provided by the
 * server environment only (`SPACETRACK_USERNAME`, `SPACETRACK_PASSWORD`) and
 * sent in a server-side login POST body; they are never included in URLs that
 * reach the browser, logs or persisted data.
 *
 * Endpoint documentation: https://www.space-track.org/documentation
 */

import type { SourceStamp } from "@/types/realWorld";
import { SPACETRACK_SOURCE } from "@/lib/real-world/provenance/DataProvenance";
import { CURATED_NORAD_IDS } from "./bundledSnapshot";
import { parseGpJsonText } from "../ingestion/GPParser";
import type {
  DataSourceAdapter,
  DataSourceFetchOptions,
  RawCatalogFetchResult,
  RawSourceRecord,
} from "./DataSourceAdapter";
import { DataSourceError, fetchWithTimeout, type RealWorldFetch } from "./DataSourceAdapter";

export const SPACETRACK_LOGIN_URL = "https://www.space-track.org/ajaxauth/login";
export const SPACETRACK_GP_BASE_URL = "https://www.space-track.org/basicspacedata/query/class/gp";
export const SPACETRACK_DEFAULT_TIMEOUT_MS = 15_000;

export const SPACETRACK_SOURCE_INFO = {
  ...SPACETRACK_SOURCE,
  provides:
    "GP mean orbital elements in OMM JSON-like GP format for authorized Space-Track queries. The adapter requests the curated CONFLUX catalog ids.",
  limitations: [
    "Requires a valid Space-Track account and authorized access. Credentials stay server-side.",
    "Public GP records do not contain operational status, capacity, power or health telemetry.",
    "Availability depends on Space-Track's authentication session and rate limits.",
    "No live network verification is performed unless credentials are configured.",
  ],
  retrievalMethod:
    "Server-side login POST (identity/password form body), then authenticated GET requests to /basicspacedata/query/class/gp with curated NORAD ids and format/json.",
} as const;

const defaultFetch: RealWorldFetch = (input, init) => fetch(input, init);

export function spaceTrackGpUrl(noradIds: readonly number[]): string {
  // Space-Track supports comma-separated NORAD_CAT_ID values in a single query.
  const ids = noradIds.join(",");
  return `${SPACETRACK_GP_BASE_URL}/NORAD_CAT_ID/${ids}/format/json`;
}

export class SpaceTrackAdapter implements DataSourceAdapter {
  readonly id = "spacetrack" as const;
  readonly sourceInfo = SPACETRACK_SOURCE_INFO;

  private readonly explicitIds: readonly number[] | null;

  constructor(options: { noradIds?: readonly number[] } = {}) {
    this.explicitIds = options.noradIds ?? null;
  }

  async fetchRecords(options: DataSourceFetchOptions = {}): Promise<RawCatalogFetchResult> {
    const credentials = options.spaceTrackCredentials;
    if (credentials === undefined || credentials.username.trim().length === 0 || credentials.password.length === 0) {
      throw new DataSourceError(
        "spacetrack",
        "Space-Track credentials are not configured. Set SPACETRACK_USERNAME and SPACETRACK_PASSWORD on the server, or use the public CelesTrak source.",
      );
    }
    const fetchImpl = options.fetchImpl ?? defaultFetch;
    const timeoutMs = options.timeoutMs ?? SPACETRACK_DEFAULT_TIMEOUT_MS;
    const retrievedAtUnixSeconds = options.asOfUnixSeconds ?? Math.floor(Date.now() / 1_000);
    const ids = [...new Set(options.noradIds ?? this.explicitIds ?? CURATED_NORAD_IDS)];
    const source: SourceStamp = { ...SPACETRACK_SOURCE };

    const formBody = new URLSearchParams({
      identity: credentials.username,
      password: credentials.password,
    }).toString();
    const login = await fetchWithTimeout(
      fetchImpl,
      SPACETRACK_LOGIN_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "CONFLUX educational simulation (Space-Track client)",
        },
        body: formBody,
      },
      timeoutMs,
    );
    if (!login.ok) {
      throw new DataSourceError("spacetrack", `Space-Track login failed (HTTP ${login.status}). Check the server-side credentials.`);
    }
    const setCookie = login.headers.get("set-cookie");
    const cookie = setCookie
      ?.split(/,(?=[^;,]+=)/)
      .map((part) => part.split(";")[0]?.trim())
      .filter((part): part is string => part !== undefined && part.length > 0)
      .join("; ");
    if (cookie === undefined || cookie.length === 0) {
      throw new DataSourceError("spacetrack", "Space-Track login succeeded but no session cookie was returned.");
    }

    const records: RawSourceRecord[] = [];
    const rejected: RawCatalogFetchResult["rejected"] = [];
    const errors: string[] = [];
    const warnings: string[] = [];
    // Keep URL length reasonable; 20 curated ids fit in one request.
    const batches: number[][] = [];
    for (let index = 0; index < ids.length; index += 10) batches.push(ids.slice(index, index + 10));
    for (const batch of batches) {
      const url = spaceTrackGpUrl(batch);
      try {
        const response = await fetchWithTimeout(
          fetchImpl,
          url,
          {
            method: "GET",
            headers: { Accept: "application/json", Cookie: cookie },
          },
          timeoutMs,
        );
        if (!response.ok) {
          errors.push(`Space-Track returned HTTP ${response.status} for ${batch.length} catalog id(s).`);
          continue;
        }
        const text = await response.text();
        const parsed = parseGpJsonText(text, "Space-Track GP response");
        if (!parsed.ok) {
          rejected.push({ raw: text.slice(0, 500), source, reason: parsed.reason });
          continue;
        }
        for (const record of parsed.records) {
          records.push({ elements: record.elements, raw: record.raw, warnings: record.warnings });
        }
        warnings.push(...parsed.warnings);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "Space-Track network error.");
      }
    }
    if (records.length === 0) {
      throw new DataSourceError(
        "spacetrack",
        `No valid Space-Track GP records were retrieved (${errors.length} request error(s), ${rejected.length} rejected response(s)).`,
        [...errors, ...rejected.map((entry) => entry.reason)],
      );
    }
    return {
      source: { ...SPACETRACK_SOURCE_INFO },
      dataMode: "fresh",
      retrievedAtUnixSeconds,
      records,
      rejected,
      errors,
      warnings,
      transformations: ["Authenticated Space-Track GP query returned OMM-style records.", "Category assigned from CONFLUX curated catalog grouping."],
    };
  }
}

export function createSpaceTrackAdapter(options: { noradIds?: readonly number[] } = {}): SpaceTrackAdapter {
  return new SpaceTrackAdapter(options);
}
