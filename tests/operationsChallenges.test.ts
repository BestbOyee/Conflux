import { describe, expect, it } from "vitest";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { createSpaceInitialState, SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import {
  OPERATIONS_CHALLENGE_DEFINITIONS,
  evaluateOperationsChallenge,
  getOperationsChallengeDefinition,
} from "@/lib/operations/challenges/operationsChallenges";
import {
  OPERATIONS_SCENARIO_IDS_LIST,
  createScenarioById,
  isOperationsChallengeScenario,
  SCENARIO_SUMMARIES,
} from "@/lib/scenarios/scenarioRegistry";
import { createScheduledOperationsEvent } from "@/lib/operations/core/OperationsEvent";
import type { OperationsChallengeDefinition } from "@/types/operations";
import type { SimulationEvent } from "@/types/simulation";

function scenarioEngine(scenarioId: string) {
  const scenario = createScenarioById(scenarioId);
  const config = createSimulationConfig({
    ...(scenario.simulationConfigOverrides ?? {}),
    scenarioId: scenario.id,
  });
  const initialState = createSpaceInitialState(
    {
      id: scenario.id,
      satellites: scenario.satellites,
      groundStations: scenario.groundStations,
      demandByNodeKey: scenario.initialDemandByNodeKey,
      failedLinkIds: scenario.initialFailedLinkIds,
      initialSatelliteStatusBySatelliteId: scenario.initialSatelliteStatusBySatelliteId,
      operationsSetup: scenario.operationsSetup ?? null,
      scenarioRun: null,
    },
    config,
  );
  const engine = new SpaceSimulationEngine({
    interSatelliteLinksEnabled: scenario.network?.interSatelliteLinksEnabled ?? false,
    networkUpdateIntervalSeconds: scenario.network?.networkUpdateIntervalSeconds,
  });
  engine.initialize(initialState);
  return { engine, scenario, config };
}

function advanceToCompletion(engine: SpaceSimulationEngine, fixedStepSeconds: number, durationSeconds: number): void {
  const steps = Math.ceil(durationSeconds / fixedStepSeconds);
  for (let i = 0; i < steps; i += 1) {
    if (engine.getState().operations?.completed === true) break;
    engine.step(fixedStepSeconds);
  }
}

describe("operations challenge scenarios", () => {
  it("registers four complete challenges with matching scenarios and existing scenarios preserved", () => {
    expect(OPERATIONS_CHALLENGE_DEFINITIONS).toHaveLength(4);
    expect(OPERATIONS_CHALLENGE_DEFINITIONS.map((definition) => definition.id)).toEqual([
      "ops-72h-communications",
      "ops-emergency-activation",
      "ops-maintenance-without-blackout",
      "ops-resource-allocation-crisis",
    ]);
    expect(OPERATIONS_SCENARIO_IDS_LIST).toHaveLength(4);
    for (const definition of OPERATIONS_CHALLENGE_DEFINITIONS) {
      expect(isOperationsChallengeScenario(definition.scenarioId)).toBe(true);
      expect(getOperationsChallengeDefinition(definition.id)).toEqual(definition);
      expect(definition.objective.length).toBeGreaterThan(20);
      expect(definition.initialConditions.length).toBeGreaterThan(0);
      expect(definition.constraints.length).toBeGreaterThan(0);
      expect(definition.criteria.length).toBeGreaterThan(0);
      expect(definition.hints.length).toBeGreaterThan(0);
      expect(definition.debrief.length).toBeGreaterThan(20);
      expect(definition.completionDescription.length).toBeGreaterThan(10);
      for (const criterion of definition.criteria) {
        expect(Number.isFinite(criterion.threshold)).toBe(true);
        expect(criterion.description.length).toBeGreaterThan(0);
      }
      const scenario = createScenarioById(definition.scenarioId);
      expect(scenario.operationsSetup).toBeDefined();
      expect(scenario.operationsChallengeId).toBe(definition.id);
      expect(isOperationsChallengeScenario(scenario.id)).toBe(true);
      expect(SCENARIO_SUMMARIES.some((summary) => summary.id === definition.scenarioId)).toBe(true);
    }
    // Existing scenarios remain available and do not become operations challenges.
    expect(isOperationsChallengeScenario("global-ground-network")).toBe(false);
    expect(createScenarioById("global-ground-network").id).toBe("global-ground-network");
    expect(createScenarioById("global-ground-network").satellites.length).toBeGreaterThan(0);
  });

  it("evaluates challenge state from real telemetry and requires run completion for a final result", () => {
    const { engine } = scenarioEngine(OPERATIONS_CHALLENGE_DEFINITIONS[0]!.scenarioId);
    const initial = engine.getState();
    expect(initial.operations?.challengeId).toBe("ops-72h-communications");
    expect(initial.operations?.schedule.length ?? 0).toBeGreaterThan(0);
    const inProgress = evaluateOperationsChallenge(initial, "ops-72h-communications");
    expect(inProgress).not.toBeNull();
    expect(inProgress?.finished).toBe(false);
    expect(inProgress?.completed).toBe(false);
    expect(inProgress?.criteria.length).toBeGreaterThan(0);
    expect(inProgress?.metCount ?? -1).toBeGreaterThanOrEqual(0);
    expect(inProgress?.criteria.some((criterion) => criterion.observedValue !== null)).toBe(true);
    expect(inProgress?.summary).toContain("In progress");
    expect(evaluateOperationsChallenge(initial, "not-a-challenge")).toBeNull();
  });

  it("completes Challenge 2 through real activation and priority allocation decisions", () => {
    const definition = getOperationsChallengeDefinition("ops-emergency-activation") as OperationsChallengeDefinition;
    const { engine, config } = scenarioEngine(definition.scenarioId);
    const initialState = engine.getState();
    const offlineSatellites = initialState.satellites.filter((satellite) => satellite.status === "offline");
    expect(offlineSatellites.length).toBeGreaterThanOrEqual(6);

    // Activate the offline satellites at T+0 through real scheduled operations events.
    for (const [index, satellite] of offlineSatellites.entries()) {
      const opsEvent = createScheduledOperationsEvent({
        id: `ops-evt-a${index.toString().padStart(3, "0")}`,
        type: "satellite-activation",
        targetKind: "satellite",
        targetId: satellite.id,
        scheduledAtSimSeconds: 0,
        parameters: { note: "Emergency activation" },
      } as never);
      const dispatched = engine.dispatchEvent(
        createSimulationEvent(
          "OPERATIONS_EVENT_SCHEDULED",
          { event: opsEvent },
          { id: `evt-activate-${index}`, occurredAtSimSeconds: 0 },
        ) as SimulationEvent,
      );
      expect(dispatched).toEqual({ accepted: true });
    }
    expect(
      engine.dispatchEvent(
        createSimulationEvent(
          "OPERATIONS_POLICY_CHANGED",
          { policy: "priority" },
          { id: "evt-policy", occurredAtSimSeconds: 0 },
        ),
      ),
    ).toEqual({ accepted: true });
    expect(engine.getState().operations?.allocationPolicy).toBe("priority");

    advanceToCompletion(engine, config.fixedStepSeconds, initialState.operations?.durationSimSeconds ?? 14_400);
    const finalState = engine.getState();
    expect(finalState.operations?.completed).toBe(true);
    expect(finalState.operations?.schedule.some((entry) => entry.status === "failed")).toBe(false);
    expect(finalState.metrics?.operationalSatellites).toBeGreaterThanOrEqual(10);
    const evaluation = evaluateOperationsChallenge(finalState, definition.id);
    expect(evaluation?.finished).toBe(true);
    expect(evaluation?.criteria.find((criterion) => criterion.metric === "operationalSatellitesAtEnd")?.met).toBe(true);
    expect(evaluation?.criteria.find((criterion) => criterion.metric === "emergencyServedFraction")?.met).toBe(true);
    expect(evaluation?.criteria.find((criterion) => criterion.metric === "failedScheduledEventCount")?.met).toBe(true);
    expect(evaluation?.completed).toBe(true);
    expect(evaluation?.summary).toContain("Challenge complete");
    expect(evaluation?.debrief.length).toBeGreaterThan(20);
  });

  it("Challenge 1 baseline fails criteria without operator intervention, showing decisions matter", () => {
    const { engine, config } = scenarioEngine(OPERATIONS_CHALLENGE_DEFINITIONS[0]!.scenarioId);
    const duration = engine.getState().operations?.durationSimSeconds ?? 72 * 3_600;
    advanceToCompletion(engine, config.fixedStepSeconds, duration);
    const evaluation = evaluateOperationsChallenge(engine.getState(), "ops-72h-communications");
    expect(evaluation?.finished).toBe(true);
    expect(evaluation?.completed).toBe(false);
    expect(evaluation?.metCount ?? 0).toBeLessThan(evaluation?.totalCount ?? 0);
    const unmet = evaluation?.criteria.filter((criterion) => !criterion.met).map((criterion) => criterion.metric) ?? [];
    expect(unmet.length).toBeGreaterThan(0);
    expect(unmet.some((metric) => metric === "minSatellitePowerFraction" || metric === "demandServedFraction")).toBe(true);
  });
});
