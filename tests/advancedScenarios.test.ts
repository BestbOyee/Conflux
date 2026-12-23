import { describe, expect, it } from "vitest";
import { act } from "@testing-library/react";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSpaceInitialState, SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import {
  createScenarioRunState,
  resolveScheduledEventDueTime,
  validateScenarioSchedule,
} from "@/lib/simulation/environment/scenarioRun";
import { assessOrbitalCongestion, DEFAULT_ORBITAL_CONGESTION_CONFIG } from "@/lib/simulation/environment/orbitalCongestion";
import {
  ADVANCED_SCENARIO_IDS,
  COMMS_CRISIS_SCENARIO_ID,
  COMPOUND_FAILURE_SCENARIO_ID,
  COMPOUND_FAILURE_STRATEGIC_SATELLITE_ID,
  COMPOUND_FAILURE_GROUND_STATION_ID,
  CONGESTED_ORBIT_SCENARIO_ID,
  SOLAR_STORM_SCENARIO_ID,
} from "@/lib/scenarios/advancedScenarios";
import {
  SCENARIO_SUMMARIES,
  createScenarioById,
  DEFAULT_SCENARIO_ID,
  isAdvancedScenario,
} from "@/lib/scenarios/scenarioRegistry";
import {
  buildScenarioPhaseComparison,
  buildScenarioResults,
  compareScenarioWithConfiguration,
  evaluateScenarioObjectives,
} from "@/lib/scenarios/scenarioEvaluation";
import { configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import { createScenarioStorage } from "@/lib/storage/scenarioStorage";
import { MemoryStorageAdapter } from "@/lib/storage/storageAdapter";
import { useSimulationStore } from "@/store/simulationStore";
import { makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch, stateOf } from "./phase4Fixtures";
import type { ScenarioBuildOptions, SavedScenario } from "@/types/scenarios";
import type { ScenarioScheduledEvent } from "@/types/simulation";

function loadScenario(scenarioId: string, options?: ScenarioBuildOptions): void {
  useSimulationStore.getState().loadScenario(scenarioId, options);
  useSimulationStore.getState().reset();
}

function stepScenario(seconds: number, onStep?: (elapsed: number) => void): void {
  for (let elapsed = 1; elapsed <= seconds; elapsed += 1) {
    useSimulationStore.getState().step();
    onStep?.(elapsed);
  }
}

function currentState() {
  return useSimulationStore.getState().simulationState;
}

describe("advanced scenario registry and initialization", () => {
  it("registers the five advanced scenarios alongside existing scenarios", () => {
    for (const id of ADVANCED_SCENARIO_IDS) {
      expect(isAdvancedScenario(id)).toBe(true);
      expect(SCENARIO_SUMMARIES.some((summary) => summary.id === id)).toBe(true);
      const scenario = createScenarioById(id);
      expect(scenario.advancedScenario).toBeDefined();
      expect(scenario.name.length).toBeGreaterThan(3);
      expect(scenario.advancedScenario!.objectives.length).toBeGreaterThanOrEqual(3);
      expect(scenario.advancedScenario!.schedule.length).toBeGreaterThanOrEqual(1);
      expect(scenario.advancedScenario!.modelAssumptions.length).toBeGreaterThan(0);
      const fresh = createScenarioById(id);
      expect(fresh).toEqual(scenario);
      expect(fresh).not.toBe(scenario);
      expect(() =>
        validateScenarioSchedule(id, scenario.advancedScenario!.schedule, scenario.advancedScenario!.durationSimSeconds),
      ).not.toThrow();
    }
    expect(ADVANCED_SCENARIO_IDS).toHaveLength(5);
  });

  it("initializes each scenario through the store with a scenario run, objectives, and initial state", () => {
    for (const id of ADVANCED_SCENARIO_IDS) {
      loadScenario(id);
      const store = useSimulationStore.getState();
      const state = store.simulationState;
      expect(store.activeScenarioId).toBe(id);
      expect(state.scenarioRun?.scenarioId).toBe(id);
      expect(state.scenarioRun?.completed).toBe(false);
      expect(state.simulationTimeSeconds).toBe(0);
      expect(state.satellites.length).toBe(store.activeScenario.satellites.length);
      expect(state.groundStations.length).toBe(store.activeScenario.groundStations.length);
      expect(state.baselineMetrics).not.toBeNull();
      expect(state.eventHistory).toEqual([]);
      expect(state.environmentalEffects).toEqual([]);
    }

    loadScenario(SOLAR_STORM_SCENARIO_ID);
    expect(currentState().satellites.every((satellite) => satellite.currentPowerWh === 650)).toBe(true);

    loadScenario(COMMS_CRISIS_SCENARIO_ID);
    expect(currentState().groundStations.every((station) => station.communicationCapacityMbps === 300)).toBe(true);

    loadScenario(COMPOUND_FAILURE_SCENARIO_ID);
    expect(currentState().satellites).toHaveLength(12);
    expect(currentState().groundStations).toHaveLength(6);
    expect(currentState().groundStations.every((station) => station.communicationCapacityMbps === 250)).toBe(true);

    loadScenario(CONGESTED_ORBIT_SCENARIO_ID);
    expect(currentState().satellites).toHaveLength(12);
    expect(currentState().scenarioRun?.schedule).toHaveLength(16);
    expect(currentState().scenarioRun?.firedScheduleIds).toEqual([]);
  });

  it("supports configurable orbital populations and rejects invalid configurations", () => {
    const scenario = createScenarioById(CONGESTED_ORBIT_SCENARIO_ID, {
      congestedOrbit: { planeCount: 2, satellitesPerPlane: 3, clusterSatellites: 4 },
    });
    expect(scenario.satellites).toHaveLength(6);
    expect(scenario.advancedScenario?.schedule).toHaveLength(4);

    loadScenario(CONGESTED_ORBIT_SCENARIO_ID, {
      congestedOrbit: { planeCount: 2, satellitesPerPlane: 3, clusterSatellites: 4 },
    });
    expect(currentState().satellites).toHaveLength(6);
    expect(currentState().scenarioRun?.schedule).toHaveLength(4);

    expect(() =>
      createScenarioById(CONGESTED_ORBIT_SCENARIO_ID, { congestedOrbit: { planeCount: 0 } }),
    ).toThrow(RangeError);
    expect(() =>
      createScenarioById(CONGESTED_ORBIT_SCENARIO_ID, { congestedOrbit: { clusterSatellites: 61 } }),
    ).toThrow(RangeError);

    useSimulationStore.getState().loadScenario(CONGESTED_ORBIT_SCENARIO_ID, {
      congestedOrbit: { planeCount: 2, satellitesPerPlane: 3, clusterSatellites: 4 },
    });
    const before = useSimulationStore.getState().activeScenario;
    expect(() =>
      useSimulationStore.getState().loadScenario(CONGESTED_ORBIT_SCENARIO_ID, {
        congestedOrbit: { satellitesPerPlane: 99 },
      }),
    ).toThrow(RangeError);
    expect(useSimulationStore.getState().activeScenario).toBe(before);
  });

  it("keeps existing scenarios unchanged and without scenario run state", () => {
    const existing = createScenarioById(DEFAULT_SCENARIO_ID);
    expect(existing.advancedScenario).toBeUndefined();
    expect(isAdvancedScenario(DEFAULT_SCENARIO_ID)).toBe(false);
    loadScenario(DEFAULT_SCENARIO_ID);
    expect(currentState().scenarioRun).toBeNull();
    useSimulationStore.getState().step();
    expect(currentState().simulationTimeSeconds).toBe(1);
    expect(currentState().metrics?.activeLinks).toBeGreaterThanOrEqual(0);
    expect(buildScenarioResults(currentState(), useSimulationStore.getState().activeScenario)).toBeNull();
  });
});

describe("scheduled event execution", () => {
  const scheduleBase = (entries: ScenarioScheduledEvent[]): ReturnType<typeof createScenarioRunState> =>
    createScenarioRunState({
      scenarioId: "test-scenario",
      schedule: entries,
      durationSimSeconds: 7,
    });

  function buildScheduledEngine(entries: ScenarioScheduledEvent[]) {
    const station = makeStation();
    const satellite = makeSatelliteDefinition("sat-one", {
      meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station),
    });
    const config = createSimulationConfig({ scenarioId: "test-scenario" });
    const initialState = createSpaceInitialState(
      {
        id: "test-scenario",
        satellites: [satellite],
        groundStations: [station],
        scenarioRun: scheduleBase(entries),
      },
      config,
    );
    const engine = new SpaceSimulationEngine();
    engine.initialize(initialState);
    return engine;
  }

  it("fires events on simulated time in deterministic order and honours dependencies", () => {
    const entries: ScenarioScheduledEvent[] = [
      {
        id: "first",
        label: "First",
        kind: "disruption",
        atSimSeconds: 2,
        event: { type: "SATELLITE_DISABLED", payload: { satelliteId: "sat-one" } },
      },
      {
        id: "second",
        label: "Second",
        kind: "recovery",
        afterEventId: "first",
        delaySeconds: 3,
        event: { type: "SATELLITE_ENABLED", payload: { satelliteId: "sat-one" } },
      },
      {
        id: "third",
        label: "Third",
        kind: "intervention",
        atSimSeconds: 4,
        dependsOnEventIds: ["second"],
        event: {
          type: "DEMAND_CHANGED",
          payload: { node: { kind: "satellite", id: "sat-one" }, demandMbps: 200 },
        },
      },
    ];
    const dueThird = resolveScheduledEventDueTime(
      "test-scenario",
      entries[2]!,
      entries,
      [],
    );
    expect(dueThird).toBe(4);

    const engine = buildScheduledEngine(entries);
    engine.step(1);
    expect(stateOf(engine).eventHistory).toHaveLength(0);
    engine.step(1);
    let state = stateOf(engine);
    expect(state.eventHistory.map((record) => record.id)).toEqual(["scenario-test-scenario-first"]);
    expect(state.satellites[0]?.status).toBe("offline");

    engine.step(1);
    engine.step(1);
    state = stateOf(engine);
    expect(state.eventHistory).toHaveLength(1);
    expect(state.satellites[0]?.status).toBe("offline");

    engine.step(1);
    state = stateOf(engine);
    expect(state.eventHistory.map((record) => record.id)).toEqual([
      "scenario-test-scenario-first",
      "scenario-test-scenario-second",
      "scenario-test-scenario-third",
    ]);
    expect(state.eventHistory.map((record) => record.occurredAtSimSeconds)).toEqual([2, 5, 5]);
    expect(state.satellites[0]?.status).toBe("operational");
    expect(state.demandByNodeKey["satellite:sat-one"]).toBe(200);
    expect(state.scenarioRun?.firedScheduleIds).toEqual(["first", "second", "third"]);

    engine.step(1);
    engine.step(1);
    state = stateOf(engine);
    expect(state.scenarioRun?.completed).toBe(true);
    expect(state.scenarioRun?.completedAtSimSeconds).toBe(7);
    expect(state.eventHistory.at(-1)?.eventType).toBe("SCENARIO_COMPLETED");
  });

  it("skips a failed scheduled event and events that depend on it", () => {
    const entries: ScenarioScheduledEvent[] = [
      {
        id: "first",
        label: "First",
        kind: "disruption",
        atSimSeconds: 1,
        event: { type: "SATELLITE_DISABLED", payload: { satelliteId: "sat-one" } },
      },
      {
        id: "invalid",
        label: "Invalid",
        kind: "disruption",
        atSimSeconds: 2,
        event: { type: "SATELLITE_DISABLED", payload: { satelliteId: "missing-satellite" } },
      },
      {
        id: "dependent",
        label: "Dependent",
        kind: "intervention",
        atSimSeconds: 3,
        dependsOnEventIds: ["invalid"],
        event: {
          type: "DEMAND_CHANGED",
          payload: { node: { kind: "satellite", id: "sat-one" }, demandMbps: 300 },
        },
      },
    ];
    const engine = buildScheduledEngine(entries);
    for (let step = 0; step < 7; step += 1) engine.step(1);
    const state = stateOf(engine);
    expect(state.scenarioRun?.skippedScheduleIds).toEqual(["invalid", "dependent"]);
    expect(state.scenarioRun?.firedScheduleIds).toEqual(["first"]);
    expect(state.eventHistory.some((record) => record.id === "scenario-test-scenario-invalid")).toBe(false);
    expect(state.demandByNodeKey["satellite:sat-one"]).toBeUndefined();
    expect(state.scenarioRun?.completed).toBe(true);
  });

  it("validates schedules and rejects duplicate ids, cycles, and unknown references", () => {
    const valid: ScenarioScheduledEvent[] = [
      {
        id: "a",
        label: "A",
        kind: "checkpoint",
        atSimSeconds: 1,
        event: { type: "SATELLITE_DISABLED", payload: { satelliteId: "sat-one" } },
      },
    ];
    expect(() => validateScenarioSchedule("test", valid, 5)).not.toThrow();
    expect(() => validateScenarioSchedule("", valid, 5)).toThrow();
    expect(() => validateScenarioSchedule("test", valid, 0)).toThrow();
    expect(() =>
      validateScenarioSchedule("test", [valid[0]!, { ...valid[0]!, label: "Copy" }], 5),
    ).toThrow(/Duplicate/);
    expect(() =>
      validateScenarioSchedule(
        "test",
        [{ ...valid[0]!, atSimSeconds: undefined }],
        5,
      ),
    ).toThrow(/requires atSimSeconds/);
    expect(() =>
      validateScenarioSchedule(
        "test",
        [{ ...valid[0]!, afterEventId: "missing" }],
        5,
      ),
    ).toThrow(/unknown afterEventId/);
    expect(() =>
      validateScenarioSchedule(
        "test",
        [
          { ...valid[0]!, id: "x", atSimSeconds: undefined, afterEventId: "y" },
          { ...valid[0]!, id: "y", atSimSeconds: undefined, afterEventId: "x" },
        ],
        5,
      ),
    ).toThrow(/cycle/);
    expect(() =>
      validateScenarioSchedule(
        "test",
        [{ ...valid[0]!, dependsOnEventIds: ["missing"] }],
        5,
      ),
    ).toThrow(/unknown dependency/);
  });
});

describe("four advanced scenarios from initialization to completion", () => {
  it("completes The Solar Storm with degradation, power reserve change, recovery, and objectives achieved", () => {
    loadScenario(SOLAR_STORM_SCENARIO_ID);
    const scenario = useSimulationStore.getState().activeScenario;
    const initialPower = currentState().satellites.map((satellite) => satellite.currentPowerWh);
    let peakDegradedSatellites = 0;
    let peakDegradedLinks = 0;
    stepScenario(scenario.advancedScenario!.durationSimSeconds, () => {
      const state = currentState();
      peakDegradedSatellites = Math.max(
        peakDegradedSatellites,
        state.satellites.filter((satellite) => satellite.status === "degraded").length,
      );
      peakDegradedLinks = Math.max(peakDegradedLinks, state.metrics?.degradedLinks ?? 0);
    });

    const state = currentState();
    expect(peakDegradedSatellites).toBe(9);
    expect(peakDegradedLinks).toBeGreaterThan(0);
    expect(state.scenarioRun?.completed).toBe(true);
    expect(state.simulationTimeSeconds).toBe(900);
    expect(state.satellites.filter((satellite) => satellite.status === "degraded")).toHaveLength(0);
    expect(state.environmentalEffects).toEqual([]);
    expect(state.satellites[0]!.currentPowerWh).toBeLessThan(initialPower[0]!);
    expect(state.satellites[0]!.currentPowerWh).toBeGreaterThan(500);
    expect(state.scenarioRun?.recoveredToBaselineAtSimSeconds).toBe(630);

    const results = buildScenarioResults(state, scenario);
    expect(results).not.toBeNull();
    expect(results!.objectives.status).toBe("achieved");
    expect(results!.recovery.recoverySeconds).toBe(600);
    expect(results!.majorDisruptions.length).toBeGreaterThanOrEqual(1);
    expect(results!.objectives.criteriaExplanation.length).toBeGreaterThanOrEqual(4);
    expect(results!.importantBottlenecks).not.toBeNull();
    expect(results!.unservedDemand.finalMbps).toBe(0);
  });

  it("completes The Global Communications Crisis: fails without restoration, succeeds with a user intervention", () => {
    loadScenario(COMMS_CRISIS_SCENARIO_ID);
    const scenario = useSimulationStore.getState().activeScenario;
    let maxUnserved = 0;
    let maxOverloaded = 0;
    let maxDegradedLinks = 0;
    stepScenario(scenario.advancedScenario!.durationSimSeconds, () => {
      const metrics = currentState().metrics;
      if (metrics === null) return;
      maxUnserved = Math.max(maxUnserved, metrics.unservedDemandMbps);
      maxOverloaded = Math.max(maxOverloaded, metrics.overloadedLinkCount);
      maxDegradedLinks = Math.max(maxDegradedLinks, metrics.degradedLinks);
    });
    let state = currentState();
    expect(maxUnserved).toBeGreaterThan(0);
    expect(maxDegradedLinks).toBeGreaterThan(0);
    let results = buildScenarioResults(state, scenario);
    expect(results!.objectives.status).toBe("not-achieved");
    expect(
      results!.objectives.objectives.find((entry) => entry.objective.id === "restore-station")?.met,
    ).toBe(false);
    expect(state.eventHistory.some((record) => record.id === "scenario-advanced-comms-crisis-crisis-station-outage")).toBe(true);
    expect(
      state.eventHistory.map((record) => record.id).filter((id) => id.includes("crisis-interference")),
    ).toContain("scenario-advanced-comms-crisis-crisis-interference");

    // Same scenario with a real user intervention at T+120.
    loadScenario(COMMS_CRISIS_SCENARIO_ID);
    const scenarioWithIntervention = useSimulationStore.getState().activeScenario;
    stepScenario(120);
    const restoreOutcome = useSimulationStore.getState().enableGroundStation("gs-tokyo");
    expect(restoreOutcome).toEqual({ accepted: true });
    const restoreEvent = currentState().eventHistory.at(-1)!;
    expect(restoreEvent.source).toBe("user");
    stepScenario(scenarioWithIntervention.advancedScenario!.durationSimSeconds - 120);

    state = currentState();
    expect(state.scenarioRun?.userInterventionEventIds).toContain(restoreEvent.id);
    expect(state.scenarioRun?.scenarioDisruptionEventIds).toContain(
      "scenario-advanced-comms-crisis-crisis-station-outage",
    );
    expect(state.scenarioRun?.recoveredToBaselineAtSimSeconds).toBe(180);
    results = buildScenarioResults(state, scenarioWithIntervention);
    expect(results!.objectives.status).toBe("achieved");
    expect(results!.userInterventions.some((entry) => entry.eventId === restoreEvent.id)).toBe(true);
    expect(results!.recovery.recoverySeconds).toBe(90);
    expect(results!.lowestObserved.highestUnservedDemandMbps).toBeGreaterThanOrEqual(maxUnserved);
    expect(maxOverloaded).toBeGreaterThanOrEqual(0);
  });

  it("completes The Congested Orbit and lets users relieve density by removing satellites", () => {
    loadScenario(CONGESTED_ORBIT_SCENARIO_ID);
    const scenario = useSimulationStore.getState().activeScenario;
    const advanced = scenario.advancedScenario!;
    stepScenario(advanced.durationSimSeconds);
    let state = currentState();
    expect(state.scenarioRun?.completed).toBe(true);
    expect(state.satellites).toHaveLength(28);
    const assessment = assessOrbitalCongestion(
      state.satellites.map((satellite) => ({ id: satellite.id, orbit: satellite.orbit })),
      advanced.congestion ?? DEFAULT_ORBITAL_CONGESTION_CONFIG,
    );
    expect(assessment.highestDensityPerBillionKm3).toBeGreaterThan(0.09);
    expect(assessment.congestedRegionIds).toContain("shell-700-1000");
    expect(assessment.collisionRiskModeled).toBe(false);

    let evaluation = evaluateScenarioObjectives(state, advanced);
    expect(evaluation.status).toBe("not-achieved");
    expect(
      evaluation.objectives.find((entry) => entry.objective.id === "limit-density")?.met,
    ).toBe(false);

    for (const suffix of ["016", "015", "014", "013"]) {
      expect(useSimulationStore.getState().removeSatellite(`cong-cluster-${suffix}`)).toEqual({
        accepted: true,
      });
    }
    state = currentState();
    expect(state.satellites).toHaveLength(24);
    evaluation = evaluateScenarioObjectives(state, advanced);
    expect(evaluation.objectives.every((entry) => entry.met === true)).toBe(true);
    const results = buildScenarioResults(state, scenario);
    expect(results!.objectives.status).toBe("achieved");

    // Compare alternative orbital arrangements using the existing pure comparison.
    const alternative = configurationFromScenario(scenario);
    alternative.id = "congested-orbit-spread";
    alternative.name = "Spread alternative";
    alternative.satellites = alternative.satellites.slice(0, 10);
    const comparison = compareScenarioWithConfiguration(scenario, alternative, {
      evaluationTimesSeconds: [0],
      disruptionTests: [],
    });
    expect(comparison.equivalentConditions.sameEpoch).toBe(true);
    expect(comparison.equivalentConditions.sameTimes).toBe(true);
    expect(comparison.rows.length).toBeGreaterThan(10);
    expect(comparison.differences.removedSatelliteIds.length).toBeGreaterThan(0);
  });

  it("completes The Compound Failure with combined disruptions, recovery, and comparison", () => {
    loadScenario(COMPOUND_FAILURE_SCENARIO_ID);
    const scenario = useSimulationStore.getState().activeScenario;
    const advanced = scenario.advancedScenario!;
    let minGroundReachable = 99;
    let maxUnserved = 0;
    stepScenario(advanced.durationSimSeconds, () => {
      const metrics = currentState().metrics;
      if (metrics === null) return;
      minGroundReachable = Math.min(minGroundReachable, metrics.groundReachableSatellites);
      maxUnserved = Math.max(maxUnserved, metrics.unservedDemandMbps);
    });
    let state = currentState();
    expect(state.scenarioRun?.completed).toBe(true);
    const ids = state.eventHistory.map((record) => record.id);
    expect(ids).toEqual([
      "scenario-advanced-compound-failure-compound-satellite-outage",
      "scenario-advanced-compound-failure-compound-station-outage",
      "scenario-advanced-compound-failure-compound-demand-surge",
      "auto-demand-surge-ended-compound-demand",
      "auto-scenario-completed-advanced-compound-failure",
    ]);
    expect(state.eventHistory.map((record) => record.occurredAtSimSeconds)).toEqual([30, 70, 110, 200, 260]);
    expect(minGroundReachable).toBe(0);
    expect(maxUnserved).toBeGreaterThan(0);
    let results = buildScenarioResults(state, scenario);
    expect(results!.objectives.status).toBe("not-achieved");
    expect(
      results!.objectives.objectives.find((entry) => entry.objective.id === "restore-links")?.met,
    ).toBe(false);

    // Restore both failures as user interventions.
    loadScenario(COMPOUND_FAILURE_SCENARIO_ID);
    stepScenario(120);
    expect(
      useSimulationStore.getState().enableSatellite(COMPOUND_FAILURE_STRATEGIC_SATELLITE_ID),
    ).toEqual({ accepted: true });
    expect(
      useSimulationStore.getState().enableGroundStation(COMPOUND_FAILURE_GROUND_STATION_ID),
    ).toEqual({ accepted: true });
    stepScenario(advanced.durationSimSeconds - 120);
    state = currentState();
    expect(state.scenarioRun?.recoveredToBaselineAtSimSeconds).toBe(200);
    expect(state.scenarioRun?.userInterventionEventIds).toHaveLength(2);
    results = buildScenarioResults(state, scenario);
    expect(results!.objectives.status).toBe("achieved");
    expect(results!.userInterventions).toHaveLength(2);
    expect(results!.lowestObserved.lowestGroundReachableSatellites).toBe(0);
    expect(results!.disconnectedInfrastructure.connectedComponents).toBeGreaterThan(0);

    const phase = buildScenarioPhaseComparison(state);
    expect(phase).not.toBeNull();
    expect(phase!.comparingEquivalentConditions).toBe(false);
    expect(phase!.explanation).toMatch(/not equivalent|different simulated time/i);
    expect(phase!.rows).toHaveLength(6);
  });

  it("stops at the exact completion boundary during high-speed continuous advance", () => {
    loadScenario(COMMS_CRISIS_SCENARIO_ID);
    const scenario = useSimulationStore.getState().activeScenario;
    useSimulationStore.getState().setSpeed(1800);
    useSimulationStore.getState().start();
    for (let frame = 0; frame < 4; frame += 1) {
      act(() => {
        useSimulationStore.getState().advance(0.25);
      });
    }
    const store = useSimulationStore.getState();
    expect(store.activeScenario.id).toBe(scenario.id);
    expect(store.clock.timeSeconds).toBe(300);
    expect(store.simulationState.simulationTimeSeconds).toBe(300);
    expect(store.clockState.timeSeconds).toBe(300);
    expect(store.clockState.running).toBe(false);
    expect(store.simulationState.scenarioRun?.completed).toBe(true);
    expect(store.simulationState.simulationTimeSeconds).toBe(
      scenario.advancedScenario!.durationSimSeconds,
    );
    const stateAtCompletion = store.simulationState;
    const resultsAtCompletion = buildScenarioResults(stateAtCompletion, scenario);

    // Pressing Play or stepping after completion must not drift the results.
    act(() => {
      useSimulationStore.getState().start();
      useSimulationStore.getState().advance(0.25);
      useSimulationStore.getState().step();
    });
    const after = useSimulationStore.getState();
    expect(after.clock.timeSeconds).toBe(300);
    expect(after.clockState.running).toBe(false);
    expect(after.clockState.timeSeconds).toBe(300);
    expect(after.simulationState.simulationTimeSeconds).toBe(300);
    expect(buildScenarioResults(after.simulationState, scenario)).toEqual(resultsAtCompletion);
  });

  it("is deterministic for identical initial conditions and step sequences", () => {
    for (const id of [SOLAR_STORM_SCENARIO_ID, COMMS_CRISIS_SCENARIO_ID]) {
      loadScenario(id);
      const duration = useSimulationStore.getState().activeScenario.advancedScenario!.durationSimSeconds;
      stepScenario(duration);
      const first = currentState();
      loadScenario(id);
      stepScenario(duration);
      const second = currentState();
      expect(second).toEqual(first);
    }
  });
});

describe("scenario isolation, validation, and saved configurations", () => {
  it("does not mutate saved configurations or registry baselines when running scenarios", () => {
    const adapter = new MemoryStorageAdapter();
    const storage = createScenarioStorage(adapter);
    const baseline = createScenarioById(DEFAULT_SCENARIO_ID);
    const saved: SavedScenario = {
      id: "saved-baseline",
      name: "Saved baseline",
      description: "Saved configuration that must not change when scenarios run.",
      createdAtIso: "2026-01-01T00:00:00.000Z",
      simulationConfig: createSimulationConfig({ scenarioId: "saved-baseline" }),
      satellites: baseline.satellites,
      groundStations: baseline.groundStations,
    };
    expect(storage.save(saved)).toBe(true);
    const before = JSON.stringify(storage.get(saved.id));
    const solarBefore = createScenarioById(SOLAR_STORM_SCENARIO_ID);

    loadScenario(SOLAR_STORM_SCENARIO_ID);
    stepScenario(120);
    expect(useSimulationStore.getState().restoreSatellitePower("demo-sat-01")).toEqual({
      accepted: true,
    });
    loadScenario(CONGESTED_ORBIT_SCENARIO_ID);
    stepScenario(40);

    expect(JSON.stringify(storage.get(saved.id))).toBe(before);
    expect(createScenarioById(SOLAR_STORM_SCENARIO_ID)).toEqual(solarBefore);
  });

  it("rejects invalid early power overrides and preserves baseline definitions across engines", () => {
    const scenario = createScenarioById(SOLAR_STORM_SCENARIO_ID);
    const config = createSimulationConfig({ scenarioId: scenario.id });
    expect(() =>
      createSpaceInitialState(
        {
          id: scenario.id,
          satellites: scenario.satellites,
          groundStations: scenario.groundStations,
          initialSatellitePowerWhBySatelliteId: { "demo-sat-01": -1 },
        },
        config,
      ),
    ).toThrow(RangeError);
    expect(() =>
      createSpaceInitialState(
        {
          id: scenario.id,
          satellites: scenario.satellites,
          groundStations: scenario.groundStations,
          initialSatellitePowerWhBySatelliteId: { "missing": 100 },
        },
        config,
      ),
    ).toThrow(RangeError);
    expect(() =>
      createSpaceInitialState(
        {
          id: scenario.id,
          satellites: scenario.satellites,
          groundStations: scenario.groundStations,
          initialSatellitePowerWhBySatelliteId: { "demo-sat-01": 9_999 },
        },
        config,
      ),
    ).toThrow(RangeError);
  });

  it("provides equivalent-condition comparison and explicit phase comparison caveats", () => {
    const scenario = createScenarioById(SOLAR_STORM_SCENARIO_ID);
    const alternative = configurationFromScenario(scenario);
    alternative.groundStations[0]!.communicationCapacityMbps += 200;
    const comparison = compareScenarioWithConfiguration(scenario, alternative, {
      evaluationTimesSeconds: [0],
      disruptionTests: [],
    });
    expect(comparison.equivalentConditions.sameEpoch).toBe(true);
    expect(comparison.equivalentConditions.sameTimes).toBe(true);
    expect(comparison.equivalentConditions.epochUnixSeconds).toBe(scenario.satellites[0]!.orbit.epochUnixSeconds);
    expect(comparison.differences.capacityChanges).toHaveLength(1);

    loadScenario(SOLAR_STORM_SCENARIO_ID);
    stepScenario(60);
    const phase = buildScenarioPhaseComparison(currentState());
    expect(phase!.comparingEquivalentConditions).toBe(false);
    expect(phase!.rows.find((row) => row.key === "unservedDemandMbps")?.extremeLabel).toBe("highest");

    const results = buildScenarioResults(currentState(), useSimulationStore.getState().activeScenario);
    expect(results).not.toBeNull();
    expect(results!.completed).toBe(false);
    expect(results!.objectives.status).toBe("in-progress");
  });

  it("validates scenario objective evaluation against transparent criteria", () => {
    const scenario = createScenarioById(COMPOUND_FAILURE_SCENARIO_ID);
    const advanced = scenario.advancedScenario!;
    loadScenario(COMPOUND_FAILURE_SCENARIO_ID);
    const state = currentState();
    const evaluation = evaluateScenarioObjectives(state, advanced);
    expect(evaluation.status).toBe("in-progress");
    expect(evaluation.objectives.every((entry) => entry.met === false || entry.met === true)).toBe(true);
    expect(evaluation.criteriaExplanation[0]).toContain(">=");
    expect(evaluation.criteriaExplanation[0]).toContain("operationalSatellites");
  });
});
