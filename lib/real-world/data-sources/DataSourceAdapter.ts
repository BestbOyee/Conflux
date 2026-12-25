/**
 * Data-source adapter contract. Source-specific URLs, authentication and
 * response decoding stay inside adapters; the ingestion service only receives
 * parsed, provenance-stamped raw records.
 */

import type { ParseResultRecord } from "@/types/internal/realWorld/ParseResult";
import type {
  CatalogDataMode,
  CatalogGroupId,
  CatalogSourceInfo,
  RealWorldDataSourceId,
  SourceStamp,
} from "@/types/realWorld";

export type RealWorldFetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface DataSourceFetchOptions {
  fetchImpl?: RealWorldFetch;
  asOfUnixSeconds?: number;
  timeoutMs?: number;
  /** Optional curated catalog ids (tests or future expansion). */
  noradIds?: readonly number[];
  /** Optional named CelesTrak group query (debris, rocket bodies, active). */
  group?: CatalogGroupId;
  /** Server-side only Space-Track credentials. Never log or serialize these. */
  spaceTrackCredentials?: {
    username: string;
    password: string;
  };
}

export interface RawSourceRecord extends ParseResultRecord {
  raw: unknown;
}

export interface RawCatalogFetchResult {
  source: CatalogSourceInfo;
  dataMode: CatalogDataMode;
  retrievedAtUnixSeconds: number;
  records: RawSourceRecord[];
  rejected: Array<{ raw: unknown; source: SourceStamp; reason: string; retrievedAtIso?: string }>;
  errors: string[];
  warnings: string[];
  transformations: string[];
}

export interface DataSourceAdapter {
  id: RealWorldDataSourceId;
  /** Static source metadata for display and documentation. */
  sourceInfo: CatalogSourceInfo;
  fetchRecords(options: DataSourceFetchOptions): Promise<RawCatalogFetchResult>;
}

export class DataSourceError extends Error {
  readonly sourceId: RealWorldDataSourceId;
  readonly details: string[];

  constructor(sourceId: RealWorldDataSourceId, message: string, details: string[] = []) {
    super(message);
    this.name = "DataSourceError";
    this.sourceId = sourceId;
    this.details = details;
  }
}

export async function fetchWithTimeout(
  fetchImpl: RealWorldFetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
