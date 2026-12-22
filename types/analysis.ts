/**
 * Phase 5 analysis, bottleneck, optimization, comparison, and experiment types.
 *
 * These contracts are independent of React, Three.js, and Zustand so the
 * analysis and optimization engines can run in tests or a worker.
 */

import type { NetworkNodeRef } from "./network";
import type {
  GroundStation,
  SatelliteDefinition,
} from "./space";

/** Configurable weights for the CONFLUX composite resilience score. */
export interface ResilienceWeights {
  /** Infrastructure availability weight. */
  availability: number;
  /** Network connectivity weight. */
  connectivity: number;
  /** Geographic coverage weight. */
  coverage: number;
  /** Communication demand served weight. */
  demandServed: number;
}

export type ResilienceComponentKey = keyof ResilienceWeights;

export const RESILIENCE_COMPONENT_KEYS: readonly ResilienceComponentKey[] = [
  "availability",
  "connectivity",
  "coverage",
  "demandServed",
];

export interface InfrastructureAvailabilityMetrics {
  totalSatellites: number;
  operationalSatellites: number;
  satelliteAvailabilityFraction: number | null;
  totalGroundStations: number;
  operationalGroundStations: number;
  groundStationAvailabilityFraction: number | null;
  totalNodes: number;
  operationalNodes: number;
  overallAvailabilityFraction: number | null;
}

export interface NetworkConnectivityMetrics {
  connectedComponents: number;
  largestComponentSize: number;
  totalNodes: number;
  largestComponentFraction: number | null;
  isolatedNodes: number;
  operationalSatellites: number;
  groundReachableOperationalSatellites: number;
  /** Fraction of operational satellites reachable from an operational station. */
  groundConnectedSatelliteFraction: number | null;
  operationalGroundStations: number;
  reachableOperationalGroundStations: number;
  satellitesWithoutGroundConnection: number;
}

export interface CommunicationCapacityMetrics {
  /** Sum of node capacity over every satellite and ground station. Mbps. */
  totalTheoreticalCapacityMbps: number;
  /** Sum of node capacity over operational nodes. Mbps. */
  availableCapacityMbps: number;
  /** Sum of allocated demand over active links. Mbps. */
  usedCapacityMbps: number;
  /** availableCapacityMbps - usedCapacityMbps, clamped at zero. Mbps. */
  remainingCapacityMbps: number;
  offeredDemandMbps: number;
  unservedDemandMbps: number;
  servedDemandFraction: number | null;
  overloadedLinks: number;
  overloadedNodes: number;
  averageLinkUtilization: number;
}

export type CoverageDefinition =
  | "geometric-visibility"
  | "operational-coverage"
  | "ground-network-access";

export type CoverageRegionId =
  | "global"
  | "north-america"
  | "south-america"
  | "europe"
  | "africa"
  | "asia"
  | "oceania"
  | "polar";

export interface GeographicBounds {
  minLatitudeDeg: number;
  maxLatitudeDeg: number;
  minLongitudeDeg: number;
  maxLongitudeDeg: number;
}

export interface CoverageOptions {
  /** Explicit minimum elevation angle. Degrees. Default 10 degrees. */
  minimumElevationDeg?: number;
  /** Latitude/longitude grid spacing. Degrees. Default 15 degrees. */
  samplingStepDeg?: number;
  /** Named region, or global. Default `global`. */
  region?: CoverageRegionId;
  /** Optional custom target area. Overrides `region` when present. */
  customBounds?: GeographicBounds;
  /** Which coverage definition is selected for the composite score. */
  definition?: CoverageDefinition;
}

export interface CoverageSamplePoint {
  id: string;
  latitudeRad: number;
  longitudeRad: number;
  region: CoverageRegionId | "custom";
}

export interface GeographicCoverageMetrics {
  region: CoverageRegionId | "custom";
  definition: CoverageDefinition;
  sampleCount: number;
  minimumElevationDeg: number;
  samplingStepDeg: number;
  geometricCoveredPoints: number;
  operationalCoveredPoints: number;
  groundNetworkAccessPoints: number;
  geometricCoverageFraction: number | null;
  operationalCoverageFraction: number | null;
  groundNetworkAccessFraction: number | null;
  /** Fraction under the selected coverage definition, or null when empty. */
  selectedCoverageFraction: number | null;
}

export interface ResilienceComponentContribution {
  key: ResilienceComponentKey;
  label: string;
  /** Component value normalized to [0, 1], or null when not measurable. */
  value: number | null;
  weight: number;
  /** weight * value, or null when value is null. */
  weightedValue: number | null;
  /** Contribution to the 0-100 score, or null when value is null. */
  contributionPoints: number | null;
}

export interface ResilienceAssessment {
  availability: InfrastructureAvailabilityMetrics;
  connectivity: NetworkConnectivityMetrics;
  capacity: CommunicationCapacityMetrics;
  coverage: {
    global: GeographicCoverageMetrics;
    selected: GeographicCoverageMetrics;
  };
  components: Record<ResilienceComponentKey, number | null>;
  weights: ResilienceWeights;
  weightValidation: { valid: boolean; reason: string | null };
  /** 0-100 CONFLUX composite score, or null when a component is missing. */
  score: number | null;
  contributions: ResilienceComponentContribution[];
  missingComponents: ResilienceComponentKey[];
  /** Underlying network metrics from the same snapshot. */
  networkMetrics: NonNullable<import("./simulation").SimulationMetrics>;
}

export interface BaselinePerformanceRatio {
  /** Q is served communication throughput (allocated demand). Mbps. */
  measurement: "allocated-demand-mbps";
  baselineValueMbps: number;
  afterValueMbps: number;
  /** after / baseline, or null when baseline is zero. */
  ratio: number | null;
  reason: string | null;
}

export interface InfrastructureBudget {
  /** Total cost limit for the whole configuration in simulated relative units. */
  totalBudget: number;
  /** Simulated deployment cost per satellite. */
  satelliteCost: number;
  /** Simulated construction cost per ground station. */
  groundStationCost: number;
  /** Simulated cost per 100 Mbps of capacity above reference capacity. */
  capacityUpgradeCostPer100Mbps: number;
  /** Reference satellite capacity before upgrade cost applies. Mbps. */
  referenceSatelliteCapacityMbps: number;
  /** Reference station capacity before upgrade cost applies. Mbps. */
  referenceStationCapacityMbps: number;
  maxSatellites?: number;
  maxGroundStations?: number;
}

export interface InfrastructureCostBreakdown {
  satelliteCost: number;
  groundStationCost: number;
  capacityUpgradeCost: number;
  totalCost: number;
  satelliteCount: number;
  groundStationCount: number;
}

/**
 * Immutable complete configuration used by comparison and optimization.
 * Runtime positions, statuses, and links are always recomputed by the engine.
 */
export interface InfrastructureConfiguration {
  id: string;
  name: string;
  description?: string;
  epochUnixSeconds: number;
  satellites: SatelliteDefinition[];
  groundStations: GroundStation[];
  interSatelliteLinksEnabled: boolean;
  networkUpdateIntervalSeconds: number;
  demandByNodeKey: Record<string, number>;
  failedLinkIds: string[];
  budget: InfrastructureBudget;
}

export interface OptimizationConstraints {
  maxSatellites?: number;
  maxGroundStations?: number;
  /** Minimum operational coverage fraction in [0, 1]. */
  minGeographicCoverage?: number;
  /** Minimum largest-component share in [0, 1]. */
  minNetworkConnectivity?: number;
  /** Minimum served demand fraction in [0, 1]. */
  minDemandServed?: number;
  /** Minimum average post-disruption resilience score in [0, 100]. */
  minPerformanceAfterDisruption?: number;
}

export type OptimizationObjective =
  | "maximize-coverage"
  | "maximize-ground-connectivity"
  | "maximize-network-connectivity"
  | "maximize-demand-served"
  | "maximize-disruption-resilience"
  | "minimize-cost";

export interface OrbitalAdjustment {
  satelliteId: string;
  label: string;
  altitudeMeters?: number;
  inclinationDeg?: number;
  raanDeg?: number;
  meanAnomalyDeg?: number;
}

export interface CandidateDemandChange {
  node: NetworkNodeRef;
  demandMbps: number;
  label: string;
}

export interface OptimizationCandidateSet {
  /** Additional satellite definitions that may be added. IDs must not collide. */
  satellites?: SatelliteDefinition[];
  /** Candidate ground stations that may be added. IDs must not collide. */
  groundStations?: GroundStation[];
  /** Optional adjustments to existing satellite orbits. */
  orbitAdjustments?: OrbitalAdjustment[];
  /** Optional capacity upgrades applied to existing nodes. Mbps. */
  capacityUpgrades?: { node: NetworkNodeRef; addedCapacityMbps: number; label: string }[];
  /** Optional explicit demand changes. */
  demandChanges?: CandidateDemandChange[];
}

export type DisruptionTestKind =
  | "disable-satellite"
  | "disable-multiple-satellites"
  | "disable-ground-station"
  | "disable-link"
  | "capacity-overload"
  | "combined";

export interface DisruptionTestSpec {
  id: string;
  label: string;
  kind: DisruptionTestKind;
  satelliteIds?: string[];
  groundStationIds?: string[];
  linkIds?: string[];
  overloads?: { node: NetworkNodeRef; demandMbps: number }[];
  restore?: boolean;
}

export interface DisruptionTestResult {
  spec: DisruptionTestSpec;
  supported: boolean;
  reason: string | null;
  targetSummary: string;
  before: ResilienceAssessment | null;
  after: ResilienceAssessment | null;
  restored: ResilienceAssessment | null;
  baselineRelative: BaselinePerformanceRatio | null;
  resilienceChangePoints: number | null;
  eventIds: string[];
}

export interface DisruptionTestSuiteResult {
  results: DisruptionTestResult[];
  averageAfterResilienceScore: number | null;
  worstAfterResilienceScore: number | null;
  supportedTestCount: number;
}

export interface TimeSample {
  simulationTimeSeconds: number;
  unixSeconds: number;
  resilience: ResilienceAssessment;
}

export interface OutageInterval {
  startSimulationSeconds: number;
  endSimulationSeconds: number;
  durationSeconds: number;
}

export interface TimeSeriesEvaluation {
  intervalSeconds: number;
  sampleIntervalSeconds: number;
  sampleCount: number;
  samples: TimeSample[];
  averageGeographicCoverage: number | null;
  minimumGeographicCoverage: number | null;
  averageGroundConnectedSatelliteFraction: number | null;
  minimumGroundConnectedSatelliteFraction: number | null;
  averageNetworkConnectivity: number | null;
  minimumNetworkConnectivity: number | null;
  averageResilienceScore: number | null;
  minimumResilienceScore: number | null;
  fullConnectivityFraction: number | null;
  outageIntervals: OutageInterval[];
  totalOutageDurationSeconds: number;
  maximumUninterruptedOutageSeconds: number;
  deterministic: true;
  limitations: string;
}

export interface OptimizationSettings {
  objective: OptimizationObjective;
  weights: ResilienceWeights;
  constraints: OptimizationConstraints;
  /** Sample times used for candidate evaluation. Seconds from t = 0. */
  evaluationTimesSeconds: number[];
  disruptionTests: DisruptionTestSpec[];
  maxEvaluations: number;
  maxIterations: number;
  maxCandidateNeighborsPerStep?: number;
  coverageOptions?: CoverageOptions;
}

export interface CandidateEvaluationSummary {
  cost: InfrastructureCostBreakdown;
  constraintsSatisfied: boolean;
  violations: string[];
  objectiveScore: number;
  averageCoverage: number | null;
  minimumCoverage: number | null;
  averageGroundConnectivity: number | null;
  averageNetworkConnectivity: number | null;
  minimumNetworkConnectivity: number | null;
  averageDemandServed: number | null;
  minimumDemandServed: number | null;
  averageResilienceScore: number | null;
  averagePostDisruptionResilience: number | null;
  worstPostDisruptionResilience: number | null;
  evaluatedTimesSeconds: number[];
  satelliteCount: number;
  groundStationCount: number;
  activeLinksAtFirstSample: number | null;
  servedDemandMbpsAtFirstSample: number | null;
}

export type OptimizationAction =
  | { kind: "add-satellite"; satellite: SatelliteDefinition; label: string }
  | { kind: "add-ground-station"; groundStation: GroundStation; label: string }
  | { kind: "adjust-orbit"; adjustment: OrbitalAdjustment }
  | { kind: "increase-capacity"; node: NetworkNodeRef; addedCapacityMbps: number; label: string }
  | { kind: "change-demand"; node: NetworkNodeRef; demandMbps: number; label: string };

export interface OptimizationResult {
  status: "feasible" | "no-feasible-solution";
  objective: OptimizationObjective;
  /** Always "best-found" because the algorithm is a deterministic heuristic. */
  optimality: "best-found-not-global-proof";
  baseline: InfrastructureConfiguration;
  best: InfrastructureConfiguration | null;
  baselineSummary: CandidateEvaluationSummary;
  bestSummary: CandidateEvaluationSummary | null;
  actions: OptimizationAction[];
  improvements: { metric: string; before: number | null; after: number | null; delta: number | null }[];
  explanation: string[];
  evaluatedConfigurations: number;
  iterations: number;
  limitReason: string | null;
  reasons: string[];
}

export type ComparisonMetricKey =
  | "totalSatellites"
  | "totalGroundStations"
  | "totalCost"
  | "operationalCoverage"
  | "groundConnectedSatelliteFraction"
  | "activeLinks"
  | "connectedComponents"
  | "availableCapacityMbps"
  | "allocatedDemandMbps"
  | "unservedDemandMbps"
  | "resilienceScore"
  | "averageAfterDisruptionScore";

export interface ComparisonRow {
  key: ComparisonMetricKey;
  label: string;
  unit: "count" | "Mbps" | "fraction" | "score" | "cost";
  a: number | null;
  b: number | null;
  delta: number | null;
  direction: "higher-better" | "higher-worse" | "neutral";
}

export interface ConfigurationDifference {
  addedSatelliteIds: string[];
  removedSatelliteIds: string[];
  changedSatelliteIds: string[];
  addedGroundStationIds: string[];
  removedGroundStationIds: string[];
  changedGroundStationIds: string[];
  demandChanges: { nodeKey: string; a: number | null; b: number | null }[];
  capacityChanges: { nodeKey: string; a: number; b: number }[];
  totalCostDelta: number;
}

export interface ScenarioComparisonResult {
  a: InfrastructureConfiguration;
  b: InfrastructureConfiguration;
  evaluationTimesSeconds: number[];
  equivalentConditions: {
    epochUnixSeconds: number;
    sameEpoch: boolean;
    sameTimes: boolean;
    sampleCount: number;
  };
  rows: ComparisonRow[];
  differences: ConfigurationDifference;
  sampleSeries: {
    timeSeconds: number;
    a: ResilienceAssessment;
    b: ResilienceAssessment;
  }[];
  disruptionResults: {
    test: DisruptionTestSpec;
    a: DisruptionTestResult;
    b: DisruptionTestResult;
  }[];
  averageAfterDisruption: { a: number | null; b: number | null };
}

export interface ResilienceExperimentDefinition {
  scenarioId: string;
  startingConfigurationId: string;
  budget: InfrastructureBudget;
  constraints: OptimizationConstraints;
  objective: OptimizationObjective;
  candidateSatellites: SatelliteDefinition[];
  candidateGroundStations: GroundStation[];
  candidateOrbitAdjustments?: OrbitalAdjustment[];
  candidateCapacityUpgrades?: {
    node: NetworkNodeRef;
    addedCapacityMbps: number;
    label: string;
  }[];
  disruptionTests: DisruptionTestSpec[];
  targetCoverage: number;
  targetGroundConnectivity: number;
  completionCriteria: string[];
  explanation: string;
}

export interface ResilienceScenarioMetadata {
  experiment: ResilienceExperimentDefinition;
}

export interface NodeRemovalImpactMetrics {
  ref: NetworkNodeRef;
  name: string;
  operational: boolean;
  articulationPoint: boolean;
  groundReachableSatellitesBefore: number;
  groundReachableSatellitesAfter: number;
  groundReachableLossFraction: number;
  largestComponentBefore: number;
  largestComponentAfter: number;
  largestComponentLossFraction: number;
  allocatedDemandBeforeMbps: number;
  allocatedDemandAfterMbps: number;
  allocatedDemandLossFraction: number;
  unservedDemandIncreaseMbps: number;
  newlyIsolatedNodeKeys: string[];
  satellitesLosingGroundAccessIds: string[];
}

export interface CriticalInfrastructureEntry {
  ref: NetworkNodeRef;
  name: string;
  kind: "satellite" | "ground-station";
  rank: number;
  criticalityScore: number;
  components: {
    groundAccessLoss: number;
    largestComponentLoss: number;
    demandThroughputLoss: number;
    articulationContribution: number;
  };
  articulationPoint: boolean;
  removal: NodeRemovalImpactMetrics;
}

export interface CapacityBottleneckReport {
  overloadedLinks: {
    linkId: string;
    label: string;
    utilization: number;
    offeredDemandMbps: number;
    allocatedDemandMbps: number;
    unservedDemandMbps: number;
    capacityMbps: number;
  }[];
  nearCapacityLinks: {
    linkId: string;
    label: string;
    utilization: number;
    remainingCapacityMbps: number;
  }[];
  highUtilizationStations: {
    stationId: string;
    name: string;
    utilization: number;
    allocatedDemandMbps: number;
    capacityMbps: number;
  }[];
  constrainedSatellites: {
    satelliteId: string;
    name: string;
    incidentLinkIds: string[];
    unservedDemandMbps: number;
    allocatedDemandMbps: number;
    capacityMbps: number;
    utilization: number;
  }[];
}

export interface BottleneckAnalysisResult {
  articulationPointKeys: string[];
  ranking: CriticalInfrastructureEntry[];
  removals: NodeRemovalImpactMetrics[];
  capacity: CapacityBottleneckReport;
  thresholds: {
    nearCapacityUtilization: number;
    highStationUtilization: number;
    criticalityFormula: string;
  };
}

export interface AnalysisHighlight {
  label: string;
  color: string;
  nodeKeys: string[];
  linkIds: string[];
}

export interface ProposedInfrastructurePreview {
  label: string;
  satellites: SatelliteDefinition[];
  groundStations: Pick<
    GroundStation,
    "id" | "name" | "latitudeRad" | "longitudeRad" | "altitudeMeters"
  >[];
}
