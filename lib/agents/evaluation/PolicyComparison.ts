/**
 * Isolated deterministic policy comparison harness.
 *
 * Each run rebuilds the same scenario initial state and applies the same
 * event sequence to a fresh SpaceSimulationEngine. Runs never touch the active
 * simulation store, saved designs, catalog records, or Digital Twin state.
 * Pending approvals are not auto-approved because no human is present in an
 * automated run; metrics therefore include the cost of human oversight.
 */

import type {
  Agent,
  AgentCommandPort,
  AgentPolicyType,
  AgentRuntimeSnapshot,
  AutonomyLevel,
  PolicyComparisonConfig,
  PolicyComparisonResult,
  PolicyComparisonRun,
} from "@/types/agents";
import type { ScenarioDefinition } from "@/types/scenarios";
import type { SimulationEvent, SimulationState } from "@/types/simulation";
import type { DemandAllocationPolicy, DemandPriority, NetworkNodeRef } from "@/types/network";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { createSpaceInitialState, SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import { createScenarioRunState } from "@/lib/simulation/environment/scenarioRun";
import { createScheduledOperationsEvent } from "@/lib/operations/core/OperationsEvent";
import { defaultAgentsForSimulationState } from "@/lib/agents/core/AgentCatalog";
import { createDefaultMissionTasks } from "@/lib/agents/tasks/DefaultTasks";
import { clonePolicy, DEFAULT_POLICY_WEIGHTS, weightsForPreset } from "@/lib/agents/policies/PolicyConfiguration";
import { AgentRuntime } from "@/lib/agents/core/AgentRuntime";

export interface PolicyComparisonEventInput {
  atSimSeconds: number;
  kind: "disable-satellite" | "disable-ground-station" | "set-general-demand";
  targetId: string;
  demandMbps?: number;
  description: string;
}

export const POLICY_COMPARISON_LIMITATIONS: readonly string[] = [
  "Automated comparisons do not auto-approve pending actions. Recommendation-only and supervised high-impact actions therefore remain pending when no human is present.",
  "All runs use the same scenario initial state, fixed step, decision interval, and deterministic event sequence.",
  "Resource units and policy scores are illustrative educational values, not currency, learned behavior, or certified operational performance.",
  "The harness starts the existing Operations layer on the isolated copy when it is absent so allocation-policy and demand actions are modeled; active simulation state is untouched.",
];

function comparisonPort(args: {
  engine: SpaceSimulationEngine;
  runId: string;
}): AgentCommandPort & { nextEventId: () => string } {
  let counter = 0;
  const nextEventId = (): string => {
    counter += 1;
    return `sandbox-${args.runId}-${counter.toString().padStart(4, "0")}`;
  };
  const dispatch = (event: SimulationEvent): { accepted: boolean; reason?: string; eventId?: string } => {
    const outcome = args.engine.dispatchEvent(event);
    return outcome.accepted ? { accepted: true, eventId: event.id } : { accepted: false, reason: outcome.reason };
  };
  return {
    nextEventId,
    getSimulationState: () => args.engine.getState(),
    setDemand(node: NetworkNodeRef, demandMbps: number, options?: { priority?: DemandPriority }) {
      const state = args.engine.getState();
      const priority = options?.priority ?? "general";
      const event = state.operations !== null && state.operations !== undefined
        ? createSimulationEvent(
            "OPERATIONS_DEMAND_CHANGED",
            { node, priority, demandMbps },
            {
              id: nextEventId(),
              occurredAtSimSeconds: state.simulationTimeSeconds,
              source: "user",
              description: `Agent demand change for ${node.kind} ${node.id} priority ${priority}.`,
            },
          )
        : createSimulationEvent(
            "DEMAND_CHANGED",
            { node, demandMbps },
            {
              id: nextEventId(),
              occurredAtSimSeconds: state.simulationTimeSeconds,
              source: "user",
              description: `Agent node demand change for ${node.kind} ${node.id}.`,
            },
          );
      return dispatch(event);
    },
    setAllocationPolicy(policy: DemandAllocationPolicy) {
      const state = args.engine.getState();
      if (state.operations === null || state.operations === undefined) {
        return { accepted: false, reason: "Operations layer is not active." };
      }
      const event = createSimulationEvent(
        "OPERATIONS_POLICY_CHANGED",
        { policy },
        {
          id: nextEventId(),
          occurredAtSimSeconds: state.simulationTimeSeconds,
          source: "user",
          description: `Agent selected allocation policy ${policy}.`,
        },
      );
      return dispatch(event);
    },
    disableSatellite(satelliteId: string, reason: string) {
      const state = args.engine.getState();
      return dispatch(
        createSimulationEvent(
          "SATELLITE_DISABLED",
          { satelliteId, reason },
          { id: nextEventId(), occurredAtSimSeconds: state.simulationTimeSeconds, source: "user", description: reason },
        ),
      );
    },
    enableSatellite(satelliteId: string) {
      const state = args.engine.getState();
      return dispatch(
        createSimulationEvent(
          "SATELLITE_ENABLED",
          { satelliteId },
          { id: nextEventId(), occurredAtSimSeconds: state.simulationTimeSeconds, source: "user", description: "Satellite enabled." },
        ),
      );
    },
    restoreSatellitePower(satelliteId: string) {
      const state = args.engine.getState();
      return dispatch(
        createSimulationEvent(
          "POWER_RESTORED",
          { satelliteId },
          { id: nextEventId(), occurredAtSimSeconds: state.simulationTimeSeconds, source: "user", description: "Satellite power restored." },
        ),
      );
    },
    disableGroundStation(stationId: string, reason: string) {
      const state = args.engine.getState();
      return dispatch(
        createSimulationEvent(
          "GROUND_STATION_DISABLED",
          { groundStationId: stationId, reason },
          { id: nextEventId(), occurredAtSimSeconds: state.simulationTimeSeconds, source: "user", description: reason },
        ),
      );
    },
    enableGroundStation(stationId: string) {
      const state = args.engine.getState();
      return dispatch(
        createSimulationEvent(
          "GROUND_STATION_ENABLED",
          { groundStationId: stationId },
          { id: nextEventId(), occurredAtSimSeconds: state.simulationTimeSeconds, source: "user", description: "Ground station enabled." },
        ),
      );
    },
    restoreCommunicationLink(linkId: string) {
      const state = args.engine.getState();
      return dispatch(
        createSimulationEvent(
          "COMMUNICATION_RESTORED",
          { linkId },
          { id: nextEventId(), occurredAtSimSeconds: state.simulationTimeSeconds, source: "user", description: "Link restored." },
        ),
      );
    },
    scheduleMaintenance(targetKind: "satellite" | "ground-station", targetId: string, durationSeconds: number) {
      const state = args.engine.getState();
      if (state.operations === null || state.operations === undefined) {
        return { accepted: false, reason: "Operations layer is not active." };
      }
      const scheduled = createScheduledOperationsEvent({
        id: nextEventId(),
        type: targetKind === "satellite" ? "satellite-maintenance" : "ground-station-maintenance",
        label: "Agent-scheduled maintenance",
        targetKind,
        targetId,
        scheduledAtSimSeconds: state.simulationTimeSeconds,
        source: "user",
        generatedByEventId: null,
        parameters: { durationSeconds },
      } as never);
      const event = createSimulationEvent(
        "OPERATIONS_EVENT_SCHEDULED",
        { event: scheduled },
        {
          id: nextEventId(),
          occurredAtSimSeconds: state.simulationTimeSeconds,
          source: "user",
          description: "Agent scheduled maintenance.",
        },
      );
      return dispatch(event);
    },
  };
}

function seedInitialState(scenario: ScenarioDefinition, durationSimSeconds: number): { engine: SpaceSimulationEngine; initialState: SimulationState } {
  const config = createSimulationConfig({
    ...(scenario.simulationConfigOverrides ?? {}),
    scenarioId: `policy-${scenario.id}`,
    fixedStepSeconds: 1,
  });
  const scenarioRun =
    scenario.advancedScenario === undefined
      ? null
      : createScenarioRunState({
          scenarioId: scenario.id,
          schedule: scenario.advancedScenario.schedule,
          durationSimSeconds: scenario.advancedScenario.durationSimSeconds,
        });
  const initialState = createSpaceInitialState(
    {
      id: `policy-${scenario.id}`,
      satellites: scenario.satellites,
      groundStations: scenario.groundStations,
      demandByNodeKey: scenario.initialDemandByNodeKey,
      failedLinkIds: scenario.initialFailedLinkIds,
      initialSatellitePowerWhBySatelliteId: scenario.initialSatellitePowerWhBySatelliteId,
      initialSatelliteStatusBySatelliteId: scenario.initialSatelliteStatusBySatelliteId,
      operationsSetup: scenario.operationsSetup ?? null,
      scenarioRun,
    },
    config,
  );
  const engine = new SpaceSimulationEngine({
    interSatelliteLinksEnabled: scenario.network?.interSatelliteLinksEnabled ?? false,
    networkUpdateIntervalSeconds: scenario.network?.networkUpdateIntervalSeconds,
  });
  engine.initialize(initialState);
  // Make the operations layer available on the isolated copy when absent so
  // allocation-policy and priority demand actions are genuinely modeled.
  const stateAfterInit = engine.getState();
  if ((stateAfterInit.operations === null || stateAfterInit.operations === undefined) && scenario.groundStations.length > 0) {
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_STARTED",
        {
          runId: `policy-ops-${scenario.id}`,
          label: `${scenario.name} comparison operations`,
          durationSimSeconds: Math.max(durationSimSeconds + 60, 300),
          budgetTotalUnits: 10_000,
          telemetryIntervalSeconds: 10,
          interSatelliteLinksEnabled: scenario.network?.interSatelliteLinksEnabled ?? false,
          allocationPolicy: "priority",
          challengeId: null,
        },
        {
          id: `policy-init-ops-${scenario.id}`,
          occurredAtSimSeconds: 0,
          source: "scenario",
          description: "Isolated policy comparison operations layer.",
        },
      ),
    );
    if (Object.keys(scenario.initialDemandByNodeKey ?? {}).length === 0) {
      for (const station of [...engine.getState().groundStations].sort((a, b) => a.id.localeCompare(b.id))) {
        engine.dispatchEvent(
          createSimulationEvent(
            "OPERATIONS_DEMAND_CHANGED",
            { node: { kind: "ground-station", id: station.id }, priority: "general", demandMbps: 300 },
            {
              id: `policy-init-demand-${station.id}`,
              occurredAtSimSeconds: 0,
              source: "scenario",
              description: "Isolated policy comparison default general demand.",
            },
          ),
        );
      }
    }
  }
  return { engine, initialState: engine.getState() };
}

export function defaultPolicyComparisonConfigs(): PolicyComparisonConfig[] {
  return [
    {
      id: "policy-resource-efficiency",
      label: "Policy A — Resource efficiency",
      policyType: "utility-based",
      autonomyLevel: 3,
      cooperative: false,
      weights: weightsForPreset("resource-efficiency"),
    },
    {
      id: "policy-mission-continuity",
      label: "Policy B — Mission continuity",
      policyType: "utility-based",
      autonomyLevel: 3,
      cooperative: false,
      weights: weightsForPreset("mission-continuity"),
    },
    {
      id: "policy-resilience-first",
      label: "Policy C — Resilience first",
      policyType: "utility-based",
      autonomyLevel: 3,
      cooperative: false,
      weights: weightsForPreset("resilience-first"),
    },
    {
      id: "policy-cooperative-balanced",
      label: "Policy D — Cooperative balanced",
      policyType: "cooperative",
      autonomyLevel: 3,
      cooperative: true,
      weights: { ...DEFAULT_POLICY_WEIGHTS },
    },
  ];
}

export function autonomyStrategyComparisonConfigs(): PolicyComparisonConfig[] {
  return [
    {
      id: "strategy-manual-monitoring",
      label: "Manual control — monitoring only",
      policyType: "rule-based",
      autonomyLevel: 1,
      cooperative: false,
      weights: { ...DEFAULT_POLICY_WEIGHTS },
    },
    {
      id: "strategy-recommendation",
      label: "Recommendation-only agents",
      policyType: "priority-based",
      autonomyLevel: 2,
      cooperative: false,
      weights: { ...DEFAULT_POLICY_WEIGHTS },
    },
    {
      id: "strategy-supervised",
      label: "Supervised autonomy",
      policyType: "utility-based",
      autonomyLevel: 3,
      cooperative: true,
      weights: { ...DEFAULT_POLICY_WEIGHTS },
    },
    {
      id: "strategy-constrained",
      label: "Constrained autonomy",
      policyType: "utility-based",
      autonomyLevel: 4,
      cooperative: true,
      weights: { ...weightsForPreset("resilience-first") },
    },
  ];
}

export function createDefaultPolicyEventSequence(scenario: ScenarioDefinition): PolicyComparisonEventInput[] {
  const satellites = [...scenario.satellites].sort((left, right) => left.id.localeCompare(right.id));
  const stations = [...scenario.groundStations].sort((left, right) => left.id.localeCompare(right.id));
  const events: PolicyComparisonEventInput[] = [];
  if (satellites[0] !== undefined) {
    events.push({
      atSimSeconds: 20,
      kind: "disable-satellite",
      targetId: satellites[0].id,
      description: `Satellite failure: ${satellites[0].name} goes offline (ASSUMED scenario disruption).`,
    });
  }
  if (stations[0] !== undefined) {
    events.push({
      atSimSeconds: 45,
      kind: "set-general-demand",
      targetId: stations[0].id,
      demandMbps: 900,
      description: `Demand increase: ${stations[0].name} general demand set to 900 Mbps (ASSUMED scenario demand).`,
    });
  }
  if (stations[1] !== undefined) {
    events.push({
      atSimSeconds: 75,
      kind: "disable-ground-station",
      targetId: stations[1].id,
      description: `Ground station outage: ${stations[1].name} goes offline (ASSUMED scenario disruption).`,
    });
  }
  return events.sort((left, right) => left.atSimSeconds - right.atSimSeconds || left.targetId.localeCompare(right.targetId));
}

function applyComparisonConfig(baseAgents: readonly Agent[], config: PolicyComparisonConfig): Agent[] {
  return baseAgents.map((agent) => {
    const policy = clonePolicy(agent.policy);
    policy.type = config.cooperative ? "cooperative" : (config.policyType as AgentPolicyType);
    policy.weights = { ...config.weights };
    policy.baseWeights = { ...config.weights };
    policy.cooperationWeight = config.cooperative ? 0.25 : 0.1;
    policy.adaptationEnabled = false;
    return {
      ...agent,
      policy,
      autonomyLevel: config.autonomyLevel,
    };
  });
}

function applyScheduledEvent(
  event: PolicyComparisonEventInput,
  engine: SpaceSimulationEngine,
  runId: string,
  index: number,
): void {
  const state = engine.getState();
  const at = state.simulationTimeSeconds;
  if (event.kind === "disable-satellite") {
    if (!state.satellites.some((satellite) => satellite.id === event.targetId)) return;
    engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId: event.targetId, reason: event.description },
        {
          id: `policy-event-${runId}-${index}`,
          occurredAtSimSeconds: at,
          source: "scenario",
          description: event.description,
        },
      ),
    );
    return;
  }
  if (event.kind === "disable-ground-station") {
    if (!state.groundStations.some((station) => station.id === event.targetId)) return;
    engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_DISABLED",
        { groundStationId: event.targetId, reason: event.description },
        {
          id: `policy-event-${runId}-${index}`,
          occurredAtSimSeconds: at,
          source: "scenario",
          description: event.description,
        },
      ),
    );
    return;
  }
  const node: NetworkNodeRef = { kind: "ground-station", id: event.targetId };
  const demandMbps = event.demandMbps ?? 900;
  const usesOperations = state.operations !== null && state.operations !== undefined;
  engine.dispatchEvent(
    usesOperations
      ? createSimulationEvent(
          "OPERATIONS_DEMAND_CHANGED",
          { node, priority: "general", demandMbps },
          {
            id: `policy-event-${runId}-${index}`,
            occurredAtSimSeconds: at,
            source: "scenario",
            description: event.description,
          },
        )
      : createSimulationEvent(
          "DEMAND_CHANGED",
          { node, demandMbps },
          {
            id: `policy-event-${runId}-${index}`,
            occurredAtSimSeconds: at,
            source: "scenario",
            description: event.description,
          },
        ),
  );
}

export function runPolicyComparison(args: {
  scenario: ScenarioDefinition;
  configs: readonly PolicyComparisonConfig[];
  durationSimSeconds?: number;
  decisionIntervalSeconds?: number;
  eventSequence?: readonly PolicyComparisonEventInput[];
}): PolicyComparisonResult {
  const duration = Math.max(10, Math.min(600, Math.round(args.durationSimSeconds ?? 120)));
  const decisionInterval = Math.max(1, Math.min(60, Math.round(args.decisionIntervalSeconds ?? 5)));
  const eventSequence = [...(args.eventSequence ?? createDefaultPolicyEventSequence(args.scenario))].sort(
    (left, right) => left.atSimSeconds - right.atSimSeconds || left.targetId.localeCompare(right.targetId),
  );
  const runs: PolicyComparisonRun[] = [];
  for (const config of args.configs) {
    const { engine } = seedInitialState(args.scenario, duration);
    const baseAgents = defaultAgentsForSimulationState(engine.getState(), 0);
    const configuredAgents = applyComparisonConfig(baseAgents, config);
    const runtime = new AgentRuntime({
      mode: "isolated-policy",
      scheduling: { decisionIntervalSeconds: decisionInterval, actionCooldownSeconds: Math.max(20, decisionInterval * 4), messageHopDelaySeconds: 2 },
    });
    runtime.initialize({
      agents: configuredAgents,
      tasks: createDefaultMissionTasks(configuredAgents, 0),
      state: engine.getState(),
      unixSeconds: engine.getState().epochUnixSeconds,
    });
    const port = comparisonPort({ engine, runId: config.id });
    const dispatched = new Set<number>();
    let snapshot: AgentRuntimeSnapshot = runtime.getSnapshot();
    for (let t = 0; t <= duration; t += 1) {
      for (let index = 0; index < eventSequence.length; index += 1) {
        const event = eventSequence[index] as PolicyComparisonEventInput;
        if (dispatched.has(index)) continue;
        if (event.atSimSeconds <= engine.getState().simulationTimeSeconds + 1e-9) {
          dispatched.add(index);
          applyScheduledEvent(event, engine, config.id, index);
        }
      }
      snapshot = runtime.tick({ state: engine.getState(), unixSeconds: engine.getState().epochUnixSeconds + engine.getState().simulationTimeSeconds }, port);
      if (t < duration) engine.step(1);
    }
    const finalState = engine.getState();
    runs.push({
      configId: config.id,
      label: config.label,
      policyType: config.policyType,
      autonomyLevel: config.autonomyLevel as AutonomyLevel,
      cooperative: config.cooperative,
      metrics: snapshot.metrics,
      decisions: snapshot.decisions.length,
      pendingApprovals: snapshot.summary.pendingApprovals,
      finalOperationalSatellites: finalState.metrics?.operationalSatellites ?? finalState.satellites.filter((satellite) => satellite.status !== "offline").length,
      finalOperationalGroundStations: finalState.metrics?.operationalGroundStations ?? finalState.groundStations.filter((station) => station.status !== "offline").length,
      finalUnservedDemandMbps: finalState.metrics?.unservedDemandMbps ?? 0,
      finalActiveLinks: finalState.metrics?.activeLinks ?? 0,
      notes: [
        `Decisions recorded: ${snapshot.decisions.length}; executed: ${snapshot.metrics.actionsExecuted}; failed: ${snapshot.metrics.tasksFailed}.`,
        `Pending human approvals not auto-approved in automated comparison: ${snapshot.summary.pendingApprovals}.`,
      ],
    });
  }
  return {
    scenarioName: args.scenario.name,
    durationSimSeconds: duration,
    decisionIntervalSeconds: decisionInterval,
    eventSequence: eventSequence.map((event) => ({ atSimSeconds: event.atSimSeconds, description: event.description })),
    runs,
    limitations: [...POLICY_COMPARISON_LIMITATIONS],
  };
}
