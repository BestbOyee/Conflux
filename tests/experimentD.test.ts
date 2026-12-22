import { describe, expect, it } from "vitest";
import { createResilientConstellationExperiment } from "@/lib/scenarios/resilienceExperiment";
import { configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import { evaluateConfigurationTimeSeries } from "@/lib/simulation/analysis/evaluation";
import { runDisruptionTest } from "@/lib/simulation/analysis/disruptionTesting";
import { optimizeNetwork } from "@/lib/simulation/optimization/optimizer";
import { createDefaultOptimizationSettings } from "@/lib/simulation/optimization/candidates";
import type { OptimizationCandidateSet } from "@/types/analysis";

function experimentInputs() {
  const scenario = createResilientConstellationExperiment();
  const meta = scenario.resilienceExperiment!;
  const baseline = configurationFromScenario(scenario);
  const candidateSet: OptimizationCandidateSet = {
    satellites: meta.candidateSatellites,
    groundStations: meta.candidateGroundStations,
    orbitAdjustments: meta.candidateOrbitAdjustments,
  };
  const settings = createDefaultOptimizationSettings({
    objective: meta.objective,
    constraints: meta.constraints,
    disruptionTests: meta.disruptionTests,
    evaluationTimesSeconds: [0, 1_800, 3_600],
    maxEvaluations: 90,
    maxIterations: 5,
  });
  return { scenario, meta, baseline, candidateSet, settings };
}

describe("Experiment D — Design a Resilient Constellation", () => {
  it("starts with a reduced constellation, ground segment, and limited budget", () => {
    const { scenario, meta, baseline, baselineMetrics } = {
      ...experimentInputs(),
      baselineMetrics: null as null | Record<string, unknown>,
    };
    expect(scenario.resilienceExperiment).toBeDefined();
    expect(scenario.satellites).toHaveLength(8);
    expect(scenario.groundStations).toHaveLength(4);
    expect(meta.candidateSatellites).toHaveLength(4);
    expect(meta.candidateGroundStations).toHaveLength(4);
    expect(meta.budget.totalBudget).toBe(1_400);
    expect(meta.disruptionTests).toHaveLength(1);
    expect(baseline.budget.totalBudget).toBe(1_400);
    expect(baselineMetrics).toBeNull();
  });

  it("baseline and recommendation are measured by the real simulation engine", () => {
    const { meta, baseline, candidateSet, settings } = experimentInputs();
    const baselineSeries = evaluateConfigurationTimeSeries(baseline, {
      intervalSeconds: 3_600,
      sampleIntervalSeconds: 1_800,
    });
    expect(baselineSeries.averageGeographicCoverage).toBeGreaterThan(0);
    expect(baselineSeries.averageGeographicCoverage!).toBeLessThan(
      meta.targetCoverage + 0.15,
    );
    expect(baselineSeries.averageGroundConnectedSatelliteFraction).toBeGreaterThan(0);
    const baselineDisruption = runDisruptionTest(baseline, meta.disruptionTests[0]!, {
      startTimeSeconds: 0,
    });
    expect(baselineDisruption.supported).toBe(true);
    expect(baselineDisruption.after?.score).not.toBeNull();

    const started = performance.now();
    const result = optimizeNetwork(baseline, settings, candidateSet);
    const elapsedMs = performance.now() - started;
    expect(result.status).toBe("feasible");
    expect(result.best).not.toBeNull();
    expect(result.bestSummary).not.toBeNull();
    expect(result.bestSummary!.cost.totalCost).toBeLessThanOrEqual(1_400);
    expect(result.bestSummary!.averageCoverage!).toBeGreaterThan(
      baselineSeries.averageGeographicCoverage!,
    );
    expect(result.bestSummary!.minimumCoverage!).toBeGreaterThanOrEqual(
      meta.targetCoverage - 1e-9,
    );
    expect(result.bestSummary!.minimumNetworkConnectivity!).toBeGreaterThanOrEqual(
      meta.constraints.minNetworkConnectivity! - 1e-9,
    );
    expect(result.bestSummary!.averageGroundConnectivity!).toBeGreaterThanOrEqual(
      meta.targetGroundConnectivity - 1e-9,
    );
    expect(result.bestSummary!.worstPostDisruptionResilience!).toBeGreaterThanOrEqual(
      meta.constraints.minPerformanceAfterDisruption! - 1e-9,
    );
    expect(result.actions.length).toBeGreaterThan(0);
    expect(result.optimality).toBe("best-found-not-global-proof");
    expect(elapsedMs).toBeLessThan(10_000);
  });

  it("reports infeasible targets without violating constraints", () => {
    const { baseline, candidateSet, settings } = experimentInputs();
    const impossible = optimizeNetwork(
      baseline,
      {
        ...settings,
        constraints: { ...settings.constraints, minGeographicCoverage: 0.99 },
        maxEvaluations: 20,
        maxIterations: 2,
      },
      candidateSet,
    );
    expect(impossible.status).toBe("no-feasible-solution");
    expect(impossible.best).toBeNull();
  });
});
