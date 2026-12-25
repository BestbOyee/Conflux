/**
 * Phase 14 autonomous systems, multi-agent coordination, and intelligent
 * mission control contracts.
 *
 * All agent logic is deterministic and educational. Agents observe real
 * simulation state and submit actions through existing simulation/operations
 * interfaces. They are not claims of real spacecraft autonomy, machine
 * learning, or operational mission control.
 */

import type { DemandAllocationPolicy, DemandPriority, NetworkNodeRef } from "./network";
import type { SimulationState } from "./simulation";

export type AgentType =
  | "satellite-operations"
  | "ground-station-operations"
  | "network-coordination"
  | "mission-management"
  | "sustainability-monitoring"
  | "infrastructure-recovery";

export type AgentLifecycleState =
  | "idle"
  | "observing"
  | "evaluating"
  | "executing"
  | "coordinating"
  | "waiting"
  | "degraded"
  | "failed"
  | "recovering"
  | "awaiting-approval"
  | "blocked";

export type AutonomyLevel = 1 | 2 | 3 | 4;

export type ActionRisk = "low" | "moderate" | "high" | "restricted";

export type AgentPolicyType =
  | "rule-based"
  | "priority-based"
  | "utility-based"
  | "cooperative";

export type AgentCapability =
  | "monitor-power"
  | "monitor-capacity"
  | "monitor-status"
  | "prioritize-demand"
  | "request-maintenance"
  | "recommend-adjustment"
  | "monitor-station"
  | "track-connections"
  | "detect-overload"
  | "allocate-resources"
  | "monitor-network"
  | "reroute-traffic"
  | "coordinate-recovery"
  | "manage-missions"
  | "assign-tasks"
  | "monitor-sustainability"
  | "recommend-sustainability"
  | "recover-infrastructure";

export type AgentActionType =
  | "report-status"
  | "flag-warning"
  | "recommend-adjustment"
  | "reduce-nonessential-demand"
  | "restore-demand"
  | "set-allocation-policy"
  | "request-maintenance"
  | "request-recovery"
  | "recover-satellite"
  | "recover-ground-station"
  | "recover-link"
  | "schedule-maintenance"
  | "reassign-task"
  | "recommend-route"
  | "request-resources"
  | "flag-sustainability-concern"
  | "recommend-design-change"
  | "apply-orbit-adjustment";

export type AgentMessageType =
  | "STATUS_UPDATE"
  | "RESOURCE_REQUEST"
  | "RESOURCE_ALLOCATION"
  | "FAILURE_ALERT"
  | "MAINTENANCE_REQUEST"
  | "MISSION_ASSIGNMENT"
  | "ROUTE_REQUEST"
  | "ROUTE_UPDATE"
  | "RECOVERY_REQUEST"
  | "TASK_COMPLETED"
  | "COORDINATION_PROPOSAL";

export type AgentMessagePriority = "low" | "normal" | "high" | "critical";

export type AgentMessageDeliveryStatus = "queued" | "delivered" | "failed" | "dropped";

export type AgentTaskState =
  | "pending"
  | "available"
  | "assigned"
  | "in-progress"
  | "blocked"
  | "completed"
  | "failed"
  | "cancelled";

export type AgentTaskConditionKind =
  | "agent-completed-cycle"
  | "power-fraction-above"
  | "unserved-demand-below"
  | "all-satellites-operational"
  | "all-stations-operational"
  | "decision-executed"
  | "message-delivered"
  | "manual";

export type AgentExperimentId =
  | "aut-autonomous-constellation"
  | "aut-network-under-disruption"
  | "aut-bandwidth-allocation"
  | "aut-human-vs-autonomous";

export interface AgentPolicyWeights {
  /** Weight for mission performance benefit. */
  performance: number;
  /** Weight for resilience/recovery benefit. */
  resilience: number;
  /** Weight for communication service benefit. */
  communication: number;
  /** Weight subtracted for resource cost. */
  resourceCost: number;
}

export interface AgentPolicyThresholds {
  /** Power fraction below which a satellite agent considers power low. */
  lowPowerFraction: number;
  /** Link utilization at or above which a link is treated as overloaded. */
  highOverloadUtilization: number;
  /** Unserved demand in Mbps above which agents consider service degraded. */
  unservedDemandThresholdMbps: number;
  /** Orbital object count at or above which sustainability is flagged. */
  orbitalObjectThreshold: number;
}

export interface AgentPolicyConfig {
  id: string;
  name: string;
  type: AgentPolicyType;
  weights: AgentPolicyWeights;
  /** Base weights used by bounded adaptation to return to the configured policy. */
  baseWeights: AgentPolicyWeights;
  actionPriority: AgentActionType[];
  ruleOrder: AgentActionType[];
  thresholds: AgentPolicyThresholds;
  /** 0 to 1. Higher values prefer lower-risk actions. */
  riskTolerance: number;
  /** Extra weight for cooperative/shared-objective contributions. */
  cooperationWeight: number;
  /** Bounded deterministic adaptation; never changes allowed actions or safety rules. */
  adaptationEnabled: boolean;
  adaptationSteps: number;
}

export interface AgentConstraints {
  /** Maximum operational actions this agent may execute in one cycle. */
  maxActionsPerCycle: number;
  /** Allow reducing general/nonessential demand. */
  allowDemandShedding: boolean;
  /** Allow requesting or executing recovery actions. */
  allowRecoveryActions: boolean;
  /** Assumed per-action illustrative resource cost units. */
  resourceBudgetUnits: number;
  resourceCostPerAction: number;
  notes: string[];
}

export interface AgentAssignment {
  kind: "satellite" | "ground-station" | "network" | "mission" | "sustainability" | "recovery";
  id: string | null;
}

export interface AgentEnvironmentEstimate {
  satellite: {
    id: string;
    name: string;
    status: "operational" | "degraded" | "offline";
    powerFraction: number;
    currentPowerWh: number;
    capacityMbps: number;
  } | null;
  station: {
    id: string;
    name: string;
    status: "operational" | "degraded" | "offline";
    activeLinkIds: string[];
    connectedSatelliteCount: number;
    capacityMbps: number;
    allocatedDemandMbps: number;
    offeredDemandMbps: number;
    unservedDemandMbps: number;
    overloadedLinkCount: number;
  } | null;
  network: {
    operationalSatellites: number;
    totalSatellites: number;
    operationalGroundStations: number;
    totalGroundStations: number;
    activeLinks: number;
    disconnectedSatelliteIds: string[];
    overloadedLinkIds: string[];
    unservedDemandMbps: number;
    offeredDemandMbps: number;
    allocatedDemandMbps: number;
    networkAvailabilityFraction: number;
    minimumPowerFraction: number;
  } | null;
  mission: {
    totalTasks: number;
    completedTasks: number;
    failedTasks: number;
    availableTasks: number;
    blockedTasks: number;
    overdueTasks: number;
  } | null;
  sustainability: {
    objectCount: number;
    densestRegion: string | null;
    maxDensityPerMillionKm3: number;
    conjunctionCount: number | null;
    screeningAvailable: boolean;
    note: string;
  } | null;
}

export interface AgentInternalState {
  observedAtSimSeconds: number;
  observationCount: number;
  cyclesRun: number;
  processedEventIds: string[];
  processedMessageIds: string[];
  environment: AgentEnvironmentEstimate | null;
  communicationFailures: number;
  consecutiveCommunicationFailures: number;
  lastCommunicationFailureAtSimSeconds: number | null;
  lastExecutedActionType: AgentActionType | null;
  lastExecutedTargetKey: string | null;
  lastExecutedAtSimSeconds: number | null;
  lastDecisionId: string | null;
  lastTaskId: string | null;
  taskCycles: number;
}

export interface AgentPerformanceMetrics {
  decisionsMade: number;
  actionsExecuted: number;
  actionsFailed: number;
  actionsRejected: number;
  unauthorizedAttempts: number;
  messagesSent: number;
  messagesDelivered: number;
  messagesFailed: number;
  tasksCompleted: number;
  tasksFailed: number;
  humanInterventions: number;
  totalResponseTimeSeconds: number;
  respondedDecisionCount: number;
  totalRecoveryTimeSeconds: number;
  recoveredCount: number;
}

export interface AgentObjective {
  id: string;
  label: string;
  description: string;
}

export interface Agent {
  id: string;
  name: string;
  type: AgentType;
  assignment: AgentAssignment;
  lifecycleState: AgentLifecycleState;
  stateReason: string;
  objectives: AgentObjective[];
  capabilities: AgentCapability[];
  constraints: AgentConstraints;
  policy: AgentPolicyConfig;
  autonomyLevel: AutonomyLevel;
  internalState: AgentInternalState;
  currentTaskId: string | null;
  communicationPeers: string[];
  performance: AgentPerformanceMetrics;
  paused: boolean;
  createdAtSimSeconds: number;
  lastDecisionAtSimSeconds: number | null;
  lastActionAtSimSeconds: number | null;
  /** No repeated operational action before this simulated time. */
  actionCooldownUntilSimSeconds: number;
}

export interface AgentObservation {
  simTimeSeconds: number;
  unixSeconds: number;
  satellites: Array<{
    id: string;
    name: string;
    status: "operational" | "degraded" | "offline";
    powerFraction: number;
    currentPowerWh: number;
    capacityMbps: number;
  }>;
  groundStations: Array<{
    id: string;
    name: string;
    status: "operational" | "degraded" | "offline";
    activeLinkIds: string[];
    connectedSatelliteCount: number;
    capacityMbps: number;
    allocatedDemandMbps: number;
    offeredDemandMbps: number;
    unservedDemandMbps: number;
    overloadedLinkCount: number;
  }>;
  links: Array<{
    id: string;
    status: "active" | "inactive" | "failed";
    source: NetworkNodeRef;
    destination: NetworkNodeRef;
    capacityMbps: number;
    utilization: number;
    offeredDemandMbps: number;
    allocatedDemandMbps: number;
    unservedDemandMbps: number;
    remainingCapacityMbps: number;
    latencyMs: number | null;
  }>;
  connectivity: {
    operationalSatellites: number;
    totalSatellites: number;
    operationalGroundStations: number;
    totalGroundStations: number;
    activeLinks: number;
    disconnectedSatelliteIds: string[];
    overloadedLinkIds: string[];
    unservedDemandMbps: number;
    offeredDemandMbps: number;
    allocatedDemandMbps: number;
    networkAvailabilityFraction: number;
    minimumPowerFraction: number;
  };
  demandByNodeKey: Record<string, number>;
  failedLinkIds: string[];
  activeDisruptionCount: number;
  recentEventIds: string[];
  operationsActive: boolean;
  allocationPolicy: DemandAllocationPolicy | null;
  sustainability: AgentEnvironmentEstimate["sustainability"];
}

export interface AgentCandidateAction {
  actionType: AgentActionType;
  label: string;
  targetKind: "satellite" | "ground-station" | "link" | "network" | "task" | "message" | "sustainability";
  targetId: string | null;
  targetKey: string;
  risk: ActionRisk;
  resourceCostUnits: number;
  messageType: AgentMessageType | null;
  messageRecipientType: AgentType | null;
  payload: Record<string, unknown>;
  /** Normalized [0,1] contributions. */
  scores: {
    performance: number;
    resilience: number;
    communication: number;
    resourceCost: number;
  };
  priority: number;
  expectedResult: string;
  constraints: string[];
}

export interface AgentActionScores {
  performance: number;
  resilience: number;
  communication: number;
  resourceCost: number;
  utility: number;
  cooperativeBonus: number;
}

export interface AgentDecisionCandidate extends AgentCandidateAction {
  feasible: boolean;
  infeasibleReason: string | null;
  selectionScore: number;
  utility: number;
  cooperativeBonus: number;
  scoreExplanation: string;
}

export interface AgentActionAuthorization {
  level: AutonomyLevel;
  risk: ActionRisk;
  requiresApproval: boolean;
  allowedToExecute: boolean;
  reason: string;
}

export type AgentDecisionStatus =
  | "selected"
  | "pending-approval"
  | "approved"
  | "rejected"
  | "executed"
  | "failed"
  | "held";

export interface AgentDecision {
  id: string;
  agentId: string;
  atSimSeconds: number;
  policyType: AgentPolicyType;
  policyId: string;
  trigger: string;
  observationSummary: string;
  observationsUsed: string[];
  candidateActions: AgentDecisionCandidate[];
  selectedAction: AgentCandidateAction | null;
  selectionMethod: string;
  selectionReason: string;
  constraintsConsidered: string[];
  expectedResult: string;
  actualResult: string | null;
  status: AgentDecisionStatus;
  authorization: AgentActionAuthorization | null;
  executionEventId: string | null;
  resolvedAtSimSeconds: number | null;
  resolvedBy: "agent" | "human" | "none";
  humanNote: string | null;
  conflictResolution: string | null;
  adaptationNote: string | null;
}

export interface ApprovalRequest {
  id: string;
  decisionId: string;
  agentId: string;
  actionLabel: string;
  actionType: AgentActionType;
  risk: ActionRisk;
  requestedAtSimSeconds: number;
  status: "pending" | "approved" | "rejected";
  resolvedAtSimSeconds: number | null;
  resolvedBy: "human" | null;
  note: string | null;
}

export interface HumanAuditEntry {
  id: string;
  atSimSeconds: number;
  kind:
    | "approve"
    | "reject"
    | "pause-agent"
    | "resume-agent"
    | "pause-all"
    | "resume-all"
    | "disable-autonomy"
    | "enable-autonomy"
    | "override-decision"
    | "set-approval-rule"
    | "reset-adaptation";
  agentId: string | null;
  decisionId: string | null;
  summary: string;
}

export interface AgentMessage {
  id: string;
  senderAgentId: string;
  recipientAgentIds: string[];
  type: AgentMessageType;
  atSimSeconds: number;
  priority: AgentMessagePriority;
  payload: Record<string, unknown>;
  requiredCapacityMbps: number;
  deliveryStatus: AgentMessageDeliveryStatus;
  deliveryAtSimSeconds: number | null;
  deliveredAtSimSeconds: number | null;
  failureReason: string | null;
  routeNodeIds: string[];
  routeLinkIds: string[];
}

export interface AgentTaskCondition {
  kind: AgentTaskConditionKind;
  targetId?: string;
  threshold?: number;
  actionType?: AgentActionType;
  decisionId?: string;
  messageId?: string;
  agentId?: string;
}

export interface AgentTask {
  id: string;
  name: string;
  description: string;
  requiredCapabilities: AgentCapability[];
  priority: number;
  status: AgentTaskState;
  assignedAgentId: string | null;
  startAtSimSeconds: number;
  deadlineSimSeconds: number | null;
  dependencies: string[];
  resourceRequirementUnits: number;
  completionConditions: AgentTaskCondition[];
  failureConditions: AgentTaskCondition[];
  statusReason: string;
  progress: number;
  executionResult: string | null;
  createdAtSimSeconds: number;
  completedAtSimSeconds: number | null;
  completionMessageSent: boolean;
}

export interface AgentSchedulingConfig {
  decisionIntervalSeconds: number;
  actionCooldownSeconds: number;
  messageHopDelaySeconds: number;
}

export interface AgentRuntimeSummary {
  totalAgents: number;
  normalAgents: number;
  handlingTaskAgents: number;
  awaitingCoordinationAgents: number;
  awaitingApprovalAgents: number;
  degradedAgents: number;
  failedAgents: number;
  blockedAgents: number;
  pausedAgents: number;
  tasksTotal: number;
  tasksCompleted: number;
  tasksInProgress: number;
  tasksFailed: number;
  missionCompletionFraction: number;
  pendingApprovals: number;
  decisionsRecorded: number;
  messagesDelivered: number;
  messagesFailed: number;
  coordinationOverhead: number;
}

export interface AgentRuntimeMetrics {
  tasksCompleted: number;
  tasksFailed: number;
  missionCompletionRate: number;
  averageResponseTimeSeconds: number | null;
  averageRecoveryTimeSeconds: number | null;
  resourceUnitsUsed: number;
  actionsExecuted: number;
  actionsRejected: number;
  coordinationOverhead: number;
  messagesDelivered: number;
  communicationFailures: number;
  unauthorizedActionAttempts: number;
  humanInterventions: number;
}

export interface AgentRuntimeSnapshot {
  simTimeSeconds: number;
  unixSeconds: number;
  mode: "active-simulation" | "isolated-digital-twin" | "isolated-policy";
  lastCycleAtSimSeconds: number | null;
  pausedAll: boolean;
  autonomyEnabled: boolean;
  scheduling: AgentSchedulingConfig;
  approvalRequirements: Partial<Record<ActionRisk, boolean>>;
  agents: Agent[];
  messages: AgentMessage[];
  tasks: AgentTask[];
  decisions: AgentDecision[];
  approvals: ApprovalRequest[];
  auditLog: HumanAuditEntry[];
  adaptationLog: string[];
  summary: AgentRuntimeSummary;
  metrics: AgentRuntimeMetrics;
  notes: string[];
}

export interface PolicyComparisonConfig {
  id: string;
  label: string;
  policyType: AgentPolicyType;
  autonomyLevel: AutonomyLevel;
  cooperative: boolean;
  weights: AgentPolicyWeights;
}

export interface PolicyComparisonRun {
  configId: string;
  label: string;
  policyType: AgentPolicyType;
  autonomyLevel: AutonomyLevel;
  cooperative: boolean;
  metrics: AgentRuntimeMetrics;
  decisions: number;
  pendingApprovals: number;
  finalOperationalSatellites: number;
  finalOperationalGroundStations: number;
  finalUnservedDemandMbps: number;
  finalActiveLinks: number;
  notes: string[];
}

export interface PolicyComparisonResult {
  scenarioName: string;
  durationSimSeconds: number;
  decisionIntervalSeconds: number;
  eventSequence: Array<{ atSimSeconds: number; description: string }>;
  runs: PolicyComparisonRun[];
  limitations: string[];
}

export interface AutonomyActivity {
  createdAgents: number;
  configuredAgents: number;
  createdTasks: number;
  decisionsInspected: number;
  approvalsResolved: number;
  overridesPerformed: number;
  policyComparisonRuns: number;
  autonomyStrategyRuns: number;
  disruptionsObserved: number;
  autonomyLevelChanged: boolean;
  simulationStarted: boolean;
  tutorialCompletedSteps: string[];
  lastAction: string | null;
}

export interface AutonomyExperimentCriterion {
  id: string;
  label: string;
  detail: string;
  complete: boolean;
}

export interface AutonomyExperimentProgress {
  experimentId: AgentExperimentId;
  criteria: AutonomyExperimentCriterion[];
  completed: boolean;
  completedCount: number;
  totalCount: number;
}

export interface AutonomyTutorialStep {
  id: string;
  label: string;
  description: string;
  complete: boolean;
}

export interface AutonomyExperimentDefinition {
  id: AgentExperimentId;
  title: string;
  subtitle: string;
  difficulty: "Starter" | "Intermediate" | "Advanced";
  estimatedMinutes: number;
  shortDescription: string;
  learningObjectives: string[];
  instructions: string[];
  setupAction: string;
  completionCriteria: string[];
  explanation: string;
}

export interface AgentActionExecutorResult {
  executed: boolean;
  reason: string | null;
  eventId: string | null;
  actualResult: string;
}

/**
 * Port used by the runtime to submit approved actions to the active simulation.
 * The store implements this with existing simulation/operations actions; the
 * policy comparison harness implements it with an isolated engine.
 */
export interface AgentCommandPort {
  getSimulationState(): SimulationState;
  setDemand(node: NetworkNodeRef, demandMbps: number, options?: { priority?: DemandPriority }): {
    accepted: boolean;
    reason?: string;
    eventId?: string;
  };
  setAllocationPolicy(policy: DemandAllocationPolicy): { accepted: boolean; reason?: string };
  disableSatellite(satelliteId: string, reason: string): { accepted: boolean; reason?: string };
  enableSatellite(satelliteId: string): { accepted: boolean; reason?: string };
  restoreSatellitePower(satelliteId: string): { accepted: boolean; reason?: string };
  disableGroundStation(stationId: string, reason: string): { accepted: boolean; reason?: string };
  enableGroundStation(stationId: string): { accepted: boolean; reason?: string };
  restoreCommunicationLink(linkId: string): { accepted: boolean; reason?: string };
  scheduleMaintenance(targetKind: "satellite" | "ground-station", targetId: string, durationSeconds: number): {
    accepted: boolean;
    reason?: string;
    eventId?: string;
  };
}

export interface AgentObservationInput {
  state: SimulationState;
  sustainability?: AgentObservation["sustainability"];
}
