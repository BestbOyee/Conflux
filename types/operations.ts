/**
 * Phase 11 operations, mission planning, and dynamic resource contracts.
 *
 * These contracts are independent of React, Three.js, Zustand, and Next.js.
 * Units: simulated time is seconds from the run's epoch; demand and capacity
 * are Mbps; battery energy is Wh; resource budget and cost values are
 * illustrative relative units (not currency).
 */

import type {
  DemandAllocationPolicy,
  DemandPriority,
  NetworkNodeRef,
  PriorityClassAllocation,
} from "./network";
import type { CoverageRegionId } from "./analysis";
import type { OrbitalElements } from "./space";

export type { DemandAllocationPolicy, DemandPriority, PriorityClassAllocation };

// ---------------------------------------------------------------------------
// Scheduled operational events
// ---------------------------------------------------------------------------

export type OperationsEventType =
  | "satellite-activation"
  | "satellite-deactivation"
  | "ground-station-outage"
  | "ground-station-restoration"
  | "satellite-maintenance"
  | "ground-station-maintenance"
  | "communication-capacity-change"
  | "increased-communication-demand"
  | "power-depletion"
  | "satellite-repositioning"
  | "infrastructure-upgrade"
  | "space-weather"
  | "satellite-maintenance-completion"
  | "ground-station-maintenance-completion"
  | "satellite-repositioning-completion";

export type OperationsEventSource = "user" | "scenario" | "automatic";

export type OperationsEventStatus = "scheduled" | "completed" | "failed" | "cancelled";

export interface MaintenanceParameters {
  /** Length of the maintenance window. Seconds. */
  durationSeconds: number;
  /** Optional operator note. */
  note?: string;
}

export interface CommunicationCapacityParameters {
  /** New communication capacity for the target. Mbps. */
  capacityMbps: number;
}

export interface DemandChangeParameters {
  node: NetworkNodeRef;
  priority: DemandPriority;
  /** Demand level for the chosen node and priority class. Mbps. */
  demandMbps: number;
}

export interface RepositioningParameters {
  /** Target circular orbit applied when the maneuver completes. */
  orbit: OrbitalElements;
  /** Maneuver duration under the simplified model. Seconds. */
  durationSeconds: number;
  /** Battery energy deducted at maneuver start under the simplified model. Wh. */
  powerCostWh: number;
}

export interface RepositioningCompletionParameters {
  orbit: OrbitalElements;
}

export interface InfrastructureUpgradeParameters {
  capacityMbps: number;
}

export interface SpaceWeatherParameters {
  durationSeconds: number;
  affectedSatelliteIds: string[] | null;
  powerGenerationMultiplier: number;
  powerConsumptionMultiplier: number;
  communicationCapacityMultiplier: number;
  degradeAvailability: boolean;
  label?: string;
}

export interface OperationsEventParametersByType {
  "satellite-activation": { note?: string };
  "satellite-deactivation": { reason?: string };
  "ground-station-outage": { reason?: string };
  "ground-station-restoration": Record<string, never>;
  "satellite-maintenance": MaintenanceParameters;
  "ground-station-maintenance": MaintenanceParameters;
  "communication-capacity-change": CommunicationCapacityParameters;
  "increased-communication-demand": DemandChangeParameters;
  "power-depletion": { reason?: string };
  "satellite-repositioning": RepositioningParameters;
  "infrastructure-upgrade": InfrastructureUpgradeParameters;
  "space-weather": SpaceWeatherParameters;
  "satellite-maintenance-completion": Record<string, never>;
  "ground-station-maintenance-completion": Record<string, never>;
  "satellite-repositioning-completion": RepositioningCompletionParameters;
}

export type OperationsEventParameters = OperationsEventParametersByType[OperationsEventType];

export type OperationsEventTargetKind = "satellite" | "ground-station" | "network";

export interface OperationsEventValidation {
  valid: boolean;
  reason: string | null;
  checkedAtSimSeconds: number;
}

export interface OperationsEventResult {
  summary: string;
  effects: string[];
  simulationEventIds: string[];
  metricsAfter: {
    activeLinks: number;
    operationalSatellites: number;
    operationalGroundStations: number;
    unservedDemandMbps: number;
    totalAllocatedDemandMbps: number;
  } | null;
}

export type OperationsScheduledEvent = {
  [K in OperationsEventType]: {
    id: string;
    type: K;
    label: string;
    targetKind: OperationsEventTargetKind;
    targetId: string;
    /** Planned simulation time for execution. Seconds from t = 0. */
    scheduledAtSimSeconds: number;
    source: OperationsEventSource;
    /** Set for deterministic automatic follow-ups (maintenance/restore/completion). */
    generatedByEventId: string | null;
    parameters: OperationsEventParametersByType[K];
    status: OperationsEventStatus;
    validation: OperationsEventValidation;
    /** Actual simulation time of execution when completed or failed. */
    executedAtSimSeconds: number | null;
    result: OperationsEventResult | null;
    failureReason: string | null;
    cancelledAtSimSeconds: number | null;
  };
}[OperationsEventType];

// ---------------------------------------------------------------------------
// Telemetry and run state
// ---------------------------------------------------------------------------

export interface OperationsBudgetState {
  /** Total operational budget for the run. Illustrative relative units. */
  totalUnits: number;
  /** Budget spent by completed maintenance, upgrades, and repositioning. Units. */
  spentUnits: number;
}

export interface ActiveMaintenanceWindow {
  /** Operations event id of the maintenance start. */
  eventId: string;
  targetKind: "satellite" | "ground-station";
  targetId: string;
  startedAtSimSeconds: number;
  endsAtSimSeconds: number;
}

export interface OperationsTelemetrySample {
  atSimSeconds: number;
  totalSatellites: number;
  operationalSatellites: number;
  totalGroundStations: number;
  operationalGroundStations: number;
  activeLinks: number;
  groundReachableSatellites: number;
  /**
   * Fraction of operational satellites that can reach an operational ground
   * station through the active graph, in [0, 1]. Zero when no satellite is
   * operational.
   */
  networkAvailabilityFraction: number;
  /** Operational nodes divided by total nodes, in [0, 1]. */
  infrastructureAvailabilityFraction: number;
  /** Allocated demand across active links. Mbps. */
  allocatedDemandMbps: number;
  /** Unserved demand (links and unconnected demand nodes). Mbps. */
  unservedDemandMbps: number;
  /** Allocated + unserved demand. Mbps. */
  offeredDemandMbps: number;
  /** Sum of capacity over active links. Mbps. */
  availableLinkCapacityMbps: number;
  averageLinkUtilization: number;
  overloadedLinkCount: number;
  minSatellitePowerWh: number;
  minSatellitePowerFraction: number;
  totalSatellitePowerWh: number;
  totalSatellitePowerCapacityWh: number;
  activeMaintenanceCount: number;
  budgetSpentUnits: number;
  budgetRemainingUnits: number;
  servedByPriorityMbps: Record<DemandPriority, number>;
  unservedByPriorityMbps: Record<DemandPriority, number>;
}

export interface OperationsRunState {
  id: string;
  label: string;
  /** Simulation time when the operations layer was initialized. Seconds. */
  startedAtSimSeconds: number;
  /** Configured operational period from t = 0. Seconds. */
  durationSimSeconds: number;
  completed: boolean;
  completedAtSimSeconds: number | null;
  schedule: OperationsScheduledEvent[];
  allocationPolicy: DemandAllocationPolicy;
  /** Per-node demand profile by priority class. Mbps. */
  demandByNodeKeyByPriority: Record<string, Partial<Record<DemandPriority, number>>>;
  missions: OperationsMission[];
  telemetry: OperationsTelemetrySample[];
  telemetryIntervalSeconds: number;
  lastTelemetryAtSimSeconds: number;
  budget: OperationsBudgetState;
  activeMaintenance: ActiveMaintenanceWindow[];
  challengeId: string | null;
  /** Network option copied from the scenario so isolated tests match the active run. */
  interSatelliteLinksEnabled: boolean;
}

/** Initial operations configuration attached to a scenario definition. */
export interface OperationsSetup {
  durationSimSeconds: number;
  schedule?: OperationsScheduledEvent[];
  allocationPolicy?: DemandAllocationPolicy;
  demandByNodeKeyByPriority?: Record<string, Partial<Record<DemandPriority, number>>>;
  missions?: OperationsMission[];
  budgetTotalUnits?: number;
  telemetryIntervalSeconds?: number;
  challengeId?: OperationsChallengeId | null;
}

// ---------------------------------------------------------------------------
// Missions
// ---------------------------------------------------------------------------

export type MissionCategory =
  | "global-communications"
  | "emergency-response"
  | "scientific-observation"
  | "infrastructure-continuity"
  | "resource-constrained";

export type MissionStatus = "scheduled" | "active" | "completed" | "failed";

export type MissionMetricId =
  | "coverageFraction"
  | "demandServedFraction"
  | "missionUptimeFraction"
  | "networkAvailabilityFraction"
  | "infrastructureAvailabilityFraction"
  | "minimumSatellitePowerFraction"
  | "averageUnservedDemandMbps"
  | "resourceUsageUnits"
  | "failedScheduledEventCount"
  | "operationalSatelliteCount"
  | "operationalGroundStationCount";

export type MissionConditionOperator = ">=" | "<=" | ">" | "<";

export interface MissionCondition {
  id: string;
  label: string;
  metric: MissionMetricId;
  operator: MissionConditionOperator;
  threshold: number;
  description?: string;
}

export interface OperationsMission {
  id: string;
  /** Template id used to create the mission, or null for a fully custom mission. */
  templateId: string | null;
  name: string;
  category: MissionCategory;
  description: string;
  objectives: string[];
  targetRegion: CoverageRegionId | null;
  /** Required served communication demand for the mission. Mbps. */
  requiredCommunicationCapacityMbps: number;
  requiredOperationalSatellites: number;
  requiredOperationalGroundStations: number;
  priority: DemandPriority;
  startAtSimSeconds: number;
  durationSimSeconds: number;
  resourceBudgetUnits: number;
  assignedSatelliteIds: string[];
  successConditions: MissionCondition[];
  failureConditions: MissionCondition[];
  createdBy: "template" | "user" | "scenario";
}

export interface MissionConditionResult {
  conditionId: string;
  label: string;
  metric: MissionMetricId;
  operator: MissionConditionOperator;
  threshold: number;
  observedValue: number | null;
  /** Null when the value is unavailable (for example before the mission starts). */
  met: boolean | null;
  unit: string;
  explanation: string;
}

export interface MissionEvaluationMetrics {
  coverageFraction: number | null;
  demandServedFraction: number | null;
  missionUptimeFraction: number | null;
  networkAvailabilityFraction: number | null;
  infrastructureAvailabilityFraction: number | null;
  minimumSatellitePowerFraction: number | null;
  averageUnservedDemandMbps: number | null;
  resourceUsageUnits: number;
  failedScheduledEventCount: number;
  operationalSatelliteCount: number;
  operationalGroundStationCount: number;
}

export interface MissionEvaluation {
  missionId: string;
  name: string;
  status: MissionStatus;
  windowStartSimSeconds: number;
  windowEndSimSeconds: number;
  evaluatedAtSimSeconds: number;
  finished: boolean;
  windowSampleCount: number;
  /** True when the evaluation uses a live snapshot because no telemetry sample fell in the window. */
  usedLiveState: boolean;
  metrics: MissionEvaluationMetrics;
  successConditions: MissionConditionResult[];
  failureConditions: MissionConditionResult[];
  successConditionsMet: boolean;
  failureConditionsTriggered: boolean;
  /** Fraction of success conditions met, in [0, 1]. */
  objectiveCompletionFraction: number | null;
  unmetSuccessConditionIds: string[];
  triggeredFailureConditionIds: string[];
  objectiveViolationCount: number;
  summary: string;
  limitations: string[];
}

// ---------------------------------------------------------------------------
// Operational warnings, recommendations, interventions
// ---------------------------------------------------------------------------

export type WarningSeverity = "info" | "warning" | "critical";

export type OperationsWarningCategory =
  | "power"
  | "maintenance"
  | "capacity"
  | "disconnected"
  | "mission"
  | "redundancy"
  | "unserved-demand"
  | "budget";

export interface OperationsSupportingDatum {
  label: string;
  value: string;
}

export interface OperationsWarning {
  id: string;
  severity: WarningSeverity;
  category: OperationsWarningCategory;
  title: string;
  summary: string;
  targetKind: "satellite" | "ground-station" | "link" | "mission" | "network";
  targetId: string;
  affectedNodeKeys: string[];
  affectedLinkIds: string[];
  cause: string;
  supportingData: OperationsSupportingDatum[];
  consequences: string[];
  suggestedInterventions: string[];
  recommendationIds: string[];
}

export type OperationsIntervention =
  | { kind: "activate-satellite"; satelliteId: string }
  | { kind: "deactivate-satellite"; satelliteId: string }
  | { kind: "restore-ground-station"; groundStationId: string }
  | { kind: "set-allocation-policy"; policy: DemandAllocationPolicy }
  | { kind: "set-priority-demand"; node: NetworkNodeRef; priority: DemandPriority; demandMbps: number }
  | {
      kind: "reduce-priority-demand";
      node: NetworkNodeRef;
      priority: DemandPriority;
      reductionFraction: number;
    }
  | {
      kind: "reallocate-demand";
      fromNode: NetworkNodeRef;
      fromPriority: DemandPriority;
      toNode: NetworkNodeRef;
      toPriority: DemandPriority;
      demandMbps: number;
    }
  | { kind: "start-maintenance"; targetKind: "satellite" | "ground-station"; targetId: string; durationSeconds: number }
  | { kind: "reschedule-maintenance"; eventId: string; newStartAtSimSeconds: number }
  | { kind: "cancel-scheduled-event"; eventId: string }
  | {
      kind: "upgrade-capacity";
      targetKind: "satellite" | "ground-station";
      targetId: string;
      capacityMbps: number;
    };

export interface OperationsComparisonSnapshot {
  label: string;
  atSimSeconds: number;
  operationalSatellites: number;
  operationalGroundStations: number;
  activeLinks: number;
  networkAvailabilityFraction: number;
  demandServedFraction: number;
  allocatedDemandMbps: number;
  unservedDemandMbps: number;
  overloadedLinkCount: number;
  groundReachableSatellites: number;
  budgetRemainingUnits: number;
}

export interface TestedInterventionOutcome {
  intervention: OperationsIntervention;
  /** Always true: the test runs in an isolated engine copy, never the active run. */
  isolated: true;
  testedAtSimSeconds: number;
  before: OperationsComparisonSnapshot;
  after: OperationsComparisonSnapshot;
  delta: {
    allocatedDemandMbps: number;
    unservedDemandMbps: number;
    demandServedFraction: number;
    networkAvailabilityFraction: number;
    activeLinks: number;
    budgetRemainingUnits: number;
  };
  /** True when the isolated copy accepted every step of the intervention. */
  supported: boolean;
  summary: string;
  assumptions: string[];
}

export interface OperationsRecommendation {
  id: string;
  warningIds: string[];
  severity: WarningSeverity;
  title: string;
  rationale: string;
  evidence: OperationsSupportingDatum[];
  /** The concrete action the user can test or apply. Null for advisory-only items. */
  intervention: OperationsIntervention | null;
  interventionSummary: string;
  desiredEffect: string;
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

export type OperationsAnalyticsMetricId =
  | "networkAvailability"
  | "demandVsCapacity"
  | "powerReserves"
  | "missionPerformance"
  | "infrastructureUtilization"
  | "unservedDemand"
  | "maintenanceImpact"
  | "recovery"
  | "priorityService";

export interface OperationsAnalyticsPoint {
  atSimSeconds: number;
  value: number | null;
}

export interface OperationsAnalyticsSeries {
  id: string;
  label: string;
  unit: string;
  /** What the metric measures. */
  description: string;
  /** Why it matters for operations. */
  whyItMatters: string;
  points: OperationsAnalyticsPoint[];
}

export interface OperationsRecoveryRecord {
  eventId: string;
  eventType: string;
  targetKind: string;
  targetId: string;
  description: string;
  disruptionAtSimSeconds: number;
  recoveredAtSimSeconds: number | null;
  recoverySeconds: number | null;
  recovered: boolean;
}

export interface OperationsAnalyticsEventMarker {
  id: string;
  atSimSeconds: number;
  label: string;
  eventType: string;
  status: OperatingEventMarkerStatus;
}

export type OperatingEventMarkerStatus = "completed" | "failed" | "scheduled" | "cancelled";

export interface OperationsAnalyticsContributor {
  label: string;
  detail: string;
}

export interface OperationsAnalyticsBundle {
  series: OperationsAnalyticsSeries[];
  events: OperationsAnalyticsEventMarker[];
  recoveries: OperationsRecoveryRecord[];
  contributors: OperationsAnalyticsContributor[];
  sampleCount: number;
  limitations: string[];
}

// ---------------------------------------------------------------------------
// Challenges
// ---------------------------------------------------------------------------

export type OperationsChallengeId =
  | "ops-72h-communications"
  | "ops-emergency-activation"
  | "ops-maintenance-without-blackout"
  | "ops-resource-allocation-crisis";

export type OperationsChallengeMetricId =
  | "meanNetworkAvailabilityFraction"
  | "minNetworkAvailabilityFraction"
  | "demandServedFraction"
  | "missionUptimeFraction"
  | "regionalCoverageFraction"
  | "globalCoverageFraction"
  | "emergencyServedFraction"
  | "criticalServedFraction"
  | "generalServedFraction"
  | "maxUnservedDemandMbps"
  | "minSatellitePowerFraction"
  | "completedRequiredMaintenanceCount"
  | "completedMaintenanceCount"
  | "failedScheduledEventCount"
  | "operationalSatellitesAtEnd"
  | "capacityUtilizationFraction"
  | "resourceUsageUnits";

export interface OperationsChallengeCriterion {
  id: string;
  label: string;
  metric: OperationsChallengeMetricId;
  operator: MissionConditionOperator;
  threshold: number;
  unit: string;
  description: string;
}

export interface OperationsChallengeDefinition {
  id: OperationsChallengeId;
  scenarioId: string;
  title: string;
  tagline: string;
  difficulty: "Starter" | "Intermediate" | "Advanced";
  estimatedMinutes: number;
  objective: string;
  initialConditions: string[];
  constraints: string[];
  criteria: OperationsChallengeCriterion[];
  hints: string[];
  completionDescription: string;
  debrief: string;
  /** Region used for regional coverage criteria and focus. */
  focusRegion: CoverageRegionId | null;
  /** Required served demand per telemetry sample for the uptime metric. Mbps. */
  requiredCapacityMbps: number;
  /** Ground stations that must complete maintenance in the maintenance challenge. */
  requiredMaintenanceStationIds: string[];
}

export interface OperationsChallengeCriterionResult {
  criterionId: string;
  label: string;
  metric: OperationsChallengeMetricId;
  operator: MissionConditionOperator;
  threshold: number;
  unit: string;
  observedValue: number | null;
  met: boolean;
  explanation: string;
}

export interface OperationsChallengeEvaluation {
  challengeId: OperationsChallengeId;
  title: string;
  evaluatedAtSimSeconds: number;
  /** True when the configured operational period has finished. */
  finished: boolean;
  completed: boolean;
  criteria: OperationsChallengeCriterionResult[];
  metCount: number;
  totalCount: number;
  summary: string;
  debrief: string;
}

// ---------------------------------------------------------------------------
// Store/session UI types (not simulation state)
// ---------------------------------------------------------------------------

export interface OperationsOutcomeCacheEntry {
  key: string;
  outcome: TestedInterventionOutcome;
}
