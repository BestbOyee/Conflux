/**
 * Deterministic agent runtime.
 *
 * The runtime owns agent lifecycle, decision cycles, observation updates,
 * message delivery, task assignment, conflict resolution, authorization,
 * action submission, outcome recording, and bounded policy adaptation.
 * It is independent of React and Zustand. Stores and tests provide an
 * AgentCommandPort that submits approved actions to existing simulation
 * actions or to an isolated engine.
 *
 * Scheduling uses simulation time. A cycle runs only when the configured
 * decision interval has elapsed since the previous cycle (or when forced).
 * Decisions never run per render frame. Actions are executed sequentially in
 * deterministic conflict priority order, and duplicate message ids are ignored.
 */

import type {
  ActionRisk,
  Agent,
  AgentCommandPort,
  AgentDecision,
  AgentInternalState,
  AgentMessage,
  AgentMessagePriority,
  AgentMessageType,
  AgentObservation,
  AgentRuntimeMetrics,
  AgentRuntimeSnapshot,
  AgentRuntimeSummary,
  AgentSchedulingConfig,
  AgentTask,
  AgentType,
  ApprovalRequest,
  AutonomyLevel,
  HumanAuditEntry,
} from "@/types/agents";
import type { SimulationState } from "@/types/simulation";
import type { DemandAllocationPolicy, NetworkNodeRef } from "@/types/network";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { observeSimulation } from "@/lib/agents/observation/ObservationService";
import {
  estimateEnvironmentForAgent,
  observationSummaryForAgent,
  relevantObservationsForAgent,
} from "@/lib/agents/observation/StateEstimator";
import {
  createAgentMessage,
} from "@/lib/agents/communication/AgentMessage";
import {
  createPendingRouteState,
  deliverDueMessages,
  dispatchMessage,
  type PendingRouteState,
} from "@/lib/agents/communication/MessageRouter";
import {
  accountCommunicationFailures,
  accountDeliveredMessages,
  applyDeliveredMessageToAgents,
  incomingMessageTypesForAgent,
} from "@/lib/agents/coordination/CoordinationManager";
import { ConflictResolver, conflictPriorityCompare } from "@/lib/agents/coordination/ConflictResolver";
import { evaluateAgentDecision } from "@/lib/agents/decisions/DecisionEngine";
import { ACTION_METADATA, validateApprovalRequirements } from "@/lib/agents/authorization/ActionAuthorization";
import { createApprovalRequest, createAuditEntry, resolveApproval } from "@/lib/agents/authorization/ApprovalManager";
import {
  assignTask,
  refreshTaskStates,
  transitionTask,
  unassignTask,
} from "@/lib/agents/tasks/TaskManager";
import { planTaskAssignments } from "@/lib/agents/tasks/TaskScheduler";
import { clonePolicy, validatePolicyConfig } from "@/lib/agents/policies/PolicyConfiguration";
import { adaptAgentPolicy, resetPolicyAdaptation } from "@/lib/agents/policies/PolicyAdaptation";
import { computeAgentRuntimeMetrics, summarizeAgentRuntime } from "@/lib/agents/evaluation/AgentMetrics";
import { canTransitionAgentState, tryTransitionAgentState } from "./AgentLifecycle";

export const DEFAULT_AGENT_SCHEDULING: AgentSchedulingConfig = Object.freeze({
  decisionIntervalSeconds: 5,
  actionCooldownSeconds: 20,
  messageHopDelaySeconds: 2,
});

export const AGENT_RUNTIME_LIMITATIONS: readonly string[] = [
  "Agents are deterministic educational rules, priority rankings, and utility calculations. They are not machine learning, generative AI, or real spacecraft autonomy.",
  "Agents submit actions only through existing simulation and operations controls. Orbital maneuver execution is restricted and not performed by Phase 14 agents.",
  "Messages use the modeled active link graph with a small capacity reservation and deterministic hop/latency delay. They are not a real communications protocol.",
  "Resource cost units are illustrative relative units, not currency or measured spacecraft resources.",
  "Policy adaptation is a bounded, reversible weight adjustment. It does not modify capabilities, allowed actions, approval rules, or safety constraints.",
];

export interface AgentRuntimeTickInput {
  state: SimulationState;
  unixSeconds?: number;
  sustainability?: AgentObservation["sustainability"];
  force?: boolean;
}

export interface AgentApprovalResult {
  ok: boolean;
  executed: boolean;
  reason: string | null;
}

export interface AgentRuntimeOptions {
  mode?: AgentRuntimeSnapshot["mode"];
  scheduling?: Partial<AgentSchedulingConfig>;
  approvalRequirements?: Partial<Record<ActionRisk, boolean>>;
  notes?: string[];
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isDeliveredMessage(message: AgentMessage): boolean {
  return message.deliveryStatus === "delivered";
}

export class AgentRuntime {
  private mode: AgentRuntimeSnapshot["mode"];
  private scheduling: AgentSchedulingConfig;
  private approvalRequirements: Partial<Record<ActionRisk, boolean>>;
  private pausedAll = false;
  private autonomyEnabled = true;
  private agents: Agent[] = [];
  private tasks: AgentTask[] = [];
  private messages: AgentMessage[] = [];
  private decisions: AgentDecision[] = [];
  private approvals: ApprovalRequest[] = [];
  private auditLog: HumanAuditEntry[] = [];
  private adaptationLog: string[] = [];
  private notes: string[];
  private pending: PendingRouteState = createPendingRouteState();
  private lastCycleAtSimSeconds: number | null = null;
  private simTimeSeconds = 0;
  private unixSeconds = 0;
  private sequence = 0;
  private lastObservation: AgentObservation | null = null;
  private lastSustainability: AgentObservation["sustainability"] | undefined;

  constructor(options: AgentRuntimeOptions = {}) {
    this.mode = options.mode ?? "active-simulation";
    const scheduling = { ...DEFAULT_AGENT_SCHEDULING, ...(options.scheduling ?? {}) };
    if (!Number.isFinite(scheduling.decisionIntervalSeconds) || scheduling.decisionIntervalSeconds <= 0) {
      throw new RangeError("Decision interval must be positive.");
    }
    if (!Number.isFinite(scheduling.actionCooldownSeconds) || scheduling.actionCooldownSeconds < 0) {
      throw new RangeError("Action cooldown must be non-negative.");
    }
    if (!Number.isFinite(scheduling.messageHopDelaySeconds) || scheduling.messageHopDelaySeconds < 0) {
      throw new RangeError("Message hop delay must be non-negative.");
    }
    this.scheduling = scheduling;
    this.approvalRequirements = validateApprovalRequirements(options.approvalRequirements ?? {});
    this.notes = [...(options.notes ?? [])];
  }

  getMode(): AgentRuntimeSnapshot["mode"] {
    return this.mode;
  }

  initialize(args: {
    agents: readonly Agent[];
    tasks: readonly AgentTask[];
    state: SimulationState;
    unixSeconds?: number;
  }): AgentRuntimeSnapshot {
    const ids = new Set<string>();
    for (const agent of args.agents) {
      if (ids.has(agent.id)) throw new RangeError(`Duplicate agent id: ${agent.id}.`);
      ids.add(agent.id);
    }
    this.agents = args.agents.map((agent) => cloneJson(agent)).sort((left, right) => left.id.localeCompare(right.id));
    this.tasks = args.tasks.map((task) => cloneJson(task));
    this.messages = [];
    this.decisions = [];
    this.approvals = [];
    this.auditLog = [];
    this.adaptationLog = [];
    this.pending = createPendingRouteState();
    this.lastCycleAtSimSeconds = null;
    this.simTimeSeconds = args.state.simulationTimeSeconds;
    this.unixSeconds = args.unixSeconds ?? args.state.epochUnixSeconds + args.state.simulationTimeSeconds;
    this.sequence = 0;
    this.lastObservation = null;
    this.lastSustainability = undefined;
    this.pausedAll = false;
    this.autonomyEnabled = true;
    return this.getSnapshot();
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence.toString().padStart(4, "0")}`;
  }

  private findAgent(agentId: string): Agent | undefined {
    return this.agents.find((agent) => agent.id === agentId);
  }

  private replaceAgent(agentId: string, updater: (agent: Agent) => Agent): void {
    const index = this.agents.findIndex((agent) => agent.id === agentId);
    if (index < 0) return;
    const current = this.agents[index] as Agent;
    const next = updater(current);
    this.agents = [...this.agents.slice(0, index), next, ...this.agents.slice(index + 1)];
  }

  private transitionAgent(agentId: string, state: Agent["lifecycleState"], reason: string, atSimSeconds: number): void {
    this.replaceAgent(agentId, (agent) => tryTransitionAgentState(agent, state, reason, atSimSeconds).agent);
  }

  private findAgentByType(type: AgentType): Agent | undefined {
    return this.agents
      .filter((agent) => agent.type === type)
      .sort((left, right) => left.id.localeCompare(right.id))[0];
  }

  private addAudit(kind: HumanAuditEntry["kind"], atSimSeconds: number, agentId: string | null, decisionId: string | null, summary: string): void {
    this.auditLog = [
      ...this.auditLog,
      createAuditEntry({
        id: this.nextId("audit"),
        atSimSeconds,
        kind,
        agentId,
        decisionId,
        summary,
      }),
    ];
  }

  private addMessage(args: {
    senderAgentId: string;
    recipientAgentIds: string[];
    type: AgentMessageType;
    atSimSeconds: number;
    priority: AgentMessagePriority;
    payload: Record<string, unknown>;
    capacityMbps?: number;
    observation: AgentObservation;
  }): AgentMessage {
    const sender = this.findAgent(args.senderAgentId);
    if (sender === undefined) {
      const failed: AgentMessage = {
        id: this.nextId("msg"),
        senderAgentId: args.senderAgentId,
        recipientAgentIds: [...args.recipientAgentIds],
        type: args.type,
        atSimSeconds: args.atSimSeconds,
        priority: args.priority,
        payload: { ...args.payload },
        requiredCapacityMbps: args.capacityMbps ?? 0.05,
        deliveryStatus: "failed",
        deliveryAtSimSeconds: null,
        deliveredAtSimSeconds: null,
        failureReason: "Sender agent does not exist.",
        routeNodeIds: [],
        routeLinkIds: [],
      };
      this.messages = [...this.messages, failed];
      return failed;
    }
    const recipientAgents = args.recipientAgentIds
      .map((id) => this.findAgent(id))
      .filter((agent): agent is Agent => agent !== undefined);
    const message = createAgentMessage({
      id: this.nextId("msg"),
      senderAgentId: args.senderAgentId,
      recipientAgentIds: args.recipientAgentIds,
      type: args.type,
      atSimSeconds: args.atSimSeconds,
      priority: args.priority,
      payload: args.payload,
      requiredCapacityMbps: args.capacityMbps ?? 0.05,
    });
    const result = dispatchMessage({
      message,
      sender,
      recipientAgents,
      observation: args.observation,
      pending: this.pending,
      existingMessages: this.messages,
      hopDelaySeconds: this.scheduling.messageHopDelaySeconds,
    });
    this.messages = [...this.messages, result.message];
    this.replaceAgent(sender.id, (agent) => ({
      ...agent,
      performance: {
        ...agent.performance,
        messagesSent: agent.performance.messagesSent + (result.duplicateIgnored ? 0 : 1),
        messagesFailed: agent.performance.messagesFailed + (result.message.deliveryStatus === "failed" ? 1 : 0),
      },
      internalState: {
        ...agent.internalState,
        communicationFailures:
          agent.internalState.communicationFailures + (result.message.deliveryStatus === "failed" ? 1 : 0),
        consecutiveCommunicationFailures:
          result.message.deliveryStatus === "failed"
            ? agent.internalState.consecutiveCommunicationFailures + 1
            : agent.internalState.consecutiveCommunicationFailures,
        lastCommunicationFailureAtSimSeconds:
          result.message.deliveryStatus === "failed" ? args.atSimSeconds : agent.internalState.lastCommunicationFailureAtSimSeconds,
      },
    }));
    if (result.message.deliveryStatus === "failed") {
      for (const recipient of recipientAgents) {
        this.replaceAgent(recipient.id, (agent) => ({
          ...agent,
          internalState: {
            ...agent.internalState,
            communicationFailures: agent.internalState.communicationFailures + 1,
            consecutiveCommunicationFailures: agent.internalState.consecutiveCommunicationFailures + 1,
            lastCommunicationFailureAtSimSeconds: args.atSimSeconds,
          },
          performance: {
            ...agent.performance,
            messagesFailed: agent.performance.messagesFailed + 1,
          },
        }));
      }
    }
    return result.message;
  }

  private currentGeneralDemand(state: SimulationState, node: NetworkNodeRef): number {
    const key = nodeKey(node);
    const operationsPriority = state.operations?.demandByNodeKeyByPriority[key]?.general;
    if (operationsPriority !== undefined) return operationsPriority;
    const explicit = state.demandByNodeKey[key];
    if (explicit !== undefined) return explicit;
    let maximum = 0;
    for (const link of state.links) {
      if (link.status !== "active") continue;
      if (nodeKey(link.source) === key || nodeKey(link.destination) === key) {
        maximum = Math.max(maximum, link.offeredDemandMbps);
      }
    }
    return maximum;
  }

  private totalActiveUnserved(state: SimulationState): number {
    return state.links
      .filter((link) => link.status === "active")
      .reduce((sum, link) => sum + link.unservedDemandMbps, 0);
  }

  private executeDecisionAction(
    decision: AgentDecision,
    port: AgentCommandPort,
    atSimSeconds: number,
    observation: AgentObservation,
  ): { executed: boolean; reason: string | null; eventId: string | null; actualResult: string } {
    const action = decision.selectedAction;
    const agent = this.findAgent(decision.agentId);
    if (action === null || agent === undefined) {
      return { executed: false, reason: "Decision has no selected action or agent.", eventId: null, actualResult: "No action executed." };
    }
    const metadata = ACTION_METADATA[action.actionType];

    if (metadata.messageType !== null) {
      const recipientId = typeof action.payload.recipientAgentId === "string" ? action.payload.recipientAgentId : null;
      if (recipientId === null || this.findAgent(recipientId) === undefined) {
        if (metadata.recipientAgentType !== null) {
          return {
            executed: false,
            reason: "No recipient agent is available for this request.",
            eventId: null,
            actualResult: "Action failed: no recipient agent.",
          };
        }
        return {
          executed: true,
          reason: null,
          eventId: null,
          actualResult: "Recorded in the decision history; no peer agent was available for a message.",
        };
      }
      const message = this.addMessage({
        senderAgentId: agent.id,
        recipientAgentIds: [recipientId],
        type: metadata.messageType,
        atSimSeconds,
        priority: metadata.priority ?? "normal",
        payload: {
          decisionId: decision.id,
          actionType: action.actionType,
          ...action.payload,
        },
        observation,
      });
      if (message.deliveryStatus === "failed") {
        return {
          executed: false,
          reason: message.failureReason,
          eventId: message.id,
          actualResult: `Message could not be delivered: ${message.failureReason ?? "unknown communication failure"}`,
        };
      }
      return {
        executed: true,
        reason: null,
        eventId: message.id,
        actualResult: `Message ${message.id} queued ${message.type} to ${recipientId}; expected delivery at T+${(message.deliveryAtSimSeconds ?? atSimSeconds).toFixed(1)} s via ${message.routeLinkIds.length} link(s).`,
      };
    }

    if (action.actionType === "reduce-nonessential-demand" || action.actionType === "restore-demand") {
      const nodeKind = action.payload.nodeKind === "satellite" ? "satellite" : "ground-station";
      const nodeId = typeof action.payload.nodeId === "string" ? action.payload.nodeId : action.targetId;
      if (nodeId === null) {
        return { executed: false, reason: "Demand action has no target node.", eventId: null, actualResult: "No action executed." };
      }
      const node: NetworkNodeRef = { kind: nodeKind, id: nodeId };
      const freshBefore = port.getSimulationState();
      const beforeUnserved = this.totalActiveUnserved(freshBefore);
      const currentDemand = this.currentGeneralDemand(freshBefore, node);
      let newDemand: number;
      if (action.actionType === "reduce-nonessential-demand") {
        if (currentDemand <= 0) {
          return {
            executed: false,
            reason: "No general or node demand is available to reduce.",
            eventId: null,
            actualResult: "Action failed: target demand is already zero.",
          };
        }
        const fraction = Number(action.payload.reductionFraction ?? 0.3);
        if (!Number.isFinite(fraction) || fraction <= 0 || fraction > 1) {
          return { executed: false, reason: "Invalid demand reduction fraction.", eventId: null, actualResult: "No action executed." };
        }
        newDemand = Math.max(0, currentDemand * (1 - fraction));
      } else {
        const restored = Number(action.payload.restoredDemandMbps ?? 300);
        if (!Number.isFinite(restored) || restored < 0) {
          return { executed: false, reason: "Invalid restored demand value.", eventId: null, actualResult: "No action executed." };
        }
        newDemand = Math.max(currentDemand, restored);
      }
      const result = port.setDemand(
        node,
        newDemand,
        freshBefore.operations !== null && freshBefore.operations !== undefined ? { priority: "general" } : undefined,
      );
      if (!result.accepted) {
        return {
          executed: false,
          reason: result.reason ?? "Demand action rejected by the simulation.",
          eventId: result.eventId ?? null,
          actualResult: `Demand action was rejected: ${result.reason ?? "unknown reason"}.`,
        };
      }
      const freshAfter = port.getSimulationState();
      const afterUnserved = this.totalActiveUnserved(freshAfter);
      return {
        executed: true,
        reason: null,
        eventId: result.eventId ?? null,
        actualResult: `${action.label}: ${node.kind} ${node.id} demand ${currentDemand.toFixed(1)} -> ${newDemand.toFixed(1)} Mbps. Observed unserved demand ${beforeUnserved.toFixed(1)} -> ${afterUnserved.toFixed(1)} Mbps.`,
      };
    }

    if (action.actionType === "set-allocation-policy") {
      const policy = action.payload.policy;
      if (typeof policy !== "string" || !["priority", "proportional", "throughput"].includes(policy)) {
        return { executed: false, reason: "Invalid allocation policy.", eventId: null, actualResult: "No action executed." };
      }
      const fresh = port.getSimulationState();
      if (fresh.operations === null || fresh.operations === undefined) {
        return { executed: false, reason: "Operations layer is not active.", eventId: null, actualResult: "No allocation policy changed." };
      }
      const result = port.setAllocationPolicy(policy as DemandAllocationPolicy);
      if (!result.accepted) {
        return { executed: false, reason: result.reason ?? "Allocation policy change rejected.", eventId: null, actualResult: `Allocation policy change failed: ${result.reason ?? "unknown reason"}.` };
      }
      return {
        executed: true,
        reason: null,
        eventId: null,
        actualResult: `Operations allocation policy changed to ${policy}.`,
      };
    }

    if (action.actionType === "schedule-maintenance") {
      const assetKind = action.payload.assetKind === "ground-station" ? "ground-station" : "satellite";
      const assetId = typeof action.payload.assetId === "string" ? action.payload.assetId : action.targetId;
      if (assetId === null) {
        return { executed: false, reason: "Maintenance action requires a target.", eventId: null, actualResult: "No maintenance scheduled." };
      }
      const duration = Number(action.payload.durationSeconds ?? 30);
      const result = port.scheduleMaintenance(assetKind, assetId, Number.isFinite(duration) && duration > 0 ? duration : 30);
      if (!result.accepted) {
        return { executed: false, reason: result.reason ?? "Maintenance schedule rejected.", eventId: result.eventId ?? null, actualResult: `Maintenance was not scheduled: ${result.reason ?? "unknown reason"}.` };
      }
      return { executed: true, reason: null, eventId: result.eventId ?? null, actualResult: `Maintenance window scheduled for ${assetKind} ${assetId}.` };
    }

    if (action.actionType === "reassign-task") {
      const taskId = typeof action.payload.taskId === "string" ? action.payload.taskId : action.targetId;
      const task = this.tasks.find((entry) => entry.id === taskId);
      if (task === undefined) {
        return { executed: false, reason: "Task does not exist.", eventId: null, actualResult: "No task was reassigned." };
      }
      if (task.status !== "assigned" && task.status !== "in-progress" && task.status !== "blocked") {
        return { executed: false, reason: `Task is ${task.status} and cannot be reassigned.`, eventId: null, actualResult: "No task was reassigned." };
      }
      const previousAgentId = task.assignedAgentId;
      const next = transitionTask(task, "available", "Reassigned by the mission management agent.", atSimSeconds);
      this.tasks = this.tasks.map((entry) => (entry.id === task.id ? next : entry));
      if (previousAgentId !== null) {
        this.replaceAgent(previousAgentId, (previous) => ({
          ...previous,
          currentTaskId: previous.currentTaskId === task.id ? null : previous.currentTaskId,
        }));
      }
      return {
        executed: true,
        reason: null,
        eventId: null,
        actualResult: `Task ${task.id} returned to the available pool from ${previousAgentId ?? "no agent"}.`,
      };
    }

    if (action.actionType === "recover-satellite") {
      const satelliteId = typeof action.payload.satelliteId === "string" ? action.payload.satelliteId : action.targetId;
      if (satelliteId === null) {
        return { executed: false, reason: "Recovery action has no satellite target.", eventId: null, actualResult: "No recovery executed." };
      }
      const freshBefore = port.getSimulationState();
      const satellite = freshBefore.satellites.find((entry) => entry.id === satelliteId);
      if (satellite === undefined) {
        return { executed: false, reason: "Satellite does not exist.", eventId: null, actualResult: "No recovery executed." };
      }
      if (satellite.status !== "offline") {
        return { executed: false, reason: "Satellite is no longer offline.", eventId: null, actualResult: "Recovery not needed; satellite is already available." };
      }
      const needsPowerRestore = satellite.currentPowerWh < satellite.operationalPowerThresholdWh;
      const result = needsPowerRestore
        ? port.restoreSatellitePower(satelliteId)
        : port.enableSatellite(satelliteId);
      if (!result.accepted) {
        return { executed: false, reason: result.reason ?? "Satellite recovery rejected.", eventId: null, actualResult: `Satellite recovery failed: ${result.reason ?? "unknown reason"}.` };
      }
      const after = port.getSimulationState().satellites.find((entry) => entry.id === satelliteId);
      return {
        executed: true,
        reason: null,
        eventId: null,
        actualResult: `Satellite ${satelliteId} recovery via ${needsPowerRestore ? "power restore" : "enable"} event. Status ${satellite.status} -> ${after?.status ?? "missing"}.`,
      };
    }

    if (action.actionType === "recover-ground-station") {
      const stationId = typeof action.payload.stationId === "string" ? action.payload.stationId : action.targetId;
      if (stationId === null) {
        return { executed: false, reason: "Recovery action has no station target.", eventId: null, actualResult: "No recovery executed." };
      }
      const freshBefore = port.getSimulationState();
      const station = freshBefore.groundStations.find((entry) => entry.id === stationId);
      if (station === undefined) {
        return { executed: false, reason: "Ground station does not exist.", eventId: null, actualResult: "No recovery executed." };
      }
      if (station.status !== "offline") {
        return { executed: false, reason: "Ground station is no longer offline.", eventId: null, actualResult: "Recovery not needed; station is already available." };
      }
      const result = port.enableGroundStation(stationId);
      if (!result.accepted) {
        return { executed: false, reason: result.reason ?? "Station recovery rejected.", eventId: null, actualResult: `Station recovery failed: ${result.reason ?? "unknown reason"}.` };
      }
      const after = port.getSimulationState().groundStations.find((entry) => entry.id === stationId);
      return {
        executed: true,
        reason: null,
        eventId: null,
        actualResult: `Ground station ${stationId} enabled. Status ${station.status} -> ${after?.status ?? "missing"}.`,
      };
    }

    if (action.actionType === "recover-link") {
      const linkId = typeof action.payload.linkId === "string" ? action.payload.linkId : action.targetId;
      if (linkId === null) {
        return { executed: false, reason: "Recovery action has no link target.", eventId: null, actualResult: "No recovery executed." };
      }
      const freshBefore = port.getSimulationState();
      if (!freshBefore.failedLinkIds.includes(linkId)) {
        return { executed: false, reason: "Link is not manually failed.", eventId: null, actualResult: "Recovery not needed; link is not failed." };
      }
      const result = port.restoreCommunicationLink(linkId);
      if (!result.accepted) {
        return { executed: false, reason: result.reason ?? "Link recovery rejected.", eventId: null, actualResult: `Link recovery failed: ${result.reason ?? "unknown reason"}.` };
      }
      const after = port.getSimulationState().links.find((entry) => entry.id === linkId);
      return {
        executed: true,
        reason: null,
        eventId: null,
        actualResult: `Link ${linkId} restoration requested. Link status -> ${after?.status ?? "not active"}; geometry still decides reconnection.`,
      };
    }

    if (action.actionType === "apply-orbit-adjustment") {
      return {
        executed: false,
        reason: "Restricted orbital maneuver execution is not supported by Phase 14 agents.",
        eventId: null,
        actualResult: "Restricted action was not executed.",
      };
    }

    return {
      executed: false,
      reason: `Unsupported agent action: ${action.actionType}.`,
      eventId: null,
      actualResult: "Unsupported action was not executed.",
    };
  }

  private refreshTasksAndNotify(observation: AgentObservation): void {
    this.tasks = refreshTaskStates(this.tasks, {
      observation,
      agents: this.agents,
      tasks: this.tasks,
      decisions: this.decisions,
      messages: this.messages,
    });
    const missionAgent = this.findAgentByType("mission-management");
    for (const task of this.tasks) {
      if (task.status !== "completed" || task.completionMessageSent) continue;
      if (missionAgent === undefined || missionAgent.paused) continue;
      if (task.assignedAgentId === null || task.assignedAgentId === missionAgent.id) {
        this.tasks = this.tasks.map((entry) => (entry.id === task.id ? { ...entry, completionMessageSent: true } : entry));
        continue;
      }
      const sender = this.findAgent(task.assignedAgentId);
      if (sender === undefined) {
        this.tasks = this.tasks.map((entry) => (entry.id === task.id ? { ...entry, completionMessageSent: true } : entry));
        continue;
      }
      this.tasks = this.tasks.map((entry) => (entry.id === task.id ? { ...entry, completionMessageSent: true } : entry));
      this.addMessage({
        senderAgentId: sender.id,
        recipientAgentIds: [missionAgent.id],
        type: "TASK_COMPLETED",
        atSimSeconds: observation.simTimeSeconds,
        priority: "normal",
        payload: { taskId: task.id, name: task.name, result: task.executionResult, assignedAgentId: task.assignedAgentId },
        observation,
      });
    }
  }

  private scheduleTasks(observation: AgentObservation, port: AgentCommandPort): void {
    void port;
    const missionAgent = this.findAgentByType("mission-management");
    if (missionAgent === undefined || missionAgent.paused) return;
    const proposals = planTaskAssignments({
      tasks: this.tasks,
      agents: this.agents,
      observation,
      pending: this.pending,
      missionAgentId: missionAgent.id,
    });
    for (const proposal of proposals) {
      const task = this.tasks.find((entry) => entry.id === proposal.taskId);
      const agent = this.findAgent(proposal.agentId);
      if (task === undefined || agent === undefined) continue;
      const result = assignTask(task, agent, observation.simTimeSeconds);
      if (!result.assigned) continue;
      this.tasks = this.tasks.map((entry) => (entry.id === task.id ? result.task : entry));
      this.replaceAgent(agent.id, (current) => ({
        ...current,
        currentTaskId: task.id,
        internalState: { ...current.internalState, lastTaskId: task.id, taskCycles: current.internalState.taskCycles + 1 },
      }));
      const message = this.addMessage({
        senderAgentId: missionAgent.id,
        recipientAgentIds: [agent.id],
        type: "MISSION_ASSIGNMENT",
        atSimSeconds: observation.simTimeSeconds,
        priority: "normal",
        payload: { taskId: task.id, taskName: task.name, requiredCapabilities: task.requiredCapabilities, priority: task.priority },
        observation,
      });
      if (message.deliveryStatus === "failed") {
        // Assignment is reverted when communication is unavailable.
        const reverted = unassignTask(result.task, observation.simTimeSeconds, `Mission assignment could not be delivered: ${message.failureReason ?? "communication failure"}`);
        this.tasks = this.tasks.map((entry) => (entry.id === task.id ? reverted : entry));
        this.replaceAgent(agent.id, (current) => ({
          ...current,
          currentTaskId: current.currentTaskId === task.id ? null : current.currentTaskId,
        }));
      }
    }
  }

  tick(input: AgentRuntimeTickInput, port: AgentCommandPort): AgentRuntimeSnapshot {
    if (this.agents.length === 0) {
      this.simTimeSeconds = input.state.simulationTimeSeconds;
      this.unixSeconds = input.unixSeconds ?? input.state.epochUnixSeconds + input.state.simulationTimeSeconds;
      return this.getSnapshot();
    }
    const now = input.state.simulationTimeSeconds;
    if (!Number.isFinite(now)) return this.getSnapshot();
    this.lastSustainability = input.sustainability;
    const observation = observeSimulation({ state: input.state, sustainability: input.sustainability });
    if (this.pausedAll || !this.autonomyEnabled) {
      this.simTimeSeconds = observation.simTimeSeconds;
      this.unixSeconds = observation.unixSeconds;
      return this.getSnapshot();
    }
    const timeWentBackward = this.lastCycleAtSimSeconds !== null && observation.simTimeSeconds < this.lastCycleAtSimSeconds - 1e-6;
    if (timeWentBackward) {
      // A reset/seek moved simulation time backward; allow a fresh cycle.
      this.lastCycleAtSimSeconds = observation.simTimeSeconds;
    }
    if (
      input.force !== true &&
      this.lastCycleAtSimSeconds !== null &&
      observation.simTimeSeconds - this.lastCycleAtSimSeconds + 1e-9 < this.scheduling.decisionIntervalSeconds
    ) {
      this.simTimeSeconds = observation.simTimeSeconds;
      this.unixSeconds = observation.unixSeconds;
      return this.getSnapshot();
    }
    this.lastCycleAtSimSeconds = observation.simTimeSeconds;
    this.simTimeSeconds = observation.simTimeSeconds;
    this.unixSeconds = observation.unixSeconds;
    this.lastObservation = observation;

    // 1. Deliver due messages and update communication state.
    const agentsById = new Map(this.agents.map((agent) => [agent.id, agent]));
    const delivery = deliverDueMessages({
      messages: this.messages,
      agentsById,
      observation,
      pending: this.pending,
      hopDelaySeconds: this.scheduling.messageHopDelaySeconds,
      atSimSeconds: observation.simTimeSeconds,
    });
    this.messages = delivery.messages;
    const delivered = this.messages.filter((message) => delivery.deliveredIds.includes(message.id));
    const failed = this.messages.filter((message) => delivery.failedIds.includes(message.id));
    this.agents = accountDeliveredMessages(this.agents, delivered);
    this.agents = accountCommunicationFailures(this.agents, failed, observation.simTimeSeconds);
    this.agents = applyDeliveredMessageToAgents(this.agents, this.messages, observation.simTimeSeconds);

    // 2. Update observations and internal estimates for every agent.
    this.agents = this.agents.map((agent) => {
      const estimate = estimateEnvironmentForAgent(agent, observation, this.tasks);
      const nextInternal: AgentInternalState = {
        ...agent.internalState,
        observedAtSimSeconds: observation.simTimeSeconds,
        observationCount: agent.internalState.observationCount + 1,
        environment: estimate,
      };
      return { ...agent, internalState: nextInternal };
    });

    // 3. Refresh tasks and task scheduling before decisions.
    this.refreshTasksAndNotify(observation);
    this.scheduleTasks(observation, port);
    this.tasks = refreshTaskStates(this.tasks, {
      observation,
      agents: this.agents,
      tasks: this.tasks,
      decisions: this.decisions,
      messages: this.messages,
    });
    this.refreshTasksAndNotify(observation);

    // 4. Decision cycle for each active agent in deterministic order.
    const cycleDecisions: AgentDecision[] = [];
    const conflictResolver = new ConflictResolver();
    const successByAgent = new Map<string, boolean>();
    const failureByAgent = new Map<string, boolean>();
    const commFailureByAgent = new Map<string, boolean>();
    for (const failedMessage of failed) {
      for (const id of [failedMessage.senderAgentId, ...failedMessage.recipientAgentIds]) {
        commFailureByAgent.set(id, true);
      }
    }

    const orderedAgents = [...this.agents].sort((left, right) => left.id.localeCompare(right.id));
    for (const initialAgent of orderedAgents) {
      const agent = this.findAgent(initialAgent.id);
      if (agent === undefined || agent.paused || agent.lifecycleState === "failed") continue;
      // Move through observing -> evaluating with validated transitions.
      this.replaceAgent(agent.id, (current) => {
        const observed = tryTransitionAgentState(current, "observing", "Collecting simulation observation.", observation.simTimeSeconds);
        if (!observed.transitioned) return observed.agent;
        return tryTransitionAgentState(observed.agent, "evaluating", "Evaluating constraints and candidate actions.", observation.simTimeSeconds).agent;
      });
      const evaluating = this.findAgent(agent.id);
      if (evaluating === undefined) continue;
      const estimate = evaluating.internalState.environment ?? estimateEnvironmentForAgent(evaluating, observation, this.tasks);
      const incomingTypes = incomingMessageTypesForAgent(evaluating, this.messages);
      const decision = evaluateAgentDecision({
        agent: evaluating,
        agents: this.agents,
        observation,
        estimate,
        tasks: this.tasks,
        incomingMessageTypes: incomingTypes,
        decisionId: this.nextId("decision"),
        atSimSeconds: observation.simTimeSeconds,
        approvalRequirements: this.approvalRequirements,
        autonomyEnabled: this.autonomyEnabled,
      });
      if (decision === null) {
        this.transitionAgent(evaluating.id, "idle", "No eligible action after cooldown and observation checks.", observation.simTimeSeconds);
        continue;
      }
      // Fill the observation summary again now that we have the estimate.
      decision.observationSummary = observationSummaryForAgent(evaluating, estimate, observation);
      decision.observationsUsed = relevantObservationsForAgent(evaluating, estimate, observation);
      this.replaceAgent(evaluating.id, (current) => ({
        ...current,
        internalState: {
          ...current.internalState,
          cyclesRun: current.internalState.cyclesRun + 1,
          lastDecisionId: decision.id,
        },
        lastDecisionAtSimSeconds: observation.simTimeSeconds,
        performance: {
          ...current.performance,
          decisionsMade: current.performance.decisionsMade + 1,
        },
      }));
      cycleDecisions.push(decision);
    }

    // 5. Resolve conflicts in deterministic priority order, then authorize and execute.
    const orderedDecisions = [...cycleDecisions].sort(conflictPriorityCompare);
    for (const decision of orderedDecisions) {
      const agent = this.findAgent(decision.agentId);
      if (agent === undefined) continue;
      let updated = decision;
      if (decision.selectedAction !== null && decision.status === "selected") {
        const reservation = conflictResolver.tryReserve(decision);
        if (!reservation.granted) {
          updated = {
            ...decision,
            status: "held",
            conflictResolution: reservation.reason,
            actualResult: "Not executed: conflicting action deferred to a later cycle.",
            resolvedAtSimSeconds: observation.simTimeSeconds,
            resolvedBy: "none",
          };
          this.transitionAgent(agent.id, "blocked", reservation.reason ?? "Conflicting action deferred.", observation.simTimeSeconds);
        } else {
          const execution = this.executeDecisionAction(decision, port, observation.simTimeSeconds, observation);
          updated = {
            ...decision,
            status: execution.executed ? "executed" : "failed",
            actualResult: execution.actualResult,
            executionEventId: execution.eventId,
            resolvedAtSimSeconds: observation.simTimeSeconds,
            resolvedBy: "agent",
          };
          if (execution.executed) {
            successByAgent.set(agent.id, true);
            this.replaceAgent(agent.id, (current) => ({
              ...current,
              performance: { ...current.performance, actionsExecuted: current.performance.actionsExecuted + 1 },
              internalState: {
                ...current.internalState,
                lastExecutedActionType: decision.selectedAction?.actionType ?? null,
                lastExecutedTargetKey: decision.selectedAction?.targetKey ?? null,
                lastExecutedAtSimSeconds: observation.simTimeSeconds,
              },
              lastActionAtSimSeconds: observation.simTimeSeconds,
              actionCooldownUntilSimSeconds: observation.simTimeSeconds + this.scheduling.actionCooldownSeconds,
            }));
            // Transition to executing; if the action produces a report/request,
            // show coordinating until the next cycle.
            const nextState =
              decision.selectedAction?.risk === "low" && decision.selectedAction.messageType !== null ? "coordinating" : "executing";
            this.transitionAgent(agent.id, nextState, `Executed ${decision.selectedAction?.label ?? "action"}.`, observation.simTimeSeconds);
          } else {
            failureByAgent.set(agent.id, true);
            this.replaceAgent(agent.id, (current) => ({
              ...current,
              performance: { ...current.performance, actionsFailed: current.performance.actionsFailed + 1 },
            }));
            this.transitionAgent(agent.id, "degraded", execution.reason ?? "Action failed.", observation.simTimeSeconds);
          }
        }
      } else if (decision.status === "pending-approval") {
        const approval = createApprovalRequest({
          id: this.nextId("approval"),
          decision,
          requestedAtSimSeconds: observation.simTimeSeconds,
        });
        this.approvals = [...this.approvals, approval];
        this.transitionAgent(
          agent.id,
          "awaiting-approval",
          `Action ${decision.selectedAction?.label ?? "unknown"} requires human approval.`,
          observation.simTimeSeconds,
        );
      } else if (decision.status === "held" && decision.authorization !== null && decision.selectedAction !== null) {
        if (!decision.authorization.requiresApproval && decision.selectedAction.risk !== "low") {
          this.replaceAgent(agent.id, (current) => ({
            ...current,
            performance: {
              ...current.performance,
              unauthorizedAttempts: current.performance.unauthorizedAttempts + 1,
            },
          }));
        }
        this.transitionAgent(agent.id, "blocked", decision.authorization.reason, observation.simTimeSeconds);
      }
      this.decisions = [...this.decisions, updated];
      if (updated.selectedAction !== null && updated.selectedAction.risk !== "low" && updated.status === "executed") {
        // No special handling; kept for clarity.
      }
    }

    // 6. Refresh tasks from the post-action observation available through the port.
    const postState = port.getSimulationState();
    const postObservation = observeSimulation({ state: postState, sustainability: this.lastSustainability });
    this.refreshTasksAndNotify(postObservation);

    // 7. Update agent assignment-based lifecycle states for the snapshot.
    for (const current of [...this.agents].sort((left, right) => left.id.localeCompare(right.id))) {
      if (current.paused) {
        this.transitionAgent(current.id, "waiting", "Agent is paused by a human operator.", postObservation.simTimeSeconds);
        continue;
      }
      const pendingApproval = this.approvals.some(
        (approval) => approval.agentId === current.id && approval.status === "pending",
      );
      if (pendingApproval) {
        this.transitionAgent(current.id, "awaiting-approval", "Action is awaiting human approval.", postObservation.simTimeSeconds);
        continue;
      }
      const degradedReason = this.infrastructureDegradedReason(current, postObservation);
      if (degradedReason !== null) {
        this.transitionAgent(current.id, "degraded", degradedReason, postObservation.simTimeSeconds);
        continue;
      }
      if (current.lifecycleState === "degraded" && degradedReason === null) {
        this.transitionAgent(current.id, "recovering", "Assigned infrastructure is available again.", postObservation.simTimeSeconds);
        this.transitionAgent(current.id, "idle", "Recovered to normal observation.", postObservation.simTimeSeconds);
      }
      if (current.currentTaskId !== null) {
        this.transitionAgent(current.id, "executing", "Working on assigned task.", postObservation.simTimeSeconds);
      }
    }

    // 8. Bounded deterministic policy adaptation and log.
    for (const current of [...this.agents].sort((left, right) => left.id.localeCompare(right.id))) {
      const result = adaptAgentPolicy(current, {
        hadFailure: failureByAgent.get(current.id) === true,
        hadSuccess: successByAgent.get(current.id) === true,
        communicationFailure: commFailureByAgent.get(current.id) === true,
        atSimSeconds: observation.simTimeSeconds,
      });
      if (result.changed) {
        this.replaceAgent(current.id, () => result.agent);
        if (result.note !== null) {
          this.adaptationLog = [...this.adaptationLog, `Agent ${current.id}: ${result.note}`];
          // Attach the adaptation note to the most recent decision for this agent.
          const lastDecisionIndex = [...this.decisions]
            .map((entry, index) => ({ entry, index }))
            .reverse()
            .find((entry) => entry.entry.agentId === current.id)?.index;
          if (lastDecisionIndex !== undefined) {
            this.decisions = this.decisions.map((entry, index) =>
              index === lastDecisionIndex ? { ...entry, adaptationNote: result.note } : entry,
            );
          }
        }
      }
    }

    // Ensure any direct message failed during action execution counted for
    // future cycles only; immediate failures were already recorded by addMessage.

    return this.getSnapshot();
  }

  private infrastructureDegradedReason(agent: Agent, observation: AgentObservation): string | null {
    if (agent.type === "satellite-operations" || agent.assignment.kind === "satellite") {
      if (agent.assignment.id === null) return "No satellite assignment configured.";
      const satellite = observation.satellites.find((entry) => entry.id === agent.assignment.id);
      if (satellite === undefined) return "Assigned satellite is missing from simulation state.";
      if (satellite.status === "offline") return "Assigned satellite is offline.";
      if (satellite.status === "degraded") return "Assigned satellite is degraded.";
    }
    if (agent.type === "ground-station-operations" || agent.assignment.kind === "ground-station") {
      if (agent.assignment.id === null) return "No ground station assignment configured.";
      const station = observation.groundStations.find((entry) => entry.id === agent.assignment.id);
      if (station === undefined) return "Assigned ground station is missing from simulation state.";
      if (station.status === "offline") return "Assigned ground station is offline.";
      if (station.status === "degraded") return "Assigned ground station is degraded.";
    }
    return null;
  }

  getSnapshot(): AgentRuntimeSnapshot {
    const summary: AgentRuntimeSummary = summarizeAgentRuntime({
      agents: this.agents,
      tasks: this.tasks,
      decisions: this.decisions,
      messages: this.messages,
      approvals: this.approvals,
    });
    const metrics: AgentRuntimeMetrics = computeAgentRuntimeMetrics({
      agents: this.agents,
      tasks: this.tasks,
      decisions: this.decisions,
      messages: this.messages,
      auditLog: this.auditLog,
    });
    return cloneJson({
      simTimeSeconds: this.simTimeSeconds,
      unixSeconds: this.unixSeconds,
      mode: this.mode,
      lastCycleAtSimSeconds: this.lastCycleAtSimSeconds,
      pausedAll: this.pausedAll,
      autonomyEnabled: this.autonomyEnabled,
      scheduling: { ...this.scheduling },
      approvalRequirements: { ...this.approvalRequirements },
      agents: this.agents,
      messages: this.messages,
      tasks: this.tasks,
      decisions: this.decisions,
      approvals: this.approvals,
      auditLog: this.auditLog,
      adaptationLog: this.adaptationLog,
      summary,
      metrics,
      notes: [...this.notes, ...AGENT_RUNTIME_LIMITATIONS],
    });
  }

  pauseAll(atSimSeconds: number, note: string | null): AgentRuntimeSnapshot {
    this.pausedAll = true;
    this.addAudit("pause-all", atSimSeconds, null, null, note ?? "All agents paused by human operator.");
    return this.getSnapshot();
  }

  resumeAll(atSimSeconds: number, note: string | null): AgentRuntimeSnapshot {
    this.pausedAll = false;
    this.addAudit("resume-all", atSimSeconds, null, null, note ?? "All agents resumed by human operator.");
    return this.getSnapshot();
  }

  setAgentPaused(agentId: string, paused: boolean, atSimSeconds: number, note: string | null): AgentRuntimeSnapshot {
    const agent = this.findAgent(agentId);
    if (agent === undefined) throw new RangeError(`Agent ${agentId} does not exist.`);
    this.replaceAgent(agentId, (current) => ({ ...current, paused }));
    this.addAudit(
      paused ? "pause-agent" : "resume-agent",
      atSimSeconds,
      agentId,
      null,
      note ?? `${agent.name} ${paused ? "paused" : "resumed"} by human operator.`,
    );
    return this.getSnapshot();
  }

  setAutonomyEnabled(enabled: boolean, atSimSeconds: number, note: string | null): AgentRuntimeSnapshot {
    this.autonomyEnabled = enabled;
    this.addAudit(
      enabled ? "enable-autonomy" : "disable-autonomy",
      atSimSeconds,
      null,
      null,
      note ?? (enabled ? "Autonomy enabled by human operator." : "Autonomy disabled; operational actions are blocked."),
    );
    return this.getSnapshot();
  }

  setApprovalRequirement(risk: ActionRisk, required: boolean, atSimSeconds: number, note: string | null): AgentRuntimeSnapshot {
    if (risk === "restricted") {
      throw new RangeError("Restricted actions always require human approval and cannot be configured.");
    }
    const next = validateApprovalRequirements({ ...this.approvalRequirements, [risk]: required });
    this.approvalRequirements = next;
    this.addAudit(
      "set-approval-rule",
      atSimSeconds,
      null,
      null,
      note ?? `${risk} actions now ${required ? "require" : "do not require"} human approval.`,
    );
    return this.getSnapshot();
  }

  updateAgentAutonomyLevel(agentId: string, level: AutonomyLevel): AgentRuntimeSnapshot {
    if (![1, 2, 3, 4].includes(level) || !Number.isInteger(level)) {
      throw new RangeError("Autonomy level must be 1, 2, 3, or 4.");
    }
    const agent = this.findAgent(agentId);
    if (agent === undefined) throw new RangeError(`Agent ${agentId} does not exist.`);
    this.replaceAgent(agentId, (current) => ({ ...current, autonomyLevel: level }));
    return this.getSnapshot();
  }

  setAgentPolicy(agentId: string, policy: Agent["policy"]): AgentRuntimeSnapshot {
    const errors = validatePolicyConfig(policy);
    if (errors.length > 0) throw new RangeError(errors.join(" "));
    const agent = this.findAgent(agentId);
    if (agent === undefined) throw new RangeError(`Agent ${agentId} does not exist.`);
    const cloned = clonePolicy(policy);
    this.replaceAgent(agentId, (current) => ({ ...current, policy: cloned }));
    return this.getSnapshot();
  }

  updateAgentConstraints(agentId: string, constraints: Partial<Agent["constraints"]>): AgentRuntimeSnapshot {
    const agent = this.findAgent(agentId);
    if (agent === undefined) throw new RangeError(`Agent ${agentId} does not exist.`);
    const next = { ...agent.constraints, ...constraints, notes: [...(constraints.notes ?? agent.constraints.notes)] };
    if (!Number.isInteger(next.maxActionsPerCycle) || next.maxActionsPerCycle < 1 || next.maxActionsPerCycle > 3) {
      throw new RangeError("maxActionsPerCycle must be an integer between 1 and 3.");
    }
    if (!Number.isFinite(next.resourceBudgetUnits) || next.resourceBudgetUnits < 0) {
      throw new RangeError("Resource budget must be non-negative.");
    }
    if (!Number.isFinite(next.resourceCostPerAction) || next.resourceCostPerAction < 0) {
      throw new RangeError("Resource cost per action must be non-negative.");
    }
    this.replaceAgent(agentId, (current) => ({ ...current, constraints: next }));
    return this.getSnapshot();
  }

  updateAgentObjectives(agentId: string, objectives: readonly Agent["objectives"][number][]): AgentRuntimeSnapshot {
    const agent = this.findAgent(agentId);
    if (agent === undefined) throw new RangeError(`Agent ${agentId} does not exist.`);
    if (objectives.length === 0) throw new RangeError("At least one objective is required.");
    const seen = new Set<string>();
    const normalized = objectives.map((objective, index) => {
      const label = objective.label.trim();
      const description = objective.description.trim();
      if (label.length === 0) throw new RangeError("Objective label is required.");
      if (description.length === 0) throw new RangeError("Objective description is required.");
      const id = objective.id.trim().length > 0 ? objective.id.trim() : `objective-${agentId}-${index + 1}`;
      if (seen.has(id)) throw new RangeError(`Duplicate objective id: ${id}.`);
      seen.add(id);
      return { id, label, description };
    });
    this.replaceAgent(agentId, (current) => ({ ...current, objectives: normalized }));
    return this.getSnapshot();
  }

  updateAgentPeers(agentId: string, peers: readonly string[]): AgentRuntimeSnapshot {
    const agent = this.findAgent(agentId);
    if (agent === undefined) throw new RangeError(`Agent ${agentId} does not exist.`);
    const cleaned = [...new Set(peers.filter((peer) => peer !== agentId))].sort((left, right) => left.localeCompare(right));
    for (const peer of cleaned) {
      if (this.findAgent(peer) === undefined) throw new RangeError(`Peer agent ${peer} does not exist.`);
    }
    this.replaceAgent(agentId, (current) => ({ ...current, communicationPeers: cleaned }));
    return this.getSnapshot();
  }

  addAgent(agent: Agent): AgentRuntimeSnapshot {
    if (this.findAgent(agent.id) !== undefined) throw new RangeError(`Agent id ${agent.id} already exists.`);
    if (agent.type === "satellite-operations" && agent.assignment.kind !== "satellite") {
      throw new RangeError("Satellite operations agents must be assigned to a satellite.");
    }
    if (agent.type === "ground-station-operations" && agent.assignment.kind !== "ground-station") {
      throw new RangeError("Ground station operations agents must be assigned to a ground station.");
    }
    this.agents = [...this.agents, cloneJson(agent)].sort((left, right) => left.id.localeCompare(right.id));
    return this.getSnapshot();
  }

  addTask(task: AgentTask): AgentRuntimeSnapshot {
    if (this.tasks.some((entry) => entry.id === task.id)) throw new RangeError(`Task id ${task.id} already exists.`);
    this.tasks = [...this.tasks, cloneJson(task)];
    return this.getSnapshot();
  }

  resetAgentAdaptation(agentId: string, atSimSeconds: number): AgentRuntimeSnapshot {
    const agent = this.findAgent(agentId);
    if (agent === undefined) throw new RangeError(`Agent ${agentId} does not exist.`);
    const reset = resetPolicyAdaptation(agent);
    this.replaceAgent(agentId, () => reset);
    this.addAudit("reset-adaptation", atSimSeconds, agentId, null, `Policy adaptation reset for ${agent.name} to configured baseline weights.`);
    this.adaptationLog = [...this.adaptationLog, `Agent ${agentId}: adaptation reset to configured baseline at T+${atSimSeconds.toFixed(1)} s.`];
    return this.getSnapshot();
  }

  approveDecision(decisionId: string, atSimSeconds: number, note: string | null, port: AgentCommandPort): AgentApprovalResult {
    const approval = this.approvals.find((entry) => entry.decisionId === decisionId);
    const decision = this.decisions.find((entry) => entry.id === decisionId);
    if (approval === undefined || decision === undefined) {
      return { ok: false, executed: false, reason: "Pending approval request not found." };
    }
    if (approval.status !== "pending") {
      return { ok: false, executed: false, reason: "Approval request is already resolved." };
    }
    const agent = this.findAgent(decision.agentId);
    if (agent === undefined) return { ok: false, executed: false, reason: "Decision agent no longer exists." };
    const resolved = resolveApproval(approval, "approved", atSimSeconds, note);
    this.approvals = this.approvals.map((entry) => (entry.id === approval.id ? resolved : entry));
    this.addAudit("approve", atSimSeconds, agent.id, decisionId, note ?? `Human approved ${decision.selectedAction?.label ?? "action"}.`);
    this.replaceAgent(agent.id, (current) => ({
      ...current,
      performance: {
        ...current.performance,
        humanInterventions: current.performance.humanInterventions + 1,
      },
    }));

    if (this.pausedAll || agent.paused) {
      this.updateDecision(decisionId, {
        ...decision,
        status: "held",
        actualResult: "Approved by human but held because the agent or runtime is paused.",
        resolvedAtSimSeconds: atSimSeconds,
        resolvedBy: "human",
        humanNote: note,
      });
      return { ok: true, executed: false, reason: "Agent or runtime is paused; approved action was not executed." };
    }
    if (!this.autonomyEnabled) {
      this.updateDecision(decisionId, {
        ...decision,
        status: "held",
        actualResult: "Approved by human but autonomy is disabled; action was not executed.",
        resolvedAtSimSeconds: atSimSeconds,
        resolvedBy: "human",
        humanNote: note,
      });
      return { ok: true, executed: false, reason: "Autonomy is disabled; action was not executed." };
    }
    if (agent.autonomyLevel === 1 && decision.selectedAction !== null && decision.selectedAction.risk !== "low") {
      this.updateDecision(decisionId, {
        ...decision,
        status: "held",
        actualResult: "Approved by human but Level 1 Monitoring Only cannot execute operational actions.",
        resolvedAtSimSeconds: atSimSeconds,
        resolvedBy: "human",
        humanNote: note,
      });
      return { ok: true, executed: false, reason: "Level 1 Monitoring Only cannot execute operational actions." };
    }
    if (decision.selectedAction === null) {
      this.updateDecision(decisionId, { ...decision, status: "rejected", actualResult: "Approved but no action was selected.", resolvedAtSimSeconds: atSimSeconds, resolvedBy: "human", humanNote: note });
      return { ok: true, executed: false, reason: "No action was selected." };
    }
    const state = port.getSimulationState();
    const observation = observeSimulation({ state, sustainability: this.lastSustainability });
    const execution = this.executeDecisionAction(decision, port, atSimSeconds, observation);
    const nextStatus = execution.executed ? "executed" : "failed";
    const updatedDecision: AgentDecision = {
      ...decision,
      status: nextStatus,
      actualResult: execution.actualResult,
      executionEventId: execution.eventId,
      resolvedAtSimSeconds: atSimSeconds,
      resolvedBy: "human",
      humanNote: note,
    };
    this.updateDecision(decisionId, updatedDecision);
    this.replaceAgent(agent.id, (current) => ({
      ...current,
      performance: {
        ...current.performance,
        actionsExecuted: current.performance.actionsExecuted + (execution.executed ? 1 : 0),
        actionsFailed: current.performance.actionsFailed + (execution.executed ? 0 : 1),
      },
      internalState: execution.executed
        ? {
            ...current.internalState,
            lastExecutedActionType: decision.selectedAction?.actionType ?? null,
            lastExecutedTargetKey: decision.selectedAction?.targetKey ?? null,
            lastExecutedAtSimSeconds: atSimSeconds,
          }
        : current.internalState,
      lastActionAtSimSeconds: execution.executed ? atSimSeconds : current.lastActionAtSimSeconds,
      actionCooldownUntilSimSeconds: execution.executed
        ? atSimSeconds + this.scheduling.actionCooldownSeconds
        : current.actionCooldownUntilSimSeconds,
    }));
    this.transitionAgent(
      agent.id,
      execution.executed ? "recovering" : "degraded",
      execution.executed ? "Approved action executed by human authorization." : (execution.reason ?? "Approved action failed."),
      atSimSeconds,
    );
    this.refreshTasksAndNotify(observation);
    return {
      ok: true,
      executed: execution.executed,
      reason: execution.executed ? null : execution.reason ?? "Approved action could not execute.",
    };
  }

  rejectDecision(decisionId: string, atSimSeconds: number, note: string | null): AgentApprovalResult {
    const approval = this.approvals.find((entry) => entry.decisionId === decisionId);
    const decision = this.decisions.find((entry) => entry.id === decisionId);
    if (approval === undefined || decision === undefined) {
      return { ok: false, executed: false, reason: "Pending approval request not found." };
    }
    if (approval.status !== "pending") {
      return { ok: false, executed: false, reason: "Approval request is already resolved." };
    }
    const agent = this.findAgent(decision.agentId);
    if (agent === undefined) return { ok: false, executed: false, reason: "Decision agent no longer exists." };
    const resolved = resolveApproval(approval, "rejected", atSimSeconds, note);
    this.approvals = this.approvals.map((entry) => (entry.id === approval.id ? resolved : entry));
    this.updateDecision(decisionId, {
      ...decision,
      status: "rejected",
      actualResult: "Rejected by human. No action was executed.",
      resolvedAtSimSeconds: atSimSeconds,
      resolvedBy: "human",
      humanNote: note,
    });
    this.replaceAgent(agent.id, (current) => ({
      ...current,
      performance: {
        ...current.performance,
        actionsRejected: current.performance.actionsRejected + 1,
        humanInterventions: current.performance.humanInterventions + 1,
      },
    }));
    this.transitionAgent(agent.id, "waiting", "Human rejected the proposed action.", atSimSeconds);
    this.addAudit("reject", atSimSeconds, agent.id, decisionId, note ?? `Human rejected ${decision.selectedAction?.label ?? "action"}.`);
    return { ok: true, executed: false, reason: "Action rejected; nothing executed." };
  }

  overrideDecision(decisionId: string, atSimSeconds: number, note: string | null): AgentApprovalResult {
    const decision = this.decisions.find((entry) => entry.id === decisionId);
    if (decision === undefined) return { ok: false, executed: false, reason: "Decision not found." };
    if (decision.status === "executed") {
      return { ok: false, executed: false, reason: "Executed actions cannot be undone by a decision override. Use explicit simulation controls." };
    }
    if (decision.status === "rejected" || decision.status === "held") {
      return { ok: false, executed: false, reason: "Decision is already not executable." };
    }
    const agent = this.findAgent(decision.agentId);
    const approval = this.approvals.find((entry) => entry.decisionId === decisionId && entry.status === "pending");
    if (approval !== undefined) {
      const resolved = resolveApproval(approval, "rejected", atSimSeconds, note ?? "Overridden by human operator.");
      this.approvals = this.approvals.map((entry) => (entry.id === approval.id ? resolved : entry));
    }
    this.updateDecision(decisionId, {
      ...decision,
      status: "held",
      actualResult: "Human override: action held. Nothing executed.",
      resolvedAtSimSeconds: atSimSeconds,
      resolvedBy: "human",
      humanNote: note,
    });
    if (agent !== undefined) {
      this.replaceAgent(agent.id, (current) => ({
        ...current,
        performance: { ...current.performance, humanInterventions: current.performance.humanInterventions + 1 },
      }));
      this.transitionAgent(agent.id, "waiting", "Human override held the agent decision.", atSimSeconds);
    }
    this.addAudit("override-decision", atSimSeconds, decision.agentId, decisionId, note ?? `Human overrode decision ${decisionId}; action held.`);
    return { ok: true, executed: false, reason: "Decision held by human override." };
  }

  private updateDecision(decisionId: string, updated: AgentDecision): void {
    this.decisions = this.decisions.map((entry) => (entry.id === decisionId ? updated : entry));
  }

  getLastObservation(): AgentObservation | null {
    return this.lastObservation === null ? null : cloneJson(this.lastObservation);
  }

  /** Return the fresh observation summary for a decision, used by UI if needed. */
  getDecisionExplanation(decisionId: string): string | null {
    const decision = this.decisions.find((entry) => entry.id === decisionId);
    if (decision === undefined) return null;
    return `${decision.trigger}. ${decision.selectionReason}`;
  }
}

export { canTransitionAgentState, isDeliveredMessage };
