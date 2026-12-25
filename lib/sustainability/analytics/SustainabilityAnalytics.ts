/**
 * Sustainability analytics helpers: metric lookup, compact summaries and
 * comparison export. Reuses the metric definitions from the population model.
 */

import type {
  SustainabilityComparisonResult,
  SustainabilityMetricValue,
  SustainabilityRunResult,
} from "@/types/sustainability";

export function formatMetricValue(metric: SustainabilityMetricValue): string {
  if (metric.value === null || !Number.isFinite(metric.value)) return "—";
  const value = metric.value;
  if (metric.unit === "%") return `${value.toFixed(1)}%`;
  if (metric.unit === "relative units" || metric.unit === "objects" || metric.unit === "satellites" || metric.unit === "events" || metric.unit === "fragments" || metric.unit === "objects/year" || metric.unit === "fragments/year" || metric.unit === "events/year" || metric.unit === "object pairs") {
    if (Math.abs(value) >= 1_000) return Math.round(value).toLocaleString("en-US");
    if (Number.isInteger(value)) return String(value);
    return value.toFixed(1);
  }
  if (metric.unit === "fraction" || metric.unit === "fraction/year") return value.toFixed(2);
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function metricValueFor(run: SustainabilityRunResult, id: string): SustainabilityMetricValue | null {
  return run.metrics.find((metric) => metric.id === id) ?? null;
}

export function sustainabilityRunSummary(run: SustainabilityRunResult): {
  finalTotalObjects: number;
  finalActiveSatellites: number;
  finalDebris: number;
  totalRemoved: number;
  cumulativeResourceUnits: number;
  debrisChangeFromInitial: number;
} {
  return {
    finalTotalObjects: run.final.totals.totalObjects,
    finalActiveSatellites: run.final.totals.activeSatellites,
    finalDebris: run.final.totals.debris,
    totalRemoved: run.final.flows.cumulativeRemovals,
    cumulativeResourceUnits: run.final.flows.cumulativeResourceCostUnits,
    debrisChangeFromInitial: run.final.totals.debris - run.initial.totals.debris,
  };
}

export function comparisonRowFor(
  comparison: SustainabilityComparisonResult,
  metricId: string,
): SustainabilityComparisonResult["rows"][number] | null {
  return comparison.rows.find((row) => row.metricId === metricId) ?? null;
}
