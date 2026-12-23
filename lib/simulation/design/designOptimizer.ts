/**
 * Constraint-aware design optimization (Phase 9).
 *
 * Strategy
 * --------
 * Deterministic greedy hill-climbing with local-search actions:
 * 1. Start from the user's immutable design (never overwritten automatically).
 * 2. Generate a finite ordered action set:
 *    - add satellite templates (satellite population / orbital planes),
 *    - phase-shifted copies of existing satellites (redundancy / plane distribution),
 *    - add candidate ground stations at deterministic sites (placement),
 *    - rotate RAAN / change inclination of existing satellites (orbital configuration),
 *    - increase node communication capacity (+200 Mbps steps),
 *    - remove satellites / ground stations (cost efficiency and pruning).
 *    These reuse the Phase 5 candidate generator and action applicator.
 * 3. Evaluate each candidate in an isolated engine with the real orbital,
 *    visibility, network, capacity, resilience, and selected disruption models.
 * 4. Reject candidates that violate structural, budget, count, capacity, or
 *    performance constraints.
 * 5. Accept one best improving feasible action per iteration and repeat until
 *    no improvement, an evaluation limit, or an iteration limit.
 *
 * The result is explicitly "best-found-not-global-proof": the heuristic does
 * not prove global optimality. Every improvement is measured, not predicted.
 */

import { validateResilienceWeights } from "@/lib/simulation/analysis/defaults";
import { calculateInfrastructureCost, cloneInfrastructureConfiguration, validateConfigurationStructure } from "@/lib/simulation/analysis/configuration";
import { evaluateConfigurationAtTimes } from "@/lib/simulation/analysis/evaluation";
import {
  applyOptimizationAction,
  createDefaultCandidateSet,
  generateCandidateActions,
} from "@/lib/simulation/optimization/candidates";
import { degToRad, normalizeAngleRad, radToDeg } from "@/lib/simulation/shared/units";
import { createConfiguredSatellite } from "@/lib/simulation/space/satellites";
import type {
  InfrastructureConfiguration,
  OptimizationAction,
  OptimizationCandidateSet,
} from "@/types/analysis";
import type {
  DesignOptimizationActionSummary,
  DesignOptimizationResult,
  DesignOptimizationSettings,
  DesignOptimizationSummary,
  DesignPerformanceSummary,
  EngineeringDesign,
} from "@/types/design";
import type { SatelliteDefinition } from "@/types/space";
import { DESIGN_OPTIMIZATION_RESULT_NOTE } from "./designOptimizerText";
import {
  DESIGN_OBJECTIVE_FORMULAS,
  DESIGN_OBJECTIVE_LABELS,
  cloneDesign,
  designToConfiguration,
  totalConfiguredCapacityMbps,
  validateDesignBeforeEvaluation,
  withConfiguration,
} from "./designConfig";
import {
  assessDesignObjectives,
  formatFractionPercent,
  objectiveValuesFromPerformance,
} from "./designObjectives";
import {
  buildPerformanceSummary,
  buildPreEvaluationChecks,
  buildSampleSummary,
} from "./designEvaluation";
import { runSelectedDesignDisruptions } from "./designDisruptions";

const F = 1e-9;
const MAX_EVALUATIONS_HARD_LIMIT = 500;
const MAX_ITERATIONS_HARD_LIMIT = 20;

export const DEFAULT_DESIGN_OPTIMIZATION_LIMITS = Object.freeze({
  maxEvaluations: 80,
  maxIterations: 4,
});

type DesignOptimizationAction =
  | OptimizationAction
  | { kind: "remove-satellite"; satelliteId: string; label: string }
  | { kind: "remove-ground-station"; groundStationId: string; label: string };

export interface DesignOptimizerProgress {
  evaluatedConfigurations: number;
  maxEvaluations: number;
  iterations: number;
  maxIterations: number;
}

interface CandidateEvaluation {
  config: InfrastructureConfiguration;
  summary: DesignOptimizationSummary;
  score: number | null;
  feasible: boolean;
  violationCount: number;
}

function normalizeTimes(times: readonly number[], fallback: readonly number[]): number[] {
  const raw = (times.length > 0 ? times : fallback)
    .filter((time) => Number.isFinite(time) && time >= 0)
    .map((time) => Math.round(time * 1e6) / 1e6);
  const unique = [...new Set(raw)].sort((left, right) => left - right);
  return unique.length > 0 ? unique : [0];
}

function objectiveScoreFromAssessment(
  design: EngineeringDesign,
  performance: DesignPerformanceSummary,
): { score: number | null; normalizedValues: ReturnType<typeof objectiveValuesFromPerformance> } {
  const values = objectiveValuesFromPerformance(design, performance);
  const assessment = assessDesignObjectives(design, values);
  return { score: assessment.score, normalizedValues: values };
}

function emptySummary(
  config: InfrastructureConfiguration,
  violations: string[],
): DesignOptimizationSummary {
  const cost = calculateInfrastructureCost(config);
  const capacity = config.satellites.reduce((sum, satellite) => sum + satellite.communicationCapacityMbps, 0) +
    config.groundStations.reduce((sum, station) => sum + station.communicationCapacityMbps, 0);
  return {
    cost,
    totalCost: cost.totalCost,
    coverage: null,
    connectivity: null,
    servedDemandFraction: null,
    averageResilienceScore: null,
    averagePostDisruptionResilience: null,
    worstPostDisruptionResilience: null,
    satelliteCount: config.satellites.length,
    groundStationCount: config.groundStations.length,
    totalConfiguredCapacityMbps: capacity,
    objectiveScore: null,
    constraintsSatisfied: false,
    violations,
    activeLinksAtFirstSample: null,
  };
}

function evaluateCandidate(
  baselineDesign: EngineeringDesign,
  evaluationDesign: EngineeringDesign,
  configInput: InfrastructureConfiguration,
  objective: DesignOptimizationSettings["objective"],
  options: {
    times: number[];
    runDisruptions: boolean;
    weightViolation: string | null;
  },
): CandidateEvaluation {
  const config = cloneInfrastructureConfiguration(configInput);
  void baselineDesign;
  const candidateDesign = withConfiguration(evaluationDesign, config);
  const designStructureViolations = validateDesignBeforeEvaluation(candidateDesign).violations;
  const violations = [...designStructureViolations];
  const weightValidation = validateResilienceWeights(candidateDesign.evaluation.resilienceWeights);
  if (!weightValidation.valid) {
    violations.push(weightValidation.reason ?? "Resilience weights are invalid.");
  }
  if (options.weightViolation !== null) {
    violations.push(options.weightViolation);
  }
  const structure = validateConfigurationStructure(config, {
    maxSatellites: candidateDesign.budget.maxSatellites,
    maxGroundStations: candidateDesign.budget.maxGroundStations,
  });
  for (const violation of structure.violations) {
    if (!violations.includes(violation)) violations.push(violation);
  }
  if (violations.length > 0) {
    return {
      config,
      summary: emptySummary(config, violations),
      score: null,
      feasible: false,
      violationCount: violations.length,
    };
  }

  let samples;
  try {
    samples = evaluateConfigurationAtTimes(config, options.times, {
      weights: candidateDesign.evaluation.resilienceWeights,
      coverage: {
        minimumElevationDeg: candidateDesign.evaluation.coverageMinimumElevationDeg,
        samplingStepDeg: candidateDesign.evaluation.coverageSamplingStepDeg,
        definition: candidateDesign.objectives.coverageDefinition,
        region: "global",
      },
    });
  } catch (error) {
    const message = `Simulation evaluation failed: ${error instanceof Error ? error.message : String(error)}`;
    return {
      config,
      summary: emptySummary(config, [message]),
      score: null,
      feasible: false,
      violationCount: 1,
    };
  }

  const sampleSummaries = samples.map((sample) => buildSampleSummary(candidateDesign, sample));
  const hasDisruptions = options.runDisruptions && candidateDesign.disruptions.length > 0;
  const disruptions = hasDisruptions ? runSelectedDesignDisruptions(candidateDesign) : [];
  const performance = buildPerformanceSummary(sampleSummaries, disruptions, candidateDesign, null);
  const { score, normalizedValues } = objectiveScoreFromAssessment(candidateDesign, performance);

  const constraints = candidateDesign.constraints;
  if (constraints.minGeographicCoverage > 0) {
    if (
      performance.averageCoverage === null ||
      performance.averageCoverage < constraints.minGeographicCoverage - F
    ) {
      violations.push(
        `Minimum geographic coverage ${formatFractionPercent(constraints.minGeographicCoverage)} is not met (measured ${formatFractionPercent(performance.averageCoverage)}).`,
      );
    }
  }
  if (constraints.minNetworkConnectivity > 0) {
    if (
      performance.averageConnectivity === null ||
      performance.averageConnectivity < constraints.minNetworkConnectivity - F
    ) {
      violations.push(
        `Minimum network connectivity ${formatFractionPercent(constraints.minNetworkConnectivity)} is not met (measured ${formatFractionPercent(performance.averageConnectivity)}).`,
      );
    }
  }
  if (constraints.minResilience > 0) {
    if (
      performance.averageResilienceScore === null ||
      performance.averageResilienceScore < constraints.minResilience - F
    ) {
      violations.push(
        `Minimum resilience ${constraints.minResilience.toFixed(2)} is not met (measured ${performance.averageResilienceScore === null ? "not measurable" : performance.averageResilienceScore.toFixed(2)}).`,
      );
    }
  }
  if (constraints.minPerformanceAfterDisruption > 0) {
    if (candidateDesign.disruptions.length === 0) {
      violations.push("A post-disruption resilience target is set, but no disruption tests are selected.");
    } else if (
      performance.averagePostDisruptionResilience === null ||
      performance.averagePostDisruptionResilience < constraints.minPerformanceAfterDisruption - F
    ) {
      violations.push(
        `Minimum post-disruption resilience ${constraints.minPerformanceAfterDisruption.toFixed(2)} is not met (measured ${performance.averagePostDisruptionResilience === null ? "not measurable" : performance.averagePostDisruptionResilience.toFixed(2)}).`,
      );
    }
  }

  if (
    objective === "coverage" &&
    performance.averageCoverage === null
  ) {
    violations.push("Objective metric unavailable: geographic coverage could not be measured.");
  }
  if (objective === "connectivity" && performance.averageConnectivity === null) {
    violations.push("Objective metric unavailable: connectivity could not be measured.");
  }
  if (objective === "capacity" && performance.averageServedDemandFraction === null) {
    violations.push("Objective metric unavailable: served demand could not be measured (offered demand is zero).");
  }
  if (objective === "resilience" && normalizedValues.resilience === null) {
    violations.push("Objective metric unavailable: resilience could not be measured.");
  }
  if (objective === "balanced") {
    const positiveMetrics = assessDesignObjectives(candidateDesign, normalizedValues).metrics.filter(
      (metric) => metric.weight > 0,
    );
    if (positiveMetrics.some((metric) => metric.value === null)) {
      violations.push("Balanced objective unavailable: at least one weighted objective could not be measured.");
    }
  }

  const cost = calculateInfrastructureCost(config);
  const capacity = totalConfiguredCapacityMbps({
    satellites: config.satellites,
    groundStations: config.groundStations,
  });
  const summary: DesignOptimizationSummary = {
    cost,
    totalCost: cost.totalCost,
    coverage: performance.averageCoverage,
    connectivity: performance.averageConnectivity,
    servedDemandFraction: performance.averageServedDemandFraction,
    averageResilienceScore: performance.averageResilienceScore,
    averagePostDisruptionResilience: performance.averagePostDisruptionResilience,
    worstPostDisruptionResilience: performance.worstPostDisruptionResilience,
    satelliteCount: config.satellites.length,
    groundStationCount: config.groundStations.length,
    totalConfiguredCapacityMbps: capacity.total,
    objectiveScore: score,
    constraintsSatisfied: violations.length === 0,
    violations,
    activeLinksAtFirstSample: sampleSummaries[0]?.activeLinks ?? null,
  };
  return {
    config,
    summary,
    score,
    feasible: violations.length === 0,
    violationCount: violations.length,
  };
}

function makePhaseShiftedCopy(
  source: SatelliteDefinition,
  id: string,
  phaseShiftRad: number,
): SatelliteDefinition {
  return createConfiguredSatellite(id, {
    name: `${source.name} phased copy`,
    category: source.category,
    orbit: {
      ...source.orbit,
      meanAnomalyAtEpochRad: normalizeAngleRad(source.orbit.meanAnomalyAtEpochRad + phaseShiftRad),
    },
    communicationRangeMeters: source.communicationRangeMeters,
    communicationCapacityMbps: source.communicationCapacityMbps,
    powerCapacityWh: source.powerCapacityWh,
    powerConsumptionRateWatts: source.powerConsumptionRateWatts,
    powerGenerationRateWatts: source.powerGenerationRateWatts,
    operationalPowerThresholdWh: source.operationalPowerThresholdWh,
  });
}

/** Build the deterministic finite action set for a design. */
export function buildDesignCandidateActions(
  baseline: InfrastructureConfiguration,
): DesignOptimizationAction[] {
  const candidateSet: OptimizationCandidateSet = createDefaultCandidateSet(baseline, {
    includeOrbitAdjustments: true,
    includeCapacityUpgrades: true,
  });
  const existingSatelliteIds = new Set(baseline.satellites.map((satellite) => satellite.id));

  // Phase-shifted copies of existing user satellites (not of generated phase copies).
  // Each source can be copied once (deterministic id) to keep the action set finite.
  const phaseCopies: SatelliteDefinition[] = [];
  const sortedSatellites = [...baseline.satellites].sort((left, right) => left.id.localeCompare(right.id));
  for (const satellite of sortedSatellites) {
    if (satellite.id.startsWith("opt-phase-")) continue;
    const id = `opt-phase-${satellite.id}`;
    if (existingSatelliteIds.has(id)) continue;
    existingSatelliteIds.add(id);
    phaseCopies.push(makePhaseShiftedCopy(satellite, id, degToRad(60)));
  }
  candidateSet.satellites = [...(candidateSet.satellites ?? []), ...phaseCopies.slice(0, 4)];

  // Additional local orbit adjustments: shift orbital phase for up to six
  // satellites and rotate RAAN for satellites 4-6 (1-3 already come from the
  // default candidate set).
  const extraAdjustments = sortedSatellites.slice(0, 6).flatMap((satellite, index) => {
    const adjustments: {
      satelliteId: string;
      label: string;
      raanDeg?: number;
      meanAnomalyDeg?: number;
    }[] = [
      {
        satelliteId: satellite.id,
        label: `${satellite.name}: shift orbital phase +60°`,
        meanAnomalyDeg: radToDeg(satellite.orbit.meanAnomalyAtEpochRad) + 60,
      },
    ];
    if (index >= 3) {
      adjustments.push({
        satelliteId: satellite.id,
        label: `${satellite.name}: rotate RAAN +30° (plane spread)`,
        raanDeg: radToDeg(satellite.orbit.raanRad) + 30,
      });
    }
    return adjustments;
  });
  candidateSet.orbitAdjustments = [...(candidateSet.orbitAdjustments ?? []), ...extraAdjustments];

  const actions: DesignOptimizationAction[] = generateCandidateActions(baseline, candidateSet);

  // Removal actions for pruning and cost efficiency. Added last so upgrades are preferred on ties.
  for (const satellite of sortedSatellites) {
    actions.push({
      kind: "remove-satellite",
      satelliteId: satellite.id,
      label: `Remove satellite ${satellite.name}`,
    });
  }
  for (const station of [...baseline.groundStations].sort((left, right) => left.id.localeCompare(right.id))) {
    actions.push({
      kind: "remove-ground-station",
      groundStationId: station.id,
      label: `Remove ground station ${station.name}`,
    });
  }
  return actions;
}

function actionRank(action: DesignOptimizationAction, objective: string): number {
  if (objective === "cost-efficiency") {
    // Additions increase cost and cannot improve cost efficiency. The caller
    // uses a removal-only action set when the baseline is already feasible.
    switch (action.kind) {
      case "remove-ground-station":
        return 0;
      case "remove-satellite":
        return 1;
      case "adjust-orbit":
        return 2;
      case "add-satellite":
        return 3;
      case "add-ground-station":
        return 4;
      case "increase-capacity":
        return 5;
      case "change-demand":
      default:
        return 6;
    }
  }
  switch (objective) {
    case "capacity":
      switch (action.kind) {
        case "increase-capacity":
          return 0;
        case "add-satellite":
          return 1;
        case "add-ground-station":
          return 2;
        case "adjust-orbit":
          return 3;
        default:
          return 5;
      }
    case "coverage":
    case "connectivity":
    case "resilience":
    case "balanced":
    default:
      switch (action.kind) {
        case "add-satellite":
          return 0;
        case "add-ground-station":
          return 1;
        case "adjust-orbit":
          return 2;
        case "increase-capacity":
          return 3;
        default:
          return 5;
      }
  }
}

function orderActions(
  actions: DesignOptimizationAction[],
  objective: string,
): DesignOptimizationAction[] {
  return actions
    .map((action, index) => ({ action, index }))
    .sort((left, right) => {
      const rankDelta = actionRank(left.action, objective) - actionRank(right.action, objective);
      if (rankDelta !== 0) return rankDelta;
      return left.index - right.index;
    })
    .map((entry) => entry.action);
}

function applyDesignAction(
  config: InfrastructureConfiguration,
  action: DesignOptimizationAction,
): InfrastructureConfiguration | null {
  if (action.kind === "remove-satellite") {
    if (!config.satellites.some((satellite) => satellite.id === action.satelliteId)) return null;
    return {
      ...config,
      satellites: config.satellites
        .filter((satellite) => satellite.id !== action.satelliteId)
        .map((satellite) => ({ ...satellite, orbit: { ...satellite.orbit } })),
      groundStations: config.groundStations.map((station) => ({
        ...station,
        visibleSatelliteIds: [],
        activeLinkIds: [],
      })),
      demandByNodeKey: { ...config.demandByNodeKey },
      failedLinkIds: [...config.failedLinkIds],
      budget: { ...config.budget },
    };
  }
  if (action.kind === "remove-ground-station") {
    if (!config.groundStations.some((station) => station.id === action.groundStationId)) return null;
    const removedKey = `ground-station:${action.groundStationId}`;
    const demandByNodeKey = { ...config.demandByNodeKey };
    delete demandByNodeKey[removedKey];
    return {
      ...config,
      satellites: config.satellites.map((satellite) => ({ ...satellite, orbit: { ...satellite.orbit } })),
      groundStations: config.groundStations
        .filter((station) => station.id !== action.groundStationId)
        .map((station) => ({ ...station, visibleSatelliteIds: [], activeLinkIds: [] })),
      demandByNodeKey,
      failedLinkIds: [...config.failedLinkIds],
      budget: { ...config.budget },
    };
  }
  const next = applyOptimizationAction(config, action);
  if (next === null) return null;
  return next;
}

function summarizeAction(action: DesignOptimizationAction): DesignOptimizationActionSummary {
  switch (action.kind) {
    case "add-satellite":
      return { kind: "add-satellite", label: action.label, targetId: action.satellite.id };
    case "add-ground-station":
      return { kind: "add-ground-station", label: action.label, targetId: action.groundStation.id };
    case "adjust-orbit":
      return { kind: "adjust-orbit", label: action.adjustment.label, targetId: action.adjustment.satelliteId };
    case "increase-capacity":
      return { kind: "increase-capacity", label: action.label, targetId: action.node.id };
    case "change-demand":
      return { kind: "change-demand", label: action.label, targetId: action.node.id };
    case "remove-satellite":
      return { kind: "remove-satellite", label: action.label, targetId: action.satelliteId };
    case "remove-ground-station":
      return { kind: "remove-ground-station", label: action.label, targetId: action.groundStationId };
  }
}

function configFingerprint(config: InfrastructureConfiguration): string {
  const satellites = config.satellites
    .map((satellite) => JSON.stringify(satellite))
    .sort();
  const stations = config.groundStations
    .map((station) =>
      JSON.stringify([
        station.id,
        station.name,
        station.latitudeRad,
        station.longitudeRad,
        station.altitudeMeters,
        station.minimumElevationRad,
        station.communicationRangeMeters,
        station.communicationCapacityMbps,
        station.status,
      ]),
    )
    .sort();
  return `${satellites.join("|")}#${stations.join("|")}#${JSON.stringify(config.demandByNodeKey)}`;
}

function buildImprovements(
  baseline: DesignOptimizationSummary,
  best: DesignOptimizationSummary,
): DesignOptimizationResult["improvements"] {
  const rows: { metric: string; before: number | null; after: number | null }[] = [
    { metric: "Average target-region coverage", before: baseline.coverage, after: best.coverage },
    { metric: "Average connectivity", before: baseline.connectivity, after: best.connectivity },
    {
      metric: "Average served demand fraction",
      before: baseline.servedDemandFraction,
      after: best.servedDemandFraction,
    },
    {
      metric: "Average resilience score",
      before: baseline.averageResilienceScore,
      after: best.averageResilienceScore,
    },
    {
      metric: "Average post-disruption resilience",
      before: baseline.averagePostDisruptionResilience,
      after: best.averagePostDisruptionResilience,
    },
    {
      metric: "Worst post-disruption resilience",
      before: baseline.worstPostDisruptionResilience,
      after: best.worstPostDisruptionResilience,
    },
    { metric: "Total simulated cost", before: baseline.totalCost, after: best.totalCost },
    { metric: "Satellite count", before: baseline.satelliteCount, after: best.satelliteCount },
    {
      metric: "Ground station count",
      before: baseline.groundStationCount,
      after: best.groundStationCount,
    },
    {
      metric: "Total configured capacity (Mbps)",
      before: baseline.totalConfiguredCapacityMbps,
      after: best.totalConfiguredCapacityMbps,
    },
  ];
  return rows
    .filter((row) => row.before !== row.after)
    .map((row) => ({
      ...row,
      delta: row.before === null || row.after === null ? null : row.after - row.before,
    }));
}

function buildTradeoffs(
  baseline: DesignOptimizationSummary,
  best: DesignOptimizationSummary,
  objectiveLabel: string,
): string[] {
  const notes: string[] = [];
  const costChange = best.totalCost - baseline.totalCost;
  const coverageChange =
    baseline.coverage !== null && best.coverage !== null ? best.coverage - baseline.coverage : null;
  const connectivityChange =
    baseline.connectivity !== null && best.connectivity !== null
      ? best.connectivity - baseline.connectivity
      : null;
  const resilienceChange =
    baseline.averageResilienceScore !== null && best.averageResilienceScore !== null
      ? best.averageResilienceScore - baseline.averageResilienceScore
      : null;
  const servedChange =
    baseline.servedDemandFraction !== null && best.servedDemandFraction !== null
      ? best.servedDemandFraction - baseline.servedDemandFraction
      : null;

  if (costChange > 0.01) {
    notes.push(
      `Simulated cost increased by ${costChange.toFixed(0)} relative units to improve the selected objective (${objectiveLabel}). The design uses more of its budget.`,
    );
  } else if (costChange < -0.01) {
    notes.push(
      `Simulated cost decreased by ${Math.abs(costChange).toFixed(0)} relative units. Check the individual performance metrics: lower cost may come with lower coverage, connectivity, resilience, or capacity.`,
    );
  }
  const improvements: string[] = [];
  const regressions: string[] = [];
  if (coverageChange !== null && Math.abs(coverageChange) > 0.001) {
    (coverageChange > 0 ? improvements : regressions).push(
      `coverage ${coverageChange > 0 ? "+" : ""}${(coverageChange * 100).toFixed(1)} pp`,
    );
  }
  if (connectivityChange !== null && Math.abs(connectivityChange) > 0.001) {
    (connectivityChange > 0 ? improvements : regressions).push(
      `connectivity ${connectivityChange > 0 ? "+" : ""}${(connectivityChange * 100).toFixed(1)} pp`,
    );
  }
  if (resilienceChange !== null && Math.abs(resilienceChange) > 0.01) {
    (resilienceChange > 0 ? improvements : regressions).push(
      `resilience ${resilienceChange > 0 ? "+" : ""}${resilienceChange.toFixed(2)}`,
    );
  }
  if (servedChange !== null && Math.abs(servedChange) > 0.001) {
    (servedChange > 0 ? improvements : regressions).push(
      `served demand ${servedChange > 0 ? "+" : ""}${(servedChange * 100).toFixed(1)} pp`,
    );
  }
  if (improvements.length > 0 || regressions.length > 0) {
    notes.push(
      `Measured changes: ${improvements.length > 0 ? improvements.join(", ") : "no objective metric improved"}; ${regressions.length > 0 ? `tradeoffs: ${regressions.join(", ")}` : "no listed metric decreased"}.`,
    );
  }
  notes.push(
    `The selected objective (${objectiveLabel}) decides which candidates count as improvements. A different objective or constraint set can produce a different best-found design.`,
  );
  return notes;
}

function failureExplanation(
  status: "baseline-invalid" | "no-feasible-solution",
  baselineSummary: DesignOptimizationSummary,
  evaluatedConfigurations: number,
  maxEvaluations: number,
  maxIterations: number,
  limitReason: string | null,
  reasons: string[],
  objectiveLabel: string,
): string[] {
  const explanation: string[] = [];
  if (status === "baseline-invalid") {
    explanation.push("Optimization did not start because the baseline design failed validation.");
    explanation.push(...reasons);
    return explanation;
  }
  explanation.push(
    `No feasible configuration was found within ${evaluatedConfigurations} evaluated candidate configuration(s) for objective ${objectiveLabel}.`,
  );
  if (baselineSummary.violations.length > 0) {
    explanation.push(`Baseline constraint issues: ${baselineSummary.violations.join(" ")}`);
  }
  if (reasons.length > 0) explanation.push(reasons[0]!);
  if (limitReason === "max-evaluations") {
    explanation.push(`The evaluation limit (${maxEvaluations}) was reached before a feasible candidate was found.`);
  } else if (limitReason === "max-iterations") {
    explanation.push(`The iteration limit (${maxIterations}) was reached before a feasible candidate was found.`);
  }
  explanation.push(DESIGN_OPTIMIZATION_RESULT_NOTE);
  return explanation;
}

/**
 * Run deterministic, constraint-aware design optimization.
 * The input design and the active simulation are never mutated; the caller must
 * explicitly apply the returned best design if desired.
 */
export function optimizeDesign(
  designInput: EngineeringDesign,
  settingsInput: Partial<DesignOptimizationSettings> = {},
  onProgress?: (progress: DesignOptimizerProgress) => void,
): DesignOptimizationResult {
  const baselineDesign = cloneDesign(designInput);
  const objective = settingsInput.objective ?? baselineDesign.objectives.primary;
  const objectiveLabel = DESIGN_OBJECTIVE_LABELS[objective];
  const maxEvaluations = Math.max(
    1,
    Math.min(MAX_EVALUATIONS_HARD_LIMIT, Math.floor(settingsInput.maxEvaluations ?? DEFAULT_DESIGN_OPTIMIZATION_LIMITS.maxEvaluations)),
  );
  const maxIterations = Math.max(
    0,
    Math.min(MAX_ITERATIONS_HARD_LIMIT, Math.floor(settingsInput.maxIterations ?? DEFAULT_DESIGN_OPTIMIZATION_LIMITS.maxIterations)),
  );
  const times = normalizeTimes(
    settingsInput.evaluationTimesSeconds ?? baselineDesign.evaluation.evaluationTimesSeconds,
    baselineDesign.evaluation.evaluationTimesSeconds,
  );
  const evaluationDesign: EngineeringDesign = cloneDesign({
    ...baselineDesign,
    objectives: {
      ...baselineDesign.objectives,
      primary: objective,
      ...(settingsInput.targetRegions !== undefined
        ? { targetRegions: [...settingsInput.targetRegions] }
        : {}),
    },
  });
  const baselineConfig = designToConfiguration(baselineDesign);
  const rationale: string[] = [];
  const startValidation = validateDesignBeforeEvaluation(baselineDesign);
  const baselineResult = evaluateCandidate(
    baselineDesign,
    evaluationDesign,
    baselineConfig,
    objective,
    {
      times,
      runDisruptions: true,
      weightViolation: validateResilienceWeights(evaluationDesign.evaluation.resilienceWeights).valid
        ? null
        : validateResilienceWeights(evaluationDesign.evaluation.resilienceWeights).reason ??
          "Resilience weights are invalid.",
    },
  );
  let evaluatedConfigurations = 1;
  let iterations = 0;
  let limitReason: string | null = null;
  const reasons: string[] = [];
  onProgress?.({ evaluatedConfigurations, maxEvaluations, iterations, maxIterations });

  if (!startValidation.valid) {
    limitReason = "baseline-invalid";
    reasons.push(...startValidation.violations);
    return {
      optimality: "best-found-not-global-proof",
      strategy: DESIGN_OPTIMIZATION_RESULT_NOTE,
      objective,
      objectiveLabel,
      baselineDesign,
      bestDesign: null,
      baselineSummary: baselineResult.summary,
      bestSummary: null,
      baselineScore: baselineResult.score,
      bestScore: null,
      actions: [],
      improvements: [],
      tradeoffs: [],
      evaluatedConfigurations,
      iterations,
      limitReason,
      reasons,
      explanation: failureExplanation(
        "baseline-invalid",
        baselineResult.summary,
        evaluatedConfigurations,
        maxEvaluations,
        maxIterations,
        limitReason,
        reasons,
        objectiveLabel,
      ),
      constraintsSatisfied: false,
    };
  }

  const seenConfigs = new Set<string>([configFingerprint(baselineConfig)]);
  const acceptedActions: DesignOptimizationActionSummary[] = [];
  let current = baselineResult;

  if (maxIterations > 0) {
    for (let iteration = 0; iteration < maxIterations; iteration += 1) {
      if (evaluatedConfigurations >= maxEvaluations) {
        limitReason = "max-evaluations";
        break;
      }
      const allActions = buildDesignCandidateActions(current.config);
      // For cost efficiency with a feasible baseline, only removals can improve
      // the objective; additions increase cost. Keep free orbit changes out of
      // the removal-only set to stay within small evaluation budgets.
      const objectiveActions =
        objective === "cost-efficiency" && current.feasible
          ? allActions.filter(
              (action) =>
                action.kind === "remove-satellite" || action.kind === "remove-ground-station",
            )
          : allActions;
      const actions = orderActions(objectiveActions, objective);
      let bestPick: { action: DesignOptimizationAction; actionIndex: number; evaluation: CandidateEvaluation } | null =
        null;
      let hitLimit = false;
      for (let actionIndex = 0; actionIndex < actions.length; actionIndex += 1) {
        if (evaluatedConfigurations >= maxEvaluations) {
          limitReason = "max-evaluations";
          hitLimit = true;
          break;
        }
        const action = actions[actionIndex];
        if (action === undefined) continue;
        const nextConfig = applyDesignAction(current.config, action);
        if (nextConfig === null) continue;
        const nextFingerprint = configFingerprint(nextConfig);
        if (seenConfigs.has(nextFingerprint)) continue;
        seenConfigs.add(nextFingerprint);
        const evaluation = evaluateCandidate(
          baselineDesign,
          evaluationDesign,
          nextConfig,
          objective,
          { times, runDisruptions: true, weightViolation: null },
        );
        evaluatedConfigurations += 1;
        onProgress?.({ evaluatedConfigurations, maxEvaluations, iterations, maxIterations });

        const currentFeasible = current.feasible;
        let improves = false;
        if (currentFeasible) {
          improves = evaluation.feasible && (evaluation.score ?? -Infinity) > (current.score ?? -Infinity) + F;
        } else if (evaluation.feasible) {
          improves = true;
        } else {
          // Step toward feasibility: prefer fewer violations; if the count is
          // unchanged, accept a measured objective improvement so the search
          // can climb to a feasible region in more than one move.
          const currentScore = current.score ?? -Infinity;
          const evaluationScore = evaluation.score ?? -Infinity;
          improves =
            evaluation.violationCount < current.violationCount ||
            (evaluation.violationCount === current.violationCount &&
              evaluationScore > currentScore + F);
        }
        if (!improves) continue;
        let betterThanBest = false;
        if (bestPick === null) {
          betterThanBest = true;
        } else {
          const candidate = bestPick.evaluation;
          const candidateScore = candidate.score ?? -Infinity;
          const evaluationScore = evaluation.score ?? -Infinity;
          if (evaluation.feasible !== candidate.feasible) {
            betterThanBest = evaluation.feasible;
          } else if (Math.abs(evaluationScore - candidateScore) > F) {
            betterThanBest = evaluationScore > candidateScore;
          } else if (Math.abs(evaluation.summary.totalCost - candidate.summary.totalCost) > F) {
            betterThanBest = evaluation.summary.totalCost < candidate.summary.totalCost;
          } else if (evaluation.violationCount !== candidate.violationCount) {
            betterThanBest = evaluation.violationCount < candidate.violationCount;
          } else {
            betterThanBest = actionIndex < bestPick.actionIndex;
          }
        }
        if (betterThanBest) {
          bestPick = { action, actionIndex, evaluation };
        }
      }
      if (bestPick === null) {
        if (hitLimit) break;
        limitReason = current.feasible ? "no-improving-feasible-candidate" : "no-feasible-neighbor";
        break;
      }
      // Accept the best candidate found even when the evaluation limit ended
      // the sweep early; it is still a measured, feasible improvement.
      current = bestPick.evaluation;
      acceptedActions.push(summarizeAction(bestPick.action));
      iterations += 1;
      onProgress?.({ evaluatedConfigurations, maxEvaluations, iterations, maxIterations });
      if (hitLimit) break;
    }
    if (iterations >= maxIterations && limitReason === null) {
      limitReason = "max-iterations";
    }
  } else {
    limitReason = "max-iterations";
  }

  if (!current.feasible) {
    reasons.push(
      current.summary.violations.length > 0
        ? `No feasible candidate configuration satisfied the constraints. ${current.summary.violations.join(" ")}`
        : "No feasible candidate configuration was found by the deterministic greedy search within the limits.",
    );
    onProgress?.({ evaluatedConfigurations, maxEvaluations, iterations, maxIterations });
    return {
      optimality: "best-found-not-global-proof",
      strategy: DESIGN_OPTIMIZATION_RESULT_NOTE,
      objective,
      objectiveLabel,
      baselineDesign,
      bestDesign: null,
      baselineSummary: baselineResult.summary,
      bestSummary: null,
      baselineScore: baselineResult.score,
      bestScore: null,
      actions: [],
      improvements: [],
      tradeoffs: [],
      evaluatedConfigurations,
      iterations,
      limitReason,
      reasons,
      explanation: failureExplanation(
        "no-feasible-solution",
        baselineResult.summary,
        evaluatedConfigurations,
        maxEvaluations,
        maxIterations,
        limitReason,
        reasons,
        objectiveLabel,
      ),
      constraintsSatisfied: false,
    };
  }

  const bestDesign = withConfiguration(baselineDesign, current.config);
  const bestSummary = current.summary;
  const improvements = buildImprovements(baselineResult.summary, bestSummary);
  const tradeoffs = buildTradeoffs(baselineResult.summary, bestSummary, objectiveLabel);
  const explanation: string[] = [];
  if (acceptedActions.length === 0) {
    explanation.push(
      baselineResult.feasible
        ? `The baseline already satisfies all constraints. No candidate improved the selected objective (${objectiveLabel}) within the ${evaluatedConfigurations} evaluated candidate(s) and ${iterations} iteration(s).`
        : "The baseline satisfies the constraints, but no accepted action was applied.",
    );
  } else {
    if (!baselineResult.feasible) {
      explanation.push(
        `The baseline did not satisfy: ${baselineResult.summary.violations.join(" ")} The best-found design satisfies the checked constraints under the same evaluation conditions.`,
      );
    }
    for (const action of acceptedActions) {
      explanation.push(`Accepted change: ${action.label}.`);
    }
    const objectiveBefore = baselineResult.score;
    const objectiveAfter = current.score;
    explanation.push(
      `Selected objective "${objectiveLabel}" value changed from ${objectiveBefore === null ? "not measurable" : objectiveBefore.toFixed(3)} to ${objectiveAfter === null ? "not measurable" : objectiveAfter.toFixed(3)}. Objective formula: ${DESIGN_OBJECTIVE_FORMULAS[objective]}`,
    );
    explanation.push(
      `Simulated cost changed from ${baselineResult.summary.totalCost.toFixed(0)} to ${bestSummary.totalCost.toFixed(0)} relative units; budget limit ${baselineDesign.budget.totalBudget.toFixed(0)}.`,
    );
  }
  explanation.push(DESIGN_OPTIMIZATION_RESULT_NOTE);
  if (limitReason === "max-evaluations") {
    explanation.push(
      `The evaluation limit (${maxEvaluations}) was reached; this is the best feasible configuration found so far.`,
    );
  } else if (limitReason === "max-iterations") {
    explanation.push(
      `The iteration limit (${maxIterations}) was reached; this is the best feasible configuration found so far.`,
    );
  }

  onProgress?.({ evaluatedConfigurations, maxEvaluations, iterations, maxIterations });
  void rationale;
  return {
    optimality: "best-found-not-global-proof",
    strategy: DESIGN_OPTIMIZATION_RESULT_NOTE,
    objective,
    objectiveLabel,
    baselineDesign,
    bestDesign,
    baselineSummary: baselineResult.summary,
    bestSummary,
    baselineScore: baselineResult.score,
    bestScore: current.score,
    actions: acceptedActions,
    improvements,
    tradeoffs,
    evaluatedConfigurations,
    iterations,
    limitReason,
    reasons,
    explanation,
    constraintsSatisfied: current.feasible,
  };
}

/** Structural check reused by the workspace before starting optimization. */
export function describeOptimizationTarget(design: EngineeringDesign): string {
  return DESIGN_OBJECTIVE_LABELS[design.objectives.primary];
}

/** Pre-evaluation gate for optimization: returns violations without running the search. */
export function validateForOptimization(design: EngineeringDesign): string[] {
  return buildPreEvaluationChecks(design)
    .filter((check) => !check.met)
    .map((check) => check.detail);
}

/** Export for tests: exact set of candidate actions generated for a design. */
export function listDesignCandidateActionLabels(design: EngineeringDesign): string[] {
  return buildDesignCandidateActions(designToConfiguration(design)).map(
    (action) => summarizeAction(action).label,
  );
}

/** Export for tests and previews: deterministic removal action helper stays internal. */
export type { DesignOptimizationAction };
