/**
 * Candidate action generation and validation from actual observations.
 *
 * Every candidate is accompanied by normalized scores in the range 0 to 1.
 * These scores are inputs to policy selection, not predictions of real-world
 * outcomes. Action metadata, capabilities, and constraints are centralized in
 * ACTION_METADATA and the agent definition.
 */

import type {
  Agent,
  AgentActionType,
  AgentCandidateAction,
  AgentEnvironmentEstimate,
  AgentObservation,
  AgentTask,
} from "@/types/agents";
import { ACTION_METADATA } from "@/lib/agents/authorization/ActionAuthorization";

const RESOURCE_COST_NORMALIZER = 40;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function costScore(actionType: AgentActionType): number {
  return clamp01(ACTION_METADATA[actionType].resourceCostUnits / RESOURCE_COST_NORMALIZER);
}

function recipientFor(agent: Agent, actionType: AgentActionType, agents: readonly Agent[]): string | null {
  const metadata = ACTION_METADATA[actionType];
  if (metadata.recipientAgentType !== null) {
    const candidates = agents
      .filter((entry) => entry.type === metadata.recipientAgentType && entry.id !== agent.id)
      .map((entry) => entry.id)
      .sort((left, right) => left.localeCompare(right));
    return candidates[0] ?? null;
  }
  const sortedPeers = [...agent.communicationPeers].sort((left, right) => left.localeCompare(right));
  for (const peerId of sortedPeers) {
    const peer = agents.find((entry) => entry.id === peerId && entry.id !== agent.id);
    if (peer !== undefined) return peer.id;
  }
  const anyOther = agents
    .filter((entry) => entry.id !== agent.id)
    .map((entry) => entry.id)
    .sort((left, right) => left.localeCompare(right));
  return anyOther[0] ?? null;
}

function makeCandidate(args: {
  agent: Agent;
  agents: readonly Agent[];
  actionType: AgentActionType;
  targetId: string | null;
  targetKey?: string;
  scores: { performance: number; resilience: number; communication: number };
  expectedResult: string;
  payload?: Record<string, unknown>;
  constraints?: string[];
}): AgentCandidateAction {
  const metadata = ACTION_METADATA[args.actionType];
  const recipient = metadata.messageType !== null ? recipientFor(args.agent, args.actionType, args.agents) : null;
  const targetId = args.targetId ?? recipient;
  const targetKey = args.targetKey ?? `${metadata.targetKind}:${targetId ?? "none"}`;
  return {
    actionType: args.actionType,
    label: metadata.label,
    targetKind: metadata.targetKind,
    targetId,
    targetKey,
    risk: metadata.risk,
    resourceCostUnits: metadata.resourceCostUnits,
    messageType: metadata.messageType,
    messageRecipientType: metadata.recipientAgentType,
    payload: {
      ...(args.payload ?? {}),
      ...(recipient !== null ? { recipientAgentId: recipient } : {}),
    },
    scores: {
      performance: clamp01(args.scores.performance),
      resilience: clamp01(args.scores.resilience),
      communication: clamp01(args.scores.communication),
      resourceCost: costScore(args.actionType),
    },
    priority: metadata.priority === "critical" ? 4 : metadata.priority === "high" ? 3 : metadata.priority === "normal" ? 2 : 1,
    expectedResult: args.expectedResult,
    constraints: args.constraints ?? [],
  };
}

function taskRiskCandidates(agent: Agent, agents: readonly Agent[], tasks: readonly AgentTask[], observation: AgentObservation): AgentCandidateAction[] {
  const candidates: AgentCandidateAction[] = [];
  const now = observation.simTimeSeconds;
  const riskyTasks = tasks
    .filter(
      (task) =>
        task.assignedAgentId !== null &&
        (task.status === "blocked" ||
          (task.deadlineSimSeconds !== null &&
            now > task.deadlineSimSeconds &&
            task.status !== "completed" &&
            task.status !== "failed" &&
            task.status !== "cancelled")),
    )
    .sort((left, right) => left.id.localeCompare(right.id));
  for (const task of riskyTasks.slice(0, 3)) {
    candidates.push(
      makeCandidate({
        agent,
        agents,
        actionType: "reassign-task",
        targetId: task.id,
        targetKey: `task:${task.id}`,
        scores: {
          performance: clamp01(0.4 + task.priority / 10),
          resilience: 0.3,
          communication: 0.1,
        },
        expectedResult: `Return task ${task.id} to the available task pool and notify the mission agent.`,
        payload: { taskId: task.id, previousAgentId: task.assignedAgentId },
        constraints: ["Only the mission management agent can reassign tasks."],
      }),
    );
  }
  if (riskyTasks.length > 0 || tasks.some((task) => task.status === "blocked")) {
    candidates.push(
      makeCandidate({
        agent,
        agents,
        actionType: "request-resources",
        targetId: null,
        scores: { performance: 0.35, resilience: 0.25, communication: 0.45 },
        expectedResult: "Ask the network coordination agent for support on tasks at risk.",
        payload: { reason: "Mission tasks are blocked or overdue." },
      }),
    );
  }
  return candidates;
}

export function generateCandidateActions(args: {
  agent: Agent;
  agents: readonly Agent[];
  observation: AgentObservation;
  estimate: AgentEnvironmentEstimate;
  tasks: readonly AgentTask[];
}): AgentCandidateAction[] {
  const { agent, agents, observation, estimate, tasks } = args;
  const candidates: AgentCandidateAction[] = [];
  const thresholds = agent.policy.thresholds;
  const network = observation.connectivity;
  const unserved = network.unservedDemandMbps;
  const offered = Math.max(network.offeredDemandMbps, 1e-9);
  const unservedFraction = clamp01(unserved / offered);
  const disconnectedFraction =
    network.operationalSatellites === 0
      ? 0
      : clamp01(network.disconnectedSatelliteIds.length / network.operationalSatellites);
  const overloadFraction =
    network.overloadedLinkIds.length === 0
      ? 0
      : clamp01(network.overloadedLinkIds.length / Math.max(network.activeLinks, 1));

  if (agent.type === "satellite-operations") {
    const satellite = estimate.satellite;
    if (satellite === null) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "report-status",
          targetId: agent.assignment.id,
          targetKey: `satellite:${agent.assignment.id ?? "missing"}`,
          scores: { performance: 0.1, resilience: 0.05, communication: 0.05 },
          expectedResult: "Report that the assigned satellite is not present in the current observation.",
          payload: { status: "missing", satelliteId: agent.assignment.id },
        }),
      );
      return candidates;
    }
    const lowPower = satellite.powerFraction < thresholds.lowPowerFraction;
    const offline = satellite.status === "offline";
    if (offline) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "request-recovery",
          targetId: satellite.id,
          targetKey: `satellite:${satellite.id}`,
          scores: { performance: 0.25, resilience: 0.85, communication: 0.15 },
          expectedResult: `Ask the recovery agent to restore satellite ${satellite.id}.`,
          payload: { assetKind: "satellite", assetId: satellite.id, reason: "Satellite status is offline." },
        }),
      );
    }
    if (lowPower) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "request-maintenance",
          targetId: satellite.id,
          targetKey: `satellite:${satellite.id}`,
          scores: { performance: 0.35, resilience: 0.65, communication: 0.15 },
          expectedResult: `Request maintenance for satellite ${satellite.id} because power fraction is below threshold.`,
          payload: { assetKind: "satellite", assetId: satellite.id, reason: "Low power reserve." },
        }),
      );
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "recommend-adjustment",
          targetId: satellite.id,
          targetKey: `satellite:${satellite.id}`,
          scores: { performance: 0.25, resilience: 0.35, communication: 0.1 },
          expectedResult: "Recommend reducing nonessential activity or restoring power for review.",
          payload: { assetKind: "satellite", assetId: satellite.id, recommendation: "Reduce nonessential payload activity and review power reserve." },
        }),
      );
    }
    if (offline || lowPower || disconnectedFraction > 0) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "report-status",
          targetId: satellite.id,
          targetKey: `satellite:${satellite.id}`,
          scores: { performance: 0.15, resilience: 0.15, communication: 0.1 },
          expectedResult: "Report the satellite's observed status to a peer.",
          payload: { assetKind: "satellite", assetId: satellite.id, status: satellite.status },
        }),
      );
    }
  }

  if (agent.type === "ground-station-operations") {
    const station = estimate.station;
    if (station === null) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "report-status",
          targetId: agent.assignment.id,
          targetKey: `ground-station:${agent.assignment.id ?? "missing"}`,
          scores: { performance: 0.1, resilience: 0.05, communication: 0.05 },
          expectedResult: "Report that the assigned ground station is not present in the current observation.",
          payload: { status: "missing", stationId: agent.assignment.id },
        }),
      );
      return candidates;
    }
    const overloaded = station.overloadedLinkCount > 0 || station.unservedDemandMbps > thresholds.unservedDemandThresholdMbps;
    if (station.status === "offline") {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "request-recovery",
          targetId: station.id,
          targetKey: `ground-station:${station.id}`,
          scores: { performance: 0.25, resilience: 0.85, communication: 0.3 },
          expectedResult: `Ask the recovery agent to restore ground station ${station.id}.`,
          payload: { assetKind: "ground-station", assetId: station.id, reason: "Station status is offline." },
        }),
      );
    }
    if (overloaded) {
      const stationUnservedFraction = clamp01(station.unservedDemandMbps / Math.max(station.offeredDemandMbps, 1e-9));
      if (agent.constraints.allowDemandShedding) {
        candidates.push(
          makeCandidate({
            agent,
            agents,
            actionType: "reduce-nonessential-demand",
            targetId: station.id,
            targetKey: `ground-station:${station.id}`,
            scores: {
              performance: 0.3 + stationUnservedFraction * 0.4,
              resilience: 0.25,
              communication: 0.35 + stationUnservedFraction * 0.45,
            },
            expectedResult: `Reduce general demand on ${station.name} by up to 30% using existing demand controls.`,
            payload: { nodeKind: "ground-station", nodeId: station.id, reductionFraction: 0.3 },
            constraints: ["Node demand cannot be set below zero; allocation capacity is still enforced by the existing model."],
          }),
        );
      }
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "request-resources",
          targetId: station.id,
          targetKey: `ground-station:${station.id}`,
          scores: { performance: 0.4, resilience: 0.25, communication: 0.65 },
          expectedResult: "Request network coordination support for this station's demand and capacity condition.",
          payload: { nodeKind: "ground-station", nodeId: station.id, reason: "Station overload or unserved demand." },
        }),
      );
    }
    if (
      !overloaded &&
      station.status === "operational" &&
      agent.internalState.lastExecutedActionType === "reduce-nonessential-demand"
    ) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "restore-demand",
          targetId: station.id,
          targetKey: `ground-station:${station.id}`,
          scores: { performance: 0.4, resilience: 0.2, communication: 0.45 },
          expectedResult: "Restore general demand after station capacity recovered.",
          payload: { nodeKind: "ground-station", nodeId: station.id, restoredDemandMbps: 300 },
        }),
      );
    }
    if (overloaded || station.status !== "operational") {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "report-status",
          targetId: station.id,
          targetKey: `ground-station:${station.id}`,
          scores: { performance: 0.15, resilience: 0.15, communication: 0.15 },
          expectedResult: "Report station status to the network coordination peer.",
          payload: { assetKind: "ground-station", assetId: station.id, status: station.status },
        }),
      );
    }
  }

  if (agent.type === "network-coordination") {
    const hasConnectivityProblem =
      network.disconnectedSatelliteIds.length > 0 ||
      network.operationalGroundStations < network.totalGroundStations ||
      observation.failedLinkIds.length > 0;
    if (hasConnectivityProblem) {
      const failedAssetId =
        network.disconnectedSatelliteIds[0] ??
        observation.groundStations.find((station) => station.status === "offline")?.id ??
        observation.failedLinkIds[0] ??
        null;
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "request-recovery",
          targetId: failedAssetId,
          targetKey: `network:${failedAssetId ?? "unknown"}`,
          scores: {
            performance: 0.3 + disconnectedFraction * 0.3,
            resilience: 0.55 + disconnectedFraction * 0.35,
            communication: 0.35 + disconnectedFraction * 0.3,
          },
          expectedResult: "Ask the recovery agent to evaluate supported restoration of failed or disconnected infrastructure.",
          payload: {
            reason: "Connectivity problem observed.",
            disconnectedSatelliteIds: network.disconnectedSatelliteIds,
            failedLinkIds: observation.failedLinkIds,
          },
        }),
      );
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "recommend-route",
          targetId: failedAssetId,
          targetKey: `network:${failedAssetId ?? "unknown"}`,
          scores: { performance: 0.35, resilience: 0.3, communication: 0.35 },
          expectedResult: "Share an alternative route recommendation with the recovery agent.",
          payload: { note: "Evaluate alternate active links and restore failed links where geometry permits." },
        }),
      );
    }
    if (network.overloadedLinkIds.length > 0 || unserved > thresholds.unservedDemandThresholdMbps) {
      if (agent.constraints.allowDemandShedding) {
        const targetStation =
          observation.groundStations
            .filter((station) => station.status !== "offline" && station.unservedDemandMbps > 1e-6)
            .sort((left, right) => right.unservedDemandMbps - left.unservedDemandMbps || left.id.localeCompare(right.id))[0] ??
          observation.groundStations
            .filter((station) => station.status !== "offline")
            .sort((left, right) => right.offeredDemandMbps - left.offeredDemandMbps || left.id.localeCompare(right.id))[0] ??
          null;
        if (targetStation !== null) {
          candidates.push(
            makeCandidate({
              agent,
              agents,
              actionType: "reduce-nonessential-demand",
              targetId: targetStation.id,
              targetKey: `ground-station:${targetStation.id}`,
              scores: {
                performance: 0.35 + unservedFraction * 0.35,
                resilience: 0.2,
                communication: 0.45 + unservedFraction * 0.35,
              },
              expectedResult: `Reduce general demand on the most loaded station ${targetStation.name} by up to 30%.`,
              payload: {
                nodeKind: "ground-station",
                nodeId: targetStation.id,
                reductionFraction: 0.3,
                reason: "Network overload or unserved demand.",
              },
            }),
          );
        }
      }
      if (observation.operationsActive) {
        const currentPolicy = observation.allocationPolicy ?? "priority";
        const targetPolicy =
          unserved > thresholds.unservedDemandThresholdMbps && currentPolicy !== "priority"
            ? "priority"
            : network.overloadedLinkIds.length > 0 && currentPolicy !== "throughput" && unserved <= thresholds.unservedDemandThresholdMbps
              ? "throughput"
              : currentPolicy === "priority" && unserved > thresholds.unservedDemandThresholdMbps
                ? "proportional"
                : currentPolicy === "throughput"
                  ? "priority"
                  : null;
        if (targetPolicy !== null && targetPolicy !== currentPolicy) {
          candidates.push(
            makeCandidate({
              agent,
              agents,
              actionType: "set-allocation-policy",
              targetId: null,
              targetKey: `network:allocation-policy`,
              scores: {
                performance: 0.35 + unservedFraction * 0.3,
                resilience: 0.3,
                communication: 0.4 + Math.max(unservedFraction, overloadFraction) * 0.35,
              },
              expectedResult: `Set operations demand allocation policy to ${targetPolicy}.`,
              payload: { policy: targetPolicy, currentPolicy },
            }),
          );
        }
      }
    }
    if (hasConnectivityProblem || network.overloadedLinkIds.length > 0 || unserved > thresholds.unservedDemandThresholdMbps) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "report-status",
          targetId: null,
          targetKey: "network:status",
          scores: { performance: 0.15, resilience: 0.15, communication: 0.15 },
          expectedResult: "Report network status to a peer or mission agent.",
          payload: { disconnectedSatelliteIds: network.disconnectedSatelliteIds, overloadedLinkIds: network.overloadedLinkIds },
        }),
      );
    }
  }

  if (agent.type === "mission-management") {
    candidates.push(...taskRiskCandidates(agent, agents, tasks, observation));
    if (estimate.mission !== null && estimate.mission.overdueTasks > 0) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "recommend-adjustment",
          targetId: null,
          targetKey: "mission:tasks",
          scores: { performance: 0.15, resilience: 0.1, communication: 0.05 },
          expectedResult: "Record a mission task schedule recommendation for human review.",
          payload: { overdueTasks: estimate.mission.overdueTasks, availableTasks: estimate.mission.availableTasks },
        }),
      );
    }
  }

  if (agent.type === "sustainability-monitoring") {
    const sustainability = observation.sustainability;
    if (sustainability !== null) {
      const concern =
        sustainability.objectCount >= thresholds.orbitalObjectThreshold ||
        (sustainability.conjunctionCount !== null && sustainability.conjunctionCount > 0);
      if (concern) {
        const countScore = clamp01(sustainability.objectCount / Math.max(thresholds.orbitalObjectThreshold * 2, 1));
        candidates.push(
          makeCandidate({
            agent,
            agents,
            actionType: "flag-sustainability-concern",
            targetId: null,
            targetKey: "sustainability:concern",
            scores: { performance: 0.25, resilience: 0.2 + countScore * 0.2, communication: 0.05 },
            expectedResult:
              "Flag a modeled orbital population or geometric screening concern for human review. This is not operational collision assessment.",
            payload: { sustainability },
            constraints: ["The sustainability agent cannot claim certified collision avoidance or operational conjunction authority."],
          }),
        );
        candidates.push(
          makeCandidate({
            agent,
            agents,
            actionType: "recommend-design-change",
            targetId: null,
            targetKey: "sustainability:design-review",
            scores: { performance: 0.3, resilience: 0.25, communication: 0.05 },
            expectedResult: "Recommend reviewing hypothetical deployment density or altitude distribution in Design Lab.",
            payload: {
              recommendation: "Review hypothetical deployment density and altitude distribution. No maneuver or design change is applied.",
              densestRegion: sustainability.densestRegion,
              maxDensityPerMillionKm3: sustainability.maxDensityPerMillionKm3,
            },
          }),
        );
      } else {
        candidates.push(
          makeCandidate({
            agent,
            agents,
            actionType: "report-status",
            targetId: null,
            targetKey: "sustainability:status",
            scores: { performance: 0.1, resilience: 0.05, communication: 0.05 },
            expectedResult: "Report observed orbital population and screening availability.",
            payload: { sustainability },
          }),
        );
      }
    }
  }

  if (agent.type === "infrastructure-recovery") {
    const offlineSatellites = observation.satellites
      .filter((satellite) => satellite.status === "offline")
      .sort((left, right) => left.id.localeCompare(right.id));
    const offlineStations = observation.groundStations
      .filter((station) => station.status === "offline")
      .sort((left, right) => left.id.localeCompare(right.id));
    for (const satellite of offlineSatellites.slice(0, 3)) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "recover-satellite",
          targetId: satellite.id,
          targetKey: `satellite:${satellite.id}`,
          scores: {
            performance: 0.35,
            resilience: 0.75 + clamp01(1 / Math.max(offlineSatellites.length, 1)) * 0.15,
            communication: 0.15,
          },
          expectedResult: `Restore satellite ${satellite.name} through the existing enable or power-restore event when supported by engine state.`,
          payload: { satelliteId: satellite.id, reason: "Observed offline satellite." },
          constraints: ["Only supported simulation recovery events are used; physical failures not modeled as repairable remain failed."],
        }),
      );
    }
    for (const station of offlineStations.slice(0, 3)) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "recover-ground-station",
          targetId: station.id,
          targetKey: `ground-station:${station.id}`,
          scores: { performance: 0.35, resilience: 0.8, communication: 0.35 },
          expectedResult: `Return ground station ${station.name} to operational status through the existing engine event.`,
          payload: { stationId: station.id, reason: "Observed offline ground station." },
        }),
      );
    }
    for (const linkId of observation.failedLinkIds.slice(0, 3)) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "recover-link",
          targetId: linkId,
          targetKey: `link:${linkId}`,
          scores: { performance: 0.25, resilience: 0.6, communication: 0.65 },
          expectedResult: `Restore failed link ${linkId}. Geometry still decides whether it reconnects.`,
          payload: { linkId, reason: "Failed link observed." },
        }),
      );
    }
    if (offlineSatellites.length > 0 || offlineStations.length > 0) {
      const target = offlineStations[0] ?? offlineSatellites[0] ?? null;
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "request-maintenance",
          targetId: target?.id ?? null,
          targetKey: `maintenance:${target?.id ?? "none"}`,
          scores: { performance: 0.25, resilience: 0.45, communication: 0.1 },
          expectedResult: "Send a maintenance request to the network/mission peer for human-assisted scheduling.",
          payload: { assetKind: offlineStations.length > 0 ? "ground-station" : "satellite", assetId: target?.id ?? null },
        }),
      );
    }
    if (offlineSatellites.length > 0 || offlineStations.length > 0 || observation.failedLinkIds.length > 0) {
      candidates.push(
        makeCandidate({
          agent,
          agents,
          actionType: "report-status",
          targetId: null,
          targetKey: "recovery:status",
          scores: { performance: 0.15, resilience: 0.15, communication: 0.1 },
          expectedResult: "Report failed infrastructure status for the audit history.",
          payload: {
            offlineSatelliteIds: offlineSatellites.map((satellite) => satellite.id),
            offlineGroundStationIds: offlineStations.map((station) => station.id),
            failedLinkIds: observation.failedLinkIds,
          },
        }),
      );
    }
  }

  // Always include a low-cost status report so an agent with no triggered
  // problem still records an honest observation decision when evaluated.
  if (candidates.length === 0) {
    const targetId =
      agent.assignment.kind === "satellite" || agent.assignment.kind === "ground-station"
        ? agent.assignment.id
        : null;
    const targetKind =
      agent.assignment.kind === "satellite"
        ? "satellite"
        : agent.assignment.kind === "ground-station"
          ? "ground-station"
          : agent.type === "sustainability-monitoring"
            ? "sustainability"
            : "network";
    candidates.push(
      makeCandidate({
        agent,
        agents,
        actionType: "report-status",
        targetId,
        targetKey: `${targetKind}:${targetId ?? "status"}`,
        scores: { performance: 0.1, resilience: 0.05, communication: 0.05 },
        expectedResult: "Record the observed state and report nominal status without changing infrastructure.",
        payload: { note: "No operational problem triggered an intervention." },
      }),
    );
  }

  // Deterministic ordering by metadata action order then target key.
  return candidates.sort((left, right) => left.actionType.localeCompare(right.actionType) || left.targetKey.localeCompare(right.targetKey));
}

export interface CandidateValidation {
  feasible: boolean;
  reason: string | null;
  constraints: string[];
}

export function validateCandidateForAgent(args: {
  agent: Agent;
  candidate: AgentCandidateAction;
  observation: AgentObservation;
  agents: readonly Agent[];
  tasks: readonly AgentTask[];
}): CandidateValidation {
  const { agent, candidate, observation, agents, tasks } = args;
  const metadata = ACTION_METADATA[candidate.actionType];
  const constraints: string[] = [...candidate.constraints];
  if (!agent.capabilities.includes(metadata.requiredCapability)) {
    return {
      feasible: false,
      reason: `Agent lacks required capability ${metadata.requiredCapability}.`,
      constraints,
    };
  }
  if (candidate.risk !== "low" && candidate.resourceCostUnits > agent.constraints.resourceBudgetUnits) {
    return { feasible: false, reason: "Action cost exceeds the agent resource budget.", constraints };
  }
  if (candidate.actionType === "reduce-nonessential-demand" && !agent.constraints.allowDemandShedding) {
    return { feasible: false, reason: "Agent constraints disallow demand shedding.", constraints };
  }
  if (
    (candidate.actionType === "recover-satellite" ||
      candidate.actionType === "recover-ground-station" ||
      candidate.actionType === "recover-link" ||
      candidate.actionType === "request-recovery") &&
    !agent.constraints.allowRecoveryActions
  ) {
    return { feasible: false, reason: "Agent constraints disallow recovery actions.", constraints };
  }
  if (candidate.actionType === "reduce-nonessential-demand" || candidate.actionType === "restore-demand") {
    const station = observation.groundStations.find((entry) => entry.id === candidate.targetId);
    if (station === undefined) {
      return { feasible: false, reason: "Target ground station is not in the current observation.", constraints };
    }
  }
  if (candidate.actionType === "recover-satellite" || candidate.actionType === "request-recovery") {
    const satelliteId = candidate.payload.satelliteId ?? candidate.payload.assetId ?? candidate.targetId;
    if (satelliteId !== null && candidate.targetKind === "satellite") {
      const exists = observation.satellites.some((satellite) => satellite.id === satelliteId);
      if (!exists) return { feasible: false, reason: "Target satellite is not in the current observation.", constraints };
    }
    if (
      candidate.actionType === "recover-satellite" &&
      !observation.satellites.some((satellite) => satellite.id === candidate.targetId && satellite.status === "offline")
    ) {
      return { feasible: false, reason: "Target satellite is not offline; recovery is not supported.", constraints };
    }
  }
  if (candidate.actionType === "recover-ground-station") {
    if (!observation.groundStations.some((station) => station.id === candidate.targetId && station.status === "offline")) {
      return { feasible: false, reason: "Target ground station is not offline; recovery is not supported.", constraints };
    }
  }
  if (candidate.actionType === "recover-link") {
    if (!observation.failedLinkIds.includes(candidate.targetId ?? "")) {
      return { feasible: false, reason: "Target link is not manually failed in the current observation.", constraints };
    }
  }
  if (candidate.actionType === "set-allocation-policy") {
    if (!observation.operationsActive) {
      return { feasible: false, reason: "Operations layer is not active, so no allocation policy can be changed.", constraints };
    }
    const policy = candidate.payload.policy;
    if (typeof policy !== "string" || !["priority", "proportional", "throughput"].includes(policy)) {
      return { feasible: false, reason: "Invalid allocation policy.", constraints };
    }
  }
  if (candidate.actionType === "reassign-task") {
    const taskId = typeof candidate.payload.taskId === "string" ? candidate.payload.taskId : candidate.targetId;
    if (!tasks.some((task) => task.id === taskId)) {
      return { feasible: false, reason: "Target task does not exist.", constraints };
    }
  }
  if (candidate.actionType === "apply-orbit-adjustment") {
    return { feasible: false, reason: "Restricted orbital maneuver execution is not supported by Phase 14 agents.", constraints };
  }
  if (metadata.messageType !== null && metadata.recipientAgentType !== null) {
    const recipientId = candidate.payload.recipientAgentId;
    if (typeof recipientId !== "string" || !agents.some((agentEntry) => agentEntry.id === recipientId)) {
      return { feasible: false, reason: `No recipient agent of type ${metadata.recipientAgentType} is available.`, constraints };
    }
  }
  if (candidate.actionType === "schedule-maintenance") {
    const targetKind = typeof candidate.payload.assetKind === "string" ? candidate.payload.assetKind : null;
    if (targetKind !== "satellite" && targetKind !== "ground-station") {
      return { feasible: false, reason: "Maintenance target must be a satellite or ground station.", constraints };
    }
    if (!observation.operationsActive) {
      return { feasible: false, reason: "Operations layer is not active, so maintenance cannot be scheduled.", constraints };
    }
  }
  return { feasible: true, reason: null, constraints };
}
