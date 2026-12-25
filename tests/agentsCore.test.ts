import { describe, expect, it } from "vitest";
import type { AgentPolicyConfig, AgentPolicyWeights, AgentTask } from "@/types/agents";
import { canTransitionAgentState, transitionAgentState } from "@/lib/agents/core/AgentLifecycle";
import {
  AGENT_CAPABILITIES,
  createAgent,
  defaultAgentsForSimulationState,
  uniqueAgentId,
} from "@/lib/agents/core/AgentCatalog";
import { AgentRuntime, type AgentRuntimeTickInput } from "@/lib/agents/core/AgentRuntime";
import { createDefaultMissionTasks } from "@/lib/agents/tasks/DefaultTasks";
import { createAgentTask, evaluateTaskCondition, refreshTaskStates, transitionTask } from "@/lib/agents/tasks/TaskManager";
import { dependenciesSatisfied, validateTaskDependencies } from "@/lib/agents/tasks/TaskDependencies";
import { observeSimulation } from "@/lib/agents/observation/ObservationService";
import { computeUtility, utilityExplanation, utilitySelectionScore } from "@/lib/agents/decisions/UtilityPolicy";
import { evaluateActionAuthorization, requiresHumanApproval, ACTION_METADATA } from "@/lib/agents/authorization/ActionAuthorization";
import { adaptAgentPolicy, resetPolicyAdaptation } from "@/lib/agents/policies/PolicyAdaptation";
import {
  defaultPolicyComparisonConfigs,
  runPolicyComparison,
} from "@/lib/agents/evaluation/PolicyComparison";
import {
  autonomyStrategyComparisonConfigs,
} from "@/lib/agents/evaluation/PolicyComparison";
import { runDesignAutonomyComparison } from "@/lib/agents/evaluation/DesignAutonomy";
import {
  AUTONOMY_EXPERIMENTS,
  createEmptyAutonomyActivity,
  evaluateAutonomyExperiment,
  evaluateAutonomyTutorial,
} from "@/lib/agents/experiments/autonomyExperiments";
import { createGlobalGroundNetworkScenario } from "@/lib/scenarios/globalGroundNetwork";
import type { SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import { buildEngine, buildOverheadSatelliteEngine, EPOCH, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch } from "./phase4Fixtures";
import { makeTestPort, startTestOperations } from "./agentFixtures";
import type { EngineeringDesign } from "@/types/design";
import { DEFAULT_INFRASTRUCTURE_BUDGET } from "@/lib/simulation/analysis/configuration";

function buildRuntimeForEngine(engine: SpaceSimulationEngine, options: { interval?: number } = {}): AgentRuntime {
  const state = engine.getState();
  const agents = defaultAgentsForSimulationState(state, state.simulationTimeSeconds);
  const runtime = new AgentRuntime({ scheduling: { decisionIntervalSeconds: options.interval ?? 5, actionCooldownSeconds: 20, messageHopDelaySeconds: 2 } });
  runtime.initialize({
    agents,
    tasks: createDefaultMissionTasks(agents, state.simulationTimeSeconds),
    state,
    unixSeconds: state.epochUnixSeconds + state.simulationTimeSeconds,
  });
  return runtime;
}

function tickLoop(
  engine: SpaceSimulationEngine,
  runtime: AgentRuntime,
  port: ReturnType<typeof makeTestPort>,
  seconds: number,
  startAt = 0,
): ReturnType<AgentRuntime["getSnapshot"]> {
  let snapshot = runtime.getSnapshot();
  for (let t = startAt; t <= startAt + seconds; t += 1) {
    snapshot = runtime.tick({ state: engine.getState(), unixSeconds: engine.getState().epochUnixSeconds + engine.getState().simulationTimeSeconds }, port);
    if (t < startAt + seconds) engine.step(1);
  }
  return snapshot;
}

function overloadedEngine() {
  const station = makeStation({ id: "gs-one", capacityMbps: 600 });
  const satellite = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station), capacityMbps: 500 });
  const built = buildEngine({
    satellites: [satellite],
    groundStations: [station],
    demandByNodeKey: { "ground-station:gs-one": 1_200 },
  });
  return built;
}

describe("Phase 14 agent lifecycle and catalog", () => {
  it("validates lifecycle transitions and rejects invalid ones deterministically", () => {
    expect(canTransitionAgentState("idle", "observing")).toBe(true);
    expect(canTransitionAgentState("idle", "executing")).toBe(false);
    expect(canTransitionAgentState("failed", "recovering")).toBe(true);
    const agent = createAgent({
      id: "agent-test",
      name: "Test agent",
      type: "satellite-operations",
      assignment: { kind: "satellite", id: "sat-one" },
      atSimSeconds: 0,
    });
    const observing = transitionAgentState(agent, "observing", "Collecting observation.", 1);
    expect(observing.lifecycleState).toBe("observing");
    expect(observing.stateReason).toBe("Collecting observation.");
    expect(() => transitionAgentState(agent, "executing", "Invalid direct transition.", 1)).toThrow(RangeError);
    expect(canTransitionAgentState("completed" as never, "idle")).toBe(false);
  });

  it("creates typed agents with fixed capabilities and unique ids", () => {
    const satellite = createAgent({
      id: "agent-sat",
      name: "Satellite agent",
      type: "satellite-operations",
      assignment: { kind: "satellite", id: "sat-one" },
      atSimSeconds: 0,
    });
    expect(satellite.capabilities).toEqual(AGENT_CAPABILITIES["satellite-operations"]);
    expect(satellite.capabilities).toContain("monitor-power");
    expect(satellite.capabilities).not.toContain("recover-infrastructure");
    expect(() =>
      createAgent({
        id: "agent-bad",
        name: "Bad agent",
        type: "satellite-operations",
        assignment: { kind: "satellite", id: "" },
        atSimSeconds: 0,
      }),
    ).toThrow(RangeError);
    expect(uniqueAgentId("ops", ["agent-ops-1", "agent-ops-2"])).toBe("agent-ops-3");
  });

  it("default agent catalog covers all six agent types and remains deterministic", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const state = engine.getState();
    const first = defaultAgentsForSimulationState(state, 0);
    const second = defaultAgentsForSimulationState(state, 0);
    const types = new Set(first.map((agent) => agent.type));
    expect(types.size).toBe(6);
    expect(first.map((agent) => agent.id)).toEqual(second.map((agent) => agent.id));
    expect(first.every((agent) => agent.capabilities.length > 0)).toBe(true);
    expect(first.every((agent) => agent.policy.adaptationEnabled === false)).toBe(true);
  });
});

describe("Phase 14 decision engine and utility policy", () => {
  it("computes the published utility formula with normalized contributions", () => {
    const agent = createAgent({
      id: "agent-util",
      name: "Utility agent",
      type: "network-coordination",
      assignment: { kind: "network", id: null },
      policyType: "utility-based",
      atSimSeconds: 0,
    });
    const weights: AgentPolicyWeights = { performance: 0.4, resilience: 0.3, communication: 0.2, resourceCost: 0.1 };
    const candidate = {
      actionType: "report-status" as const,
      label: "Report status",
      targetKind: "message" as const,
      targetId: "agent-mission",
      targetKey: "message:agent-mission",
      risk: "low" as const,
      resourceCostUnits: 1,
      messageType: "STATUS_UPDATE" as const,
      messageRecipientType: null,
      payload: {},
      scores: { performance: 0.8, resilience: 0.5, communication: 0.6, resourceCost: 0.25 },
      priority: 2,
      expectedResult: "Send a status report.",
      constraints: [],
    };
    const expected = 0.4 * 0.8 + 0.3 * 0.5 + 0.2 * 0.6 - 0.1 * 0.25;
    expect(computeUtility(candidate, weights)).toBeCloseTo(expected, 12);
    const policy: AgentPolicyConfig = { ...agent.policy, weights, riskTolerance: 0.5, type: "utility-based" };
    const explanation = utilityExplanation(candidate, policy, 0);
    expect(explanation).toContain("utility = 0.40 × 0.80 + 0.30 × 0.50 + 0.20 × 0.60 − 0.10 × 0.25");
    expect(explanation).not.toContain("_");
    expect(explanation).not.toContain("(");
    expect(explanation).not.toContain("[");
    // Low-risk actions have no risk penalty; selection score equals utility plus cooperative bonus.
    expect(utilitySelectionScore(candidate, policy, 0)).toBeCloseTo(expected, 12);
    const highRisk = { ...candidate, risk: "high" as const };
    expect(utilitySelectionScore(highRisk, policy, 0.03)).toBeCloseTo(expected + 0.03 - (1 - 0.5) * 0.08, 12);
  });

  it("keeps action metadata and autonomy rules consistent", () => {
    expect(ACTION_METADATA["report-status"].risk).toBe("low");
    expect(ACTION_METADATA["reduce-nonessential-demand"].risk).toBe("moderate");
    expect(ACTION_METADATA["apply-orbit-adjustment"].risk).toBe("restricted");
    expect(requiresHumanApproval(1, "moderate", {})).toBe(false);
    expect(requiresHumanApproval(2, "low", {})).toBe(false);
    expect(requiresHumanApproval(2, "moderate", {})).toBe(true);
    expect(requiresHumanApproval(3, "moderate", {})).toBe(false);
    expect(requiresHumanApproval(3, "high", {})).toBe(true);
    expect(requiresHumanApproval(4, "high", {})).toBe(false);
    expect(requiresHumanApproval(4, "restricted", {})).toBe(true);
    const levelOne = evaluateActionAuthorization({
      level: 1,
      risk: "moderate",
      autonomyEnabled: true,
      approvalRequirements: {},
      actionType: "reduce-nonessential-demand",
      constraintsAllowed: true,
    });
    expect(levelOne.allowedToExecute).toBe(false);
    expect(levelOne.requiresApproval).toBe(false);
    const restricted = evaluateActionAuthorization({
      level: 4,
      risk: "restricted",
      autonomyEnabled: true,
      approvalRequirements: {},
      actionType: "apply-orbit-adjustment",
      constraintsAllowed: true,
    });
    expect(restricted.requiresApproval).toBe(true);
    expect(restricted.allowedToExecute).toBe(false);
    const disabled = evaluateActionAuthorization({
      level: 4,
      risk: "low",
      autonomyEnabled: false,
      approvalRequirements: {},
      actionType: "report-status",
      constraintsAllowed: true,
    });
    expect(disabled.allowedToExecute).toBe(false);
  });

  it("produces identical decisions for identical observations and policies", () => {
    const run = () => {
      const { engine } = overloadedEngine();
      startTestOperations(engine);
      const runtime = buildRuntimeForEngine(engine);
      const port = makeTestPort(engine, "det");
      const snapshot = tickLoop(engine, runtime, port, 20);
      return snapshot;
    };
    const first = run();
    const second = run();
    expect(first.decisions.map((decision) => [decision.agentId, decision.selectedAction?.actionType ?? null, decision.selectionReason])).toEqual(
      second.decisions.map((decision) => [decision.agentId, decision.selectedAction?.actionType ?? null, decision.selectionReason]),
    );
    expect(first.decisions.length).toBeGreaterThan(0);
    const groundDecision = first.decisions.find((decision) => decision.agentId === "agent-gs-gs-one");
    expect(groundDecision).toBeDefined();
    expect(groundDecision?.candidateActions.length).toBeGreaterThan(0);
    expect(groundDecision?.selectionReason.length).toBeGreaterThan(10);
    expect(groundDecision?.observationsUsed.length).toBeGreaterThan(0);
    expect(groundDecision?.constraintsConsidered.length).toBeGreaterThan(0);
  });

  it("collects observations from actual simulation state without inventing telemetry", () => {
    const { engine } = overloadedEngine();
    const state = engine.getState();
    const observation = observeSimulation({ state });
    expect(observation.satellites).toHaveLength(1);
    expect(observation.groundStations).toHaveLength(1);
    expect(observation.connectivity.unservedDemandMbps).toBeGreaterThan(0);
    expect(observation.sustainability).toBeNull();
    const withSustainability = observeSimulation({
      state,
      sustainability: {
        objectCount: 120,
        densestRegion: "0–500 km",
        maxDensityPerMillionKm3: 2.5,
        conjunctionCount: null,
        screeningAvailable: false,
        note: "Educational density only.",
      },
    });
    expect(withSustainability.sustainability?.objectCount).toBe(120);
    expect(withSustainability.sustainability?.conjunctionCount).toBeNull();
  });

  it("enforces agent constraints and records candidate feasibility", () => {
    const { engine } = overloadedEngine();
    startTestOperations(engine);
    const runtime = buildRuntimeForEngine(engine);
    const port = makeTestPort(engine, "constraint");
    const snapshot = runtime.getSnapshot();
    const stationAgent = snapshot.agents.find((agent) => agent.id === "agent-gs-gs-one");
    expect(stationAgent).toBeDefined();
    runtime.updateAgentConstraints("agent-gs-gs-one", { resourceBudgetUnits: 0, allowDemandShedding: false });
    const after = runtime.tick({ state: engine.getState(), force: true } as AgentRuntimeTickInput, port);
    const decision = after.decisions.find((entry) => entry.agentId === "agent-gs-gs-one");
    expect(decision).toBeDefined();
    const shedding = decision?.candidateActions.find((candidate) => candidate.actionType === "reduce-nonessential-demand");
    // Demand shedding is disabled by constraint, so the candidate cannot be generated or must be infeasible if present.
    if (shedding !== undefined) expect(shedding.feasible).toBe(false);
    expect(decision?.selectedAction?.actionType).not.toBe("reduce-nonessential-demand");
  });

  it("bounds and reverses deterministic policy adaptation without changing allowed actions", () => {
    const agent = createAgent({
      id: "agent-adapt",
      name: "Adaptive agent",
      type: "network-coordination",
      assignment: { kind: "network", id: null },
      policyType: "utility-based",
      atSimSeconds: 0,
    });
    const configured: typeof agent = {
      ...agent,
      policy: { ...agent.policy, adaptationEnabled: true, adaptationSteps: 0 },
    };
    const before = configured.policy.weights;
    let current = configured;
    for (let index = 0; index < 8; index += 1) {
      current = adaptAgentPolicy(current, { hadFailure: true, hadSuccess: false, communicationFailure: true, atSimSeconds: index }).agent;
    }
    expect(current.policy.weights.communication).toBeGreaterThan(before.communication);
    expect(current.policy.weights.communication).toBeLessThanOrEqual(0.75);
    expect(current.policy.riskTolerance).toBeGreaterThanOrEqual(0);
    expect(current.policy.riskTolerance).toBeLessThanOrEqual(1);
    expect(current.policy.adaptationSteps).toBe(8);
    expect(current.capabilities).toEqual(configured.capabilities);
    expect(current.autonomyLevel).toBe(configured.autonomyLevel);
    expect(current.policy.actionPriority).toEqual(configured.policy.actionPriority);
    const reset = resetPolicyAdaptation(current);
    expect(reset.policy.weights).toEqual(configured.policy.baseWeights);
    expect(reset.policy.adaptationSteps).toBe(0);
    // Adaptation disabled means no change.
    const disabled = adaptAgentPolicy({ ...configured, policy: { ...configured.policy, adaptationEnabled: false } }, { hadFailure: true, hadSuccess: false, communicationFailure: true, atSimSeconds: 1 });
    expect(disabled.changed).toBe(false);
  });
});

describe("Phase 14 task management", () => {
  it("enforces dependencies and capable-agent assignment", () => {
    const { engine } = overloadedEngine();
    const state = engine.getState();
    const agents = defaultAgentsForSimulationState(state, 0);
    const dependency = createAgentTask({
      id: "task-prep",
      name: "Prepare station",
      description: "Prepare station before communication task.",
      requiredCapabilities: ["monitor-network"],
      priority: 3,
      startAtSimSeconds: 0,
      deadlineSimSeconds: null,
      dependencies: [],
      resourceRequirementUnits: 1,
      completionConditions: [{ kind: "agent-completed-cycle", threshold: 1 }],
      atSimSeconds: 0,
    });
    const dependent = createAgentTask({
      id: "task-comm",
      name: "Communication task",
      description: "Needs station available and dependency complete.",
      requiredCapabilities: ["recover-infrastructure"],
      priority: 5,
      startAtSimSeconds: 0,
      deadlineSimSeconds: 120,
      dependencies: ["task-prep"],
      resourceRequirementUnits: 2,
      completionConditions: [{ kind: "all-satellites-operational" }],
      atSimSeconds: 0,
    });
    expect(validateTaskDependencies(dependent, [dependency])).toEqual([]);
    const selfDependency = { ...dependent, dependencies: ["task-comm"] };
    expect(validateTaskDependencies(selfDependency, [dependency, selfDependency])).toContain("A task cannot depend on itself.");
    const cycle = { ...dependency, dependencies: ["task-comm"] };
    expect(validateTaskDependencies(cycle, [cycle, dependent]).length).toBeGreaterThan(0);
    expect(dependenciesSatisfied(dependent, [dependency, dependent])).toBe(false);
    const tasks: AgentTask[] = [dependency, dependent];
    const refreshed = refreshTaskStates(tasks, {
      observation: observeSimulation({ state }),
      agents,
      tasks,
      decisions: [],
      messages: [],
    });
    const blockedDependent = refreshed.find((task) => task.id === "task-comm");
    expect(blockedDependent?.status).toBe("blocked");
    expect(blockedDependent?.assignedAgentId).toBeNull();
    expect(dependency.requiredCapabilities).toContain("monitor-network");
    // Capability filter rejects station/satellite agents for recover-infrastructure.
    const stationAgent = agents.find((agent) => agent.type === "ground-station-operations");
    expect(stationAgent?.capabilities.includes("recover-infrastructure")).toBe(false);
    expect(agents.find((agent) => agent.type === "infrastructure-recovery")?.capabilities).toContain("recover-infrastructure");
  });

  it("evaluates completion from actual state and rejects invalid task transitions", () => {
    const { engine } = overloadedEngine();
    const state = engine.getState();
    const observation = observeSimulation({ state });
    const completionTask = createAgentTask({
      id: "task-overload",
      name: "Maintain demand service",
      description: "Complete only when unserved demand is low.",
      requiredCapabilities: ["detect-overload"],
      priority: 3,
      startAtSimSeconds: 0,
      deadlineSimSeconds: null,
      dependencies: [],
      resourceRequirementUnits: 1,
      completionConditions: [{ kind: "unserved-demand-below", threshold: 50 }],
      atSimSeconds: 0,
    });
    const context = { observation, agents: [], tasks: [completionTask], decisions: [], messages: [] };
    expect(evaluateTaskCondition(completionTask.completionConditions[0]!, context, completionTask)).toBe(false);
    expect(() => transitionTask(completionTask, "completed", "Cannot jump from pending.", 1)).toThrow(RangeError);
    const available = transitionTask(completionTask, "available", "Ready.", 0);
    expect(available.status).toBe("available");
    const failed = transitionTask(available, "failed", "Deadline missed.", 10);
    expect(failed.status).toBe("failed");
    expect(() => transitionTask(failed, "available", "Cannot reopen failed.", 11)).toThrow(RangeError);
    expect(() => createAgentTask({
      id: "task-bad",
      name: "Bad task",
      description: "Invalid deadline.",
      requiredCapabilities: ["monitor-status"],
      priority: 9,
      startAtSimSeconds: 0,
      deadlineSimSeconds: null,
      dependencies: [],
      resourceRequirementUnits: 1,
      completionConditions: [{ kind: "agent-completed-cycle", threshold: 1 }],
      atSimSeconds: 0,
    })).toThrow(RangeError);
  });
});

describe("Phase 14 policy comparison, experiments, and design integration", () => {
  it("runs isolated policy comparisons with identical scenario conditions and deterministic outcomes", () => {
    const scenario = createGlobalGroundNetworkScenario();
    const configs = defaultPolicyComparisonConfigs();
    const first = runPolicyComparison({
      scenario,
      configs: configs.slice(0, 3),
      durationSimSeconds: 40,
      decisionIntervalSeconds: 5,
    });
    const second = runPolicyComparison({
      scenario,
      configs: configs.slice(0, 3),
      durationSimSeconds: 40,
      decisionIntervalSeconds: 5,
    });
    expect(first.scenarioName).toBe(scenario.name);
    expect(first.runs).toHaveLength(3);
    expect(first.eventSequence.length).toBeGreaterThan(0);
    expect(first.runs.map((run) => [run.configId, run.decisions, run.metrics.actionsExecuted, run.metrics.tasksCompleted])).toEqual(
      second.runs.map((run) => [run.configId, run.decisions, run.metrics.actionsExecuted, run.metrics.tasksCompleted]),
    );
    expect(first.limitations.length).toBeGreaterThan(0);
    expect(first.runs.every((run) => run.metrics.unauthorizedActionAttempts >= 0)).toBe(true);
    // Event sequence is deterministic and ordered.
    expect(first.eventSequence.map((event) => event.atSimSeconds)).toEqual([...first.eventSequence.map((event) => event.atSimSeconds)].sort((a, b) => a - b));
  });

  it("compares the four autonomy strategies under identical starting conditions", () => {
    const scenario = createGlobalGroundNetworkScenario();
    const configs = autonomyStrategyComparisonConfigs();
    expect(configs.map((config) => config.autonomyLevel)).toEqual([1, 2, 3, 4]);
    const result = runPolicyComparison({ scenario, configs, durationSimSeconds: 30, decisionIntervalSeconds: 5 });
    expect(result.runs).toHaveLength(4);
    // Monitoring only cannot execute operational actions; tasks count may still advance via reports.
    expect(result.runs[0]?.autonomyLevel).toBe(1);
    expect(result.runs[3]?.autonomyLevel).toBe(4);
    expect(result.runs.every((run) => run.metrics.unauthorizedActionAttempts >= 0)).toBe(true);
    expect(result.runs[0]?.decisions).toBeGreaterThanOrEqual(0);
  });

  it("evaluates experiment criteria and tutorial steps from actual runtime activity", () => {
    expect(AUTONOMY_EXPERIMENTS).toHaveLength(4);
    expect(AUTONOMY_EXPERIMENTS.map((experiment) => experiment.id)).toEqual([
      "aut-autonomous-constellation",
      "aut-network-under-disruption",
      "aut-bandwidth-allocation",
      "aut-human-vs-autonomous",
    ]);
    const { engine } = overloadedEngine();
    startTestOperations(engine);
    const runtime = buildRuntimeForEngine(engine);
    const port = makeTestPort(engine, "exp");
    const snapshot = tickLoop(engine, runtime, port, 12);
    const activity = {
      ...createEmptyAutonomyActivity(),
      createdAgents: 2,
      configuredAgents: 2,
      decisionsInspected: 1,
      simulationStarted: true,
    };
    const context = {
      activity,
      snapshot,
      policyComparison: { scenarioName: "s", durationSimSeconds: 1, decisionIntervalSeconds: 5, eventSequence: [], runs: [{ configId: "a" }, { configId: "b" }] as never, limitations: [] },
      strategyComparison: null,
      operationsActive: true,
      demandSurgeApplied: false,
    };
    const progressA = evaluateAutonomyExperiment("aut-autonomous-constellation", context as never);
    expect(progressA.experimentId).toBe("aut-autonomous-constellation");
    expect(progressA.criteria.length).toBeGreaterThan(0);
    expect(progressA.completedCount).toBe(progressA.criteria.filter((criterion) => criterion.complete).length);
    // Tutorial completion must depend on actual activity and runtime state.
    const tutorial = evaluateAutonomyTutorial({ activity, snapshot });
    expect(tutorial.steps).toHaveLength(8);
    expect(tutorial.completed).toBe(false);
    expect(tutorial.steps.find((step) => step.id === "inspect-decision")?.complete).toBe(true);
    expect(tutorial.steps.find((step) => step.id === "resolve-approval")?.complete).toBe(false);
  });

  it("runs isolated design autonomy comparison for a custom draft without changing the draft", () => {
    const station = makeStation({ id: "design-gs", capacityMbps: 600 });
    const satellite = makeSatelliteDefinition("design-sat", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station), capacityMbps: 500 });
    const design: EngineeringDesign = {
      id: "design-test-1",
      name: "Test design",
      description: "Test draft",
      createdAtIso: "2026-01-01T00:00:00.000Z",
      updatedAtIso: "2026-01-01T00:00:00.000Z",
      baseScenarioId: "global-ground-network",
      challengeId: null,
      epochUnixSeconds: EPOCH,
      satellites: [satellite],
      groundStations: [station],
      interSatelliteLinksEnabled: false,
      networkUpdateIntervalSeconds: 1,
      demandByNodeKey: { "ground-station:design-gs": 900 },
      failedLinkIds: [],
      budget: { ...DEFAULT_INFRASTRUCTURE_BUDGET },
      constraints: {
        maxSatellites: 10,
        maxGroundStations: 10,
        maxTotalCost: 100_000,
        minCoverageFraction: null,
        minConnectivityFraction: null,
        minResilienceScore: null,
        requireAllRegionsCovered: false,
        allowedOrbitRegimes: [],
      } as never,
      objectives: {} as never,
      disruptions: [],
      evaluation: {} as never,
    };
    const before = JSON.stringify(design);
    const base = createGlobalGroundNetworkScenario();
    const result = runDesignAutonomyComparison({
      design,
      baseScenario: base,
      options: {
        policyType: "utility-based",
        policyPreset: "resilience-first",
        autonomyLevel: 3,
        cooperative: true,
        includeOperationalCoordination: true,
      },
      durationSimSeconds: 30,
    });
    expect(JSON.stringify(design)).toBe(before);
    expect(result.runs).toHaveLength(2);
    expect(result.runs[0]?.autonomyLevel).toBe(1);
    expect(result.scenarioName).toContain(design.name);
  });
});
