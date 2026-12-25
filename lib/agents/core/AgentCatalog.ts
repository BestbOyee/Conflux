/**
 * Agent definitions, capabilities, objectives, and deterministic factories.
 */

import type { SimulationState } from "@/types/simulation";
import type {
  Agent,
  AgentCapability,
  AgentInternalState,
  AgentObjective,
  AgentPerformanceMetrics,
  AgentPolicyType,
  AgentType,
  AutonomyLevel,
} from "@/types/agents";
import { DEFAULT_POLICY_THRESHOLDS, createDefaultPolicy, type PolicyPresetId } from "@/lib/agents/policies/PolicyConfiguration";

export const AGENT_TYPE_LABELS: Record<AgentType, string> = {
  "satellite-operations": "Satellite Operations",
  "ground-station-operations": "Ground Station Operations",
  "network-coordination": "Network Coordination",
  "mission-management": "Mission Management",
  "sustainability-monitoring": "Sustainability Monitoring",
  "infrastructure-recovery": "Infrastructure Recovery",
};

export const AGENT_TYPE_DESCRIPTIONS: Record<AgentType, string> = {
  "satellite-operations": "Monitors one satellite's power, capacity, and status; requests maintenance or recovery when conditions degrade.",
  "ground-station-operations": "Monitors one ground station's availability, connected satellites, and demand; coordinates demand shedding or resource requests.",
  "network-coordination": "Monitors connectivity and bottlenecks and coordinates allocation or recovery across multiple agents.",
  "mission-management": "Tracks shared tasks, assigns work to capable agents, and coordinates resources when objectives are at risk.",
  "sustainability-monitoring": "Monitors orbital population and existing screening results and recommends hypothetical design changes. It never claims operational collision authority.",
  "infrastructure-recovery": "Identifies failed infrastructure, evaluates supported recovery options, and coordinates restoration within approval rules.",
};

export const AGENT_CAPABILITIES: Record<AgentType, AgentCapability[]> = {
  "satellite-operations": [
    "monitor-power",
    "monitor-capacity",
    "monitor-status",
    "request-maintenance",
    "recommend-adjustment",
    "coordinate-recovery",
  ],
  "ground-station-operations": [
    "monitor-station",
    "track-connections",
    "detect-overload",
    "prioritize-demand",
    "allocate-resources",
    "request-maintenance",
    "coordinate-recovery",
  ],
  "network-coordination": [
    "monitor-network",
    "reroute-traffic",
    "allocate-resources",
    "coordinate-recovery",
    "recommend-adjustment",
  ],
  "mission-management": [
    "manage-missions",
    "assign-tasks",
    "coordinate-recovery",
    "recommend-adjustment",
  ],
  "sustainability-monitoring": [
    "monitor-sustainability",
    "recommend-sustainability",
    "recommend-adjustment",
  ],
  "infrastructure-recovery": [
    "recover-infrastructure",
    "coordinate-recovery",
    "request-maintenance",
    "monitor-status",
  ],
};

export const AGENT_OBJECTIVES: Record<AgentType, AgentObjective[]> = {
  "satellite-operations": [
    { id: "sat-power", label: "Protect power reserve", description: "Keep the assigned satellite above its operational power threshold and report low reserve." },
    { id: "sat-capacity", label: "Monitor communication capacity", description: "Detect low capacity or degraded status on the assigned satellite." },
    { id: "sat-recovery", label: "Coordinate recovery", description: "Request supported recovery when the assigned satellite fails or loses power." },
  ],
  "ground-station-operations": [
    { id: "gs-service", label: "Preserve station service", description: "Reduce unserved demand and overload while keeping essential demand served." },
    { id: "gs-connections", label: "Track connected satellites", description: "Observe active links and station availability." },
    { id: "gs-coordinate", label: "Coordinate resources", description: "Request network coordination when local shedding is not enough." },
  ],
  "network-coordination": [
    { id: "net-connectivity", label: "Maintain connectivity", description: "Identify disconnected infrastructure and coordinate supported recovery." },
    { id: "net-allocation", label: "Manage bottlenecks", description: "Choose allocation policies and demand actions from observed link utilization." },
    { id: "net-cooperation", label: "Coordinate agents", description: "Respond to resource, route, and recovery requests from other agents." },
  ],
  "mission-management": [
    { id: "mission-tasks", label: "Complete assigned tasks", description: "Track task status, deadlines, and dependencies from actual simulation state." },
    { id: "mission-assign", label: "Assign capable agents", description: "Assign available tasks only to agents with required capabilities and communication access." },
    { id: "mission-resources", label: "Request supporting resources", description: "Ask network coordination for support when a task is at risk." },
  ],
  "sustainability-monitoring": [
    { id: "sus-population", label: "Monitor orbital population", description: "Report modeled orbital density and conjunction screening availability without claiming certified assessment." },
    { id: "sus-recommend", label: "Recommend design review", description: "Flag sustainability concerns and recommend hypothetical design adjustments." },
  ],
  "infrastructure-recovery": [
    { id: "rec-detect", label: "Identify failures", description: "Observe offline satellites, stations, and failed links." },
    { id: "rec-restore", label: "Coordinate restoration", description: "Propose supported recovery actions through existing simulation events and approval rules." },
    { id: "rec-priority", label: "Prioritize critical service", description: "Recover infrastructure affecting the most operational nodes and links first." },
  ],
};

export function defaultAutonomyLevelForType(type: AgentType): AutonomyLevel {
  if (type === "mission-management" || type === "network-coordination") return 3;
  if (type === "sustainability-monitoring") return 2;
  return 2;
}

export function defaultPolicyTypeForAgent(type: AgentType): AgentPolicyType {
  switch (type) {
    case "satellite-operations":
      return "rule-based";
    case "ground-station-operations":
      return "priority-based";
    case "network-coordination":
      return "utility-based";
    case "mission-management":
      return "cooperative";
    case "sustainability-monitoring":
      return "rule-based";
    case "infrastructure-recovery":
      return "utility-based";
  }
}

function emptyInternalState(atSimSeconds: number): AgentInternalState {
  return {
    observedAtSimSeconds: atSimSeconds,
    observationCount: 0,
    cyclesRun: 0,
    processedEventIds: [],
    processedMessageIds: [],
    environment: null,
    communicationFailures: 0,
    consecutiveCommunicationFailures: 0,
    lastCommunicationFailureAtSimSeconds: null,
    lastExecutedActionType: null,
    lastExecutedTargetKey: null,
    lastExecutedAtSimSeconds: null,
    lastDecisionId: null,
    lastTaskId: null,
    taskCycles: 0,
  };
}

function emptyPerformance(): AgentPerformanceMetrics {
  return {
    decisionsMade: 0,
    actionsExecuted: 0,
    actionsFailed: 0,
    actionsRejected: 0,
    unauthorizedAttempts: 0,
    messagesSent: 0,
    messagesDelivered: 0,
    messagesFailed: 0,
    tasksCompleted: 0,
    tasksFailed: 0,
    humanInterventions: 0,
    totalResponseTimeSeconds: 0,
    respondedDecisionCount: 0,
    totalRecoveryTimeSeconds: 0,
    recoveredCount: 0,
  };
}

export interface CreateAgentInput {
  id: string;
  name: string;
  type: AgentType;
  assignment: Agent["assignment"];
  policyType?: AgentPolicyType;
  policyPreset?: PolicyPresetId;
  autonomyLevel?: AutonomyLevel;
  objectives?: AgentObjective[];
  constraints?: Partial<Agent["constraints"]>;
  communicationPeers?: string[];
  atSimSeconds: number;
}

export function createAgent(input: CreateAgentInput): Agent {
  if (input.id.trim().length === 0) throw new RangeError("Agent id is required.");
  if (input.name.trim().length === 0) throw new RangeError("Agent name is required.");
  if (!(input.type in AGENT_CAPABILITIES)) throw new RangeError(`Unknown agent type: ${input.type}.`);
  if (input.assignment.kind === "satellite" && (input.assignment.id === null || input.assignment.id.trim().length === 0)) {
    throw new RangeError("Satellite operations agents require a satellite id.");
  }
  if (input.assignment.kind === "ground-station" && (input.assignment.id === null || input.assignment.id.trim().length === 0)) {
    throw new RangeError("Ground station operations agents require a station id.");
  }
  if (!Number.isInteger(input.atSimSeconds) && !Number.isFinite(input.atSimSeconds)) {
    throw new RangeError("Agent creation time must be finite.");
  }
  const autonomy = input.autonomyLevel ?? defaultAutonomyLevelForType(input.type);
  if (autonomy < 1 || autonomy > 4 || !Number.isInteger(autonomy)) {
    throw new RangeError("Autonomy level must be 1, 2, 3, or 4.");
  }
  const policy = createDefaultPolicy({
    id: `policy-${input.id}`,
    name: `${AGENT_TYPE_LABELS[input.type]} policy`,
    type: input.policyType ?? defaultPolicyTypeForAgent(input.type),
    agentType: input.type,
    preset: input.policyPreset ?? "balanced",
  });
  const constraints = {
    maxActionsPerCycle: 1,
    allowDemandShedding: input.type === "ground-station-operations" || input.type === "network-coordination",
    allowRecoveryActions: input.type === "satellite-operations" || input.type === "network-coordination" || input.type === "infrastructure-recovery",
    resourceBudgetUnits: 100,
    resourceCostPerAction: 1,
    notes: [] as string[],
    ...input.constraints,
  };
  if (!Number.isInteger(constraints.maxActionsPerCycle) || constraints.maxActionsPerCycle < 1 || constraints.maxActionsPerCycle > 3) {
    throw new RangeError("maxActionsPerCycle must be an integer between 1 and 3.");
  }
  if (!Number.isFinite(constraints.resourceBudgetUnits) || constraints.resourceBudgetUnits < 0) {
    throw new RangeError("Agent resource budget must be non-negative.");
  }
  if (!Number.isFinite(constraints.resourceCostPerAction) || constraints.resourceCostPerAction < 0) {
    throw new RangeError("Agent action cost must be non-negative.");
  }
  return {
    id: input.id,
    name: input.name,
    type: input.type,
    assignment: { ...input.assignment },
    lifecycleState: "idle",
    stateReason: "Created and awaiting first observation.",
    objectives: (input.objectives ?? AGENT_OBJECTIVES[input.type]).map((objective) => ({ ...objective })),
    capabilities: [...AGENT_CAPABILITIES[input.type]],
    constraints,
    policy,
    autonomyLevel: autonomy,
    internalState: emptyInternalState(input.atSimSeconds),
    currentTaskId: null,
    communicationPeers: [...(input.communicationPeers ?? [])],
    performance: emptyPerformance(),
    paused: false,
    createdAtSimSeconds: input.atSimSeconds,
    lastDecisionAtSimSeconds: null,
    lastActionAtSimSeconds: null,
    actionCooldownUntilSimSeconds: 0,
  };
}

export function uniqueAgentId(prefix: string, existingIds: readonly string[]): string {
  const safe = prefix.replace(/[^a-zA-Z0-9_-]/g, "-");
  let index = 1;
  let candidate = `agent-${safe}-${index}`;
  while (existingIds.includes(candidate)) {
    index += 1;
    candidate = `agent-${safe}-${index}`;
  }
  return candidate;
}

export function defaultAgentsForSimulationState(
  state: SimulationState,
  atSimSeconds: number,
): Agent[] {
  const agents: Agent[] = [];
  const satellites = [...state.satellites].sort((left, right) => left.id.localeCompare(right.id));
  const stations = [...state.groundStations].sort((left, right) => left.id.localeCompare(right.id));
  for (const satellite of satellites) {
    agents.push(
      createAgent({
        id: `agent-sat-${satellite.id}`,
        name: `${satellite.name} operations agent`,
        type: "satellite-operations",
        assignment: { kind: "satellite", id: satellite.id },
        atSimSeconds,
      }),
    );
  }
  for (const station of stations) {
    agents.push(
      createAgent({
        id: `agent-gs-${station.id}`,
        name: `${station.name} station agent`,
        type: "ground-station-operations",
        assignment: { kind: "ground-station", id: station.id },
        atSimSeconds,
      }),
    );
  }
  const globalDefinitions: Array<{ type: AgentType; id: string; name: string; kind: "network" | "mission" | "sustainability" | "recovery" }> = [
    { type: "network-coordination", id: "agent-network", name: "Network coordination agent", kind: "network" },
    { type: "mission-management", id: "agent-mission", name: "Mission management agent", kind: "mission" },
    { type: "sustainability-monitoring", id: "agent-sustainability", name: "Sustainability monitoring agent", kind: "sustainability" },
    { type: "infrastructure-recovery", id: "agent-recovery", name: "Infrastructure recovery agent", kind: "recovery" },
  ];
  const allIds = agents.map((agent) => agent.id);
  for (const definition of globalDefinitions) {
    if (allIds.includes(definition.id)) continue;
    agents.push(
      createAgent({
        id: definition.id,
        name: definition.name,
        type: definition.type,
        assignment: { kind: definition.kind, id: null },
        atSimSeconds,
      }),
    );
  }
  // Communication peers default to the related global agents and local peers.
  const peerMap = new Map<string, string[]>();
  for (const agent of agents) {
    const peers: string[] = [];
    if (agent.type === "satellite-operations") {
      peers.push("agent-network", "agent-mission", "agent-recovery");
    } else if (agent.type === "ground-station-operations") {
      peers.push("agent-network", "agent-mission", "agent-recovery");
      for (const other of agents) {
        if (other.type === "ground-station-operations" && other.id !== agent.id) peers.push(other.id);
      }
    } else if (agent.type === "network-coordination") {
      for (const other of agents) {
        if (other.type === "satellite-operations" || other.type === "ground-station-operations" || other.type === "infrastructure-recovery" || other.type === "mission-management") {
          peers.push(other.id);
        }
      }
    } else if (agent.type === "mission-management") {
      for (const other of agents) {
        if (other.id !== agent.id && other.type !== "sustainability-monitoring") peers.push(other.id);
      }
    } else if (agent.type === "infrastructure-recovery") {
      for (const other of agents) {
        if (other.type === "satellite-operations" || other.type === "ground-station-operations" || other.type === "network-coordination") {
          peers.push(other.id);
        }
      }
    } else if (agent.type === "sustainability-monitoring") {
      peers.push("agent-mission");
    }
    peerMap.set(agent.id, [...new Set(peers)]);
  }
  return agents.map((agent) => ({ ...agent, communicationPeers: peerMap.get(agent.id) ?? agent.communicationPeers }));
}

export const DEFAULT_AGENT_POLICY_THRESHOLDS = DEFAULT_POLICY_THRESHOLDS;
