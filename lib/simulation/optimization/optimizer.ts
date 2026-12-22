/**
 * Deterministic greedy network optimizer (Phase 5).
 *
 * Algorithm
 * ---------
 * 1. Start from an immutable baseline configuration.
 * 2. Generate finite candidate actions (added satellites, ground stations,
 *    orbit adjustments, capacity upgrades, optional demand changes).
 * 3. Apply one candidate action at a time to an isolated copy.
 * 4. Reject invalid, over-budget, over-count, or under-target candidates.
 * 5. Evaluate surviving candidates with the real orbital engine, network
 *    model, resilience metrics, and disruption event system.
 * 6. Greedily accept the best improving feasible candidate and repeat until no
 *    improvement or an evaluation/iteration limit is reached.
 *
 * The result is explicitly labeled "best-found-not-global-proof". The greedy
 * search does not prove global optimality.
 */

import { validateResilienceWeights } from "@/lib/simulation/analysis/defaults";
import {
  calculateInfrastructureCost,
  cloneInfrastructureConfiguration,
  validateConfigurationStructure,
} from "@/lib/simulation/analysis/configuration";
import { evaluateConfigurationAtTimes } from "@/lib/simulation/analysis/evaluation";
import { runDisruptionTestSuite } from "@/lib/simulation/analysis/disruptionTesting";
import type {
  CandidateEvaluationSummary,
  InfrastructureConfiguration,
  OptimizationAction,
  OptimizationCandidateSet,
  OptimizationObjective,
  OptimizationResult,
  OptimizationSettings,
} from "@/types/analysis";
import {
  applyOptimizationAction,
  createDefaultCandidateSet,
  createDefaultOptimizationSettings,
  generateCandidateActions,
} from "./candidates";

const F = 1e-9;

function average(values: number[]): number | null {
  return values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function minimum(values: number[]): number | null {
  return values.length === 0 ? null : Math.min(...values);
}

function numeric(values: (number | null)[]): number[] {
  return values.filter((value): value is number => value !== null && Number.isFinite(value));
}

function emptySummary(
  config: InfrastructureConfiguration,
  violations: string[],
): CandidateEvaluationSummary {
  return {
    cost: calculateInfrastructureCost(config),
    constraintsSatisfied: false,
    violations,
    objectiveScore: Number.NEGATIVE_INFINITY,
    averageCoverage: null,
    minimumCoverage: null,
    averageGroundConnectivity: null,
    averageNetworkConnectivity: null,
    minimumNetworkConnectivity: null,
    averageDemandServed: null,
    minimumDemandServed: null,
    averageResilienceScore: null,
    averagePostDisruptionResilience: null,
    worstPostDisruptionResilience: null,
    evaluatedTimesSeconds: [],
    satelliteCount: config.satellites.length,
    groundStationCount: config.groundStations.length,
    activeLinksAtFirstSample: null,
    servedDemandMbpsAtFirstSample: null,
  };
}

function objectiveScoreFor(
  objective: OptimizationObjective,
  metrics: {
    averageCoverage: number | null;
    averageGroundConnectivity: number | null;
    averageNetworkConnectivity: number | null;
    averageDemandServed: number | null;
    averagePostDisruptionResilience: number | null;
    totalCost: number;
  },
): number {
  switch (objective) {
    case "maximize-coverage":
      return metrics.averageCoverage ?? 0;
    case "maximize-ground-connectivity":
      return metrics.averageGroundConnectivity ?? 0;
    case "maximize-network-connectivity":
      return metrics.averageNetworkConnectivity ?? 0;
    case "maximize-demand-served":
      return metrics.averageDemandServed ?? 0;
    case "maximize-disruption-resilience":
      return metrics.averagePostDisruptionResilience ?? 0;
    case "minimize-cost":
      return -metrics.totalCost;
  }
}

interface CandidateEvaluation {
  config: InfrastructureConfiguration;
  summary: CandidateEvaluationSummary;
}

function evaluateCandidate(
  config: InfrastructureConfiguration,
  settings: OptimizationSettings,
): CandidateEvaluation {
  const structure = validateConfigurationStructure(config, settings.constraints);
  const violations = [...structure.violations];
  if (violations.length > 0) {
    return {
      config,
      summary: emptySummary(config, violations),
    };
  }

  const times = settings.evaluationTimesSeconds.filter(
    (time) => Number.isFinite(time) && time >= 0,
  );
  const safeTimes = times.length > 0 ? times : [0];
  let samples;
  try {
    samples = evaluateConfigurationAtTimes(config, safeTimes, {
      weights: settings.weights,
      coverage: settings.coverageOptions,
    });
  } catch (error) {
    return {
      config,
      summary: emptySummary(config, [
        `Simulation evaluation failed: ${error instanceof Error ? error.message : String(error)}`,
      ]),
    };
  }

  const coverageValues = numeric(
    samples.map((sample) => sample.resilience.coverage.selected.selectedCoverageFraction),
  );
  const groundValues = numeric(
    samples.map((sample) => sample.resilience.connectivity.groundConnectedSatelliteFraction),
  );
  const networkValues = numeric(
    samples.map((sample) => sample.resilience.connectivity.largestComponentFraction),
  );
  const demandValues = numeric(
    samples.map((sample) => sample.resilience.capacity.servedDemandFraction),
  );
  const scoreValues = numeric(samples.map((sample) => sample.resilience.score));

  const averageCoverage = average(coverageValues);
  const minimumCoverage = minimum(coverageValues);
  const averageGroundConnectivity = average(groundValues);
  const averageNetworkConnectivity = average(networkValues);
  const minimumNetworkConnectivity = minimum(networkValues);
  const averageDemandServed = average(demandValues);
  const minimumDemandServed = minimum(demandValues);
  const averageResilienceScore = average(scoreValues);

  const constraints = settings.constraints;
  if (
    constraints.minGeographicCoverage !== undefined &&
    (minimumCoverage === null || minimumCoverage < constraints.minGeographicCoverage - F)
  ) {
    violations.push(
      `Minimum geographic coverage target ${(constraints.minGeographicCoverage * 100).toFixed(1)}% is not met (minimum sampled ${minimumCoverage === null ? "not measurable" : `${(minimumCoverage * 100).toFixed(1)}%`}).`,
    );
  }
  if (
    constraints.minNetworkConnectivity !== undefined &&
    (minimumNetworkConnectivity === null ||
      minimumNetworkConnectivity < constraints.minNetworkConnectivity - F)
  ) {
    violations.push(
      `Minimum network connectivity target ${(constraints.minNetworkConnectivity * 100).toFixed(1)}% is not met (minimum sampled ${minimumNetworkConnectivity === null ? "not measurable" : `${(minimumNetworkConnectivity * 100).toFixed(1)}%`}).`,
    );
  }
  if (
    constraints.minDemandServed !== undefined &&
    (minimumDemandServed === null || minimumDemandServed < constraints.minDemandServed - F)
  ) {
    violations.push(
      `Minimum demand-served target ${(constraints.minDemandServed * 100).toFixed(1)}% is not met (minimum sampled ${minimumDemandServed === null ? "not measurable" : `${(minimumDemandServed * 100).toFixed(1)}%`}).`,
    );
  }

  const needsDisruption =
    settings.objective === "maximize-disruption-resilience" ||
    constraints.minPerformanceAfterDisruption !== undefined;
  let averagePostDisruptionResilience: number | null = null;
  let worstPostDisruptionResilience: number | null = null;
  if (needsDisruption) {
    if (settings.disruptionTests.length === 0) {
      violations.push("Disruption performance was required, but no disruption tests were selected.");
    } else {
      const suite = runDisruptionTestSuite(config, settings.disruptionTests, {
        weights: settings.weights,
        coverage: settings.coverageOptions,
        startTimeSeconds: 0,
      });
      averagePostDisruptionResilience = suite.averageAfterResilienceScore;
      worstPostDisruptionResilience = suite.worstAfterResilienceScore;
      if (suite.supportedTestCount === 0) {
        violations.push("No selected disruption test could be evaluated for this configuration.");
      }
      if (
        constraints.minPerformanceAfterDisruption !== undefined &&
        (worstPostDisruptionResilience === null ||
          worstPostDisruptionResilience < constraints.minPerformanceAfterDisruption - F)
      ) {
        violations.push(
          `Required post-disruption resilience ${constraints.minPerformanceAfterDisruption.toFixed(1)} is not met (worst evaluated ${worstPostDisruptionResilience === null ? "not measurable" : worstPostDisruptionResilience.toFixed(1)}).`,
        );
      }
    }
  }

  if (settings.objective === "maximize-coverage" && averageCoverage === null) {
    violations.push("Objective metric unavailable: geographic coverage could not be measured.");
  }
  if (
    settings.objective === "maximize-ground-connectivity" &&
    averageGroundConnectivity === null
  ) {
    violations.push("Objective metric unavailable: ground-connected satellite fraction could not be measured.");
  }
  if (
    settings.objective === "maximize-network-connectivity" &&
    averageNetworkConnectivity === null
  ) {
    violations.push("Objective metric unavailable: network connectivity could not be measured.");
  }
  if (settings.objective === "maximize-demand-served" && averageDemandServed === null) {
    violations.push("Objective metric unavailable: demand served could not be measured (offered demand is zero).");
  }
  if (
    settings.objective === "maximize-disruption-resilience" &&
    averagePostDisruptionResilience === null
  ) {
    violations.push("Objective metric unavailable: no disruption test produced a resilience score.");
  }

  const weightValidation = validateResilienceWeights(settings.weights);
  if (!weightValidation.valid) {
    violations.push(weightValidation.reason ?? "Resilience weights are invalid.");
  }

  const cost = calculateInfrastructureCost(config);
  const objectiveScore = objectiveScoreFor(settings.objective, {
    averageCoverage,
    averageGroundConnectivity,
    averageNetworkConnectivity,
    averageDemandServed,
    averagePostDisruptionResilience,
    totalCost: cost.totalCost,
  });

  const first = samples[0];
  const summary: CandidateEvaluationSummary = {
    cost,
    constraintsSatisfied: violations.length === 0,
    violations,
    objectiveScore,
    averageCoverage,
    minimumCoverage,
    averageGroundConnectivity,
    averageNetworkConnectivity,
    minimumNetworkConnectivity,
    averageDemandServed,
    minimumDemandServed,
    averageResilienceScore,
    averagePostDisruptionResilience,
    worstPostDisruptionResilience,
    evaluatedTimesSeconds: samples.map((sample) => sample.simulationTimeSeconds),
    satelliteCount: config.satellites.length,
    groundStationCount: config.groundStations.length,
    activeLinksAtFirstSample: first?.resilience.networkMetrics.activeLinks ?? null,
    servedDemandMbpsAtFirstSample: first?.resilience.capacity.usedCapacityMbps ?? null,
  };

  return { config, summary };
}

/** Readable description of an optimizer action for explanations and the UI. */
export function describeOptimizationAction(action: OptimizationAction): string {
  switch (action.kind) {
    case "add-satellite":
      return action.label;
    case "add-ground-station":
      return action.label;
    case "adjust-orbit":
      return action.adjustment.label;
    case "increase-capacity":
      return action.label;
    case "change-demand":
      return action.label;
  }
}

function buildImprovements(
  baseline: CandidateEvaluationSummary,
  best: CandidateEvaluationSummary,
): { metric: string; before: number | null; after: number | null; delta: number | null }[] {
  const rows: {
    metric: string;
    before: number | null;
    after: number | null;
  }[] = [
    { metric: "Average geographic coverage", before: baseline.averageCoverage, after: best.averageCoverage },
    { metric: "Average ground-connected satellite fraction", before: baseline.averageGroundConnectivity, after: best.averageGroundConnectivity },
    { metric: "Average network connectivity", before: baseline.averageNetworkConnectivity, after: best.averageNetworkConnectivity },
    { metric: "Average demand served", before: baseline.averageDemandServed, after: best.averageDemandServed },
    { metric: "Average resilience score", before: baseline.averageResilienceScore, after: best.averageResilienceScore },
    { metric: "Average post-disruption resilience", before: baseline.averagePostDisruptionResilience, after: best.averagePostDisruptionResilience },
    { metric: "Total simulated cost", before: baseline.cost.totalCost, after: best.cost.totalCost },
  ];
  return rows
    .filter((row) => row.before !== row.after)
    .map((row) => ({
      ...row,
      delta:
        row.before === null || row.after === null ? null : row.after - row.before,
    }));
}

function objectiveLabel(objective: OptimizationObjective): string {
  switch (objective) {
    case "maximize-coverage":
      return "average geographic coverage";
    case "maximize-ground-connectivity":
      return "average ground-connected satellite fraction";
    case "maximize-network-connectivity":
      return "average network connectivity (largest component share)";
    case "maximize-demand-served":
      return "average served demand fraction";
    case "maximize-disruption-resilience":
      return "average post-disruption resilience score";
    case "minimize-cost":
      return "total simulated infrastructure cost";
  }
}

function formatMetric(objective: OptimizationObjective, value: number | null): string {
  if (value === null) {
    return "not measurable";
  }
  if (objective === "maximize-disruption-resilience" || objective === "minimize-cost") {
    return value.toFixed(1);
  }
  return `${(value * 100).toFixed(1)}%`;
}

function buildExplanation(
  status: OptimizationResult["status"],
  baseline: CandidateEvaluationSummary,
  best: CandidateEvaluationSummary | null,
  actions: OptimizationAction[],
  settings: OptimizationSettings,
  evaluatedConfigurations: number,
  limitReason: string | null,
  reasons: string[],
  budgetLimit: number,
): string[] {
  const explanation: string[] = [];
  const objectiveName = objectiveLabel(settings.objective);
  if (status === "no-feasible-solution" || best === null) {
    explanation.push(
      `No feasible configuration was found within the ${evaluatedConfigurations} evaluated candidate configuration(s).`,
    );
    if (baseline.violations.length > 0) {
      explanation.push(`Baseline constraint issues: ${baseline.violations.join(" ")}`);
    }
    if (reasons.length > 0) {
      explanation.push(reasons[0]!);
    }
    if (limitReason === "max-evaluations") {
      explanation.push("The evaluation limit was reached before a feasible candidate was found.");
    }
    return explanation;
  }

  if (actions.length === 0) {
    if (baseline.constraintsSatisfied) {
      explanation.push(
        settings.objective === "minimize-cost"
          ? `The baseline already satisfies all constraints and has simulated cost ${best.cost.totalCost.toFixed(1)}, the lowest cost among the additive candidates evaluated.`
          : `The baseline already satisfies all constraints. No candidate improved ${objectiveName} within the evaluation limits.`,
      );
    } else {
      explanation.push("No feasible candidate improved the checked constraints within the evaluation limits.");
    }
  } else {
    if (!baseline.constraintsSatisfied) {
      explanation.push(
        `The baseline did not satisfy: ${baseline.violations.join(" ")} The selected configuration satisfies the checked constraints under the same evaluation conditions.`,
      );
    }
    for (const action of actions) {
      explanation.push(`Selected change: ${describeOptimizationAction(action)}.`);
    }
    if (settings.objective === "minimize-cost") {
      explanation.push(
        `Total simulated cost changed from ${baseline.cost.totalCost.toFixed(1)} to ${best.cost.totalCost.toFixed(1)}; budget limit ${budgetLimit.toFixed(1)}.`,
      );
    } else {
      const before = formatMetric(settings.objective, baseline.objectiveScore);
      const after = formatMetric(settings.objective, best.objectiveScore);
      if (best.objectiveScore > baseline.objectiveScore + F) {
        explanation.push(
          `${objectiveName[0]?.toUpperCase() ?? ""}${objectiveName.slice(1)} changed from ${before} to ${after} under the same simulation times and conditions.`,
        );
      }
      const costChange = best.cost.totalCost - baseline.cost.totalCost;
      explanation.push(
        `Simulated cost changed from ${baseline.cost.totalCost.toFixed(1)} to ${best.cost.totalCost.toFixed(1)} (${costChange >= 0 ? "+" : ""}${costChange.toFixed(1)}); budget limit ${budgetLimit.toFixed(1)}.`,
      );
    }
  }
  explanation.push(
    `Evaluated ${evaluatedConfigurations} configuration(s) with a deterministic greedy search. This is the best feasible configuration found, not a proof of global optimality.`,
  );
  if (limitReason === "max-evaluations") {
    explanation.push("The evaluation limit was reached; the result is the best feasible configuration found so far.");
  } else if (limitReason === "max-iterations") {
    explanation.push("The iteration limit was reached; the result is the best feasible configuration found so far.");
  }
  return explanation;
}

interface IterationPick {
  action: OptimizationAction;
  actionIndex: number;
  evaluation: CandidateEvaluation;
}

/** Progress snapshot emitted during worker optimization. */
export interface OptimizerProgress {
  evaluatedConfigurations: number;
  maxEvaluations: number;
  iterations: number;
  maxIterations: number;
}

/**
 * Run deterministic greedy optimization. The active application simulation is
 * never touched. Every candidate evaluation uses an isolated engine. The
 * optional progress callback receives evaluation counts for UI feedback.
 */
export function optimizeNetwork(
  baselineInput: InfrastructureConfiguration,
  settingsInput: Partial<OptimizationSettings> = {},
  candidateSetInput?: OptimizationCandidateSet,
  onProgress?: (progress: OptimizerProgress) => void,
): OptimizationResult {
  const baseline = cloneInfrastructureConfiguration(baselineInput);
  const defaults = createDefaultOptimizationSettings();
  const settings: OptimizationSettings = {
    ...defaults,
    ...settingsInput,
    weights: { ...defaults.weights, ...(settingsInput.weights ?? {}) },
    constraints: { ...(settingsInput.constraints ?? {}) },
    evaluationTimesSeconds:
      settingsInput.evaluationTimesSeconds ?? defaults.evaluationTimesSeconds,
    disruptionTests: settingsInput.disruptionTests ?? defaults.disruptionTests,
  };
  const maxEvaluations = Math.max(1, Math.floor(settings.maxEvaluations));
  const maxIterations = Math.max(0, Math.floor(settings.maxIterations));
  const candidateSet = candidateSetInput ?? createDefaultCandidateSet(baseline);
  const actions = generateCandidateActions(baseline, candidateSet);

  const baselineEvaluation = evaluateCandidate(baseline, settings);
  let evaluatedConfigurations = 1;
  let iterations = 0;
  let limitReason: string | null = null;
  const reasons: string[] = [];
  onProgress?.({ evaluatedConfigurations, maxEvaluations, iterations, maxIterations });

  const weightValidation = validateResilienceWeights(settings.weights);
  if (!weightValidation.valid) {
    const invalidReasons = [
      weightValidation.reason ?? "Resilience weights are invalid.",
    ];
    return {
      status: "no-feasible-solution",
      objective: settings.objective,
      optimality: "best-found-not-global-proof",
      baseline,
      best: null,
      baselineSummary: baselineEvaluation.summary,
      bestSummary: null,
      actions: [],
      improvements: [],
      explanation: buildExplanation(
        "no-feasible-solution",
        baselineEvaluation.summary,
        null,
        [],
        settings,
        evaluatedConfigurations,
        "invalid-weights",
        invalidReasons,
        baseline.budget.totalBudget,
      ),
      evaluatedConfigurations,
      iterations,
      limitReason: "invalid-weights",
      reasons: invalidReasons,
    };
  }

  let currentEvaluation = baselineEvaluation;
  const acceptedActions: OptimizationAction[] = [];
  let limitHit = false;

  if (
    settings.objective === "minimize-cost" &&
    currentEvaluation.summary.constraintsSatisfied
  ) {
    limitReason = "baseline-already-minimum-cost";
  } else if (maxIterations > 0) {
    for (let iteration = 0; iteration < maxIterations; iteration += 1) {
      if (evaluatedConfigurations >= maxEvaluations) {
        limitReason = "max-evaluations";
        break;
      }
      let bestPick: IterationPick | null = null;
      const currentFeasible = currentEvaluation.summary.constraintsSatisfied;
      const currentScore = currentEvaluation.summary.objectiveScore;
      for (let actionIndex = 0; actionIndex < actions.length; actionIndex += 1) {
        if (evaluatedConfigurations >= maxEvaluations) {
          limitReason = "max-evaluations";
          limitHit = true;
          break;
        }
        const action = actions[actionIndex];
        if (action === undefined) {
          continue;
        }
        const candidateConfig = applyOptimizationAction(currentEvaluation.config, action);
        if (candidateConfig === null) {
          continue;
        }
        const evaluation = evaluateCandidate(candidateConfig, settings);
        evaluatedConfigurations += 1;
        onProgress?.({ evaluatedConfigurations, maxEvaluations, iterations, maxIterations });
        if (!evaluation.summary.constraintsSatisfied) {
          continue;
        }
        const improves = currentFeasible
          ? evaluation.summary.objectiveScore > currentScore + F
          : true;
        if (!improves) {
          continue;
        }
        if (bestPick === null) {
          bestPick = { action, actionIndex, evaluation };
          continue;
        }
        const candidateScore = bestPick.evaluation.summary.objectiveScore;
        const candidateCost = bestPick.evaluation.summary.cost.totalCost;
        if (
          evaluation.summary.objectiveScore > candidateScore + F ||
          (Math.abs(evaluation.summary.objectiveScore - candidateScore) <= F &&
            (evaluation.summary.cost.totalCost < candidateCost - F ||
              (Math.abs(evaluation.summary.cost.totalCost - candidateCost) <= F &&
                actionIndex < bestPick.actionIndex)))
        ) {
          bestPick = { action, actionIndex, evaluation };
        }
      }
      if (limitHit) {
        break;
      }
      if (bestPick === null) {
        limitReason = currentFeasible
          ? "no-improving-feasible-candidate"
          : "no-feasible-neighbor";
        break;
      }
      currentEvaluation = bestPick.evaluation;
      acceptedActions.push(bestPick.action);
      iterations += 1;
      onProgress?.({ evaluatedConfigurations, maxEvaluations, iterations, maxIterations });
    }
    if (iterations >= maxIterations && limitReason === null) {
      limitReason = "max-iterations";
    }
  } else if (maxIterations === 0) {
    limitReason = "max-iterations";
  }

  const feasible = currentEvaluation.summary.constraintsSatisfied;
  if (!feasible) {
    reasons.push(
      baselineEvaluation.summary.violations.length > 0
        ? `No candidate configuration satisfied the constraints. ${baselineEvaluation.summary.violations.join(" ")}`
        : "No feasible candidate configuration was found by the greedy search within the evaluation limits.",
    );
    if (limitReason === "max-iterations") {
      reasons.push("The iteration limit was reached before feasibility was established.");
    }
    if (limitReason === "max-evaluations") {
      reasons.push("The evaluation limit was reached before feasibility was established.");
    }
    return {
      status: "no-feasible-solution",
      objective: settings.objective,
      optimality: "best-found-not-global-proof",
      baseline,
      best: null,
      baselineSummary: baselineEvaluation.summary,
      bestSummary: null,
      actions: [],
      improvements: [],
      explanation: buildExplanation(
        "no-feasible-solution",
        baselineEvaluation.summary,
        null,
        [],
        settings,
        evaluatedConfigurations,
        limitReason,
        reasons,
        baseline.budget.totalBudget,
      ),
      evaluatedConfigurations,
      iterations,
      limitReason,
      reasons,
    };
  }

  const best = currentEvaluation.config;
  const bestSummary = currentEvaluation.summary;
  const improvements = buildImprovements(baselineEvaluation.summary, bestSummary);
  const explanation = buildExplanation(
    "feasible",
    baselineEvaluation.summary,
    bestSummary,
    acceptedActions,
    settings,
    evaluatedConfigurations,
    limitReason,
    reasons,
    best.budget.totalBudget,
  );

  return {
    status: "feasible",
    objective: settings.objective,
    optimality: "best-found-not-global-proof",
    baseline,
    best,
    baselineSummary: baselineEvaluation.summary,
    bestSummary,
    actions: acceptedActions,
    improvements,
    explanation,
    evaluatedConfigurations,
    iterations,
    limitReason,
    reasons,
  };
}

