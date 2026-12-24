/**
 * Freshness and propagation-age policy for real-world orbital data.
 *
 * Thresholds are based on CelesTrak's public guidance that GP data updates
 * roughly every two hours and that element accuracy degrades away from epoch:
 *
 * - current: effective age <= 2 hours
 * - aging:   effective age <= 72 hours (3 days)
 * - stale:   effective age > 72 hours
 * - unavailable: no usable record / invalid timestamps
 *
 * SGP4 still runs between 3 and 30 days but returns an accuracy warning. Beyond
 * 30 days the record is treated as expired for propagation.
 */

import type { CatalogDataMode, DataFreshness, DataFreshnessInfo, FreshnessThresholds } from "@/types/realWorld";

export const FRESHNESS_THRESHOLDS: FreshnessThresholds = Object.freeze({
  currentMaxAgeSeconds: 2 * 3_600,
  agingMaxAgeSeconds: 72 * 3_600,
  expandedValiditySeconds: 14 * 86_400,
  maxPropagationAgeSeconds: 30 * 86_400,
  propagationWarningSeconds: 7 * 86_400,
});

export function freshnessStatusForAgeSeconds(ageSeconds: number | null): DataFreshness {
  if (ageSeconds === null || !Number.isFinite(ageSeconds)) return "unavailable";
  if (ageSeconds <= FRESHNESS_THRESHOLDS.currentMaxAgeSeconds) return "current";
  if (ageSeconds <= FRESHNESS_THRESHOLDS.agingMaxAgeSeconds) return "aging";
  return "stale";
}

export function freshnessLabel(status: DataFreshness): string {
  switch (status) {
    case "current":
      return "Current";
    case "aging":
      return "Aging";
    case "stale":
      return "Stale";
    case "unavailable":
    default:
      return "Unavailable";
  }
}

export interface FreshnessInput {
  sourceEpochUnixSeconds: number | null;
  retrievedAtUnixSeconds: number | null;
  atUnixSeconds: number;
  dataMode?: CatalogDataMode;
}

/**
 * Evaluate freshness using the worse of element age and retrieval age.
 * Future epochs are clamped to zero age with no fabricated accuracy claim.
 */
export function evaluateDataFreshness(input: FreshnessInput): DataFreshnessInfo {
  const { sourceEpochUnixSeconds, retrievedAtUnixSeconds, atUnixSeconds } = input;
  if (
    sourceEpochUnixSeconds === null ||
    retrievedAtUnixSeconds === null ||
    !Number.isFinite(sourceEpochUnixSeconds) ||
    !Number.isFinite(retrievedAtUnixSeconds) ||
    !Number.isFinite(atUnixSeconds)
  ) {
    return {
      status: "unavailable",
      elementAgeSeconds: Number.POSITIVE_INFINITY,
      retrievalAgeSeconds: Number.POSITIVE_INFINITY,
      hasExpandedAccuracyWarning: true,
      isExpired: true,
      note: "Freshness is unavailable because the record timestamps are missing or invalid.",
    };
  }
  const elementAgeSeconds = Math.max(0, atUnixSeconds - sourceEpochUnixSeconds);
  const retrievalAgeSeconds = Math.max(0, atUnixSeconds - retrievedAtUnixSeconds);
  const effectiveAgeSeconds = Math.max(elementAgeSeconds, retrievalAgeSeconds);
  const status = freshnessStatusForAgeSeconds(effectiveAgeSeconds);
  const hasExpandedAccuracyWarning = elementAgeSeconds > FRESHNESS_THRESHOLDS.propagationWarningSeconds;
  const isExpired = elementAgeSeconds > FRESHNESS_THRESHOLDS.maxPropagationAgeSeconds;
  const hours = (effectiveAgeSeconds / 3_600).toFixed(1);
  let note: string;
  if (status === "current") {
    note = `Element set and retrieval are ${hours} h old (current threshold ${FRESHNESS_THRESHOLDS.currentMaxAgeSeconds / 3_600} h).`;
  } else if (status === "aging") {
    note = `Element set or retrieval is ${hours} h old. Accuracy degrades away from the source epoch.`;
  } else {
    note = `Element set or retrieval is ${hours} h old (stale: older than ${FRESHNESS_THRESHOLDS.agingMaxAgeSeconds / 3_600} h).`;
  }
  if (input.dataMode === "bundled-fallback") {
    note += " This catalog is a bundled offline snapshot, not a live request.";
  } else if (input.dataMode === "cached") {
    note += " This catalog was served from cache.";
  } else if (input.dataMode === "imported") {
    note += " This record came from a local TLE import.";
  }
  if (hasExpandedAccuracyWarning && !isExpired) {
    note += " SGP4 warning: more than 7 days from epoch; position error is likely larger than normal.";
  }
  if (isExpired) {
    note += ` Expired for propagation: more than ${FRESHNESS_THRESHOLDS.maxPropagationAgeSeconds / 86_400} days from epoch.`;
  }
  return {
    status,
    elementAgeSeconds,
    retrievalAgeSeconds,
    hasExpandedAccuracyWarning,
    isExpired,
    note,
  };
}
