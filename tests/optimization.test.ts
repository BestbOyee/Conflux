import { describe, expect, it } from "vitest";
import {
  DEFAULT_INFRASTRUCTURE_BUDGET,
  calculateInfrastructureCost,
  cloneInfrastructureConfiguration,
  validateConfigurationStructure,
} from "@/lib/simulation/analysis/configuration";
import {
  createDefaultCandidateSet,
  createDefaultOptimizationSettings,
  generateCandidateActions,
} from "@/lib/simulation/optimization/candidates";
import { optimizeNetwork } from "@/lib/simulation/optimization/optimizer";
import {
  createDefaultDisruptionTests,
  runDisruptionTest,
  runDisruptionTestSuite,
} from "@/lib/simulation/analysis/disruptionTesting";
import { EPOCH, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch } from "./phase4Fixtures";
import { makeOverheadConfiguration, makeSecondOverheadSatellite } from "./phase5Fixtures";
import type { OptimizationCandidateSet } from "@/types/analysis";

function oppositeSatellite() {
  const station = makeStation();
  return makeSatelliteDefinition("opposite-sat", {
    meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, Math.PI),
  });
}

describe("candidate generation and validation", () => {
  it("generates deterministic, unique candidate actions", () => {
    const baseline = makeOverheadConfiguration();
    const setA = createDefaultCandidateSet(baseline);
    const setB = createDefaultCandidateSet(baseline);
    expect(setA).toEqual(setB);
    expect(setA.satellites?.length).toBe(4);
    expect(setA.groundStations?.length).toBe(6);
    expect(new Set(setA.satellites!.map((satellite) => satellite.id)).size).toBe(4);
    expect(new Set(setA.groundStations!.map((station) => station.id)).size).toBe(6);
    const actions = generateCandidateActions(baseline, setA);
    expect(actions.length).toBeGreaterThan(10);
    expect(generateCandidateActions(baseline, setB)).toEqual(actions);
  });

  it("rejects over-budget, over-count, and duplicate-id configurations", () => {
    const baseline = makeOverheadConfiguration({ budget: { totalBudget: 160 } });
    const overBudget = cloneInfrastructureConfiguration(baseline);
    overBudget.satellites.push(makeSatelliteDefinition("extra-sat"));
    expect(validateConfigurationStructure(overBudget).valid).toBe(false);
    expect(validateConfigurationStructure(overBudget).violations.join(" ")).toContain("exceeds budget");

    const overCount = cloneInfrastructureConfiguration(baseline);
    expect(
      validateConfigurationStructure(overCount, { maxSatellites: 0 }).violations.join(" "),
    ).toContain("exceeds maximum 0");

    const duplicate = cloneInfrastructureConfiguration(baseline);
    duplicate.groundStations.push(makeStation());
    expect(validateConfigurationStructure(duplicate).violations.join(" ")).toContain("Duplicate");
  });
});

describe("greedy optimization", () => {
  it("finds the best improving feasible candidate deterministically", () => {
    const baseline = makeOverheadConfiguration();
    const candidateSet: OptimizationCandidateSet = {
      satellites: [oppositeSatellite()],
      groundStations: [],
      orbitAdjustments: [],
      capacityUpgrades: [],
    };
    const settings = createDefaultOptimizationSettings({
      objective: "maximize-coverage",
      evaluationTimesSeconds: [0],
      maxEvaluations: 20,
      maxIterations: 2,
    });
    const first = optimizeNetwork(baseline, settings, candidateSet);
    const second = optimizeNetwork(baseline, settings, candidateSet);
    expect(first.status).toBe("feasible");
    expect(first.best).not.toBeNull();
    expect(first.actions.map((action) => action.kind)).toEqual(["add-satellite"]);
    expect(first.bestSummary!.averageCoverage!).toBeGreaterThan(
      first.baselineSummary.averageCoverage!,
    );
    expect(first.bestSummary!.cost.totalCost).toBeLessThanOrEqual(baseline.budget.totalBudget);
    expect(first.optimality).toBe("best-found-not-global-proof");
    expect(first.explanation.join(" ")).toContain("not a proof of global optimality");
    expect(second).toEqual(first);
  });

  it("respects total budget and rejects unaffordable candidates", () => {
    const baseline = makeOverheadConfiguration({
      budget: { totalBudget: 160 }, // exactly the baseline cost: one satellite + one station
    });
    expect(calculateInfrastructureCost(baseline).totalCost).toBe(160);
    const candidateSet: OptimizationCandidateSet = {
      satellites: [oppositeSatellite()],
      groundStations: [],
      orbitAdjustments: [],
      capacityUpgrades: [],
    };
    const result = optimizeNetwork(
      baseline,
      {
        objective: "maximize-coverage",
        evaluationTimesSeconds: [0],
        maxEvaluations: 10,
        maxIterations: 2,
      },
      candidateSet,
    );
    expect(result.status).toBe("feasible");
    expect(result.best).not.toBeNull();
    expect(result.actions).toHaveLength(0);
    expect(result.bestSummary!.cost.totalCost).toBe(160);
    expect(result.bestSummary!.cost.totalCost).toBeLessThanOrEqual(
      baseline.budget.totalBudget,
    );
  });

  it("reports no feasible solution instead of violating constraints", () => {
    const baseline = makeOverheadConfiguration();
    const candidateSet: OptimizationCandidateSet = {
      satellites: [oppositeSatellite()],
      groundStations: [],
      orbitAdjustments: [],
      capacityUpgrades: [],
    };
    const result = optimizeNetwork(
      baseline,
      {
        objective: "maximize-coverage",
        evaluationTimesSeconds: [0],
        constraints: { minGeographicCoverage: 0.99, minNetworkConnectivity: 0.99 },
        maxEvaluations: 10,
        maxIterations: 2,
      },
      candidateSet,
    );
    expect(result.status).toBe("no-feasible-solution");
    expect(result.best).toBeNull();
    expect(result.bestSummary).toBeNull();
    expect(result.reasons.join(" ")).toContain("No candidate configuration satisfied the constraints");
    expect(result.explanation.join(" ")).toContain("No feasible configuration was found");
  });

  it("returns the baseline as best-found for minimize-cost when it is feasible", () => {
    const baseline = makeOverheadConfiguration();
    const result = optimizeNetwork(
      baseline,
      {
        objective: "minimize-cost",
        evaluationTimesSeconds: [0],
        maxEvaluations: 10,
        maxIterations: 2,
      },
      { satellites: [oppositeSatellite()] },
    );
    expect(result.status).toBe("feasible");
    expect(result.actions).toHaveLength(0);
    expect(result.bestSummary!.cost.totalCost).toBe(calculateInfrastructureCost(baseline).totalCost);
    expect(result.limitReason).toBe("baseline-already-minimum-cost");
  });

  it("uses the existing disruption event engine for resilience objectives", () => {
    const baseline = makeOverheadConfiguration();
    const secondSatellite = makeSecondOverheadSatellite();
    const result = optimizeNetwork(
      baseline,
      {
        objective: "maximize-disruption-resilience",
        evaluationTimesSeconds: [0],
        disruptionTests: [
          {
            id: "disable-one",
            label: "Disable one satellite",
            kind: "disable-satellite",
            restore: true,
          },
        ],
        maxEvaluations: 20,
        maxIterations: 2,
      },
      { satellites: [secondSatellite] },
    );
    expect(result.status).toBe("feasible");
    expect(result.best).not.toBeNull();
    expect(result.actions.map((action) => action.kind)).toEqual(["add-satellite"]);
    expect(result.bestSummary!.averagePostDisruptionResilience).not.toBeNull();
    expect(result.bestSummary!.averagePostDisruptionResilience!).toBeGreaterThan(0);
    expect(result.baselineSummary.averagePostDisruptionResilience).toBeNull();
  });

  it("enforces minimum post-disruption performance constraints", () => {
    const baseline = makeOverheadConfiguration();
    const candidateSet: OptimizationCandidateSet = {
      satellites: [oppositeSatellite()],
      groundStations: [],
      orbitAdjustments: [],
      capacityUpgrades: [],
    };
    const result = optimizeNetwork(
      baseline,
      {
        objective: "maximize-coverage",
        evaluationTimesSeconds: [0],
        constraints: { minPerformanceAfterDisruption: 99.5 },
        disruptionTests: [
          { id: "disable-one", label: "Disable one satellite", kind: "disable-satellite" },
        ],
        maxEvaluations: 10,
        maxIterations: 2,
      },
      candidateSet,
    );
    expect(result.status).toBe("no-feasible-solution");
    expect(result.best).toBeNull();
  });

  it("obeys the maxEvaluations limit", () => {
    const baseline = makeOverheadConfiguration();
    const result = optimizeNetwork(
      baseline,
      {
        objective: "maximize-coverage",
        evaluationTimesSeconds: [0],
        maxEvaluations: 2,
        maxIterations: 5,
      },
      { satellites: [oppositeSatellite()] },
    );
    expect(result.evaluatedConfigurations).toBeLessThanOrEqual(2);
    expect(result.limitReason).toBe("max-evaluations");
  });

  it("does not mutate the immutable baseline configuration", () => {
    const baseline = makeOverheadConfiguration();
    const snapshot = JSON.stringify(baseline);
    optimizeNetwork(
      baseline,
      {
        objective: "maximize-coverage",
        evaluationTimesSeconds: [0],
        maxEvaluations: 20,
        maxIterations: 2,
      },
      { satellites: [oppositeSatellite()] },
    );
    expect(JSON.stringify(baseline)).toBe(snapshot);
  });
});

describe("disruption-based resilience tests", () => {
  it("runs repeatable tests with before, after, and restored assessments", () => {
    const config = makeOverheadConfiguration();
    const spec = createDefaultDisruptionTests().find((test) => test.kind === "disable-satellite")!;
    const before = JSON.stringify(config);
    const first = runDisruptionTest(config, spec, { startTimeSeconds: 0 });
    const second = runDisruptionTest(config, spec, { startTimeSeconds: 0 });
    expect(JSON.stringify(config)).toBe(before);
    expect(first).toEqual(second);
    expect(first.supported).toBe(true);
    expect(first.before?.availability.operationalSatellites).toBe(1);
    expect(first.after?.availability.operationalSatellites).toBe(0);
    expect(first.after!.score).toBeNull();
    expect(first.restored?.availability.operationalSatellites).toBe(1);
    expect(first.resilienceChangePoints).toBeNull();
    expect(first.eventIds.length).toBe(1);
  });

  it("supports the capacity overload and combined disruption kinds", () => {
    const config = makeOverheadConfiguration();
    const suite = runDisruptionTestSuite(config, createDefaultDisruptionTests(), {
      startTimeSeconds: 0,
    });
    expect(suite.results).toHaveLength(6);
    const overload = suite.results.find((result) => result.spec.kind === "capacity-overload")!;
    expect(overload.supported).toBe(true);
    expect(overload.after!.capacity.unservedDemandMbps).toBeGreaterThan(0);
    const combined = suite.results.find((result) => result.spec.kind === "combined")!;
    expect(combined.supported).toBe(true);
    expect(combined.after!.availability.operationalSatellites).toBe(0);
    expect(suite.supportedTestCount).toBeGreaterThanOrEqual(5);
  });

  it("reports unsupported tests when required infrastructure is missing", () => {
    const config = makeOverheadConfiguration({ satellites: [], groundStations: [] });
    const result = runDisruptionTest(
      config,
      { id: "sat", label: "Disable one satellite", kind: "disable-satellite" },
    );
    expect(result.supported).toBe(false);
    expect(result.reason).toContain("No operational satellite");
    expect(result.after).toBeNull();
  });
});

describe("Phase 5 experiment definition", () => {
  it("registers a deterministic configuration and candidate additions", async () => {
    const { createResilientConstellationExperiment } = await import(
      "@/lib/scenarios/resilienceExperiment"
    );
    const scenario = createResilientConstellationExperiment();
    expect(scenario.resilienceExperiment).toBeDefined();
    expect(scenario.satellites).toHaveLength(8);
    expect(scenario.groundStations).toHaveLength(4);
    expect(scenario.resilienceExperiment!.candidateSatellites.length).toBeGreaterThan(0);
    expect(scenario.resilienceExperiment!.candidateGroundStations.length).toBeGreaterThan(0);
    expect(scenario.resilienceExperiment!.budget.totalBudget).toBe(1_400);
    expect(EPOCH).toBe(scenario.satellites[0]!.orbit.epochUnixSeconds);
    expect(DEFAULT_INFRASTRUCTURE_BUDGET.satelliteCost).toBeGreaterThan(0);
  });
});
