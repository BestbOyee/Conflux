/**
 * Engineering design challenges (Phase 9).
 *
 * Each challenge starts from the existing Global Ground Network scenario
 * configuration (12 AURORA satellites in three planes and 6 ground stations)
 * with challenge-specific budgets, constraints, objectives, target regions,
 * and selected disruptions. Baselines and thresholds were calibrated against
 * the real simulation engine; every completion criterion is evaluated from
 * the actual DesignEvaluationReport, never from an optimistic estimate.
 *
 * Cost units are simplified relative units for teaching and tradeoff study,
 * not real deployment prices.
 */

import { createGlobalGroundNetworkScenario } from "@/lib/scenarios/globalGroundNetwork";
import type {
  DesignChallengeCriterion,
  DesignChallengeDefinition,
  DesignChallengeEvaluation,
  DesignChallengeId,
  DesignEvaluationReport,
  EngineeringDesign,
} from "@/types/design";
import type { CoverageRegionId } from "@/types/analysis";
import {
  DEFAULT_LAB_BUDGET,
  createDesignFromScenario,
  validateDesignBeforeEvaluation,
} from "./designConfig";

function formatRelativeCost(value: number): string {
  return `${value.toFixed(0)} relative units`;
}

const EPSILON = 1e-6;

// Challenge budgets and limits (relative units).
const CHALLENGE_A_BUDGET = Object.freeze({
  ...DEFAULT_LAB_BUDGET,
  totalBudget: 2200,
  maxSatellites: 14,
  maxGroundStations: 8,
});
const CHALLENGE_B_BUDGET = Object.freeze({
  ...DEFAULT_LAB_BUDGET,
  totalBudget: 2000,
  maxSatellites: 14,
  maxGroundStations: 8,
});
const CHALLENGE_C_BUDGET = Object.freeze({
  ...DEFAULT_LAB_BUDGET,
  totalBudget: 2200,
  maxSatellites: 14,
  maxGroundStations: 8,
});
const CHALLENGE_D_BUDGET = Object.freeze({
  ...DEFAULT_LAB_BUDGET,
  totalBudget: 1700,
  maxSatellites: 12,
  maxGroundStations: 6,
});

export const DESIGN_CHALLENGE_TARGETS = Object.freeze({
  a: {
    averageCoverage: 0.48,
    minimumConnectivity: 0.2,
    minimumCapacityMbps: 12_000,
  },
  b: {
    averageCoverage: 0.42,
    minimumConnectivity: 0.2,
    minimumResilience: 65,
    minimumPostDisruptionResilience: 62,
    minimumWorstPostDisruptionResilience: 50,
    minimumCapacityMbps: 8_000,
  },
  c: {
    regions: ["africa", "south-america", "oceania"] as CoverageRegionId[],
    averageCoverage: 0.62,
    regionFloors: {
      africa: 0.5,
      "south-america": 0.55,
      oceania: 0.7,
    } as Record<string, number>,
    minimumAverageGroundNetworkCoverage: 0.25,
    minimumCapacityMbps: 8_000,
    minimumConnectivity: 0.2,
    minimumResilience: 60,
  },
  d: {
    targetCost: 1320,
    minimumCoverage: 0.4,
    minimumConnectivity: 0.15,
    minimumResilience: 55,
    minimumPostDisruptionResilience: 50,
    minimumCapacityMbps: 6_000,
  },
});

export const REMOTE_COMMUNITY_COVERAGE_MODEL_NOTES: readonly string[] = [
  "Coverage definition: operational-coverage — a sampled grid point counts as covered when at least one operational satellite has geometric line of sight above the configured minimum elevation (10° by default).",
  "Sampling: the existing geographic coverage grid with a 30° latitude/longitude step; values are averages over the selected evaluation times (default 0 s and 1,800 s).",
  "Target regions: africa, south-america, and oceania use the existing CONFLUX geographic region boxes. Region coverage is computed only from grid points inside each region, so a single coarse grid point is a large area.",
  "Ground-network coverage counts a covered point only when its covering satellite can reach an operational ground station through the network model, so placing stations near underserved regions matters.",
  "The model is a simplified geometric and capacity model, not a regulatory, terrain, weather, or population-density model. A point is unweighted by population.",
];

function makeInitialDesign(
  challengeId: DesignChallengeId,
  name: string,
  overrides: Partial<EngineeringDesign>,
): EngineeringDesign {
  return createDesignFromScenario(createGlobalGroundNetworkScenario(), {
    id: `challenge-${challengeId}`,
    name,
    baseScenarioId: "global-ground-network",
    challengeId,
    budget: { ...DEFAULT_LAB_BUDGET },
    ...overrides,
  });
}

function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "not measurable";
  return `${(value * 100).toFixed(1)}%`;
}

function formatScore(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "not measurable";
  return value.toFixed(2);
}

function formatMbps(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "not measurable";
  return `${value.toFixed(0)} Mbps`;
}

function criterion(
  id: string,
  label: string,
  actual: string,
  target: string,
  met: boolean,
  detail: string,
): DesignChallengeCriterion {
  return { id, label, actual, target, met, detail };
}

function buildEvaluation(
  challengeId: DesignChallengeId,
  criteria: DesignChallengeCriterion[],
  report: DesignEvaluationReport,
): DesignChallengeEvaluation {
  const metCount = criteria.filter((entry) => entry.met).length;
  return {
    challengeId,
    criteria,
    complete: criteria.length > 0 && metCount === criteria.length,
    metCount,
    totalCount: criteria.length,
    evaluatedAtFingerprint: report.fingerprint,
  };
}

function challengeBudgetCriterion(
  report: DesignEvaluationReport,
  requirements: { budget: number; maxSatellites: number; maxGroundStations: number },
): DesignChallengeCriterion {
  const costMet = report.cost.totalCost <= requirements.budget + EPSILON;
  const satellitesMet = report.inventory.satelliteCount <= requirements.maxSatellites;
  const stationsMet = report.inventory.groundStationCount <= requirements.maxGroundStations;
  const met = report.valid && costMet && satellitesMet && stationsMet;
  const issues: string[] = [];
  if (!report.valid) issues.push("design validation failed");
  if (!costMet) issues.push(`cost ${report.cost.totalCost.toFixed(0)} exceeds ${requirements.budget}`);
  if (!satellitesMet) {
    issues.push(`${report.inventory.satelliteCount} satellites exceeds ${requirements.maxSatellites}`);
  }
  if (!stationsMet) {
    issues.push(`${report.inventory.groundStationCount} stations exceeds ${requirements.maxGroundStations}`);
  }
  return criterion(
    "budget",
    "Valid design within challenge budget and count limits",
    report.valid
      ? `${report.cost.totalCost.toFixed(0)} units · ${report.inventory.satelliteCount} sats · ${report.inventory.groundStationCount} stations`
      : "Invalid design",
    `<= ${requirements.budget} units · <= ${requirements.maxSatellites} sats · <= ${requirements.maxGroundStations} stations`,
    met,
    met
      ? "Structural validation, challenge budget, and count limits passed. Performance requirements are checked in the other criteria."
      : `Unmet: ${issues.join("; ")}.`,
  );
}

function challengePerformanceCriteria(
  report: DesignEvaluationReport,
  requirements: {
    coverage?: number;
    connectivity?: number;
    resilience?: number;
    postDisruptionResilience?: number;
    capacityMbps?: number;
  },
): DesignChallengeCriterion[] {
  const performance = report.performance;
  const criteria: DesignChallengeCriterion[] = [];
  if (requirements.coverage !== undefined) {
    const value = performance?.averageCoverage ?? null;
    criteria.push(
      criterion(
        "constraint-coverage",
        "Coverage requirement",
        formatPercent(value),
        `>= ${formatPercent(requirements.coverage)}`,
        value !== null && value >= requirements.coverage - EPSILON,
        "Average coverage measured on the selected evaluation grid and times.",
      ),
    );
  }
  if (requirements.connectivity !== undefined) {
    const value = performance?.averageConnectivity ?? null;
    criteria.push(
      criterion(
        "constraint-connectivity",
        "Connectivity requirement",
        formatPercent(value),
        `>= ${formatPercent(requirements.connectivity)}`,
        value !== null && value >= requirements.connectivity - EPSILON,
        "Average connectivity before disruptions.",
      ),
    );
  }
  if (requirements.resilience !== undefined) {
    const value = performance?.averageResilienceScore ?? null;
    criteria.push(
      criterion(
        "constraint-resilience",
        "Baseline resilience requirement",
        formatScore(value),
        `>= ${requirements.resilience.toFixed(2)}`,
        value !== null && value >= requirements.resilience - EPSILON,
        "Average baseline resilience score at the evaluated times.",
      ),
    );
  }
  if (requirements.postDisruptionResilience !== undefined) {
    const value = performance?.averagePostDisruptionResilience ?? null;
    criteria.push(
      criterion(
        "constraint-post-resilience",
        "Post-disruption resilience requirement",
        formatScore(value),
        `>= ${requirements.postDisruptionResilience.toFixed(2)}`,
        value !== null && value >= requirements.postDisruptionResilience - EPSILON,
        `Average across ${report.disruptions.length} selected disruption test(s).`,
      ),
    );
  }
  if (requirements.capacityMbps !== undefined) {
    const value = report.inventory.totalConfiguredCapacityMbps;
    criteria.push(
      criterion(
        "constraint-capacity",
        "Configured capacity requirement",
        formatMbps(value),
        `>= ${formatMbps(requirements.capacityMbps)}`,
        value >= requirements.capacityMbps - EPSILON,
        "Sum of configured satellite and ground station capacities.",
      ),
    );
  }
  return criteria;
}

function challengeA(): DesignChallengeDefinition {
  const targets = DESIGN_CHALLENGE_TARGETS.a;
  return {
    id: "global-communication-network",
    name: "Challenge A: Design a Global Communication Network",
    shortName: "Global Communication Network",
    objective:
      "Design a satellite and ground station network that provides broad geographic communication coverage while meeting capacity, connectivity, and budget limits.",
    initialConditions: [
      "Starts from the Global Ground Network baseline: 12 AURORA communication satellites in 3 orbital planes at 1,200 km, 53° inclination, and 6 operational ground stations, with inter-satellite links enabled.",
      "Budget: 2,200 relative units (satellite 100, ground station 60, capacity upgrade 10 per 100 Mbps above reference capacities), maximum 14 satellites and 8 ground stations.",
      "Initial design satisfies budget, count, capacity, and connectivity limits, but its 43.5% average global coverage is below the 48.0% target.",
    ],
    constraints: [
      "Total simulated cost must not exceed 2,200 relative units.",
      "At most 14 satellites and 8 ground stations.",
      "Total configured communication capacity at least 12,000 Mbps.",
      "Average global geographic coverage at least 48.0%.",
      "Average network connectivity at least 20.0%.",
      "No ground station may be removed or modified silently by the interface; every edit stays visible.",
    ],
    evaluationCriteria: [
      "Valid design with no constraint violations.",
      "Average global coverage on the existing coverage grid >= 48.0%.",
      "Average network connectivity >= 20.0%.",
      "Total configured capacity >= 12,000 Mbps.",
    ],
    hints: [
      "One or two added satellites can raise global coverage substantially; check how orbital inclination and altitude change which latitudes are covered.",
      "Phased copies or additional orbital planes improve distribution more than stacking satellites at the same orbital position.",
      "Capacity upgrades cost less than new satellites if you only need more throughput, but they do not add coverage.",
      "Evaluate after every change and compare the measured coverage, connectivity, and cost instead of relying on one score.",
    ],
    completionConditions: [
      "The design validates and every configured constraint check passes.",
      "Measured average coverage is at least 48.0%, connectivity at least 20.0%, and configured capacity at least 12,000 Mbps within the 2,200-unit budget.",
    ],
    postChallengeExplanation:
      "Broad coverage is mostly a geometry and distribution problem: orbital altitude, inclination, and plane spacing decide which latitudes see satellites at the sampled times, while ground stations and network capacity decide whether that visibility serves traffic. Adding a satellite raises cost and can improve coverage, but the final choice depends on whether you value coverage margin, connectivity, or budget. The 48% target is a threshold on the simplified 30° grid, not a real-world penetration guarantee. Compare your solution with another design in the comparison view: a higher-cost design is not automatically better.",
    difficulty: "Starter",
    estimatedMinutes: 8,
    createInitialDesign() {
      return makeInitialDesign("global-communication-network", "Challenge A — Global Communication Network", {
        description:
          "Design a global communication network within budget and capacity limits. Initial state: Global Ground Network baseline.",
        budget: { ...CHALLENGE_A_BUDGET },
        constraints: {
          minGeographicCoverage: targets.averageCoverage,
          minNetworkConnectivity: targets.minimumConnectivity,
          minResilience: 0,
          minPerformanceAfterDisruption: 0,
          minTotalCapacityMbps: targets.minimumCapacityMbps,
        },
        objectives: {
          primary: "coverage",
          weights: { coverage: 3, connectivity: 2, resilience: 1, capacity: 2, costEfficiency: 1 },
          targetRegions: ["global"],
          coverageDefinition: "operational-coverage",
        },
        disruptions: ["single-satellite-failure", "ground-station-outage"],
      });
    },
    evaluate(report) {
      const performance = report.performance;
      const coverage = performance?.averageCoverage ?? null;
      const connectivity = performance?.averageConnectivity ?? null;
      const capacity = report.inventory.totalConfiguredCapacityMbps;
      const coverageMet = coverage !== null && coverage >= targets.averageCoverage - EPSILON;
      const connectivityMet =
        connectivity !== null && connectivity >= targets.minimumConnectivity - EPSILON;
      const capacityMet = capacity >= targets.minimumCapacityMbps - EPSILON;
      const criteria = [
        challengeBudgetCriterion(report, {
          budget: CHALLENGE_A_BUDGET.totalBudget,
          maxSatellites: CHALLENGE_A_BUDGET.maxSatellites,
          maxGroundStations: CHALLENGE_A_BUDGET.maxGroundStations,
        }),
        criterion(
          "coverage",
          "Average global coverage",
          formatPercent(coverage),
          `>= ${formatPercent(targets.averageCoverage)}`,
          coverageMet,
          `Measured over the evaluated times on the global coverage grid (${report.conditions.coverageSamplingStepDeg}° step, ${report.conditions.coverageMinimumElevationDeg}° minimum elevation).`,
        ),
        criterion(
          "connectivity",
          "Average network connectivity",
          formatPercent(connectivity),
          `>= ${formatPercent(targets.minimumConnectivity)}`,
          connectivityMet,
          "Connectivity combines ground-connected fraction and largest connected component fraction (equal weights).",
        ),
        criterion(
          "capacity",
          "Total configured communication capacity",
          formatMbps(capacity),
          `>= ${formatMbps(targets.minimumCapacityMbps)}`,
          capacityMet,
          "Sum of configured satellite and ground station capacities in the design inventory.",
        ),
      ];
      return buildEvaluation("global-communication-network", criteria, report);
    },
  };
}

function challengeB(): DesignChallengeDefinition {
  const targets = DESIGN_CHALLENGE_TARGETS.b;
  return {
    id: "resilient-constellation",
    name: "Challenge B: Build a Resilient Constellation",
    shortName: "Resilient Constellation",
    objective:
      "Design a constellation that keeps serving demand during and after multiple infrastructure failures selected from the existing disruption models.",
    initialConditions: [
      "Starts from the Global Ground Network baseline (12 satellites, 6 ground stations) with 2,000 relative units of budget, at most 14 satellites and 8 ground stations.",
      "Selected disruptions: single satellite failure, multiple satellite failures, ground station outage, and compound infrastructure failure.",
      "The baseline has 69.22 average resilience and 58.62 average post-disruption resilience; it fails the 62.00 post-disruption and 50.00 worst-case targets.",
      "Disruption tests restore the isolated simulation after each scenario; the active simulation is never modified.",
    ],
    constraints: [
      "Total simulated cost must not exceed 2,000 relative units.",
      "At most 14 satellites and 8 ground stations.",
      "Baseline average geographic coverage at least 42.0% and connectivity at least 20.0%.",
      "Total configured communication capacity at least 8,000 Mbps.",
      "Baseline average resilience score at least 65.00.",
      "Average post-disruption resilience at least 62.00 and worst post-disruption resilience at least 50.00 across the selected disruptions.",
    ],
    evaluationCriteria: [
      "Valid design with no constraint violations.",
      "Average baseline resilience >= 65.00.",
      "Average post-disruption resilience >= 62.00.",
      "Worst post-disruption resilience >= 50.00.",
      "Average coverage >= 42.0%, average connectivity >= 20.0%, and configured capacity >= 8,000 Mbps.",
    ],
    hints: [
      "Resilience rewards redundancy that actually changes post-failure topology, not just raw satellite count: phase-shifted copies and distributed planes matter.",
      "A single extra satellite at a different orbital position can preserve coverage when another satellite fails.",
      "Ground station outages can be more damaging than one satellite failure; check which ground stations are critical before adding hardware.",
      "Use the disruption table to see which scenario causes the worst degradation and why; compare average with worst-case resilience.",
    ],
    completionConditions: [
      "All configured constraints pass, including average resilience >= 65.00 and average post-disruption resilience >= 62.00.",
      "Worst post-disruption resilience across the selected disruptions is at least 50.00.",
      "Coverage, connectivity, and capacity targets still hold within the 2,000-unit budget.",
    ],
    postChallengeExplanation:
      "Resilience is about what remains after a failure. The baseline constellation has good nominal performance but loses too much when selected components fail, so the challenge asks for redundancy that changes the post-failure topology. Adding satellites or distributing them across planes can improve average and worst-case resilience, but each addition consumes budget and is not automatically useful if it sits in the same orbital position or depends on the same critical ground station. Post-disruption resilience is an average across the selected scenarios; the worst-case value shows whether one scenario still breaks the design. These tests use deterministic targets in an isolated engine and do not prove resilience against every possible failure.",
    difficulty: "Intermediate",
    estimatedMinutes: 12,
    createInitialDesign() {
      return makeInitialDesign("resilient-constellation", "Challenge B — Resilient Constellation", {
        description:
          "Build a constellation that maintains service across multiple selected infrastructure failures.",
        budget: { ...CHALLENGE_B_BUDGET },
        constraints: {
          minGeographicCoverage: targets.averageCoverage,
          minNetworkConnectivity: targets.minimumConnectivity,
          minResilience: targets.minimumResilience,
          minPerformanceAfterDisruption: targets.minimumPostDisruptionResilience,
          minTotalCapacityMbps: targets.minimumCapacityMbps,
        },
        objectives: {
          primary: "resilience",
          weights: { coverage: 1, connectivity: 1, resilience: 3, capacity: 1, costEfficiency: 1 },
          targetRegions: ["global"],
          coverageDefinition: "operational-coverage",
        },
        disruptions: [
          "single-satellite-failure",
          "multiple-satellite-failures",
          "ground-station-outage",
          "compound-failure",
        ],
      });
    },
    evaluate(report) {
      const performance = report.performance;
      const avgResilience = performance?.averageResilienceScore ?? null;
      const avgPost = performance?.averagePostDisruptionResilience ?? null;
      const worstPost = performance?.worstPostDisruptionResilience ?? null;
      const coverage = performance?.averageCoverage ?? null;
      const connectivity = performance?.averageConnectivity ?? null;
      const capacity = report.inventory.totalConfiguredCapacityMbps;
      const criteria = [
        challengeBudgetCriterion(report, {
          budget: CHALLENGE_B_BUDGET.totalBudget,
          maxSatellites: CHALLENGE_B_BUDGET.maxSatellites,
          maxGroundStations: CHALLENGE_B_BUDGET.maxGroundStations,
        }),
        criterion(
          "baseline-resilience",
          "Average baseline resilience",
          formatScore(avgResilience),
          `>= ${targets.minimumResilience.toFixed(2)}`,
          avgResilience !== null && avgResilience >= targets.minimumResilience - EPSILON,
          "Average of the pre-disruption resilience scores at the evaluated times.",
        ),
        criterion(
          "post-disruption-average",
          "Average post-disruption resilience",
          formatScore(avgPost),
          `>= ${targets.minimumPostDisruptionResilience.toFixed(2)}`,
          avgPost !== null && avgPost >= targets.minimumPostDisruptionResilience - EPSILON,
          `Average across ${report.disruptions.length} selected disruption test(s) after the disruption takes effect.`,
        ),
        criterion(
          "post-disruption-worst",
          "Worst post-disruption resilience",
          formatScore(worstPost),
          `>= ${targets.minimumWorstPostDisruptionResilience.toFixed(2)}`,
          worstPost !== null && worstPost >= targets.minimumWorstPostDisruptionResilience - EPSILON,
          "Minimum post-disruption resilience across the selected disruption scenarios.",
        ),
        criterion(
          "coverage",
          "Average coverage",
          formatPercent(coverage),
          `>= ${formatPercent(targets.averageCoverage)}`,
          coverage !== null && coverage >= targets.averageCoverage - EPSILON,
          "Measured average target-region coverage before disruptions.",
        ),
        criterion(
          "connectivity",
          "Average connectivity",
          formatPercent(connectivity),
          `>= ${formatPercent(targets.minimumConnectivity)}`,
          connectivity !== null && connectivity >= targets.minimumConnectivity - EPSILON,
          "Measured average connectivity before disruptions.",
        ),
        criterion(
          "capacity",
          "Total configured communication capacity",
          formatMbps(capacity),
          `>= ${formatMbps(targets.minimumCapacityMbps)}`,
          capacity >= targets.minimumCapacityMbps - EPSILON,
          "Configured capacity across all satellites and ground stations.",
        ),
      ];
      return buildEvaluation("resilient-constellation", criteria, report);
    },
  };
}

function challengeC(): DesignChallengeDefinition {
  const targets = DESIGN_CHALLENGE_TARGETS.c;
  const regions = targets.regions;
  return {
    id: "connect-remote-communities",
    name: "Challenge C: Connect Remote Communities",
    shortName: "Connect Remote Communities",
    objective:
      "Improve communication coverage in selected underserved regions (Africa, South America, and Oceania) within a limited budget, and evaluate both regional coverage and infrastructure dependencies.",
    initialConditions: [
      "Starts from the Global Ground Network baseline (12 satellites, 6 ground stations) with 2,200 relative units of budget, at most 14 satellites and 8 ground stations.",
      "Selected target regions: Africa, South America, and Oceania. Regional targets: Africa >= 50%, South America >= 55%, Oceania >= 70%, average >= 62%.",
      "Baseline target-region average coverage is 58.3% (Africa 41.7%, South America 58.3%, Oceania 75.0%); average ground-network coverage across these regions is 22.2%.",
      "Selected disruptions: single satellite failure and ground station outage. Evaluation uses the 30° coverage grid and 10° minimum elevation over 0 s and 1,800 s.",
    ],
    constraints: [
      "Total simulated cost must not exceed 2,200 relative units; at most 14 satellites and 8 ground stations.",
      "Average coverage across the three target regions at least 62.0%.",
      "Average ground-network coverage across the three target regions at least 25.0%.",
      "Average network connectivity at least 20.0% and average resilience score at least 60.00.",
      "Total configured communication capacity at least 8,000 Mbps.",
      "No satellite or ground station coordinates are silently changed; regional placement and capacity edits must be explicit.",
    ],
    evaluationCriteria: [
      "Valid design within budget and count limits.",
      "Average connectivity >= 20.0% and average resilience >= 60.00.",
      "Average target-region coverage >= 62.0%.",
      "Africa average coverage >= 50.0%.",
      "South America average coverage >= 55.0%.",
      "Oceania average coverage >= 70.0%.",
      "Average ground-network coverage across target regions >= 25.0%.",
      "Configured capacity >= 8,000 Mbps.",
    ],
    hints: [
      "Coverage in Africa, South America, and Oceania depends on which latitudes and longitudes your orbital planes pass over at the sampled times; inclination and phase shifts can help specific regions.",
      "Operational coverage (a satellite overhead) and ground-network coverage (a path to a ground station) are different metrics. A region can be overhead-covered without being connected to a station.",
      "Adding ground stations near an underserved region can raise ground-network coverage even when satellite coverage is unchanged.",
      "Check the report's regional breakdown and infrastructure dependencies instead of optimizing only the global average.",
    ],
    completionConditions: [
      "All configured constraints pass, including the 62% target-region average and 25% average ground-network coverage.",
      "Africa coverage >= 50%, South America >= 55%, Oceania >= 70%, and capacity >= 8,000 Mbps within budget.",
    ],
    postChallengeExplanation:
      `Improving connectivity for remote regions is not the same as maximizing one global average. ${REMOTE_COMMUNITY_COVERAGE_MODEL_NOTES.join(" ")} A design that raises Africa coverage may trade off performance elsewhere or consume budget that could be used for ground stations; compare regional rows and the ground-network metric rather than relying on one score. The report's dependency analysis identifies critical nodes and single points of failure, which shows whether new coverage depends on one vulnerable component.`,
    difficulty: "Intermediate",
    estimatedMinutes: 12,
    createInitialDesign() {
      return makeInitialDesign("connect-remote-communities", "Challenge C — Connect Remote Communities", {
        description:
          "Improve coverage and ground-network connectivity in Africa, South America, and Oceania within budget.",
        budget: { ...CHALLENGE_C_BUDGET },
        constraints: {
          minGeographicCoverage: targets.averageCoverage,
          minNetworkConnectivity: targets.minimumConnectivity,
          minResilience: targets.minimumResilience,
          minPerformanceAfterDisruption: 0,
          minTotalCapacityMbps: targets.minimumCapacityMbps,
        },
        objectives: {
          primary: "coverage",
          weights: { coverage: 3, connectivity: 2, resilience: 1, capacity: 1, costEfficiency: 1 },
          targetRegions: [...regions],
          coverageDefinition: "operational-coverage",
        },
        disruptions: ["single-satellite-failure", "ground-station-outage"],
      });
    },
    evaluate(report) {
      const performance = report.performance;
      const averageCoverage = performance?.averageCoverage ?? null;
      const regional = performance?.targetRegionCoverage ?? {};
      const regionCriteria = regions.map((region) => {
        const floor = targets.regionFloors[region] ?? 0;
        const actual = regional[region]?.averageCoverage ?? null;
        return criterion(
          `region-${region}`,
          `${region.replace("-", " ")} average coverage`,
          formatPercent(actual),
          `>= ${formatPercent(floor)}`,
          actual !== null && actual >= floor - EPSILON,
          `Operational coverage on grid points inside ${region} at the evaluated times.`,
        );
      });
      const groundNetworkValues = regions
        .map((region) => regional[region]?.averageGroundNetworkCoverage ?? null)
        .filter((value): value is number => value !== null);
      const averageGroundNetwork =
        groundNetworkValues.length > 0
          ? groundNetworkValues.reduce((sum, value) => sum + value, 0) / groundNetworkValues.length
          : null;
      const averageMet =
        averageCoverage !== null && averageCoverage >= targets.averageCoverage - EPSILON;
      const groundNetworkMet =
        averageGroundNetwork !== null &&
        averageGroundNetwork >= targets.minimumAverageGroundNetworkCoverage - EPSILON;
      const capacity = report.inventory.totalConfiguredCapacityMbps;
      const criteria = [
        challengeBudgetCriterion(report, {
          budget: CHALLENGE_C_BUDGET.totalBudget,
          maxSatellites: CHALLENGE_C_BUDGET.maxSatellites,
          maxGroundStations: CHALLENGE_C_BUDGET.maxGroundStations,
        }),
        ...challengePerformanceCriteria(report, {
          connectivity: targets.minimumConnectivity,
          resilience: targets.minimumResilience,
        }),
        criterion(
          "average-coverage",
          "Average target-region coverage",
          formatPercent(averageCoverage),
          `>= ${formatPercent(targets.averageCoverage)}`,
          averageMet,
          "Average of the three target-region operational coverage values.",
        ),
        ...regionCriteria,
        criterion(
          "ground-network-coverage",
          "Average ground-network coverage (target regions)",
          formatPercent(averageGroundNetwork),
          `>= ${formatPercent(targets.minimumAverageGroundNetworkCoverage)}`,
          groundNetworkMet,
          "Average of each region's average ground-network coverage; requires a network path from the covering satellite to an operational ground station.",
        ),
        criterion(
          "capacity",
          "Total configured communication capacity",
          formatMbps(capacity),
          `>= ${formatMbps(targets.minimumCapacityMbps)}`,
          capacity >= targets.minimumCapacityMbps - EPSILON,
          "Configured capacity across all satellites and ground stations.",
        ),
      ];
      return buildEvaluation("connect-remote-communities", criteria, report);
    },
  };
}

function challengeD(): DesignChallengeDefinition {
  const targets = DESIGN_CHALLENGE_TARGETS.d;
  return {
    id: "maximum-performance-minimum-cost",
    name: "Challenge D: Maximum Performance, Minimum Cost",
    shortName: "Maximum Performance, Minimum Cost",
    objective:
      "Meet defined coverage, connectivity, capacity, and resilience performance targets with as little infrastructure cost as possible, then explain the tradeoffs of your solution.",
    initialConditions: [
      "Starts from the Global Ground Network baseline (12 satellites, 6 ground stations, simulated cost 1,560 relative units) with 1,700 relative units of budget.",
      "Performance constraints: average coverage >= 40.0%, connectivity >= 15.0%, resilience >= 55.00, post-disruption resilience >= 50.00, configured capacity >= 6,000 Mbps.",
      "The baseline already meets the performance constraints, but its simulated cost of 1,560 exceeds the 1,320-unit cost target. Removing infrastructure can lower cost but may break constraints.",
      "Selected disruptions: single satellite failure and ground station outage. Objective: cost efficiency.",
    ],
    constraints: [
      "Total simulated cost must not exceed 1,700 relative units; at most 12 satellites and 6 ground stations.",
      "Average coverage at least 40.0% and connectivity at least 15.0%.",
      "Average resilience score at least 55.00 and average post-disruption resilience at least 50.00.",
      "Total configured communication capacity at least 6,000 Mbps.",
      "Every removal or capacity change is explicit; the interface never silently drops infrastructure to meet budget.",
    ],
    evaluationCriteria: [
      "Valid design with no constraint violations.",
      "Simulated total cost <= 1,320 relative units (at least 240 units below the starting baseline).",
      "Average coverage >= 40.0% and connectivity >= 15.0%.",
      "Average resilience >= 55.00 and average post-disruption resilience >= 50.00.",
      "Total configured capacity >= 6,000 Mbps.",
    ],
    hints: [
      "Each item has a transparent relative cost: satellite 100 units, ground station 60 units, capacity upgrade 10 units per 100 Mbps above reference capacity. Removing a satellite saves more than removing a station but usually costs more coverage.",
      "Test which stations are redundant for coverage but still needed for resilience; removing one item at a time and re-evaluating shows the true marginal cost of each component.",
      "The cost-efficiency objective only rewards lower cost while constraints hold; a cheaper design that misses a performance target is not a valid solution.",
      "Run the design optimizer in cost-efficiency mode for a heuristic best-found configuration, then inspect the accepted removals and compare its tradeoffs with your own solution.",
    ],
    completionConditions: [
      "The design validates, all performance constraints pass, and simulated cost is at most 1,320 relative units.",
      "Coverage, connectivity, resilience, post-disruption resilience, and capacity meet the stated targets.",
    ],
    postChallengeExplanation:
      "Minimum cost is only meaningful relative to required performance. The baseline meets every performance constraint at 1,560 relative units; lowering cost requires showing which infrastructure can be removed without breaking coverage, connectivity, capacity, or resilience. A satellite saves 100 units but may reduce coverage or redundancy more than a ground station (60 units), and a cheap network may fail sooner under disruption. Compare your configuration with the baseline and with another solution: record the cost saved, the performance margin given up, and any constraint that becomes tight. The 1,320-unit target and component costs are simplified illustrative relative units, not real deployment prices, and the result is your measured solution rather than a proof of universal minimality.",
    difficulty: "Advanced",
    estimatedMinutes: 15,
    createInitialDesign() {
      return makeInitialDesign("maximum-performance-minimum-cost", "Challenge D — Maximum Performance, Minimum Cost", {
        description:
          "Meet performance targets at the lowest simulated cost. Initial state: Global Ground Network baseline at 1,560 relative units.",
        budget: { ...CHALLENGE_D_BUDGET },
        constraints: {
          minGeographicCoverage: targets.minimumCoverage,
          minNetworkConnectivity: targets.minimumConnectivity,
          minResilience: targets.minimumResilience,
          minPerformanceAfterDisruption: targets.minimumPostDisruptionResilience,
          minTotalCapacityMbps: targets.minimumCapacityMbps,
        },
        objectives: {
          primary: "cost-efficiency",
          weights: { coverage: 1, connectivity: 1, resilience: 1, capacity: 1, costEfficiency: 3 },
          targetRegions: ["global"],
          coverageDefinition: "operational-coverage",
        },
        disruptions: ["single-satellite-failure", "ground-station-outage"],
      });
    },
    evaluate(report) {
      const performance = report.performance;
      const coverage = performance?.averageCoverage ?? null;
      const connectivity = performance?.averageConnectivity ?? null;
      const resilience = performance?.averageResilienceScore ?? null;
      const postResilience = performance?.averagePostDisruptionResilience ?? null;
      const capacity = report.inventory.totalConfiguredCapacityMbps;
      const cost = report.cost.totalCost;
      const criteria = [
        challengeBudgetCriterion(report, {
          budget: CHALLENGE_D_BUDGET.totalBudget,
          maxSatellites: CHALLENGE_D_BUDGET.maxSatellites,
          maxGroundStations: CHALLENGE_D_BUDGET.maxGroundStations,
        }),
        criterion(
          "cost-target",
          "Simulated total cost",
          formatRelativeCost(cost),
          `<= ${formatRelativeCost(targets.targetCost)}`,
          report.valid && cost <= targets.targetCost + EPSILON,
          "Baseline cost is 1,560 relative units; the target saves at least 240 units while keeping every listed constraint satisfied.",
        ),
        criterion(
          "coverage",
          "Average coverage",
          formatPercent(coverage),
          `>= ${formatPercent(targets.minimumCoverage)}`,
          coverage !== null && coverage >= targets.minimumCoverage - EPSILON,
          "Operational coverage measured on the global grid at the evaluated times.",
        ),
        criterion(
          "connectivity",
          "Average connectivity",
          formatPercent(connectivity),
          `>= ${formatPercent(targets.minimumConnectivity)}`,
          connectivity !== null && connectivity >= targets.minimumConnectivity - EPSILON,
          "Ground-connected fraction and largest component fraction combined with equal weights.",
        ),
        criterion(
          "resilience",
          "Average baseline resilience",
          formatScore(resilience),
          `>= ${targets.minimumResilience.toFixed(2)}`,
          resilience !== null && resilience >= targets.minimumResilience - EPSILON,
          "Average pre-disruption resilience score at the evaluated times.",
        ),
        criterion(
          "post-disruption-resilience",
          "Average post-disruption resilience",
          formatScore(postResilience),
          `>= ${targets.minimumPostDisruptionResilience.toFixed(2)}`,
          postResilience !== null &&
            postResilience >= targets.minimumPostDisruptionResilience - EPSILON,
          `Average across the ${report.disruptions.length} selected disruption test(s).`,
        ),
        criterion(
          "capacity",
          "Total configured communication capacity",
          formatMbps(capacity),
          `>= ${formatMbps(targets.minimumCapacityMbps)}`,
          capacity >= targets.minimumCapacityMbps - EPSILON,
          "Configured capacity across all satellites and ground stations.",
        ),
      ];
      return buildEvaluation("maximum-performance-minimum-cost", criteria, report);
    },
  };
}

export const DESIGN_CHALLENGES: readonly DesignChallengeDefinition[] = [
  challengeA(),
  challengeB(),
  challengeC(),
  challengeD(),
];

export function getDesignChallenge(id: DesignChallengeId): DesignChallengeDefinition {
  const challenge = DESIGN_CHALLENGES.find((entry) => entry.id === id);
  if (challenge === undefined) {
    throw new RangeError(`Unknown design challenge "${id}".`);
  }
  return challenge;
}

export function createChallengeInitialDesign(id: DesignChallengeId): EngineeringDesign {
  return getDesignChallenge(id).createInitialDesign();
}

/** Validate a design for challenge evaluation without mutating it. */
export function challengePreflight(design: EngineeringDesign): string[] {
  return validateDesignBeforeEvaluation(design).violations;
}

/** Deterministic format string for completion summary UI. */
export function formatChallengeProgress(evaluation: DesignChallengeEvaluation): string {
  return `${evaluation.metCount}/${evaluation.totalCount} criteria met`;
}
