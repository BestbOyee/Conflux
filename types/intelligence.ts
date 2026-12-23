/**
 * Phase 8 infrastructure intelligence domain types.
 *
 * These contracts are pure data: no React, Three.js, or Zustand imports. All
 * analysis results are computed deterministically from the current simulation
 * state or from isolated hypothetical copies. They are educational systems
 * analysis findings, not real-world engineering predictions.
 */

import type { CoverageRegionId, NodeRemovalImpactMetrics, ResilienceAssessment } from "./analysis";
import type { CommunicationLink, NetworkNodeRef } from "./network";
import type { GroundStation, Satellite, SatelliteDefinition } from "./space";
import type { SimulationMetrics, SimulationState } from "./simulation";

export type IntelligenceWorkspaceTab =
  | "overview"
  | "dependencies"
  | "vulnerabilities"
  | "stress"
  | "topology";

// ---------------------------------------------------------------------------
// Dependency analysis
// ---------------------------------------------------------------------------

export type DependencyKind =
  | "direct-communication"
  | "operational-ground-access"
  | "resource-shared-bottleneck"
  | "alternative-route";

export interface DependencyEdge {
  id: string;
  kind: DependencyKind;
  from: NetworkNodeRef;
  to: NetworkNodeRef;
  label: string;
  /** Active link ids along the modeled route, when applicable. */
  routeLinkIds: string[];
  /** Shared bottleneck link id or ids for resource dependencies. */
  sharedBottleneckLinkIds: string[];
  /** True when this is the only modeled route from the dependent node. */
  isOnlyRoute: boolean;
  /** Number of other modeled routes available to the dependent node. */
  alternativeRouteCount: number;
  description: string;
}

export interface OperationalDependency {
  target: NetworkNodeRef;
  targetName: string;
  routeLinkIds: string[];
  totalLatencyMs: number | null;
  isOnlyRoute: boolean;
  alternativeRouteCount: number;
}

export interface NodeDependencyProfile {
  ref: NetworkNodeRef;
  key: string;
  name: string;
  kind: "satellite" | "ground-station";
  operational: boolean;
  /** Active communication links directly incident to this node. */
  directLinkIds: string[];
  directNeighborKeys: string[];
  /** Operational routes to ground stations (for satellites) or via satellites (for stations). */
  operationalDependencies: OperationalDependency[];
  /** Nodes that lose ground access if this node is removed (from the active graph). */
  dependentNodeKeys: string[];
  /** Operational ground stations whose routes pass through a capacity bottleneck link. */
  sharedBottleneckLinkIds: string[];
  sharedBottleneckNodeKeys: string[];
  alternativeRouteCount: number;
  geographicRegionsServed: CoverageRegionId[];
  /** Sample points served through this node inside the regional coverage grid. */
  geographicServicePointCount: number;
  /** True when this node is an articulation point of the active graph. */
  articulationPoint: boolean;
  /** True when no alternative path exists for at least one dependent node. */
  singlePointOfFailure: boolean;
}

export interface GeographicServiceDependency {
  region: CoverageRegionId;
  sampledPoints: number;
  operationalCoveredPoints: number;
  groundAccessPoints: number;
  coveringSatelliteIds: string[];
  servingStationIds: string[];
  /** Fraction of sampled points with operational ground-network access in this region. */
  groundAccessFraction: number | null;
  /** True when no serving station or satellite dependence is unique. */
  redundant: boolean;
}

export interface SharedBottleneckGroup {
  linkId: string;
  label: string;
  utilization: number;
  unservedDemandMbps: number;
  affectedNodeKeys: string[];
  affectedSatelliteIds: string[];
}

export interface DependencyAnalysisResult {
  nodeProfiles: Record<string, NodeDependencyProfile>;
  edges: DependencyEdge[];
  geographicDependencies: GeographicServiceDependency[];
  sharedBottleneckGroups: SharedBottleneckGroup[];
  articulationPointKeys: string[];
  sampleStepDeg: number;
  limitations: string;
}

// ---------------------------------------------------------------------------
// Criticality analysis
// ---------------------------------------------------------------------------

export interface NodeCriticalityEntry {
  ref: NetworkNodeRef;
  key: string;
  name: string;
  kind: "satellite" | "ground-station";
  operational: boolean;
  rank: number;
  /** Transparent composite [0, 1]; see formula in the assessment. */
  criticalityScore: number;
  measures: {
    degree: number;
    normalizedDegree: number;
    betweenness: number;
    normalizedBetweenness: number;
    articulationPoint: boolean;
    dependentNodeCount: number;
    normalizedDependents: number;
    reachableGroundStations: number;
    alternativeRouteCount: number;
    geographicServicePointCount: number;
    normalizedServiceImportance: number;
    capacityMbps: number;
    utilization: number | null;
    removalImpact: NodeRemovalImpactMetrics | null;
    removalScore: number;
  };
  components: {
    removalConsequence: number;
    betweenness: number;
    dependents: number;
    degree: number;
    serviceImportance: number;
    lackOfAlternatives: number;
  };
  singlePointOfFailure: boolean;
  explanation: string[];
  vulnerabilities: string[];
}

export interface LinkCriticalityEntry {
  linkId: string;
  label: string;
  type: CommunicationLink["type"];
  source: NetworkNodeRef;
  destination: NetworkNodeRef;
  status: CommunicationLink["status"];
  degraded: boolean;
  capacityMbps: number;
  utilization: number;
  unservedDemandMbps: number;
  isBridge: boolean;
  removal: {
    groundReachableLossFraction: number;
    largestComponentLossFraction: number;
    allocatedDemandLossFraction: number;
    unservedDemandIncreaseMbps: number;
    newlyIsolatedNodeKeys: string[];
    satellitesLosingGroundAccessIds: string[];
  };
  criticalityScore: number;
  rank: number;
  explanation: string[];
}

export interface CriticalInfrastructureAssessment {
  nodes: NodeCriticalityEntry[];
  links: LinkCriticalityEntry[];
  articulationPointKeys: string[];
  bridgeLinkIds: string[];
  singlePointOfFailureNodeKeys: string[];
  singlePointOfFailureLinkIds: string[];
  formula: string;
  normalization: string;
  limitations: string;
}

// ---------------------------------------------------------------------------
// Vulnerability assessment
// ---------------------------------------------------------------------------

export type VulnerabilitySeverity = "critical" | "high" | "medium" | "low";

export type VulnerabilityCategory =
  | "single-point-of-failure"
  | "geographic-coverage"
  | "communication-redundancy"
  | "capacity"
  | "ground-station-dependence"
  | "isolation"
  | "weak-connectivity"
  | "limited-alternative-routes"
  | "resource-reserves";

export interface InfrastructureVulnerability {
  id: string;
  name: string;
  category: VulnerabilityCategory;
  severity: VulnerabilitySeverity;
  severityRationale: string;
  affectedNodeKeys: string[];
  affectedLinkIds: string[];
  affectedRegions: CoverageRegionId[];
  evidence: string[];
  whyExists: string;
  consequences: string[];
  mitigations: string[];
  metrics: Record<string, number | string | null>;
}

export interface VulnerabilityAssessment {
  vulnerabilities: InfrastructureVulnerability[];
  countsBySeverity: Record<VulnerabilitySeverity, number>;
  countsByCategory: Record<VulnerabilityCategory, number>;
  severityCriteria: string[];
  limitations: string;
}

// ---------------------------------------------------------------------------
// Hypothetical evaluation, stress testing, and propagation
// ---------------------------------------------------------------------------

export interface IntelligenceStateInput
  extends Pick<
    SimulationState,
    | "satellites"
    | "groundStations"
    | "links"
    | "metrics"
    | "failedLinkIds"
    | "demandByNodeKey"
    | "environmentalEffects"
  > {
  epochUnixSeconds?: number;
  simulationTimeSeconds?: number;
  baselineMetrics?: SimulationMetrics | null;
}

export interface HypotheticalOptions {
  interSatelliteLinksEnabled?: boolean;
  /** Coverage sampling step for resilience assessment. Degrees. Default 30 for speed. */
  coverageStepDeg?: number;
  coverageMinimumElevationDeg?: number;
}

export interface HypotheticalStateEvaluation {
  satellites: Satellite[];
  groundStations: GroundStation[];
  links: CommunicationLink[];
  metrics: SimulationMetrics;
  resilience: ResilienceAssessment;
  absoluteUnixSeconds: number;
  simulatedTimeSeconds: number;
  demandByNodeKey: Record<string, number>;
  failedLinkIds: string[];
  environmentalEffects: SimulationState["environmentalEffects"];
  interSatelliteLinksEnabled: boolean;
}

export type StressTestSpec =
  | { id?: string; kind: "remove-satellite"; satelliteId: string }
  | { id?: string; kind: "remove-ground-station"; groundStationId: string }
  | { id?: string; kind: "fail-link"; linkId: string }
  | {
      id?: string;
      kind: "multiple-failures";
      satelliteIds: string[];
      groundStationIds: string[];
      linkIds: string[];
      label?: string;
    }
  | { id?: string; kind: "regional-loss"; region: CoverageRegionId; label?: string }
  | { id?: string; kind: "percentage-loss"; percentage: number; label?: string }
  | {
      id?: string;
      kind: "capacity-reduction";
      percentage: number;
      target?: "all" | "ground-stations" | "satellites";
      label?: string;
    }
  | { id?: string; kind: "demand-increase"; percentage: number; label?: string };

export interface StressDeltaSummary {
  resilienceScore: number | null;
  servedDemandMbps: number;
  unservedDemandMbps: number;
  groundReachableSatellites: number;
  activeLinks: number;
  connectedComponents: number;
  isolatedNodes: number;
  operationalGroundStations: number;
  operationalSatellites: number;
  groundNetworkAccessCoverage: number | null;
  operationalCoverage: number | null;
}

export interface StressTestResult {
  id: string;
  spec: StressTestSpec;
  label: string;
  applicable: boolean;
  reason: string | null;
  baseline: HypotheticalStateEvaluation | null;
  after: HypotheticalStateEvaluation | null;
  deltas: StressDeltaSummary | null;
  propagation: FailurePropagationChain | null;
  /** Always true for computed tests; the active simulation state is never passed as output. */
  isolated: true;
}

export interface StressTestProgress {
  completed: number;
  total: number;
  currentId: string;
  currentLabel: string;
}

export interface StressTestBatchOptions {
  maxTests?: number;
  onProgress?: (progress: StressTestProgress) => void;
  shouldCancel?: () => boolean;
  hypotheticalOptions?: HypotheticalOptions;
}

export interface StressTestBatchResult {
  results: StressTestResult[];
  requestedCount: number;
  /** Applicable cases actually recalculated in an isolated copy. */
  testedCount: number;
  /** Cases rejected as not applicable (for example unknown target). */
  notApplicableCount: number;
  /** Requested cases not evaluated because of the case limit or cancellation. */
  skippedCount: number;
  cancelled: boolean;
  /** True only when every requested case was evaluated and none were cancelled or truncated. */
  complete: boolean;
  maxTests: number;
  limitationReason: string | null;
}

export type PropagationStageKind =
  | "direct-failure"
  | "network-disconnection"
  | "capacity-shift"
  | "coverage-loss"
  | "secondary-failure";

export interface FailurePropagationStage {
  id: string;
  kind: PropagationStageKind;
  title: string;
  /** True only when actual before/after calculations or event records support this stage. */
  supported: boolean;
  evidence: string[];
  affectedNodeKeys: string[];
  affectedLinkIds: string[];
  affectedRegions?: CoverageRegionId[];
}

export interface FailurePropagationChain {
  id: string;
  triggerLabel: string;
  triggerRef: NetworkNodeRef | null;
  triggerLinkId: string | null;
  stages: FailurePropagationStage[];
  /** True only when before/after calculations were available. */
  derivedFromCalculations: boolean;
  limitations: string;
}

// ---------------------------------------------------------------------------
// Topology analysis and deterministic graph layout
// ---------------------------------------------------------------------------

export interface TopologyNode {
  ref: NetworkNodeRef;
  key: string;
  label: string;
  kind: "satellite" | "ground-station";
  operational: boolean;
  status: "operational" | "degraded" | "offline";
  degree: number;
  componentIndex: number;
  critical: boolean;
  vulnerable: boolean;
  singlePointOfFailure: boolean;
  geographicRegion?: CoverageRegionId | string;
  groundReachable: boolean;
}

export interface TopologyLink {
  linkId: string;
  source: NetworkNodeRef;
  destination: NetworkNodeRef;
  type: CommunicationLink["type"];
  status: CommunicationLink["status"];
  degraded: boolean;
  temporary: boolean;
  critical: boolean;
  capacityMbps: number;
  utilization: number;
  unservedDemandMbps: number;
}

export interface TopologyPosition {
  x: number;
  y: number;
}

export interface TopologyLayout {
  positions: Record<string, TopologyPosition>;
  width: number;
  height: number;
  deterministic: true;
}

export interface TopologyAnalysisResult {
  nodes: TopologyNode[];
  links: TopologyLink[];
  componentCount: number;
  components: {
    index: number;
    nodeKeys: string[];
    size: number;
    operationalSatellites: number;
    operationalGroundStations: number;
    edgeCount: number;
    diameter: number | null;
    averagePathLength: number | null;
  }[];
  largestComponentSize: number;
  largestComponentFraction: number | null;
  fragmentation: number | null;
  diameter: number | null;
  averagePathLength: number | null;
  networkDensity: number;
  averageDegree: number;
  isolatedNodeKeys: string[];
  articulationPointKeys: string[];
  bridgeLinkIds: string[];
  redundancyDistribution: {
    degreeZero: number;
    degreeOne: number;
    degreeTwo: number;
    degreeThreeOrMore: number;
    degreeCounts: Record<string, number>;
  };
  failedNodeKeys: string[];
  layout: TopologyLayout;
  limitations: string;
}

// ---------------------------------------------------------------------------
// Recommendations
// ---------------------------------------------------------------------------

export type RecommendationAction =
  | {
      kind: "add-ground-station";
      station: GroundStation;
    }
  | {
      kind: "add-satellite";
      satellite: SatelliteDefinition;
    }
  | {
      kind: "increase-capacity";
      node: NetworkNodeRef;
      addedCapacityMbps: number;
      newCapacityMbps: number;
    }
  | {
      kind: "reduce-demand";
      node: NetworkNodeRef;
      newDemandMbps: number;
    };

export interface RecommendationTestResult {
  tested: boolean;
  testedAtSimSeconds: number;
  baseline: {
    resilienceScore: number | null;
    servedDemandMbps: number;
    unservedDemandMbps: number;
    groundReachableSatellites: number;
    activeLinks: number;
    operationalCoverage: number | null;
    groundNetworkAccessCoverage: number | null;
    connectedComponents: number;
  };
  after: {
    resilienceScore: number | null;
    servedDemandMbps: number;
    unservedDemandMbps: number;
    groundReachableSatellites: number;
    activeLinks: number;
    operationalCoverage: number | null;
    groundNetworkAccessCoverage: number | null;
    connectedComponents: number;
  };
  delta: {
    resilienceScore: number | null;
    servedDemandMbps: number;
    unservedDemandMbps: number;
    groundReachableSatellites: number;
    activeLinks: number;
    operationalCoverage: number | null;
    groundNetworkAccessCoverage: number | null;
    connectedComponents: number;
  };
  improved: boolean;
  reason: string | null;
}

export interface InfrastructureRecommendation {
  id: string;
  title: string;
  problem: string;
  evidence: string[];
  proposedIntervention: string;
  expectedImprovement: string;
  tradeoffs: string[];
  estimatedCost: {
    modeled: boolean;
    amount: number | null;
    unit: "simulated relative units" | null;
    note: string;
  };
  action: RecommendationAction | null;
  /** True only if the intervention was evaluated in an isolated simulated state. */
  tested: boolean;
  status: "tested-improvement" | "tested-no-improvement" | "untested";
  testResult: RecommendationTestResult | null;
  category: VulnerabilityCategory | "criticality";
}

export interface RecommendationEngineResult {
  recommendations: InfrastructureRecommendation[];
  testedCount: number;
  untestedCount: number;
  baselineSimulatedTimeSeconds: number;
  limitations: string;
}

// ---------------------------------------------------------------------------
// Combined cached report
// ---------------------------------------------------------------------------

export interface InfrastructureIntelligenceReport {
  generatedAtSimSeconds: number;
  scenarioId: string | null;
  dependencies: DependencyAnalysisResult;
  criticality: CriticalInfrastructureAssessment;
  vulnerabilities: VulnerabilityAssessment;
  topology: TopologyAnalysisResult;
  recommendations: RecommendationEngineResult;
  /** Ground-network-access coverage weaknesses sampled for the 3D overlay. */
  coverageWeaknessPoints: {
    latitudeRad: number;
    longitudeRad: number;
    operational: boolean;
    groundNetworkAccess: boolean;
  }[];
  limitations: string;
}

export interface IntelligenceAnalysisOptions extends HypotheticalOptions {
  /** Include tested recommendations in the combined report. Default true. */
  includeRecommendations?: boolean;
  /** Coverage grid used for dependency/service analysis. Degrees. Default 30. */
  dependencySampleStepDeg?: number;
  /** Maximum candidate recommendations to test. Default 6. */
  maxRecommendations?: number;
  /** Scenario id recorded in the report, if any. */
  scenarioId?: string | null;
}
