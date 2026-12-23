/**
 * Interactive design evaluation engine (Phase 9).
 *
 * Evaluation process:
 * 1. Validate the configuration structure, counts, budget, and capacity.
 * 2. Build an isolated evaluation engine from the design configuration.
 * 3. Propagate orbits, visibility, network links, capacity, coverage, and
 *    resilience at the selected sample times using the shared Phase 2-5
 *    engines (`evaluateConfigurationAtTimes`).
 * 4. Run the selected disruption tests in isolated engines.
 * 5. Run the shared Infrastructure Intelligence report on the baseline sample
 *    for vulnerabilities, criticality, and deterministic recommendations.
 * 6. Compute objective values and constraints from the measured results and
 *    produce a structured report.
 *
 * The active simulation store and saved design objects are never mutated.
 * Equivalent designs produce identical reports (no timestamps inside the
 * report). Progress callbacks are synchronous pure hooks for worker/UI use.
 */

import { calculateGeographicCoverage } from "@/lib/simulation/analysis/resilience";
import { evaluateConfigurationAtTimes } from "@/lib/simulation/analysis/evaluation";
import { computeIntelligenceReport } from "@/lib/simulation/intelligence/intelligenceEngine";
import type { CoverageRegionId, ResilienceAssessment } from "@/types/analysis";
import type {
  DesignConstraintCheck,
  DesignDisruptionMetrics,
  DesignDisruptionResult,
  DesignEvaluationReport,
  DesignInventorySummary,
  DesignObjectiveAssessment,
  DesignPerformanceSummary,
  DesignRegionCoverage,
  DesignSampleSummary,
  EngineeringDesign,
} from "@/types/design";
import type { IntelligenceStateInput } from "@/types/intelligence";
import type { SimulationState } from "@/types/simulation";
import {
  calculateDesignCost,
  designFingerprint,
  designToConfiguration,
  totalConfiguredCapacityMbps,
  validateDesignBeforeEvaluation,
  validateObjectiveWeights,
  orbitDisplayValues,
  DESIGN_SATELLITE_CATEGORIES,
} from "./designConfig";
import {
  assessDesignObjectives,
  formatFractionPercent,
  objectiveValuesFromPerformance,
} from "./designObjectives";
import {
  averagePostDisruptionResilience,
  disruptionLabel,
  runSelectedDesignDisruptions,
} from "./designDisruptions";

export interface DesignEvaluationProgress {
  stage: string;
  label: string;
}

export type DesignEvaluationProgressCallback = (progress: DesignEvaluationProgress) => void;

export const DESIGN_EVALUATION_LIMITATIONS: readonly string[] = [
  "Orbital motion uses the shared simplified two-body circular-orbit model; elliptical orbits, drag, J2, and station-keeping are not modeled.",
  "Performance is sampled at the selected simulation times and held piecewise-constant between them; it is not a continuous guarantee.",
  "Coverage is measured on a sampled latitude/longitude grid at the selected minimum elevation; fractions are sampling approximations.",
  "Resilience is the CONFLUX composite score using the configured weights. It is a model metric, not a universal standard.",
  "Costs are simplified relative units from the shared budget model, not real launch, manufacturing, or construction prices.",
  "Disruption tests run at t = 0 of an isolated copy with deterministic target selection; they do not simulate long-running cascades, repair logistics, or future orbital motion.",
  "Vulnerability findings and recommendations come from the deterministic Infrastructure Intelligence models. 'Tested' recommendations were evaluated only in an isolated copy of the baseline snapshot; untested suggestions never claim an improvement.",
  "No generative AI is used. All results are calculated by the existing simulation, resilience, and intelligence engines.",
];

export const COST_MODEL_LIMITATION =
  "Cost model: costs are illustrative relative units from the shared budget formula; they are not real deployment prices.";

export function coverageOptionsForDesign(design: EngineeringDesign, region: CoverageRegionId = "global") {
  return {
    minimumElevationDeg: design.evaluation.coverageMinimumElevationDeg,
    samplingStepDeg: design.evaluation.coverageSamplingStepDeg,
    definition: design.objectives.coverageDefinition,
    region,
  };
}

function designRegionFromAssessment(assessment: ResilienceAssessment): DesignRegionCoverage {
  return {
    region: "global",
    sampleCount: assessment.coverage.global.sampleCount,
    geometricCoverage: assessment.coverage.global.geometricCoverageFraction,
    operationalCoverage: assessment.coverage.global.operationalCoverageFraction,
    groundNetworkCoverage: assessment.coverage.global.groundNetworkAccessFraction,
  };
}

/** The selected coverage fraction for a target region under the design's coverage definition. */
function selectedCoverageFor(region: DesignRegionCoverage, definition: EngineeringDesign["objectives"]["coverageDefinition"]): number | null {
  switch (definition) {
    case "geometric-visibility":
      return region.geometricCoverage;
    case "ground-network-access":
      return region.groundNetworkCoverage;
    case "operational-coverage":
    default:
      return region.operationalCoverage;
  }
}

function designRegionCoverage(
  design: EngineeringDesign,
  state: SimulationState,
  unixSeconds: number,
  region: CoverageRegionId,
  globalCoverage: DesignRegionCoverage,
): DesignRegionCoverage {
  if (region === "global") {
    return globalCoverage;
  }
  const coverage = calculateGeographicCoverage({
    satellites: state.satellites,
    groundStations: state.groundStations,
    links: state.links,
    unixSeconds,
    options: {
      minimumElevationDeg: design.evaluation.coverageMinimumElevationDeg,
      samplingStepDeg: design.evaluation.coverageSamplingStepDeg,
      definition: design.objectives.coverageDefinition,
      region,
    },
  });
  return {
    region,
    sampleCount: coverage.sampleCount,
    geometricCoverage: coverage.geometricCoverageFraction,
    operationalCoverage: coverage.operationalCoverageFraction,
    groundNetworkCoverage: coverage.groundNetworkAccessFraction,
  };
}

function numeric(values: (number | null)[]): number[] {
  return values.filter((value): value is number => value !== null && Number.isFinite(value));
}

function average(values: (number | null)[]): number | null {
  const valid = numeric(values);
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function minimum(values: (number | null)[]): number | null {
  const valid = numeric(values);
  if (valid.length === 0) return null;
  return Math.min(...valid);
}

function combinedConnectivity(
  groundConnectedFraction: number | null,
  largestComponentFraction: number | null,
): number | null {
  if (groundConnectedFraction === null && largestComponentFraction === null) return null;
  if (groundConnectedFraction === null) return largestComponentFraction;
  if (largestComponentFraction === null) return groundConnectedFraction;
  return 0.5 * groundConnectedFraction + 0.5 * largestComponentFraction;
}

export function buildSampleSummary(
  design: EngineeringDesign,
  sample: Awaited<ReturnType<typeof evaluateConfigurationAtTimes>>[number],
): DesignSampleSummary {
  const state = sample.state;
  const resilience = sample.resilience;
  const coverage = designRegionFromAssessment(resilience);
  const targetRegionCoverage = design.objectives.targetRegions.map((region) =>
    designRegionCoverage(design, state, sample.unixSeconds, region, coverage),
  );
  const selectedCoverage = average(
    targetRegionCoverage.map((entry) => selectedCoverageFor(entry, design.objectives.coverageDefinition)),
  );
  const connectivity = combinedConnectivity(
    resilience.connectivity.groundConnectedSatelliteFraction,
    resilience.connectivity.largestComponentFraction,
  );
  return {
    simulationTimeSeconds: sample.simulationTimeSeconds,
    unixSeconds: sample.unixSeconds,
    resilienceScore: resilience.score,
    availabilityFraction: resilience.availability.overallAvailabilityFraction,
    groundConnectedFraction: resilience.connectivity.groundConnectedSatelliteFraction,
    largestComponentFraction: resilience.connectivity.largestComponentFraction,
    connectivity,
    connectedComponents: resilience.connectivity.connectedComponents,
    activeLinks: resilience.networkMetrics.activeLinks,
    isolatedNodes: resilience.connectivity.isolatedNodes,
    servedDemandFraction: resilience.capacity.servedDemandFraction,
    servedDemandMbps: resilience.capacity.usedCapacityMbps,
    unservedDemandMbps: resilience.capacity.unservedDemandMbps,
    operationalSatellites: resilience.availability.operationalSatellites,
    operationalGroundStations: resilience.availability.operationalGroundStations,
    globalCoverage: coverage,
    targetRegionCoverage,
    coverage: selectedCoverage,
  };
}

export function buildDesignInventory(design: EngineeringDesign): DesignInventorySummary {
  const categoryCounts = Object.fromEntries(
    DESIGN_SATELLITE_CATEGORIES.map((category) => [category.value, 0]),
  ) as DesignInventorySummary["categoryCounts"];
  for (const satellite of design.satellites) {
    categoryCounts[satellite.category] += 1;
  }
  const capacity = totalConfiguredCapacityMbps(design);
  const demandOverrides = Object.entries(design.demandByNodeKey)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([nodeKey, demandMbps]) => ({ nodeKey, demandMbps }));
  return {
    satelliteCount: design.satellites.length,
    groundStationCount: design.groundStations.length,
    operationalStationCount: design.groundStations.filter((station) => station.status !== "offline").length,
    offlineStationCount: design.groundStations.filter((station) => station.status === "offline").length,
    totalConfiguredCapacityMbps: capacity.total,
    satelliteCapacityMbps: capacity.satellite,
    stationCapacityMbps: capacity.station,
    categoryCounts,
    satellites: design.satellites.map((satellite) => {
      const orbit = orbitDisplayValues(satellite.orbit);
      return {
        id: satellite.id,
        name: satellite.name,
        category: satellite.category,
        altitudeKm: orbit.altitudeKm,
        semiMajorAxisKm: orbit.semiMajorAxisKm,
        inclinationDeg: orbit.inclinationDeg,
        raanDeg: orbit.raanDeg,
        meanAnomalyDeg: orbit.meanAnomalyDeg,
        eccentricity: orbit.eccentricity,
        communicationCapacityMbps: satellite.communicationCapacityMbps,
        communicationRangeKm: satellite.communicationRangeMeters / 1_000,
        powerCapacityWh: satellite.powerCapacityWh,
        powerConsumptionWatts: satellite.powerConsumptionRateWatts,
        powerGenerationWatts: satellite.powerGenerationRateWatts,
        powerThresholdWh: satellite.operationalPowerThresholdWh,
      };
    }),
    groundStations: design.groundStations.map((station) => ({
      id: station.id,
      name: station.name,
      latitudeDeg: (station.latitudeRad * 180) / Math.PI,
      longitudeDeg: (station.longitudeRad * 180) / Math.PI,
      altitudeMeters: station.altitudeMeters,
      minimumElevationDeg: (station.minimumElevationRad * 180) / Math.PI,
      communicationRangeKm: station.communicationRangeMeters / 1_000,
      communicationCapacityMbps: station.communicationCapacityMbps,
      status: station.status,
      region: station.region ?? null,
      country: station.country ?? null,
    })),
    interSatelliteLinksEnabled: design.interSatelliteLinksEnabled,
    networkUpdateIntervalSeconds: design.networkUpdateIntervalSeconds,
    demandOverrides,
    failedLinkIds: [...design.failedLinkIds].sort(),
  };
}

/**
 * Structural, budget, count, and capacity checks that can be evaluated before
 * running the simulation. Used by the workspace to disable submission.
 */
export function buildPreEvaluationChecks(design: EngineeringDesign): DesignConstraintCheck[] {
  const checks: DesignConstraintCheck[] = [];
  const pre = validateDesignBeforeEvaluation(design);
  const cost = calculateDesignCost(design);
  const capacity = totalConfiguredCapacityMbps(design);
  const weightViolations = validateObjectiveWeights(design.objectives.weights);

  if (pre.valid) {
    checks.push({
      id: "configuration-valid",
      label: "Configuration valid",
      category: "configuration",
      actual: "Valid",
      target: "Valid",
      unit: null,
      met: true,
      detail: "All satellite, ground station, orbit, evaluation, and objective values passed validation.",
    });
  } else {
    for (const [index, violation] of pre.violations.entries()) {
      checks.push({
        id: `configuration-violation-${index + 1}`,
        label: "Configuration violation",
        category: "configuration",
        actual: violation,
        target: "Valid configuration",
        unit: null,
        met: false,
        detail: violation,
      });
    }
  }
  checks.push({
    id: "budget-total",
    label: "Total estimated cost within budget",
    category: "budget",
    actual: cost.totalCost,
    target: design.budget.totalBudget,
    unit: "relative cost units",
    met: cost.totalCost <= design.budget.totalBudget + 1e-6,
    detail: `Estimated cost ${cost.totalCost.toFixed(0)} of ${design.budget.totalBudget.toFixed(0)} relative units.`,
  });
  checks.push({
    id: "max-satellites",
    label: "Satellite count within limit",
    category: "count",
    actual: design.satellites.length,
    target: design.budget.maxSatellites ?? null,
    unit: "satellites",
    met: design.budget.maxSatellites === undefined || design.satellites.length <= design.budget.maxSatellites,
    detail: `${design.satellites.length} satellite(s) configured; limit ${design.budget.maxSatellites ?? "not set"}.`,
  });
  checks.push({
    id: "max-ground-stations",
    label: "Ground station count within limit",
    category: "count",
    actual: design.groundStations.length,
    target: design.budget.maxGroundStations ?? null,
    unit: "ground stations",
    met:
      design.budget.maxGroundStations === undefined ||
      design.groundStations.length <= design.budget.maxGroundStations,
    detail: `${design.groundStations.length} ground station(s) configured; limit ${design.budget.maxGroundStations ?? "not set"}.`,
  });
  const minCapacity = design.constraints.minTotalCapacityMbps;
  checks.push({
    id: "min-total-capacity",
    label: "Total configured capacity meets requirement",
    category: "capacity",
    actual: capacity.total,
    target: minCapacity,
    unit: "Mbps",
    met: minCapacity <= 0 || capacity.total >= minCapacity - 1e-6,
    detail:
      minCapacity <= 0
        ? `No minimum capacity requirement. Total configured capacity ${capacity.total.toFixed(0)} Mbps.`
        : `Configured capacity ${capacity.total.toFixed(0)} Mbps; required minimum ${minCapacity.toFixed(0)} Mbps.`,
  });
  if (weightViolations.length > 0) {
    for (const [index, violation] of weightViolations.entries()) {
      checks.push({
        id: `objective-weight-${index + 1}`,
        label: "Objective weights valid",
        category: "configuration",
        actual: violation,
        target: "Non-negative finite weights with a positive sum",
        unit: null,
        met: false,
        detail: violation,
      });
    }
  }
  return checks;
}

export function buildPerformanceSummary(
  samples: readonly DesignSampleSummary[],
  disruptions: readonly DesignDisruptionResult[],
  design: EngineeringDesign,
  intelligence: DesignEvaluationReport["intelligence"],
): DesignPerformanceSummary {
  const regions = design.objectives.targetRegions;
  const targetRegionCoverage: DesignPerformanceSummary["targetRegionCoverage"] = {};
  for (const region of regions) {
    const entries = samples.map((sample) => sample.targetRegionCoverage.find((entry) => entry.region === region));
    const selected = entries.map((entry) =>
      entry === undefined ? null : selectedCoverageFor(entry, design.objectives.coverageDefinition),
    );
    targetRegionCoverage[region] = {
      region,
      averageCoverage: average(selected),
      minimumCoverage: minimum(selected),
      averageGroundNetworkCoverage: average(entries.map((entry) => entry?.groundNetworkCoverage ?? null)),
    };
  }
  const postDisruption = averagePostDisruptionResilience(disruptions);
  const criticalNodes = intelligence?.criticality;
  const vulnerabilities = intelligence?.vulnerabilities.vulnerabilities ?? [];
  const vulnerableNodeKeys = new Set<string>();
  for (const vulnerability of vulnerabilities) {
    if (vulnerability.severity === "critical" || vulnerability.severity === "high") {
      for (const key of vulnerability.affectedNodeKeys) vulnerableNodeKeys.add(key);
    }
  }
  return {
    averageCoverage: average(samples.map((sample) => sample.coverage)),
    minimumCoverage: minimum(samples.map((sample) => sample.coverage)),
    averageGroundConnectedFraction: average(samples.map((sample) => sample.groundConnectedFraction)),
    minimumGroundConnectedFraction: minimum(samples.map((sample) => sample.groundConnectedFraction)),
    averageNetworkConnectivity: average(samples.map((sample) => sample.largestComponentFraction)),
    minimumNetworkConnectivity: minimum(samples.map((sample) => sample.largestComponentFraction)),
    averageConnectivity: average(samples.map((sample) => sample.connectivity)),
    minimumConnectivity: minimum(samples.map((sample) => sample.connectivity)),
    averageServedDemandFraction: average(samples.map((sample) => sample.servedDemandFraction)),
    minimumServedDemandFraction: minimum(samples.map((sample) => sample.servedDemandFraction)),
    averageServedDemandMbps: average(samples.map((sample) => sample.servedDemandMbps)) ?? 0,
    averageUnservedDemandMbps: average(samples.map((sample) => sample.unservedDemandMbps)) ?? 0,
    averageResilienceScore: average(samples.map((sample) => sample.resilienceScore)),
    minimumResilienceScore: minimum(samples.map((sample) => sample.resilienceScore)),
    averageActiveLinks: average(samples.map((sample) => sample.activeLinks)) ?? 0,
    averageConnectedComponents: average(samples.map((sample) => sample.connectedComponents)) ?? 0,
    averageIsolatedNodes: average(samples.map((sample) => sample.isolatedNodes)) ?? 0,
    averagePostDisruptionResilience: postDisruption.average,
    worstPostDisruptionResilience: postDisruption.worst,
    targetRegionCoverage,
    redundancy: {
      totalNodes: design.satellites.length + design.groundStations.length,
      averageActiveLinks: average(samples.map((sample) => sample.activeLinks)) ?? 0,
      averageIsolatedNodes: average(samples.map((sample) => sample.isolatedNodes)) ?? 0,
      averageConnectedComponents: average(samples.map((sample) => sample.connectedComponents)) ?? 0,
      articulationPointCount: criticalNodes?.articulationPointKeys.length ?? 0,
      bridgeLinkCount: criticalNodes?.bridgeLinkIds.length ?? 0,
      singlePointOfFailureNodeCount: criticalNodes?.singlePointOfFailureNodeKeys.length ?? 0,
      vulnerableNodeCount: vulnerableNodeKeys.size,
    },
  };
}

function buildPerformanceConstraintChecks(
  design: EngineeringDesign,
  performance: DesignPerformanceSummary,
  disruptions: readonly DesignDisruptionResult[],
): DesignConstraintCheck[] {
  const checks: DesignConstraintCheck[] = [];
  const constraints = design.constraints;

  const addCheck = (
    id: string,
    label: string,
    category: DesignConstraintCheck["category"],
    actual: number | null,
    target: number,
    unit: string,
    detail: (met: boolean) => string,
  ): void => {
    const required = target > 0;
    const met = !required || (actual !== null && actual >= target - 1e-6);
    checks.push({
      id,
      label,
      category,
      actual,
      target,
      unit,
      met,
      detail: detail(met),
    });
  };

  addCheck(
    "min-geographic-coverage",
    "Minimum geographic coverage (target regions)",
    "coverage",
    performance.averageCoverage,
    constraints.minGeographicCoverage,
    "fraction",
    () =>
      constraints.minGeographicCoverage <= 0
        ? `No minimum coverage requirement. Measured average target-region coverage ${formatFractionPercent(performance.averageCoverage)}.`
        : `Measured average target-region coverage ${formatFractionPercent(performance.averageCoverage)}; required ${formatFractionPercent(constraints.minGeographicCoverage)}.`,
  );
  addCheck(
    "min-network-connectivity",
    "Minimum network connectivity",
    "connectivity",
    performance.averageConnectivity,
    constraints.minNetworkConnectivity,
    "fraction",
    () =>
      constraints.minNetworkConnectivity <= 0
        ? `No minimum connectivity requirement. Measured average combined connectivity ${formatFractionPercent(performance.averageConnectivity)}.`
        : `Measured average combined connectivity ${formatFractionPercent(performance.averageConnectivity)}; required ${formatFractionPercent(constraints.minNetworkConnectivity)}.`,
  );
  addCheck(
    "min-resilience",
    "Minimum average resilience score",
    "resilience",
    performance.averageResilienceScore,
    constraints.minResilience,
    "score",
    () =>
      constraints.minResilience <= 0
        ? `No minimum resilience requirement. Measured average resilience score ${performance.averageResilienceScore === null ? "not measurable" : performance.averageResilienceScore.toFixed(2)}.`
        : `Measured average resilience score ${performance.averageResilienceScore === null ? "not measurable" : performance.averageResilienceScore.toFixed(2)}; required ${constraints.minResilience.toFixed(2)}.`,
  );

  const requiredPost = constraints.minPerformanceAfterDisruption > 0;
  let postMet = true;
  if (requiredPost) {
    postMet =
      disruptions.length > 0 &&
      performance.averagePostDisruptionResilience !== null &&
      performance.averagePostDisruptionResilience >= constraints.minPerformanceAfterDisruption - 1e-6;
  }
  checks.push({
    id: "min-post-disruption-resilience",
    label: "Minimum post-disruption resilience",
    category: "disruption",
    actual: performance.averagePostDisruptionResilience,
    target: constraints.minPerformanceAfterDisruption,
    unit: "score",
    met: postMet,
    detail: !requiredPost
      ? `No minimum post-disruption requirement. Selected disruption tests: ${disruptions.length}.`
      : disruptions.length === 0
        ? "A post-disruption resilience target is set, but no disruption tests are selected."
        : `Measured average post-disruption resilience ${performance.averagePostDisruptionResilience === null ? "not measurable" : performance.averagePostDisruptionResilience.toFixed(2)} over ${disruptions.length} selected test(s); required ${constraints.minPerformanceAfterDisruption.toFixed(2)}.`,
  });

  return checks;
}

function buildReasons(
  design: EngineeringDesign,
  report: {
    inventory: DesignInventorySummary;
    cost: ReturnType<typeof calculateDesignCost>;
    performance: DesignPerformanceSummary | null;
    disruptions: readonly DesignDisruptionResult[];
    intelligence: DesignEvaluationReport["intelligence"];
    objective: DesignObjectiveAssessment | null;
    constraintChecks: readonly DesignConstraintCheck[];
  },
): string[] {
  const reasons: string[] = [];
  const { inventory, cost, performance, disruptions, intelligence, objective, constraintChecks } = report;
  reasons.push(
    `The design configures ${inventory.satelliteCount} satellite(s) and ${inventory.groundStationCount} ground station(s) with ${inventory.totalConfiguredCapacityMbps.toFixed(0)} Mbps total configured capacity. Estimated simulated cost is ${cost.totalCost.toFixed(0)} relative units (budget ${design.budget.totalBudget.toFixed(0)}).`,
  );
  if (performance === null) {
    reasons.push("Simulation results are not available because validation did not pass.");
    return reasons;
  }
  reasons.push(
    `Average operational coverage over target regions (${design.objectives.targetRegions.join(", ")}, ${design.objectives.coverageDefinition}) is ${formatFractionPercent(performance.averageCoverage)}; minimum sampled value is ${formatFractionPercent(performance.minimumCoverage)}.`,
  );
  reasons.push(
    `Average ground-connected satellite share is ${formatFractionPercent(performance.averageGroundConnectedFraction)} and average largest-component share is ${formatFractionPercent(performance.averageNetworkConnectivity)}; combined connectivity is ${formatFractionPercent(performance.averageConnectivity)}.`,
  );
  reasons.push(
    `Average served demand fraction is ${formatFractionPercent(performance.averageServedDemandFraction)} (${performance.averageServedDemandMbps.toFixed(1)} Mbps served; ${performance.averageUnservedDemandMbps.toFixed(1)} Mbps unserved on average).`,
  );
  reasons.push(
    `Average composite resilience score is ${performance.averageResilienceScore === null ? "not measurable" : performance.averageResilienceScore.toFixed(2)} (minimum ${performance.minimumResilienceScore === null ? "not measurable" : performance.minimumResilienceScore.toFixed(2)}).`,
  );
  if (disruptions.length === 0) {
    reasons.push("No disruption tests were selected, so post-disruption performance was not measured.");
  } else {
    reasons.push(
      `Across ${disruptions.length} selected disruption test(s), average post-disruption resilience is ${performance.averagePostDisruptionResilience === null ? "not measurable" : performance.averagePostDisruptionResilience.toFixed(2)} and worst is ${performance.worstPostDisruptionResilience === null ? "not measurable" : performance.worstPostDisruptionResilience.toFixed(2)}.`,
    );
  }
  if (intelligence !== null) {
    const counts = intelligence.vulnerabilities.countsBySeverity;
    reasons.push(
      `Infrastructure Intelligence found ${intelligence.vulnerabilities.vulnerabilities.length} vulnerability finding(s): ${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ${counts.low} low.`,
    );
  }
  const failed = constraintChecks.filter((check) => !check.met);
  reasons.push(
    failed.length === 0
      ? "All configuration, budget, count, capacity, and performance constraints passed."
      : `${failed.length} constraint check(s) did not pass: ${failed.map((check) => check.label).join("; ")}.`,
  );
  if (objective !== null) {
    reasons.push(
      `Primary objective "${objective.primaryLabel}" has normalized value ${objective.score === null ? "not measurable" : objective.score.toFixed(3)} (${objective.scoreDisplay}).`,
    );
  }
  return reasons;
}

function emptyIntelligence(): null {
  return null;
}

function buildInvalidReport(
  design: EngineeringDesign,
  cost: ReturnType<typeof calculateDesignCost>,
  inventory: DesignInventorySummary,
  preChecks: DesignConstraintCheck[],
): DesignEvaluationReport {
  const violations = preChecks.filter((check) => !check.met).map((check) => check.detail);
  return {
    schemaVersion: 1,
    valid: false,
    designId: design.id,
    designName: design.name,
    fingerprint: designFingerprint(design),
    conditions: {
      epochUnixSeconds: design.epochUnixSeconds,
      evaluationTimesSeconds: [...design.evaluation.evaluationTimesSeconds],
      coverageSamplingStepDeg: design.evaluation.coverageSamplingStepDeg,
      coverageMinimumElevationDeg: design.evaluation.coverageMinimumElevationDeg,
      targetRegions: [...design.objectives.targetRegions],
      coverageDefinition: design.objectives.coverageDefinition,
      interSatelliteLinksEnabled: design.interSatelliteLinksEnabled,
      networkUpdateIntervalSeconds: design.networkUpdateIntervalSeconds,
      resilienceWeights: { ...design.evaluation.resilienceWeights },
    },
    inventory,
    cost,
    remainingBudget: design.budget.totalBudget - cost.totalCost,
    constraintChecks: preChecks,
    constraintViolations: violations,
    samples: [],
    performance: null,
    disruptions: [],
    intelligence: emptyIntelligence(),
    objective: null,
    summary: {
      headline: `${design.name}: validation failed with ${violations.length} issue(s); no simulation was run.`,
      reasons: violations,
      tradeoffs: [],
    },
    suggestedImprovements: [],
    limitations: [...DESIGN_EVALUATION_LIMITATIONS, COST_MODEL_LIMITATION],
  };
}

function intelligenceInputFromState(state: SimulationState): IntelligenceStateInput {
  return {
    satellites: state.satellites,
    groundStations: state.groundStations,
    links: state.links,
    metrics: state.metrics,
    failedLinkIds: state.failedLinkIds,
    demandByNodeKey: state.demandByNodeKey,
    environmentalEffects: state.environmentalEffects,
    epochUnixSeconds: state.epochUnixSeconds,
    simulationTimeSeconds: state.simulationTimeSeconds,
    baselineMetrics: state.baselineMetrics,
  };
}

/**
 * Evaluate a design in complete isolation. Returns a deterministic report.
 * The input design is not mutated. Progress callbacks report coarse stages.
 */
export function evaluateDesign(
  designInput: EngineeringDesign,
  onProgress?: DesignEvaluationProgressCallback,
): DesignEvaluationReport {
  const design = designInput;
  const report0 = (stage: string, label: string): void => onProgress?.({ stage, label });

  report0("validate", "Validating design configuration, budget, and constraints");
  const inventory = buildDesignInventory(design);
  const cost = calculateDesignCost(design);
  const preChecks = buildPreEvaluationChecks(design);
  const pre = validateDesignBeforeEvaluation(design);
  if (!pre.valid) {
    report0("report", "Building validation report");
    return buildInvalidReport(design, cost, inventory, preChecks);
  }

  const config = designToConfiguration(design);
  const rawTimes = design.evaluation.evaluationTimesSeconds
    .filter((time) => Number.isFinite(time) && time >= 0)
    .map((time) => Math.round(time * 1e6) / 1e6);
  const times = [...new Set(rawTimes)].sort((left, right) => left - right);
  const safeTimes = times.length > 0 ? times : [0];

  report0("simulate", "Propagating orbits, building links, and measuring baseline performance");
  const evaluated = evaluateConfigurationAtTimes(config, safeTimes, {
    weights: design.evaluation.resilienceWeights,
    coverage: {
      minimumElevationDeg: design.evaluation.coverageMinimumElevationDeg,
      samplingStepDeg: design.evaluation.coverageSamplingStepDeg,
      definition: design.objectives.coverageDefinition,
      region: "global",
    },
  });
  const samples = evaluated.map((sample) => buildSampleSummary(design, sample));

  report0("disruptions", "Running selected disruption tests in isolated copies");
  const disruptions = runSelectedDesignDisruptions(design);

  report0("intelligence", "Analyzing vulnerabilities, criticality, and tested recommendations");
  const firstSample = evaluated[0];
  const intelligence =
    firstSample === undefined
      ? null
      : computeIntelligenceReport(intelligenceInputFromState(firstSample.state), {
          interSatelliteLinksEnabled: design.interSatelliteLinksEnabled,
          coverageStepDeg: design.evaluation.coverageSamplingStepDeg,
          dependencySampleStepDeg: design.evaluation.coverageSamplingStepDeg,
          coverageMinimumElevationDeg: design.evaluation.coverageMinimumElevationDeg,
          includeRecommendations: true,
          maxRecommendations: 4,
          scenarioId: design.baseScenarioId,
        });

  report0("objectives", "Calculating objective values and checking constraints");
  const performance = buildPerformanceSummary(samples, disruptions, design, intelligence);
  const objectiveValues = objectiveValuesFromPerformance(design, performance);
  const objective = assessDesignObjectives(design, objectiveValues);
  const performanceChecks = buildPerformanceConstraintChecks(design, performance, disruptions);
  const constraintChecks = [...preChecks, ...performanceChecks];
  const constraintViolations = constraintChecks
    .filter((check) => !check.met)
    .map((check) => check.detail);

  const summary = {
    headline: `${design.name}: ${objective.primaryLabel} ${objective.score === null ? "not measurable" : objective.score.toFixed(3)}; average resilience ${performance.averageResilienceScore === null ? "not measurable" : performance.averageResilienceScore.toFixed(2)}; cost ${cost.totalCost.toFixed(0)} / ${design.budget.totalBudget.toFixed(0)} relative units.`,
    reasons: buildReasons(design, {
      inventory,
      cost,
      performance,
      disruptions,
      intelligence,
      objective,
      constraintChecks,
    }),
    tradeoffs: objective.tradeoffNotes,
  };

  report0("report", "Assembling reproducible design evaluation report");
  return {
    schemaVersion: 1,
    valid: true,
    designId: design.id,
    designName: design.name,
    fingerprint: designFingerprint(design),
    conditions: {
      epochUnixSeconds: design.epochUnixSeconds,
      evaluationTimesSeconds: safeTimes,
      coverageSamplingStepDeg: design.evaluation.coverageSamplingStepDeg,
      coverageMinimumElevationDeg: design.evaluation.coverageMinimumElevationDeg,
      targetRegions: [...design.objectives.targetRegions],
      coverageDefinition: design.objectives.coverageDefinition,
      interSatelliteLinksEnabled: design.interSatelliteLinksEnabled,
      networkUpdateIntervalSeconds: design.networkUpdateIntervalSeconds,
      resilienceWeights: { ...design.evaluation.resilienceWeights },
    },
    inventory,
    cost,
    remainingBudget: design.budget.totalBudget - cost.totalCost,
    constraintChecks,
    constraintViolations,
    samples,
    performance,
    disruptions,
    intelligence,
    objective,
    summary,
    suggestedImprovements: intelligence?.recommendations.recommendations ?? [],
    limitations: [...DESIGN_EVALUATION_LIMITATIONS, COST_MODEL_LIMITATION],
  };
}

/** Human-readable design summary for report headers and saved report lists. */
export function describeDesignScenarios(design: EngineeringDesign): string[] {
  if (design.disruptions.length === 0) return ["No disruption tests selected"];
  return design.disruptions.map((id) => disruptionLabel(id));
}

/** Helper for reports: baseline disruption metrics from a single sample. */
export function metricsForEmptyDesign(): DesignDisruptionMetrics {
  return {
    resilienceScore: null,
    operationalCoverage: null,
    groundNetworkAccessCoverage: null,
    groundConnectedFraction: null,
    largestComponentFraction: null,
    availabilityFraction: null,
    activeLinks: 0,
    connectedComponents: 0,
    servedDemandMbps: 0,
    unservedDemandMbps: 0,
    operationalSatellites: 0,
    operationalGroundStations: 0,
  };
}
