/**
 * Phase 15 recent-work persistence.
 *
 * A separate versioned key records the last canonical environment path so the
 * landing screen can offer a resume entry after a reload. It never touches
 * existing saved scenarios, saved designs, layer preferences, or tutorial
 * progress. Invalid or future-version envelopes are ignored with a safe
 * fallback instead of being silently rewritten.
 */

import {
  createDefaultStorageAdapter,
  type StorageAdapter,
} from "@/lib/storage/storageAdapter";
import {
  CANONICAL_ENVIRONMENT_PATHS,
  isEnvironmentId,
  type EnvironmentId,
} from "@/lib/navigation/environments";

export const RECENT_WORK_STORAGE_KEY = "conflux.recent-work.v1";
export const RECENT_WORK_SCHEMA_VERSION = 1;

export interface RecentWork {
  environment: EnvironmentId | null;
  path: string | null;
  visitedAtIso: string | null;
}

export const EMPTY_RECENT_WORK: Readonly<RecentWork> = Object.freeze({
  environment: null,
  path: null,
  visitedAtIso: null,
});

interface RecentWorkEnvelope {
  version: number;
  environment: EnvironmentId;
  path: string;
  visitedAtIso: string;
}

function isCanonicalPath(value: string): boolean {
  return CANONICAL_ENVIRONMENT_PATHS.includes(value as (typeof CANONICAL_ENVIRONMENT_PATHS)[number]);
}

function isRecentWorkEnvelope(value: unknown): value is RecentWorkEnvelope {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.version === RECENT_WORK_SCHEMA_VERSION &&
    isEnvironmentId(candidate.environment) &&
    typeof candidate.path === "string" &&
    isCanonicalPath(candidate.path) &&
    typeof candidate.visitedAtIso === "string" &&
    !Number.isNaN(Date.parse(candidate.visitedAtIso))
  );
}

export function readRecentWork(adapter: StorageAdapter = createDefaultStorageAdapter()): RecentWork {
  const raw = adapter.getItem(RECENT_WORK_STORAGE_KEY);
  if (raw === null) return { ...EMPTY_RECENT_WORK };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecentWorkEnvelope(parsed)) return { ...EMPTY_RECENT_WORK };
    return {
      environment: parsed.environment,
      path: parsed.path,
      visitedAtIso: parsed.visitedAtIso,
    };
  } catch {
    // Corrupt or foreign data is ignored; recent work is optional convenience state.
    return { ...EMPTY_RECENT_WORK };
  }
}

export function recordRecentEnvironment(
  environment: EnvironmentId,
  nowUnixMs: number = Date.now(),
  adapter: StorageAdapter = createDefaultStorageAdapter(),
): boolean {
  if (!isCanonicalEnvironment(environment)) return false;
  const envelope: RecentWorkEnvelope = {
    version: RECENT_WORK_SCHEMA_VERSION,
    environment,
    path: environment === "simulation"
      ? "/simulation"
      : environment === "engineering"
        ? "/engineering"
        : environment === "intelligence"
          ? "/intelligence"
          : "/explore",
    visitedAtIso: new Date(nowUnixMs).toISOString(),
  };
  return adapter.setItem(RECENT_WORK_STORAGE_KEY, JSON.stringify(envelope));
}

function isCanonicalEnvironment(value: EnvironmentId): boolean {
  return isEnvironmentId(value);
}

/** Convert a fully qualified pathname with legacy routes into the environment for recording. */
export function clearRecentWork(adapter: StorageAdapter = createDefaultStorageAdapter()): void {
  adapter.removeItem(RECENT_WORK_STORAGE_KEY);
}
