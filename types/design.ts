/**
 * Phase 9 engineering design laboratory domain types.
 *
 * Pure data contracts: no React, Three.js, or Zustand imports. A design is a
 * strongly typed, serializable configuration built from the existing
 * satellite/ground-station data model. Every evaluation is computed from an
 * isolated simulation engine; the active simulation and saved designs are
 * never modified by evaluation.
 */

import type {
  CoverageDefinition,
  CoverageRegionId,
  InfrastructureBudget,
  InfrastructureConfiguration,
  InfrastructureCostBreakdown,
  OptimizationAction,
  ResilienceWeights,
} from "./analysis";
import type {
  FailurePropagationChain,
  InfrastructureIntelligenceReport,
  InfrastructureRecommendation,
  VulnerabilityCategory,
  VulnerabilitySeverity,
} from "./intelligence";
import type { NetworkNodeRef } from "./network";
import type { GroundStation, SatelliteCategory, SatelliteDefinition } from "./space";

export type DesignStageId =
  | "objectives"
  | "infrastructure"
  | "parameters"
  | "simulate"
  | "evaluate";

export type DesignObjectiveId =
  | "coverage"
  | "connectivity"
  | "resilience"
  | "capacity"
  | "cost-efficiency"
  | "balanced";

export type DesignSingleObjectiveId = Exclude<DesignObjectiveId, "balanced">;

export interface DesignObjectiveWeights {
  coverage: number;
  connectivity: number;
  resilience: number;
  capacity: number;
  costEfficiency: number;
}

export interface DesignObjectives {
  primary: DesignObjectiveId;
  /** Raw importance values used for the balanced score; normalized on evaluation. */
  weights: DesignObjectiveWeights;
  /** Target regions for coverage objectives and target-region checks. */
  targetRegions: CoverageRegionId[];
  coverageDefinition: CoverageDefinition;
}

export interface DesignConstraints {
  /** Minimum sum of configured node communication capacity. Mbps. */
  minTotalCapacityMbps: number;
  /** Minimum average target-region operational coverage fraction, [0, 1]. */
  minGeographicCoverage: number;
  /** Minimum average combined connectivity fraction, [0, 1]. */
  minNetworkConnectivity: number;
  /** Minimum average baseline resilience score, [0, 100]. */
  minResilience: number;
  /** Minimum average post-disruption resilience across selected disruptions, [0, 100]. */
  minPerformanceAfterDisruption: number;
}

export interface DesignEvaluationSettings {
  /** Simulated times in seconds from t = 0 evaluated in order. */
  evaluationTimesSeconds: number[];
  /** Coverage sampling step in degrees. */
  coverageSamplingStepDeg: number;
  /** Minimum elevation angle used for coverage sampling. Degrees. */
  coverageMinimumElevationDeg: number;
  /** Weights passed to the shared resilience assessment. */
  resilienceWeights: ResilienceWeights;
}

export type DesignDisruptionId =
  | "single-satellite-failure"
  | "multiple-satellite-failures"
  | "ground-station-outage"
  | "communication-interference"
  | "capacity-surge"
  | "space-weather"
  | "compound-failure";

export type DesignChallengeId =
  | "global-communication-network"
  | "resilient-constellation"
  | "connect-remote-communities"
  | "maximum-performance-minimum-cost";

/**
 * Complete, serializable engineering design.
 *
 * Costs are simplified relative units, not real deployment prices. Budget
 * limits and count limits live in `budget`; performance requirements live in
 * `constraints`. No function silently clamps a user's configuration: invalid
 * values are reported by validation.
 */
export interface EngineeringDesign {
  id: string;
  name: string;
  description: string;
  createdAtIso: string;
  updatedAtIso: string;
  /** Optional source scenario id for traceability. */
  baseScenarioId: string | null;
  challengeId: DesignChallengeId | null;
  epochUnixSeconds: number;
  satellites: SatelliteDefinition[];
  groundStations: GroundStation[];
  interSatelliteLinksEnabled: boolean;
  networkUpdateIntervalSeconds: number;
  demandByNodeKey: Record<string, number>;
  failedLinkIds: string[];
  budget: InfrastructureBudget;
  constraints: DesignConstraints;
  objectives: DesignObjectives;
  disruptions: DesignDisruptionId[];
  evaluation: DesignEvaluationSettings;
}

/** Optimizer settings for user-created designs. */
export interface DesignOptimizationSettings {
  objective?: DesignObjectiveId;
  maxEvaluations: number;
  maxIterations: number;
  evaluationTimesSeconds?: number[];
  targetRegions?: CoverageRegionId[];
}

export interface DesignOptimizationActionSummary {
  kind:
    | OptimizationAction["kind"]
    | "remove-satellite"
    | "remove-ground-station";
  label: string;
  targetId?: string;
}

export interface DesignOptimizationSummary {
  cost: InfrastructureCostBreakdown;
  totalCost: number;
  coverage: number | null;
  connectivity: number | null;
  servedDemandFraction: number | null;
  averageResilienceScore: number | null;
  averagePostDisruptionResilience: number | null;
  worstPostDisruptionResilience: number | null;
  satelliteCount: number;
  groundStationCount: number;
  totalConfiguredCapacityMbps: number;
  objectiveScore: number | null;
  constraintsSatisfied: boolean;
  violations: string[];
  activeLinksAtFirstSample: number | null;
}

export interface DesignOptimizationResult {
  /** Always best-found: the heuristic does not prove global optimality. */
  optimality: "best-found-not-global-proof";
  strategy: string;
  objective: DesignObjectiveId;
  objectiveLabel: string;
  baselineDesign: EngineeringDesign;
  bestDesign: EngineeringDesign | null;
  baselineSummary: DesignOptimizationSummary;
  bestSummary: DesignOptimizationSummary | null;
  baselineScore: number | null;
  bestScore: number | null;
  actions: DesignOptimizationActionSummary[];
  improvements: { metric: string; before: number | null; after: number | null; delta: number | null }[];
  tradeoffs: string[];
  evaluatedConfigurations: number;
  iterations: number;
  limitReason: string | null;
  reasons: string[];
  explanation: string[];
  constraintsSatisfied: boolean;
}

// ---------------------------------------------------------------------------
// Evaluation report
// ---------------------------------------------------------------------------

export interface DesignRegionCoverage {
  region: CoverageRegionId | "custom";
  sampleCount: number;
  geometricCoverage: number | null;
  operationalCoverage: number | null;
  groundNetworkCoverage: number | null;
}

export interface DesignSampleSummary {
  simulationTimeSeconds: number;
  unixSeconds: number;
  resilienceScore: number | null;
  availabilityFraction: number | null;
  groundConnectedFraction: number | null;
  largestComponentFraction: number | null;
  connectivity: number | null;
  connectedComponents: number;
  activeLinks: number;
  isolatedNodes: number;
  servedDemandFraction: number | null;
  servedDemandMbps: number;
  unservedDemandMbps: number;
  operationalSatellites: number;
  operationalGroundStations: number;
  globalCoverage: DesignRegionCoverage;
  targetRegionCoverage: DesignRegionCoverage[];
  /** Average selected-definition coverage over target regions. */
  coverage: number | null;
}

export interface DesignInventorySatellite {
  id: string;
  name: string;
  category: SatelliteCategory;
  altitudeKm: number;
  semiMajorAxisKm: number;
  inclinationDeg: number;
  raanDeg: number;
  meanAnomalyDeg: number;
  eccentricity: number;
  communicationCapacityMbps: number;
  communicationRangeKm: number;
  powerCapacityWh: number;
  powerConsumptionWatts: number;
  powerGenerationWatts: number;
  powerThresholdWh: number;
}

export interface DesignInventoryStation {
  id: string;
  name: string;
  latitudeDeg: number;
  longitudeDeg: number;
  altitudeMeters: number;
  minimumElevationDeg: number;
  communicationRangeKm: number;
  communicationCapacityMbps: number;
  status: GroundStation["status"];
  region: string | null;
  country: string | null;
}

export interface DesignInventorySummary {
  satelliteCount: number;
  groundStationCount: number;
  operationalStationCount: number;
  offlineStationCount: number;
  totalConfiguredCapacityMbps: number;
  satelliteCapacityMbps: number;
  stationCapacityMbps: number;
  categoryCounts: Record<SatelliteCategory, number>;
  satellites: DesignInventorySatellite[];
  groundStations: DesignInventoryStation[];
  interSatelliteLinksEnabled: boolean;
  networkUpdateIntervalSeconds: number;
  demandOverrides: { nodeKey: string; demandMbps: number }[];
  failedLinkIds: string[];
}

export interface DesignDisruptionMetrics {
  resilienceScore: number | null;
  operationalCoverage: number | null;
  groundNetworkAccessCoverage: number | null;
  groundConnectedFraction: number | null;
  largestComponentFraction: number | null;
  availabilityFraction: number | null;
  activeLinks: number;
  connectedComponents: number;
  servedDemandMbps: number;
  unservedDemandMbps: number;
  operationalSatellites: number;
  operationalGroundStations: number;
}

export interface DesignDisruptionResult {
  id: DesignDisruptionId;
  label: string;
  description: string;
  supported: boolean;
  reason: string | null;
  targetSummary: string;
  before: DesignDisruptionMetrics;
  after: DesignDisruptionMetrics | null;
  restored: DesignDisruptionMetrics | null;
  deltas: {
    resilienceScore: number | null;
    coveragePoints: number | null;
    groundNetworkCoveragePoints: number | null;
    connectivity: number | null;
    availability: number | null;
    servedDemandMbps: number;
    unservedDemandMbps: number;
    activeLinks: number;
    connectedComponents: number;
  } | null;
  recoveryNote: string | null;
  propagation: FailurePropagationChain | null;
}

export interface DesignConstraintCheck {
  id: string;
  label: string;
  category:
    | "configuration"
    | "budget"
    | "count"
    | "capacity"
    | "coverage"
    | "connectivity"
    | "resilience"
    | "disruption";
  actual: number | string | null;
  target: number | string | null;
  unit: string | null;
  met: boolean;
  detail: string;
}

export interface DesignPerformanceSummary {
  averageCoverage: number | null;
  minimumCoverage: number | null;
  averageGroundConnectedFraction: number | null;
  minimumGroundConnectedFraction: number | null;
  averageNetworkConnectivity: number | null;
  minimumNetworkConnectivity: number | null;
  averageConnectivity: number | null;
  minimumConnectivity: number | null;
  averageServedDemandFraction: number | null;
  minimumServedDemandFraction: number | null;
  averageServedDemandMbps: number;
  averageUnservedDemandMbps: number;
  averageResilienceScore: number | null;
  minimumResilienceScore: number | null;
  averageActiveLinks: number;
  averageConnectedComponents: number;
  averageIsolatedNodes: number;
  averagePostDisruptionResilience: number | null;
  worstPostDisruptionResilience: number | null;
  targetRegionCoverage: Record<
    string,
    {
      region: CoverageRegionId | "custom";
      averageCoverage: number | null;
      minimumCoverage: number | null;
      averageGroundNetworkCoverage: number | null;
    }
  >;
  redundancy: {
    totalNodes: number;
    averageActiveLinks: number;
    averageIsolatedNodes: number;
    averageConnectedComponents: number;
    articulationPointCount: number;
    bridgeLinkCount: number;
    singlePointOfFailureNodeCount: number;
    vulnerableNodeCount: number;
  };
}

export interface DesignObjectiveMetric {
  id: DesignSingleObjectiveId;
  label: string;
  /** Normalized [0, 1] value used in objective scores, or null if not measurable. */
  value: number | null;
  displayValue: string;
  description: string;
  formula: string;
  weight: number;
  usedInScore: boolean;
}

export interface DesignObjectiveAssessment {
  primary: DesignObjectiveId;
  primaryLabel: string;
  /** Selected objective value in [0, 1] for single objectives, or balanced weighted score. */
  score: number | null;
  scoreDisplay: string;
  formula: string;
  weights: DesignObjectiveWeights;
  normalizedWeights: DesignObjectiveWeights;
  metrics: DesignObjectiveMetric[];
  tradeoffNotes: string[];
}

export interface DesignEvaluationReport {
  schemaVersion: 1;
  valid: boolean;
  designId: string;
  designName: string;
  fingerprint: string;
  conditions: {
    epochUnixSeconds: number;
    evaluationTimesSeconds: number[];
    coverageSamplingStepDeg: number;
    coverageMinimumElevationDeg: number;
    targetRegions: CoverageRegionId[];
    coverageDefinition: CoverageDefinition;
    interSatelliteLinksEnabled: boolean;
    networkUpdateIntervalSeconds: number;
    resilienceWeights: ResilienceWeights;
  };
  inventory: DesignInventorySummary;
  cost: InfrastructureCostBreakdown;
  remainingBudget: number;
  constraintChecks: DesignConstraintCheck[];
  constraintViolations: string[];
  samples: DesignSampleSummary[];
  performance: DesignPerformanceSummary | null;
  disruptions: DesignDisruptionResult[];
  intelligence: InfrastructureIntelligenceReport | null;
  objective: DesignObjectiveAssessment | null;
  summary: {
    headline: string;
    reasons: string[];
    tradeoffs: string[];
  };
  suggestedImprovements: InfrastructureRecommendation[];
  limitations: string[];
}

export interface SavedDesignReport {
  id: string;
  designId: string;
  designName: string;
  createdAtIso: string;
  report: DesignEvaluationReport;
}

// ---------------------------------------------------------------------------
// Comparison
// ---------------------------------------------------------------------------

export type DesignComparisonMetricKey =
  | "totalCost"
  | "satelliteCount"
  | "groundStationCount"
  | "totalConfiguredCapacityMbps"
  | "averageCoverage"
  | "averageGroundNetworkCoverage"
  | "averageConnectivity"
  | "averageServedDemandFraction"
  | "averageUnservedDemandMbps"
  | "averageResilienceScore"
  | "averagePostDisruptionResilience"
  | "worstPostDisruptionResilience"
  | "averageActiveLinks"
  | "averageIsolatedNodes"
  | "singlePointOfFailureNodeCount"
  | "vulnerabilityCount";

export interface DesignComparisonRow {
  key: DesignComparisonMetricKey;
  label: string;
  unit: "count" | "Mbps" | "fraction" | "score" | "cost";
  a: number | null;
  b: number | null;
  delta: number | null;
  direction: "higher-better" | "higher-worse" | "neutral";
}

export interface DesignComparisonResult {
  a: { designId: string; name: string };
  b: { designId: string; name: string };
  equivalentConditions: {
    same: boolean;
    notes: string[];
  };
  rows: DesignComparisonRow[];
  advantages: { a: string[]; b: string[] };
  tradeoffs: string[];
  disruption: {
    id: DesignDisruptionId;
    label: string;
    a: { before: number | null; after: number | null; unservedAfterMbps: number | null };
    b: { before: number | null; after: number | null; unservedAfterMbps: number | null };
  }[];
  limitations: string[];
}

// ---------------------------------------------------------------------------
// Challenges
// ---------------------------------------------------------------------------

export interface DesignChallengeCriterion {
  id: string;
  label: string;
  actual: string | number | null;
  target: string | number | null;
  met: boolean;
  detail: string;
}

export interface DesignChallengeEvaluation {
  challengeId: DesignChallengeId;
  criteria: DesignChallengeCriterion[];
  complete: boolean;
  metCount: number;
  totalCount: number;
  evaluatedAtFingerprint: string | null;
}

export interface DesignChallengeDefinition {
  id: DesignChallengeId;
  name: string;
  shortName: string;
  objective: string;
  initialConditions: string[];
  constraints: string[];
  evaluationCriteria: string[];
  hints: string[];
  completionConditions: string[];
  postChallengeExplanation: string;
  difficulty: "Starter" | "Intermediate" | "Advanced";
  estimatedMinutes: number;
  /** Builds a fresh initial design (including budget, constraints, objectives, disruptions, targets). */
  createInitialDesign(): EngineeringDesign;
  /** Evaluates measurable completion conditions from a design evaluation report. */
  evaluate(report: DesignEvaluationReport): DesignChallengeEvaluation;
}

/** Preview classification for the 3D design view. */
export type DesignComponentChangeStatus = "existing" | "added" | "modified";

export interface DesignComponentPreview {
  satellites: {
    definition: SatelliteDefinition;
    change: DesignComponentChangeStatus;
  }[];
  groundStations: {
    station: GroundStation;
    change: DesignComponentChangeStatus;
  }[];
}

export interface DesignEvaluationWorkerRequest {
  type: "evaluate";
  design: EngineeringDesign;
}

export type DesignEvaluationWorkerResponse =
  | { type: "progress"; stage: string; label: string }
  | { type: "result"; report: DesignEvaluationReport }
  | { type: "error"; message: string };

export interface DesignOptimizationWorkerRequest {
  type: "optimize";
  design: EngineeringDesign;
  settings: DesignOptimizationSettings;
}

export type DesignOptimizationWorkerResponse =
  | {
      type: "progress";
      evaluatedConfigurations: number;
      maxEvaluations: number;
      iterations: number;
      maxIterations: number;
    }
  | { type: "result"; result: DesignOptimizationResult }
  | { type: "error"; message: string };

/** Converted configuration for optimizer/analyzer reuse. */
export type DesignConfiguration = InfrastructureConfiguration;

/** Re-exported helper types used by design UI and tests. */
export type {
  InfrastructureRecommendation,
  FailurePropagationChain,
  VulnerabilityCategory,
  VulnerabilitySeverity,
  NetworkNodeRef,
};
