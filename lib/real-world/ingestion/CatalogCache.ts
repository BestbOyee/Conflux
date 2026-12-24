/**
 * Catalog cache adapter. The same envelope shape is used for browser
 * localStorage caching and server-side memory caching.
 */

import type { StorageAdapter } from "@/lib/storage/storageAdapter";
import type { CachedCatalogEnvelope, SatelliteCatalog } from "@/types/realWorld";

export const REAL_WORLD_CATALOG_STORAGE_KEY = "conflux.real-world.catalog.v1";

export interface CatalogCache {
  read(): CachedCatalogEnvelope | null;
  write(catalog: SatelliteCatalog, savedAtUnixSeconds: number): void;
  clear(): void;
}

function isCatalogLike(value: unknown): value is SatelliteCatalog {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<SatelliteCatalog>;
  return (
    candidate.schemaVersion === 1 &&
    typeof candidate.catalogId === "string" &&
    Array.isArray(candidate.records) &&
    typeof candidate.retrievedAtUnixSeconds === "number" &&
    typeof candidate.source === "object" &&
    candidate.source !== null
  );
}

export function parseCacheEnvelopeJson(text: string | null): CachedCatalogEnvelope | null {
  if (text === null) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return null;
    const candidate = parsed as Partial<CachedCatalogEnvelope>;
    if (candidate.schemaVersion !== 1) return null;
    if (typeof candidate.savedAtUnixSeconds !== "number" || !Number.isFinite(candidate.savedAtUnixSeconds)) {
      return null;
    }
    if (!isCatalogLike(candidate.catalog)) return null;
    return candidate as CachedCatalogEnvelope;
  } catch {
    return null;
  }
}

export class StorageCatalogCache implements CatalogCache {
  constructor(
    private readonly storage: StorageAdapter,
    private readonly key = REAL_WORLD_CATALOG_STORAGE_KEY,
  ) {}

  read(): CachedCatalogEnvelope | null {
    return parseCacheEnvelopeJson(this.storage.getItem(this.key));
  }

  write(catalog: SatelliteCatalog, savedAtUnixSeconds: number): void {
    const envelope: CachedCatalogEnvelope = {
      schemaVersion: 1,
      savedAtIso: new Date(savedAtUnixSeconds * 1_000).toISOString(),
      savedAtUnixSeconds,
      catalog,
    };
    this.storage.setItem(this.key, JSON.stringify(envelope));
  }

  clear(): void {
    this.storage.removeItem(this.key);
  }
}

export class MemoryCatalogCache implements CatalogCache {
  private envelope: CachedCatalogEnvelope | null = null;

  read(): CachedCatalogEnvelope | null {
    return this.envelope;
  }

  write(catalog: SatelliteCatalog, savedAtUnixSeconds: number): void {
    this.envelope = {
      schemaVersion: 1,
      savedAtIso: new Date(savedAtUnixSeconds * 1_000).toISOString(),
      savedAtUnixSeconds,
      catalog,
    };
  }

  clear(): void {
    this.envelope = null;
  }
}
