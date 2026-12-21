/**
 * Before-and-after disruption metric comparison (Phase 4).
 *
 * Pure calculations from a captured baseline snapshot and the current metrics.
 * Percentage change is `null` when the baseline value is zero, because it is
 * undefined rather than zero or infinite.
 */

import type { SimulationMetrics } from "@/types/simulation";

export type ComparisonMetricKey =
  | "operationalSatellites"
  | "operationalGroundStations"
  | "activeLinks"
  | "connectedComponents"
  | "isolatedNodes"
  | "groundReachableSatellites"
  | "availableLinkCapacityMbps"
  | "unservedDemandMbps"
  | "overloadedLinkCount"
  | "overloadedNodeCount";

export interface DisruptionComparisonRow {
  key: ComparisonMetricKey;
  label: string;
  unit: "count" | "Mbps";
  /** Higher values are better for some metrics and worse for others. */
  direction: "higher-better" | "higher-worse" | "neutral";
  baseline: number;
  current: number;
  /** current - baseline. */
  absoluteChange: number;
  /** (current - baseline) / baseline, or null when baseline is 0. */
  percentChange: number | null;
}

interface ComparisonDefinition {
  key: ComparisonMetricKey;
  label: string;
  unit: "count" | "Mbps";
  direction: "higher-better" | "higher-worse" | "neutral";
}

const COMPARISON_DEFINITIONS: readonly ComparisonDefinition[] = [
  { key: "operationalSatellites", label: "Operational satellites", unit: "count", direction: "higher-better" },
  { key: "operationalGroundStations", label: "Operational ground stations", unit: "count", direction: "higher-better" },
  { key: "activeLinks", label: "Active links", unit: "count", direction: "higher-better" },
  { key: "connectedComponents", label: "Connected components", unit: "count", direction: "higher-worse" },
  { key: "isolatedNodes", label: "Isolated nodes", unit: "count", direction: "higher-worse" },
  { key: "groundReachableSatellites", label: "Ground-reachable satellites", unit: "count", direction: "higher-better" },
  { key: "availableLinkCapacityMbps", label: "Available link capacity", unit: "Mbps", direction: "higher-better" },
  { key: "unservedDemandMbps", label: "Unserved demand", unit: "Mbps", direction: "higher-worse" },
  { key: "overloadedLinkCount", label: "Overloaded links", unit: "count", direction: "higher-worse" },
  { key: "overloadedNodeCount", label: "Overloaded nodes", unit: "count", direction: "higher-worse" },
];

/** Compare current metrics with a baseline snapshot. */
export function buildDisruptionComparison(
  baseline: SimulationMetrics,
  current: SimulationMetrics,
): DisruptionComparisonRow[] {
  return COMPARISON_DEFINITIONS.map((definition) => {
    const baselineValue = baseline[definition.key];
    const currentValue = current[definition.key];
    const absoluteChange = currentValue - baselineValue;
    const percentChange = baselineValue === 0 ? null : absoluteChange / baselineValue;
    return {
      ...definition,
      baseline: baselineValue,
      current: currentValue,
      absoluteChange,
      percentChange,
    };
  });
}

/** Format a signed absolute change for compact display, with zero as "0". */
export function formatSignedNumber(value: number, digits = 0): string {
  if (value === 0) {
    return "0";
  }
  const rounded = digits === 0 ? Math.round(value) : Number(value.toFixed(digits));
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}
