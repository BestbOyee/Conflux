import { describe, expect, it } from "vitest";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { SimulationClock } from "@/lib/simulation/core/SimulationClock";
import { SimulationOrchestrator } from "@/lib/simulation/core/SimulationOrchestrator";
import { createScheduledOperationsEvent } from "@/lib/operations/core/OperationsEvent";
import type { OperationsEventParametersByType, OperationsEventType, OperationsScheduledEvent } from "@/types/operations";
import type { SimulationEvent } from "@/types/simulation";
import { buildEngine, makeSatelliteDefinition, orbitOverStationAtEpoch, makeStation, stateOf } from "./phase4Fixtures";

const HR = 3_600;

function overheadTwoSatelliteEngine() {
  const station = makeStation({ id: "gs-one", capacityMbps: 2_000 });
  const sats = [
    makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station) }),
    makeSatelliteDefinition("sat-two", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, 0.02) }),
  ];
  const { engine } = buildEngine({ satellites: sats, groundStations: [station] });
  return engine;
}

function startOps(
  engine: ReturnType<typeof overheadTwoSatelliteEngine>,
  overrides: { durationSimSeconds?: number; budgetTotalUnits?: number; telemetryIntervalSeconds?: number } = {},
): void {
  const result = engine.dispatchEvent(
    createSimulationEvent(
      "OPERATIONS_STARTED",
      {
        runId: "ops-scheduler-test",
        label: "Scheduler test run",
        durationSimSeconds: overrides.durationSimSeconds ?? 4 * HR,
        budgetTotalUnits: overrides.budgetTotalUnits ?? 1_000,
        telemetryIntervalSeconds: overrides.telemetryIntervalSeconds ?? 60,
        interSatelliteLinksEnabled: false,
        allocationPolicy: "priority",
        challengeId: null,
      },
      { id: "evt-ops-start", occurredAtSimSeconds: 0 },
    ),
  );
  expect(result).toEqual({ accepted: true });
}

function schedule(
  engine: ReturnType<typeof overheadTwoSatelliteEngine>,
  input: {
    id: string;
    type: OperationsEventType;
    targetId: string;
    targetKind?: "satellite" | "ground-station" | "network";
    atSeconds: number;
    parameters: OperationsEventParametersByType[OperationsEventType];
  },
): { accepted: boolean; event: OperationsScheduledEvent } {
  const event = createScheduledOperationsEvent({
    id: input.id,
    type: input.type,
    targetKind: input.targetKind ?? "satellite",
    targetId: input.targetId,
    scheduledAtSimSeconds: input.atSeconds,
    parameters: input.parameters,
  } as never) as OperationsScheduledEvent;
  const now = engine.getState().simulationTimeSeconds;
  const result = engine.dispatchEvent(
    createSimulationEvent(
      "OPERATIONS_EVENT_SCHEDULED",
      { event },
      { id: `evt-sched-${input.id}`, occurredAtSimSeconds: now },
    ) as SimulationEvent,
  );
  return { accepted: result.accepted, event };
}

function stepFor(engine: ReturnType<typeof overheadTwoSatelliteEngine>, seconds: number): void {
  for (let i = 0; i < seconds; i += 1) engine.step(1);
}

function scheduled(engine: ReturnType<typeof overheadTwoSatelliteEngine>, id: string): OperationsScheduledEvent {
  const entry = engine.getState().operations?.schedule.find((item) => item.id === id);
  if (entry === undefined) throw new Error(`Scheduled event ${id} not found`);
  return entry;
}

describe("operations event scheduler", () => {
  it("executes a future event only at its scheduled simulated time", () => {
    const engine = overheadTwoSatelliteEngine();
    startOps(engine);
    const result = schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-deactivation",
      targetId: "sat-one",
      atSeconds: 5,
      parameters: { reason: "test deactivation" },
    });
    expect(result.accepted).toBe(true);
    expect(scheduled(engine, "ops-evt-0001").status).toBe("scheduled");

    stepFor(engine, 4);
    expect(stateOf(engine).satellites.find((satellite) => satellite.id === "sat-one")?.status).toBe("operational");
    expect(scheduled(engine, "ops-evt-0001").status).toBe("scheduled");
    expect(scheduled(engine, "ops-evt-0001").executedAtSimSeconds).toBeNull();

    engine.step(1);
    const entry = scheduled(engine, "ops-evt-0001");
    expect(entry.status).toBe("completed");
    expect(entry.executedAtSimSeconds).toBe(5);
    expect(entry.result?.summary).toContain("deactivation executed");
    expect(stateOf(engine).satellites.find((satellite) => satellite.id === "sat-one")?.status).toBe("offline");
  });

  it("orders same-time events deterministically by id and never executes them twice", () => {
    const engine = overheadTwoSatelliteEngine();
    startOps(engine);
    // Schedule in reverse id order to prove ordering is by id, not insertion.
    schedule(engine, {
      id: "ops-evt-0002",
      type: "satellite-deactivation",
      targetId: "sat-two",
      atSeconds: 10,
      parameters: { reason: "second" },
    });
    schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-deactivation",
      targetId: "sat-one",
      atSeconds: 10,
      parameters: { reason: "first" },
    });

    for (let i = 0; i < 10; i += 1) engine.step(1);
    const history = engine
      .getState()
      .eventHistory.filter((record) => record.id.startsWith("ops-ops-evt-"))
      .map((record) => record.id);
    expect(history.indexOf("ops-ops-evt-0001")).toBeGreaterThanOrEqual(0);
    expect(history.indexOf("ops-ops-evt-0001")).toBeLessThan(history.indexOf("ops-ops-evt-0002"));

    const first = scheduled(engine, "ops-evt-0001");
    const second = scheduled(engine, "ops-evt-0002");
    expect(first.status).toBe("completed");
    expect(second.status).toBe("completed");
    expect(first.executedAtSimSeconds).toBe(10);
    expect(second.executedAtSimSeconds).toBe(10);

    stepFor(engine, 10);
    const countOne = engine.getState().eventHistory.filter((record) => record.id === "ops-ops-evt-0001").length;
    const countTwo = engine.getState().eventHistory.filter((record) => record.id === "ops-ops-evt-0002").length;
    expect(countOne).toBe(1);
    expect(countTwo).toBe(1);
    expect(scheduled(engine, "ops-evt-0001").executedAtSimSeconds).toBe(10);
  });

  it("rejects malformed events and duplicate schedule ids", () => {
    const engine = overheadTwoSatelliteEngine();
    startOps(engine);
    const before = engine.getState();

    const badTarget = schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-deactivation",
      targetId: "missing-sat",
      atSeconds: 5,
      parameters: { reason: "invalid" },
    });
    expect(badTarget.accepted).toBe(false);

    const badParameters = schedule(engine, {
      id: "ops-evt-0002",
      type: "satellite-maintenance",
      targetId: "sat-one",
      atSeconds: 5,
      parameters: { durationSeconds: -10 },
    });
    expect(badParameters.accepted).toBe(false);

    const past = schedule(engine, {
      id: "ops-evt-0003",
      type: "satellite-deactivation",
      targetId: "sat-one",
      atSeconds: -1,
      parameters: { reason: "past" },
    });
    expect(past.accepted).toBe(false);

    expect(schedule(engine, {
      id: "ops-evt-0004",
      type: "satellite-deactivation",
      targetId: "sat-one",
      atSeconds: 5,
      parameters: { reason: "valid" },
    }).accepted).toBe(true);

    expect(schedule(engine, {
      id: "ops-evt-0004",
      type: "satellite-deactivation",
      targetId: "sat-two",
      atSeconds: 6,
      parameters: { reason: "duplicate id" },
    }).accepted).toBe(false);

    const after = engine.getState();
    expect(after.operations?.schedule).toHaveLength(1);
    expect(before.simulationTimeSeconds).toBe(0);
  });

  it("fails live preconditions at execution without changing infrastructure", () => {
    const engine = overheadTwoSatelliteEngine();
    startOps(engine);
    const result = schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-activation",
      targetId: "sat-one",
      atSeconds: 5,
      parameters: { note: "already online" },
    });
    expect(result.accepted).toBe(true);
    stepFor(engine, 5);
    const entry = scheduled(engine, "ops-evt-0001");
    expect(entry.status).toBe("failed");
    expect(entry.failureReason).toContain("not offline");
    expect(stateOf(engine).satellites.find((satellite) => satellite.id === "sat-one")?.status).toBe("operational");
  });

  it("cancels upcoming events so they never execute", () => {
    const engine = overheadTwoSatelliteEngine();
    startOps(engine);
    schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-deactivation",
      targetId: "sat-one",
      atSeconds: 10,
      parameters: { reason: "to cancel" },
    });
    const cancel = engine.dispatchEvent(
      createSimulationEvent(
        "OPERATIONS_EVENT_CANCELLED",
        { eventId: "ops-evt-0001" },
        { id: "evt-cancel", occurredAtSimSeconds: 2 },
      ),
    );
    expect(cancel).toEqual({ accepted: true });
    expect(scheduled(engine, "ops-evt-0001").status).toBe("cancelled");
    stepFor(engine, 15);
    expect(stateOf(engine).satellites.find((satellite) => satellite.id === "sat-one")?.status).toBe("operational");
    expect(scheduled(engine, "ops-evt-0001").status).toBe("cancelled");
  });

  it("stops simulated time while paused, accelerates with time rate, and auto-pauses at run end", () => {
    const engine = overheadTwoSatelliteEngine();
    startOps(engine, { durationSimSeconds: 120, telemetryIntervalSeconds: 30 });
    schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-deactivation",
      targetId: "sat-one",
      atSeconds: 60,
      parameters: { reason: "mid-run" },
    });
    const clock = new SimulationClock({
      fixedStepSeconds: 1,
      speedMultiplier: 60,
      maxRealDeltaSeconds: 1,
      maxStepsPerAdvance: 1_000,
    });
    const orchestrator = new SimulationOrchestrator({ clock, engine, initialState: engine.getState() });

    // Paused: real time passes, simulated time and scheduled events do not.
    expect(orchestrator.advance(1).stepsExecuted).toBe(0);
    expect(engine.getState().simulationTimeSeconds).toBe(0);
    expect(scheduled(engine, "ops-evt-0001").status).toBe("scheduled");

    clock.start();
    const first = orchestrator.advance(0.5); // 30 simulated seconds at 60x
    expect(first.stepsExecuted).toBe(30);
    expect(engine.getState().simulationTimeSeconds).toBe(30);
    expect(scheduled(engine, "ops-evt-0001").status).toBe("scheduled");

    const second = orchestrator.advance(0.5); // reaches 60 s
    expect(second.stepsExecuted).toBe(30);
    expect(engine.getState().simulationTimeSeconds).toBe(60);
    expect(scheduled(engine, "ops-evt-0001").status).toBe("completed");

    const finish = orchestrator.advance(1); // more than remaining; should stop at 120
    expect(engine.getState().simulationTimeSeconds).toBe(120);
    expect(engine.getState().operations?.completed).toBe(true);
    expect(clock.running).toBe(false);
    expect(finish.stepsExecuted).toBe(60);

    const afterEnd = orchestrator.advance(1);
    expect(afterEnd.stepsExecuted).toBe(0);
    expect(engine.getState().simulationTimeSeconds).toBe(120);
    expect(scheduled(engine, "ops-evt-0001").executedAtSimSeconds).toBe(60);
  });

  it("reset restores the scenario and clears scheduled operational events", () => {
    const engine = overheadTwoSatelliteEngine();
    startOps(engine, { durationSimSeconds: 3_600 });
    const clock = new SimulationClock({ fixedStepSeconds: 1 });
    const orchestrator = new SimulationOrchestrator({ clock, engine, initialState: engine.getState() });
    schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-deactivation",
      targetId: "sat-one",
      atSeconds: 10,
      parameters: { reason: "reset test" },
    });
    stepFor(engine, 1);
    expect(engine.getState().operations?.schedule).toHaveLength(1);

    orchestrator.reset();
    const resetState = engine.getState();
    expect(resetState.simulationTimeSeconds).toBe(0);
    expect(resetState.eventHistory.map((record) => record.id)).toEqual(["evt-ops-start"]);
    expect(resetState.operations?.schedule).toEqual([]);
    expect(resetState.satellites.every((satellite) => satellite.status === "operational")).toBe(true);
  });
});
