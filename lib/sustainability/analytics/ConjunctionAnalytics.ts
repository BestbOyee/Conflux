/**
 * Conjunction analytics and report builders. Pure functions used by the
 * sustainability workspace and the shared analytics architecture.
 */

import type {
  ConjunctionRecord,
  ConjunctionScreeningResult,
} from "@/types/sustainability";
import {
  buildScreeningReport,
  type ScreeningReport,
} from "@/lib/sustainability/conjunction/ConjunctionRecord";

export interface ConjunctionScreeningSummary {
  conjunctionCount: number;
  selectedObjectCount: number;
  candidatePairCount: number;
  filteredPairCount: number;
  screenedPairCount: number;
  truncated: boolean;
  cancelled: boolean;
  closestSeparationMeters: number | null;
  fastestRelativeVelocityMps: number | null;
  earliestClosestApproachUnixSeconds: number | null;
  repeatedPairs: Array<{
    pairKey: string;
    firstObjectId: string;
    secondObjectId: string;
    count: number;
  }>;
  objectsInvolved: string[];
  freshnessWarnings: string[];
}

export function summarizeConjunctionScreening(
  result: ConjunctionScreeningResult,
): ConjunctionScreeningSummary {
  const records = result.conjunctions;
  const closest = records.reduce<ConjunctionRecord | null>(
    (best, record) =>
      best === null || record.minimumSeparationMeters < best.minimumSeparationMeters ? record : best,
    null,
  );
  const fastest = records.reduce<ConjunctionRecord | null>(
    (best, record) =>
      best === null || record.relativeVelocityMetersPerSecond > best.relativeVelocityMetersPerSecond
        ? record
        : best,
    null,
  );
  const earliest = records.reduce<ConjunctionRecord | null>(
    (best, record) =>
      best === null || record.closestApproachUnixSeconds < best.closestApproachUnixSeconds
        ? record
        : best,
    null,
  );
  const pairCounts = new Map<string, { firstObjectId: string; secondObjectId: string; count: number }>();
  for (const record of records) {
    const pairKey = `${record.first.objectId}|${record.second.objectId}`;
    const existing = pairCounts.get(pairKey);
    if (existing === undefined) {
      pairCounts.set(pairKey, {
        firstObjectId: record.first.objectId,
        secondObjectId: record.second.objectId,
        count: 1,
      });
    } else {
      existing.count += 1;
    }
  }
  const involved = new Set<string>();
  for (const record of records) {
    involved.add(record.first.objectId);
    involved.add(record.second.objectId);
  }
  const freshnessWarnings = records
    .filter(
      (record) =>
        record.dataFreshness.first === "stale" ||
        record.dataFreshness.second === "stale" ||
        record.dataFreshness.first === "unavailable" ||
        record.dataFreshness.second === "unavailable",
    )
    .map((record) => record.id);
  return {
    conjunctionCount: records.length,
    selectedObjectCount: result.selectedObjectCount,
    candidatePairCount: result.candidatePairCount,
    filteredPairCount: result.filteredPairCount,
    screenedPairCount: result.screenedPairCount,
    truncated: result.truncated,
    cancelled: result.cancelled,
    closestSeparationMeters: closest?.minimumSeparationMeters ?? null,
    fastestRelativeVelocityMps: fastest?.relativeVelocityMetersPerSecond ?? null,
    earliestClosestApproachUnixSeconds: earliest?.closestApproachUnixSeconds ?? null,
    repeatedPairs: [...pairCounts.entries()]
      .map(([pairKey, entry]) => ({ pairKey, ...entry }))
      .filter((entry) => entry.count > 1)
      .sort((left, right) => right.count - left.count || left.pairKey.localeCompare(right.pairKey)),
    objectsInvolved: [...involved].sort(),
    freshnessWarnings,
  };
}

export function buildScreeningReportFromResult(
  result: ConjunctionScreeningResult,
  generatedAtUnixSeconds: number,
): ScreeningReport {
  return buildScreeningReport({
    conjunctions: result.conjunctions,
    selectedObjects: result.selectedObjects,
    screeningStartUnixSeconds: result.screeningStartUnixSeconds,
    screeningEndUnixSeconds: result.screeningEndUnixSeconds,
    thresholdMeters: result.thresholdMeters,
    sampleStepSeconds: result.sampleStepSeconds,
    candidatePairCount: result.candidatePairCount,
    filteredPairCount: result.filteredPairCount,
    screenedPairCount: result.screenedPairCount,
    warnings: result.warnings,
    method: result.method,
    candidateFiltering: result.candidateFiltering,
    limitations: result.limitations,
    generatedAtUnixSeconds,
  });
}

export function formatSeparationDistance(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return "—";
  if (meters >= 1_000) return `${(meters / 1_000).toFixed(meters >= 10_000 ? 0 : 2)} km`;
  return `${meters.toFixed(meters >= 100 ? 0 : 1)} m`;
}
