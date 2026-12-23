/**
 * Design comparison from stored evaluation reports (Phase 9).
 *
 * Comparison rows are computed from evaluated reports, not re-simulated with
 * hidden defaults. The result flags whether both reports used equivalent
 * evaluation conditions (epoch, sample times, coverage grid, coverage
 * definition, target regions, network toggles, and resilience weights) so the
 * user can see when a comparison is not apples-to-apples.
 */

import type {
  DesignComparisonMetricKey,
  DesignComparisonResult,
  DesignComparisonRow,
  DesignEvaluationReport,
} from "@/types/design";

function average(values: (number | null)[]): number | null {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function makeRow(
  key: DesignComparisonMetricKey,
  label: string,
  unit: DesignComparisonRow["unit"],
  direction: DesignComparisonRow["direction"],
  a: number | null,
  b: number | null,
): DesignComparisonRow {
  return {
    key,
    label,
    unit,
    direction,
    a,
    b,
    delta: a === null || b === null ? null : b - a,
  };
}

function formatValue(unit: DesignComparisonRow["unit"], value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "n/a";
  switch (unit) {
    case "fraction":
      return `${(value * 100).toFixed(1)}%`;
    case "score":
      return value.toFixed(2);
    case "Mbps":
      return `${value.toFixed(1)} Mbps`;
    case "cost":
      return `${value.toFixed(0)} units`;
    case "count":
    default:
      return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }
}

function averageGroundNetworkCoverage(report: DesignEvaluationReport): number | null {
  const performance = report.performance;
  if (performance === null) return null;
  return average(
    Object.values(performance.targetRegionCoverage).map((entry) => entry.averageGroundNetworkCoverage),
  );
}

function buildRows(a: DesignEvaluationReport, b: DesignEvaluationReport): DesignComparisonRow[] {
  const pa = a.performance;
  const pb = b.performance;
  const va = a.intelligence?.vulnerabilities.vulnerabilities.length ?? null;
  const vb = b.intelligence?.vulnerabilities.vulnerabilities.length ?? null;
  return [
    makeRow("totalCost", "Simulated total cost", "cost", "higher-worse", a.cost.totalCost, b.cost.totalCost),
    makeRow(
      "satelliteCount",
      "Satellites",
      "count",
      "neutral",
      a.inventory.satelliteCount,
      b.inventory.satelliteCount,
    ),
    makeRow(
      "groundStationCount",
      "Ground stations",
      "count",
      "neutral",
      a.inventory.groundStationCount,
      b.inventory.groundStationCount,
    ),
    makeRow(
      "totalConfiguredCapacityMbps",
      "Total configured capacity",
      "Mbps",
      "neutral",
      a.inventory.totalConfiguredCapacityMbps,
      b.inventory.totalConfiguredCapacityMbps,
    ),
    makeRow(
      "averageCoverage",
      "Average target-region coverage",
      "fraction",
      "higher-better",
      pa?.averageCoverage ?? null,
      pb?.averageCoverage ?? null,
    ),
    makeRow(
      "averageGroundNetworkCoverage",
      "Average ground-network coverage",
      "fraction",
      "higher-better",
      averageGroundNetworkCoverage(a),
      averageGroundNetworkCoverage(b),
    ),
    makeRow(
      "averageConnectivity",
      "Average connectivity",
      "fraction",
      "higher-better",
      pa?.averageConnectivity ?? null,
      pb?.averageConnectivity ?? null,
    ),
    makeRow(
      "averageServedDemandFraction",
      "Average served demand fraction",
      "fraction",
      "higher-better",
      pa?.averageServedDemandFraction ?? null,
      pb?.averageServedDemandFraction ?? null,
    ),
    makeRow(
      "averageUnservedDemandMbps",
      "Average unserved demand",
      "Mbps",
      "higher-worse",
      pa?.averageUnservedDemandMbps ?? null,
      pb?.averageUnservedDemandMbps ?? null,
    ),
    makeRow(
      "averageResilienceScore",
      "Average resilience score",
      "score",
      "higher-better",
      pa?.averageResilienceScore ?? null,
      pb?.averageResilienceScore ?? null,
    ),
    makeRow(
      "averagePostDisruptionResilience",
      "Average post-disruption resilience",
      "score",
      "higher-better",
      pa?.averagePostDisruptionResilience ?? null,
      pb?.averagePostDisruptionResilience ?? null,
    ),
    makeRow(
      "worstPostDisruptionResilience",
      "Worst post-disruption resilience",
      "score",
      "higher-better",
      pa?.worstPostDisruptionResilience ?? null,
      pb?.worstPostDisruptionResilience ?? null,
    ),
    makeRow(
      "averageActiveLinks",
      "Average active links",
      "count",
      "higher-better",
      pa?.averageActiveLinks ?? null,
      pb?.averageActiveLinks ?? null,
    ),
    makeRow(
      "averageIsolatedNodes",
      "Average isolated nodes",
      "count",
      "higher-worse",
      pa?.averageIsolatedNodes ?? null,
      pb?.averageIsolatedNodes ?? null,
    ),
    makeRow(
      "singlePointOfFailureNodeCount",
      "Single-point-of-failure nodes",
      "count",
      "higher-worse",
      pa?.redundancy.singlePointOfFailureNodeCount ?? null,
      pb?.redundancy.singlePointOfFailureNodeCount ?? null,
    ),
    makeRow("vulnerabilityCount", "Vulnerability findings", "count", "higher-worse", va, vb),
  ];
}

function conditionNotes(a: DesignEvaluationReport, b: DesignEvaluationReport): { same: boolean; notes: string[] } {
  const notes: string[] = [];
  const ca = a.conditions;
  const cb = b.conditions;
  if (ca.epochUnixSeconds !== cb.epochUnixSeconds) {
    notes.push(`Epoch differs: ${ca.epochUnixSeconds} vs ${cb.epochUnixSeconds}.`);
  }
  if (JSON.stringify(ca.evaluationTimesSeconds) !== JSON.stringify(cb.evaluationTimesSeconds)) {
    notes.push(
      `Evaluation times differ: [${ca.evaluationTimesSeconds.join(", ")}] s vs [${cb.evaluationTimesSeconds.join(", ")}] s.`,
    );
  }
  if (ca.coverageSamplingStepDeg !== cb.coverageSamplingStepDeg) {
    notes.push(`Coverage sampling step differs: ${ca.coverageSamplingStepDeg}° vs ${cb.coverageSamplingStepDeg}°.`);
  }
  if (ca.coverageMinimumElevationDeg !== cb.coverageMinimumElevationDeg) {
    notes.push(
      `Coverage minimum elevation differs: ${ca.coverageMinimumElevationDeg}° vs ${cb.coverageMinimumElevationDeg}°.`,
    );
  }
  if (ca.coverageDefinition !== cb.coverageDefinition) {
    notes.push(`Coverage definition differs: ${ca.coverageDefinition} vs ${cb.coverageDefinition}.`);
  }
  if (JSON.stringify([...ca.targetRegions].sort()) !== JSON.stringify([...cb.targetRegions].sort())) {
    notes.push(`Target regions differ: ${ca.targetRegions.join(", ")} vs ${cb.targetRegions.join(", ")}.`);
  }
  if (ca.interSatelliteLinksEnabled !== cb.interSatelliteLinksEnabled) {
    notes.push(
      `Inter-satellite links differ: ${ca.interSatelliteLinksEnabled ? "enabled" : "disabled"} vs ${cb.interSatelliteLinksEnabled ? "enabled" : "disabled"}.`,
    );
  }
  if (ca.networkUpdateIntervalSeconds !== cb.networkUpdateIntervalSeconds) {
    notes.push(
      `Network update interval differs: ${ca.networkUpdateIntervalSeconds} s vs ${cb.networkUpdateIntervalSeconds} s.`,
    );
  }
  if (JSON.stringify(ca.resilienceWeights) !== JSON.stringify(cb.resilienceWeights)) {
    notes.push("Resilience weights differ between the two evaluations.");
  }
  return { same: notes.length === 0, notes };
}

/**
 * Compare two stored design evaluation reports. Advantages are derived only
 * from measured rows; they are not predictions.
 */
export function compareDesignReports(
  reportA: DesignEvaluationReport,
  reportB: DesignEvaluationReport,
): DesignComparisonResult {
  const rows = buildRows(reportA, reportB);
  const equivalentConditions = conditionNotes(reportA, reportB);
  const advantagesA: string[] = [];
  const advantagesB: string[] = [];
  for (const row of rows) {
    if (row.a === null || row.b === null || row.direction === "neutral") continue;
    if (Math.abs(row.a - row.b) <= 1e-6) continue;
    const aBetter =
      row.direction === "higher-better" ? row.a > row.b : row.a < row.b;
    const text = `${row.label}: ${formatValue(row.unit, row.a)} vs ${formatValue(row.unit, row.b)}`;
    if (aBetter) advantagesA.push(text);
    else advantagesB.push(text);
  }
  const tradeoffs: string[] = [];
  if (!equivalentConditions.same) {
    tradeoffs.push(
      "These reports did not use identical evaluation conditions. Differences in rows may reflect the evaluation settings as well as the designs; re-evaluate both designs with the same settings for a like-for-like comparison.",
    );
  }
  const costA = reportA.cost.totalCost;
  const costB = reportB.cost.totalCost;
  if (Math.abs(costA - costB) > 1e-6) {
    tradeoffs.push(
      `Simulated cost is ${costA.toFixed(0)} for ${reportA.designName} and ${costB.toFixed(0)} for ${reportB.designName}. Lower cost is not automatically better if it reduces coverage, connectivity, capacity, or resilience.`,
    );
  }
  tradeoffs.push(
    "Advantages list only measured differences in the stored reports. No configuration is universally optimal; inspect the individual rows and the evaluation conditions.",
  );

  const disruptionMap = new Map<
    string,
    {
      id: DesignEvaluationReport["disruptions"][number]["id"];
      label: string;
      a: { before: number | null; after: number | null; unservedAfterMbps: number | null };
      b: { before: number | null; after: number | null; unservedAfterMbps: number | null };
    }
  >();
  for (const disruption of reportA.disruptions) {
    disruptionMap.set(disruption.id, {
      id: disruption.id,
      label: disruption.label,
      a: {
        before: disruption.before.resilienceScore,
        after: disruption.after?.resilienceScore ?? null,
        unservedAfterMbps: disruption.after?.unservedDemandMbps ?? null,
      },
      b: { before: null, after: null, unservedAfterMbps: null },
    });
  }
  for (const disruption of reportB.disruptions) {
    const existing = disruptionMap.get(disruption.id);
    const b = {
      before: disruption.before.resilienceScore,
      after: disruption.after?.resilienceScore ?? null,
      unservedAfterMbps: disruption.after?.unservedDemandMbps ?? null,
    };
    if (existing !== undefined) {
      existing.b = b;
    } else {
      disruptionMap.set(disruption.id, {
        id: disruption.id,
        label: disruption.label,
        a: { before: null, after: null, unservedAfterMbps: null },
        b,
      });
    }
  }

  return {
    a: { designId: reportA.designId, name: reportA.designName },
    b: { designId: reportB.designId, name: reportB.designName },
    equivalentConditions,
    rows,
    advantages: { a: advantagesA, b: advantagesB },
    tradeoffs,
    disruption: [...disruptionMap.values()],
    limitations: [
      "Comparison uses stored evaluation reports. If the evaluation conditions differ, the rows are not equivalent.",
      "Metrics are deterministic model results from sampled evaluation times and coverage grids, not real-world predictions.",
      ...(aValid(reportA) && bValid(reportB) ? [] : ["At least one report is from an invalid design; missing metrics are shown as n/a."]),
    ],
  };
}

function aValid(report: DesignEvaluationReport): boolean {
  return report.valid;
}

function bValid(report: DesignEvaluationReport): boolean {
  return report.valid;
}
