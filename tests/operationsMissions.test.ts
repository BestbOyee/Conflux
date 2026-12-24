import { describe, expect, it } from "vitest";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { validateMissionDefinition } from "@/lib/operations/missions/Mission";
import {
  MISSION_TEMPLATES,
  createMissionFromTemplate,
} from "@/lib/operations/missions/MissionTemplates";
import { evaluateAllMissions, evaluateMission } from "@/lib/operations/missions/MissionEvaluator";
import type { OperationsMission } from "@/types/operations";
import { buildEngine, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch, stateOf } from "./phase4Fixtures";

function setupEngine(demandMbps: number) {
  const station = makeStation({ id: "gs-one", capacityMbps: 800 });
  const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station) });
  const { engine } = buildEngine({ satellites: [sat], groundStations: [station] });
  expect(
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_STARTED",
        {
          runId: "ops-mission-test",
          label: "Mission test run",
          durationSimSeconds: 100,
          budgetTotalUnits: 500,
          telemetryIntervalSeconds: 5,
          interSatelliteLinksEnabled: false,
          allocationPolicy: "priority",
          challengeId: null,
        },
        { id: "evt-ops-start", occurredAtSimSeconds: 0 },
      ),
    ),
  ).toEqual({ accepted: true });
  expect(
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_DEMAND_CHANGED",
        { node: { kind: "ground-station", id: "gs-one" }, priority: "general", demandMbps },
        { id: "evt-demand", occurredAtSimSeconds: 0 },
      ),
    ),
  ).toEqual({ accepted: true });
  return engine;
}

function customMission(overrides: Partial<OperationsMission> = {}): OperationsMission {
  const base = createMissionFromTemplate("template-global-communications", {
    missionId: "mission-test",
    startAtSimSeconds: 1,
    durationSimSeconds: 10,
    name: "Quality of service check",
    requiredCommunicationCapacityMbps: 300,
    targetRegion: null,
  });
  if (base === null) throw new Error("template missing");
  return {
    ...base,
    successConditions: [
      {
        id: "success-demand",
        label: "Serve at least 90% of demand",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.9,
        description: "Demand served fraction must stay high.",
      },
      {
        id: "success-uptime",
        label: "Deliver required capacity",
        metric: "missionUptimeFraction",
        operator: ">=",
        threshold: 0.9,
        description: "Served demand must meet required capacity.",
      },
    ],
    failureConditions: [
      {
        id: "failure-unserved",
        label: "Unserved demand too high",
        metric: "averageUnservedDemandMbps",
        operator: ">",
        threshold: 500,
        description: "Large unserved demand fails the mission.",
      },
    ],
    ...overrides,
  };
}

function dispatchMission(engine: ReturnType<typeof setupEngine>, mission: OperationsMission, id = "evt-mission") {
  return engine.dispatchEvent(
    createSimulationEvent(
      "OPERATIONS_MISSION_SET",
      { mission },
      { id, occurredAtSimSeconds: engine.getState().simulationTimeSeconds },
    ),
  );
}

describe("mission templates and validation", () => {
  it("provides the five required templates and creates valid missions from each", () => {
    expect(MISSION_TEMPLATES).toHaveLength(5);
    expect(MISSION_TEMPLATES.map((template) => template.letter)).toEqual(["A", "B", "C", "D", "E"]);
    expect(MISSION_TEMPLATES.map((template) => template.name)).toEqual([
      "Global Communications Support",
      "Emergency Response Network",
      "Scientific Observation Campaign",
      "Critical Infrastructure Continuity",
      "Resource-Constrained Operations",
    ]);
    for (const template of MISSION_TEMPLATES) {
      expect(template.objectives.length).toBeGreaterThan(0);
      expect(template.successConditions.length).toBeGreaterThan(0);
      const mission = createMissionFromTemplate(template.id, {
        missionId: `mission-${template.id}`,
        startAtSimSeconds: 0,
        durationSimSeconds: 3_600,
      });
      expect(mission).not.toBeNull();
      const validation = validateMissionDefinition(mission!);
      expect(validation.valid).toBe(true);
    }
  });

  it("rejects invalid missions and mission events, and removes missions on request", () => {
    const engine = setupEngine(300);
    const mission = customMission();
    expect(dispatchMission(engine, { ...mission, name: "" }, "evt-bad-name").accepted).toBe(false);
    expect(
      dispatchMission(engine, { ...mission, durationSimSeconds: 0 }, "evt-bad-duration").accepted,
    ).toBe(false);
    expect(
      dispatchMission(
        engine,
        {
          ...mission,
          successConditions: [mission.successConditions[0]!, mission.successConditions[0]!],
        },
        "evt-duplicate-conditions",
      ).accepted,
    ).toBe(false);
    expect(stateOf(engine).operations?.missions).toHaveLength(0);

    expect(dispatchMission(engine, mission)).toEqual({ accepted: true });
    expect(stateOf(engine).operations?.missions).toHaveLength(1);
    expect(
      engine.dispatchEvent(
        createSimulationEvent(
          "OPERATIONS_MISSION_REMOVED",
          { missionId: mission.id },
          { id: "evt-remove", occurredAtSimSeconds: 0 },
        ),
      ),
    ).toEqual({ accepted: true });
    expect(stateOf(engine).operations?.missions).toHaveLength(0);
  });
});

describe("mission evaluation from real simulation data", () => {
  it("marks a finished mission successful only when all success conditions are met and no failure condition triggers", () => {
    const engine = setupEngine(300);
    const mission = customMission();
    expect(dispatchMission(engine, mission)).toEqual({ accepted: true });
    for (let i = 0; i < 11; i += 1) engine.step(1);
    const state = stateOf(engine);
    const evaluation = evaluateMission(state, mission);
    expect(evaluation.status).toBe("completed");
    expect(evaluation.finished).toBe(true);
    expect(evaluation.successConditionsMet).toBe(true);
    expect(evaluation.failureConditionsTriggered).toBe(false);
    expect(evaluation.unmetSuccessConditionIds).toEqual([]);
    expect(evaluation.objectiveCompletionFraction).toBe(1);
    expect(evaluation.metrics.demandServedFraction).toBeCloseTo(1, 6);
    expect(evaluation.metrics.missionUptimeFraction).toBeCloseTo(1, 6);
    expect(evaluation.windowSampleCount).toBeGreaterThan(0);
    expect(evaluation.summary).toContain("succeeded");

    // Deterministic: evaluating twice gives identical output.
    expect(JSON.stringify(evaluateMission(state, mission))).toBe(JSON.stringify(evaluation));
    expect(evaluateAllMissions(state)).toEqual([evaluation]);
  });

  it("fails a mission and reports unmet conditions and triggered failures for overloaded capacity", () => {
    const engine = setupEngine(2_000);
    const mission = customMission();
    expect(dispatchMission(engine, mission)).toEqual({ accepted: true });
    for (let i = 0; i < 11; i += 1) engine.step(1);
    const state = stateOf(engine);
    const evaluation = evaluateMission(state, mission);
    expect(evaluation.status).toBe("failed");
    expect(evaluation.finished).toBe(true);
    expect(evaluation.successConditionsMet).toBe(false);
    expect(evaluation.failureConditionsTriggered).toBe(true);
    expect(evaluation.unmetSuccessConditionIds).toEqual(["success-demand"]);
    expect(evaluation.successConditions.find((condition) => condition.conditionId === "success-uptime")?.met).toBe(true);
    expect(evaluation.triggeredFailureConditionIds).toEqual(["failure-unserved"]);
    expect(evaluation.metrics.demandServedFraction).toBeCloseTo(0.4, 4);
    expect(evaluation.metrics.averageUnservedDemandMbps).toBeCloseTo(1_200, 2);
    expect(evaluation.summary).toContain("failed");
    expect(evaluation.summary).toContain("unmet: success-demand");
    expect(evaluation.failureConditions[0]?.met).toBe(true);
    expect(evaluation.objectiveViolationCount).toBe(2);
  });

  it("reports active progress and scheduled future missions without inventing success", () => {
    const engine = setupEngine(300);
    const activeMission = customMission({ id: "mission-active", durationSimSeconds: 20 });
    expect(dispatchMission(engine, activeMission)).toEqual({ accepted: true });
    for (let i = 0; i < 5; i += 1) engine.step(1);
    const activeEvaluation = evaluateMission(stateOf(engine), activeMission);
    expect(activeEvaluation.status).toBe("active");
    expect(activeEvaluation.finished).toBe(false);
    expect(activeEvaluation.successConditionsMet).toBe(true);

    // A mission that has not started yet has no measurable completion fraction.
    const future = customMission({
      id: "mission-future",
      startAtSimSeconds: 50,
      durationSimSeconds: 10,
    });
    expect(dispatchMission(engine, future, "evt-future")).toEqual({ accepted: true });
    const futureEvaluation = evaluateMission(stateOf(engine), future);
    expect(futureEvaluation.status).toBe("scheduled");
    expect(futureEvaluation.finished).toBe(false);
    expect(futureEvaluation.objectiveCompletionFraction).toBeNull();
    expect(futureEvaluation.successConditions.every((condition) => condition.met === null)).toBe(true);
    expect(futureEvaluation.metrics.demandServedFraction).toBeNull();
  });

  it("uses telemetry from the mission window and never relies on a manual completion flag", () => {
    const engine = setupEngine(300);
    const mission = customMission({ startAtSimSeconds: 1, durationSimSeconds: 10 });
    expect(dispatchMission(engine, mission)).toEqual({ accepted: true });
    for (let i = 0; i < 11; i += 1) engine.step(1);
    const finishedState = stateOf(engine);
    const evaluation = evaluateMission(finishedState, mission);
    expect(evaluation.status).toBe("completed");
    // After completion, an overload must not rewrite the already-evaluated window result retroactively.
    engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_DEMAND_CHANGED",
        { node: { kind: "ground-station", id: "gs-one" }, priority: "general", demandMbps: 2_000 },
        { id: "evt-demand-after", occurredAtSimSeconds: finishedState.simulationTimeSeconds },
      ),
    );
    engine.step(1);
    const reEvaluated = evaluateMission(stateOf(engine), mission);
    expect(reEvaluated.metrics.demandServedFraction).toBeCloseTo(1, 6);
  });
});
