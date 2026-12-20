import { describe, expect, it } from "vitest";
import { SimulationClock } from "@/lib/simulation/core/SimulationClock";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { SimulationOrchestrator } from "@/lib/simulation/core/SimulationOrchestrator";
import { createDemonstrationScenario } from "@/lib/scenarios/demonstrationConstellation";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { createSpaceInitialState, SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import type { SimulationState } from "@/types/simulation";

const FIXED_STEP = 1;

interface TestHarness {
  orchestrator: SimulationOrchestrator;
  clock: SimulationClock;
  engine: SpaceSimulationEngine;
  initialState: SimulationState;
  setNow: (value: number) => void;
}

function createHarness(options: { now?: () => number; snapshotIntervalMs?: number } = {}): TestHarness {
  const scenario = createDemonstrationScenario();
  const config = createSimulationConfig({ scenarioId: scenario.id });
  const clock = new SimulationClock({
    epochUnixSeconds: config.epochUnixSeconds,
    fixedStepSeconds: config.fixedStepSeconds,
    speedMultiplier: config.initialSpeedMultiplier,
    maxRealDeltaSeconds: config.maxRealDeltaSeconds,
    maxStepsPerAdvance: config.maxStepsPerAdvance,
  });
  const initialState = createSpaceInitialState(
    { id: scenario.id, satellites: scenario.satellites, groundStations: scenario.groundStations },
    config,
  );
  const engine = new SpaceSimulationEngine();

  let currentNow = 0;
  const now = options.now ?? (() => currentNow);
  const orchestrator = new SimulationOrchestrator({
    clock,
    engine,
    initialState,
    snapshotIntervalMs: options.snapshotIntervalMs ?? 100,
    now,
  });

  return {
    orchestrator,
    clock,
    engine,
    initialState,
    setNow: (value: number) => {
      currentNow = value;
    },
  };
}

describe("SimulationOrchestrator initialization and state overlay", () => {
  it("initializes the engine and overlays clock fields onto engine state", () => {
    const { orchestrator, initialState } = createHarness();
    const state = orchestrator.getState();

    expect(state.simulationTimeSeconds).toBe(0);
    expect(state.running).toBe(false);
    expect(state.timeAcceleration).toBe(60);
    expect(state.satellites).toEqual(initialState.satellites);
    expect(state.scenarioId).toBe("demonstration-constellation");
    expect(state.activeDisruptions).toEqual([]);
    expect(orchestrator.engine.getState().satellites).toHaveLength(12);
  });

  it("reflects clock speed changes and running state in the next snapshot", () => {
    const { orchestrator, clock } = createHarness();
    clock.start();
    clock.setSpeed(300);
    const state = orchestrator.getState();
    expect(state.running).toBe(true);
    expect(state.timeAcceleration).toBe(300);
    // Clock-owned time is taken from the clock, not the engine's older state.
    expect(state.simulationTimeSeconds).toBe(clock.timeSeconds);
  });

  it("rejects an invalid snapshot interval", () => {
    const scenario = createDemonstrationScenario();
    const config = createSimulationConfig({ scenarioId: scenario.id });
    const clock = new SimulationClock();
    const engine = new SpaceSimulationEngine();
    const initialState = createSpaceInitialState(
      { id: scenario.id, satellites: scenario.satellites, groundStations: scenario.groundStations },
      config,
    );
    expect(
      () =>
        new SimulationOrchestrator({
          clock,
          engine,
          initialState,
          snapshotIntervalMs: -1,
        }),
    ).toThrow(RangeError);
  });
});

describe("SimulationOrchestrator advance", () => {
  it("does nothing while paused", () => {
    const { orchestrator } = createHarness();
    const before = orchestrator.getState();
    const result = orchestrator.advance(0.25);
    expect(result).toEqual({ stepsExecuted: 0, snapshot: null });
    expect(orchestrator.getState()).toEqual(before);
    expect(orchestrator.engine.getState().simulationTimeSeconds).toBe(0);
  });

  it("runs the engine once per fixed clock step and propagates satellites", () => {
    const { orchestrator, clock, engine } = createHarness();
    clock.start();

    // 0.25 real seconds at 60x = 15 simulated seconds = 15 fixed 1 s steps.
    const result = orchestrator.advance(0.25);
    expect(result.stepsExecuted).toBe(15);
    expect(result.snapshot).not.toBeNull();
    expect(engine.getState().simulationTimeSeconds).toBe(15);

    const state = orchestrator.getState();
    expect(state.simulationTimeSeconds).toBe(15);
    expect(state.running).toBe(true);
    for (const satellite of state.satellites) {
      const expected = propagateOrbit(satellite.orbit, state.epochUnixSeconds + 15);
      expect(satellite.positionEciMeters).toEqual(expected.positionEciMeters);
      expect(satellite.velocityEciMetersPerSecond).toEqual(expected.velocityEciMetersPerSecond);
    }
  });

  it("throttles snapshots but still steps the engine on every advance", () => {
    let nowMs = 0;
    const { orchestrator, clock, engine } = createHarness({
      now: () => nowMs,
      snapshotIntervalMs: 100,
    });
    clock.start();

    nowMs = 0;
    const first = orchestrator.advance(0.1); // 6 steps, snapshot due at 0 - (-Infinity)
    expect(first.stepsExecuted).toBe(6);
    expect(first.snapshot?.simulationTimeSeconds).toBe(6);

    nowMs = 50;
    const second = orchestrator.advance(0.1); // 6 more steps, inside the 100 ms window
    expect(second.stepsExecuted).toBe(6);
    expect(second.snapshot).toBeNull();
    expect(engine.getState().simulationTimeSeconds).toBe(12);
    expect(orchestrator.getState().simulationTimeSeconds).toBe(12);

    nowMs = 99;
    const third = orchestrator.advance(0.1);
    expect(third.stepsExecuted).toBe(6);
    expect(third.snapshot).toBeNull();
    expect(engine.getState().simulationTimeSeconds).toBe(18);

    nowMs = 100;
    const fourth = orchestrator.advance(0.1);
    expect(fourth.stepsExecuted).toBe(6);
    expect(fourth.snapshot?.simulationTimeSeconds).toBe(24);
    const firstSatellite = fourth.snapshot?.satellites[0];
    if (firstSatellite === undefined || fourth.snapshot === null) {
      throw new Error("expected a snapshot with satellites");
    }
    expect(firstSatellite.positionEciMeters).toEqual(
      propagateOrbit(firstSatellite.orbit, fourth.snapshot.epochUnixSeconds + 24).positionEciMeters,
    );
  });

  it("returns no snapshot when no fixed step is due", () => {
    const { orchestrator, clock } = createHarness();
    clock.start();

    // Speed 60, fixed step 1: 0.01 s real produces 0.6 simulated seconds.
    clock.setSpeed(60);
    const result = orchestrator.advance(0.01);
    expect(result).toEqual({ stepsExecuted: 0, snapshot: null });
    expect(orchestrator.getState().simulationTimeSeconds).toBe(0);
  });

  it("progresses only at the rate selected for future time", () => {
    const { orchestrator, clock } = createHarness();
    clock.start();
    expect(orchestrator.advance(0.1).stepsExecuted).toBe(6);

    clock.setSpeed(300);
    expect(orchestrator.advance(0.1).stepsExecuted).toBe(30);
    expect(orchestrator.getState().simulationTimeSeconds).toBe(36);
    expect(orchestrator.getState().timeAcceleration).toBe(300);
  });
});

describe("SimulationOrchestrator manual stepping and reset", () => {
  it("steps clock and engine by one fixed step while paused", () => {
    const { orchestrator } = createHarness();

    const state = orchestrator.stepOnce();
    expect(state.simulationTimeSeconds).toBe(FIXED_STEP);
    expect(state.running).toBe(false);
    expect(orchestrator.clock.stepsExecuted).toBe(1);
    expect(orchestrator.engine.getState().simulationTimeSeconds).toBe(FIXED_STEP);

    const satellite = state.satellites[0];
    if (satellite === undefined) {
      throw new Error("missing satellite");
    }
    const expected = propagateOrbit(satellite.orbit, state.epochUnixSeconds + FIXED_STEP);
    expect(satellite.positionEciMeters).toEqual(expected.positionEciMeters);

    // Stepping does not start the clock: a real-time advance does nothing.
    expect(orchestrator.advance(0.25).stepsExecuted).toBe(0);
  });

  it("resets clock and engine to the initial state, keeping the selected speed", () => {
    const { orchestrator, clock } = createHarness();
    clock.start();
    clock.setSpeed(300);
    orchestrator.advance(0.25);
    orchestrator.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId: "demo-sat-01" },
        { id: "evt-0001", occurredAtSimSeconds: 75 },
      ),
    );
    expect(orchestrator.getState().activeDisruptions).toHaveLength(1);

    const resetState = orchestrator.reset();
    expect(resetState.simulationTimeSeconds).toBe(0);
    expect(resetState.running).toBe(false);
    expect(resetState.timeAcceleration).toBe(300);
    expect(resetState.activeDisruptions).toEqual([]);
    expect(resetState.satellites.every((satellite) => satellite.status === "operational")).toBe(true);
    expect(orchestrator.engine.getState().simulationTimeSeconds).toBe(0);
    expect(orchestrator.clock.pendingSimulatedSeconds).toBe(0);
    expect(orchestrator.clock.stepsExecuted).toBe(0);
    expect(orchestrator.advance(0.25)).toEqual({ stepsExecuted: 0, snapshot: null });
  });
});

describe("SimulationOrchestrator events", () => {
  it("applies accepted events immediately and rejects invalid ones without changing state", () => {
    const { orchestrator } = createHarness();
    const before = orchestrator.getState();

    const accepted = orchestrator.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId: "demo-sat-07" },
        { id: "evt-0001", occurredAtSimSeconds: 0 },
      ),
    );
    expect(accepted).toEqual({ accepted: true });
    const after = orchestrator.getState();
    expect(after.satellites.find((satellite) => satellite.id === "demo-sat-07")?.status).toBe("offline");
    expect(after.activeDisruptions).toHaveLength(1);

    const rejected = orchestrator.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId: "does-not-exist" },
        { id: "evt-0002", occurredAtSimSeconds: 0 },
      ),
    );
    expect(rejected.accepted).toBe(false);
    expect(orchestrator.getState()).toEqual(after);
    expect(before.satellites.find((satellite) => satellite.id === "demo-sat-07")?.status).toBe("operational");
  });

  it("keeps moved satellites in motion after being disabled", () => {
    const { orchestrator, clock, initialState } = createHarness();
    orchestrator.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId: "demo-sat-08" },
        { id: "evt-0001", occurredAtSimSeconds: 0 },
      ),
    );
    clock.start();
    const result = orchestrator.advance(0.25);
    const state = result.snapshot;
    expect(state).not.toBeNull();
    if (state === null) {
      return;
    }
    const satellite = state.satellites.find((candidate) => candidate.id === "demo-sat-08");
    if (satellite === undefined) {
      throw new Error("missing disabled satellite");
    }
    expect(satellite.status).toBe("offline");
    expect(satellite.positionEciMeters).not.toEqual(
      initialState.satellites.find((candidate) => candidate.id === "demo-sat-08")?.positionEciMeters,
    );
    const expected = propagateOrbit(
      satellite.orbit,
      state.epochUnixSeconds + state.simulationTimeSeconds,
    );
    expect(satellite.positionEciMeters).toEqual(expected.positionEciMeters);
  });
});

describe("SimulationOrchestrator determinism", () => {
  it("gives identical states for identical real-time totals split differently", () => {
    const coarse = createHarness();
    const fine = createHarness();
    coarse.clock.start();
    fine.clock.start();

    for (let i = 0; i < 4; i += 1) {
      coarse.orchestrator.advance(0.25);
    }
    for (let i = 0; i < 1_000; i += 1) {
      fine.orchestrator.advance(0.001);
    }

    const coarseState = coarse.orchestrator.getState();
    const fineState = fine.orchestrator.getState();
    expect(coarseState.simulationTimeSeconds).toBe(60);
    expect(fineState.simulationTimeSeconds).toBe(60);
    expect(coarseState.satellites).toEqual(fineState.satellites);
    expect(coarseState).toEqual(fineState);
  });
});
