import { describe, expect, it } from "vitest";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { createScheduledOperationsEvent } from "@/lib/operations/core/OperationsEvent";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { kmToMeters } from "@/lib/simulation/shared/units";
import type { OperationsEventType, OperationsScheduledEvent } from "@/types/operations";
import type { SimulationState } from "@/types/simulation";
import { buildEngine, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch, stateOf } from "./phase4Fixtures";

function startOps(engine: ReturnType<typeof buildEngine>["engine"], duration = 3_600): void {
  const result = engine.dispatchEvent(
    createSimulationEvent(
      "OPERATIONS_STARTED",
      {
        runId: "ops-assets-test",
        label: "Assets test run",
        durationSimSeconds: duration,
        budgetTotalUnits: 1_000,
        telemetryIntervalSeconds: 60,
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
  engine: ReturnType<typeof buildEngine>["engine"],
  input: {
    id: string;
    type: OperationsEventType;
    targetId: string;
    targetKind?: "satellite" | "ground-station" | "network";
    atSeconds: number;
    parameters: unknown;
  },
): void {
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
    ),
  );
  expect(result).toEqual({ accepted: true });
}

function step(engine: ReturnType<typeof buildEngine>["engine"], seconds: number): void {
  for (let i = 0; i < seconds; i += 1) engine.step(1);
}

function satellite(state: SimulationState, id: string) {
  const sat = state.satellites.find((entry) => entry.id === id);
  if (sat === undefined) throw new Error(`satellite ${id} missing`);
  return sat;
}

function station(state: SimulationState, id: string) {
  const st = state.groundStations.find((entry) => entry.id === id);
  if (st === undefined) throw new Error(`station ${id} missing`);
  return st;
}

function entry(engine: ReturnType<typeof buildEngine>["engine"], id: string) {
  const found = engine.getState().operations?.schedule.find((item) => item.id === id);
  if (found === undefined) throw new Error(`schedule entry ${id} missing`);
  return found;
}

describe("satellite operations", () => {
  it("changes real infrastructure state, power drain, and links on activation and deactivation", () => {
    const stationOne = makeStation({ id: "gs-one", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationOne) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [stationOne] });
    startOps(engine);
    const initial = stateOf(engine);
    expect(satellite(initial, "sat-one").status).toBe("operational");
    expect(satellite(initial, "sat-one").currentPowerWh).toBe(5_000);
    expect(initial.metrics?.activeLinks ?? 0).toBeGreaterThan(0);

    schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-deactivation",
      targetId: "sat-one",
      atSeconds: 0,
      parameters: { reason: "operator test" },
    });
    step(engine, 1);
    const offline = stateOf(engine);
    expect(satellite(offline, "sat-one").status).toBe("offline");
    expect(offline.metrics?.activeLinks).toBe(0);
    expect(offline.metrics?.operationalSatellites).toBe(0);
    const batteryAtOffline = satellite(offline, "sat-one").currentPowerWh;
    step(engine, 60);
    expect(satellite(stateOf(engine), "sat-one").currentPowerWh).toBe(batteryAtOffline);

    schedule(engine, {
      id: "ops-evt-0002",
      type: "satellite-activation",
      targetId: "sat-one",
      atSeconds: engine.getState().simulationTimeSeconds,
      parameters: { note: "back online" },
    });
    step(engine, 1);
    const online = stateOf(engine);
    expect(satellite(online, "sat-one").status).toBe("operational");
    expect(online.metrics?.activeLinks ?? 0).toBeGreaterThan(0);
    const batteryAtOnline = satellite(online, "sat-one").currentPowerWh;
    step(engine, 10);
    expect(satellite(stateOf(engine), "sat-one").currentPowerWh).toBeLessThan(batteryAtOnline);
  });

  it("schedules satellite maintenance that takes it offline, restores it at completion, and respects concurrency", () => {
    const stationOne = makeStation({ id: "gs-one", capacityMbps: 2_000 });
    const sats = [
      makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationOne) }),
      makeSatelliteDefinition("sat-two", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationOne, 0.02) }),
      makeSatelliteDefinition("sat-three", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationOne, 0.03) }),
    ];
    const { engine } = buildEngine({ satellites: sats, groundStations: [stationOne] });
    startOps(engine);
    schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-maintenance",
      targetId: "sat-one",
      atSeconds: 0,
      parameters: { durationSeconds: 10 },
    });
    schedule(engine, {
      id: "ops-evt-0002",
      type: "satellite-maintenance",
      targetId: "sat-two",
      atSeconds: 0,
      parameters: { durationSeconds: 10 },
    });
    schedule(engine, {
      id: "ops-evt-0003",
      type: "satellite-maintenance",
      targetId: "sat-three",
      atSeconds: 0,
      parameters: { durationSeconds: 10 },
    });
    step(engine, 1);
    const during = stateOf(engine);
    expect(during.operations?.activeMaintenance).toHaveLength(2);
    expect(satellite(during, "sat-one").status).toBe("offline");
    expect(satellite(during, "sat-two").status).toBe("offline");
    expect(satellite(during, "sat-three").status).toBe("operational");
    expect(entry(engine, "ops-evt-0003").status).toBe("failed");
    expect(entry(engine, "ops-evt-0003").failureReason).toContain("Maintenance capacity is full");
    expect(during.operations?.budget.spentUnits).toBe(2);
    expect(entry(engine, "ops-evt-0001").result?.summary).toContain("maintenance");
    expect(entry(engine, "ops-evt-0001-completion").status).toBe("scheduled");

    step(engine, 9);
    expect(stateOf(engine).operations?.activeMaintenance).toHaveLength(0);
    expect(satellite(stateOf(engine), "sat-one").status).toBe("operational");
    expect(satellite(stateOf(engine), "sat-two").status).toBe("operational");
    expect(entry(engine, "ops-evt-0001-completion").status).toBe("completed");
    expect(stateOf(engine).operations?.budget.spentUnits).toBe(2);
  });

  it("applies simplified repositioning with offline duration, energy and budget cost, and changed propagated position", () => {
    const stationOne = makeStation({ id: "gs-one", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationOne) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [stationOne] });
    startOps(engine);
    const initialBattery = satellite(stateOf(engine), "sat-one").currentPowerWh;
    const targetOrbit = {
      semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS + kmToMeters(700),
      eccentricity: 0,
      inclinationRad: (40 * Math.PI) / 180,
      raanRad: sat.orbit.raanRad,
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: sat.orbit.meanAnomalyAtEpochRad,
      epochUnixSeconds: sat.orbit.epochUnixSeconds,
    };
    schedule(engine, {
      id: "ops-evt-0001",
      type: "satellite-repositioning",
      targetId: "sat-one",
      atSeconds: 0,
      parameters: { orbit: targetOrbit, durationSeconds: 60, powerCostWh: 250 },
    });
    step(engine, 1);
    const maneuver = stateOf(engine);
    expect(satellite(maneuver, "sat-one").status).toBe("offline");
    expect(satellite(maneuver, "sat-one").orbit.semiMajorAxisMeters).toBeCloseTo(sat.orbit.semiMajorAxisMeters, 3);
    expect(satellite(maneuver, "sat-one").currentPowerWh).toBeLessThanOrEqual(initialBattery - 250 + 1e-6);
    expect(satellite(maneuver, "sat-one").currentPowerWh).toBeGreaterThan(initialBattery - 251);
    expect(maneuver.operations?.budget.spentUnits).toBe(60);
    expect(entry(engine, "ops-evt-0001-completion").status).toBe("scheduled");
    expect(entry(engine, "ops-evt-0001").result?.effects.length ?? 0).toBeGreaterThan(0);

    step(engine, 59);
    const after = stateOf(engine);
    const moved = satellite(after, "sat-one");
    expect(moved.status).toBe("operational");
    expect(moved.orbit.semiMajorAxisMeters).toBeCloseTo(targetOrbit.semiMajorAxisMeters, 3);
    expect(moved.orbit.inclinationRad).toBeCloseTo(targetOrbit.inclinationRad, 9);
    const propagated = propagateOrbit(moved.orbit, after.epochUnixSeconds + after.simulationTimeSeconds);
    expect(moved.positionEciMeters.x).toBeCloseTo(propagated.positionEciMeters.x, 3);
    expect(moved.positionEciMeters.y).toBeCloseTo(propagated.positionEciMeters.y, 3);
    expect(moved.positionEciMeters.z).toBeCloseTo(propagated.positionEciMeters.z, 3);
    expect(entry(engine, "ops-evt-0001-completion").status).toBe("completed");
  });

  it("depletes satellite power through the scheduler and blocks activation until power is restored", () => {
    const stationOne = makeStation({ id: "gs-one", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationOne) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [stationOne] });
    startOps(engine);
    schedule(engine, {
      id: "ops-evt-0001",
      type: "power-depletion",
      targetId: "sat-one",
      atSeconds: 0,
      parameters: { reason: "battery fault" },
    });
    step(engine, 1);
    const depleted = stateOf(engine);
    expect(satellite(depleted, "sat-one").status).toBe("offline");
    expect(satellite(depleted, "sat-one").currentPowerWh).toBe(0);
    expect(depleted.activeDisruptions.some((item) => item.kind === "power-depleted")).toBe(true);

    schedule(engine, {
      id: "ops-evt-0002",
      type: "satellite-activation",
      targetId: "sat-one",
      atSeconds: engine.getState().simulationTimeSeconds,
      parameters: {},
    });
    step(engine, 1);
    expect(entry(engine, "ops-evt-0002").status).toBe("failed");
    expect(entry(engine, "ops-evt-0002").failureReason).toContain("Restore power first");
    expect(satellite(stateOf(engine), "sat-one").status).toBe("offline");
  });
});

describe("ground-station operations and maintenance", () => {
  it("removes links on station outage and recalculates alternative station paths on restoration", () => {
    const stationA = makeStation({ id: "gs-a", capacityMbps: 800 });
    const stationB = makeStation({ id: "gs-b", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationA) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [stationA, stationB] });
    startOps(engine);
    const before = stateOf(engine);
    expect(before.metrics?.activeLinks).toBe(2);
    expect(before.metrics?.operationalGroundStations).toBe(2);

    schedule(engine, {
      id: "ops-evt-0001",
      type: "ground-station-outage",
      targetKind: "ground-station",
      targetId: "gs-a",
      atSeconds: 0,
      parameters: { reason: "scheduled outage" },
    });
    step(engine, 1);
    const outage = stateOf(engine);
    expect(station(outage, "gs-a").status).toBe("offline");
    expect(station(outage, "gs-b").status).toBe("operational");
    expect(outage.metrics?.activeLinks).toBe(1);
    expect(outage.links.some((link) => link.status === "active" && link.destination.id === "gs-a")).toBe(false);

    schedule(engine, {
      id: "ops-evt-0002",
      type: "ground-station-restoration",
      targetKind: "ground-station",
      targetId: "gs-a",
      atSeconds: engine.getState().simulationTimeSeconds,
      parameters: {},
    });
    step(engine, 1);
    const restored = stateOf(engine);
    expect(station(restored, "gs-a").status).toBe("operational");
    expect(restored.metrics?.activeLinks).toBe(2);
  });

  it("schedules station maintenance with dependency-aware preview, restored capacity, and budget cost", () => {
    const stationA = makeStation({ id: "gs-a", name: "Station A", capacityMbps: 800 });
    const stationB = makeStation({ id: "gs-b", name: "Station B", capacityMbps: 800 });
    const sat = makeSatelliteDefinition("sat-one", { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationA) });
    const { engine } = buildEngine({ satellites: [sat], groundStations: [stationA, stationB] });
    startOps(engine);
    schedule(engine, {
      id: "ops-evt-0001",
      type: "ground-station-maintenance",
      targetKind: "ground-station",
      targetId: "gs-a",
      atSeconds: 0,
      parameters: { durationSeconds: 10 },
    });
    step(engine, 1);
    const during = stateOf(engine);
    expect(station(during, "gs-a").status).toBe("offline");
    expect(station(during, "gs-b").status).toBe("operational");
    expect(during.operations?.activeMaintenance).toHaveLength(1);
    expect(during.metrics?.activeLinks).toBe(1);
    expect(during.operations?.budget.spentUnits).toBe(1);
    expect(entry(engine, "ops-evt-0001").result?.effects.some((text) => text.includes("ground station"))).toBe(true);

    step(engine, 9);
    const after = stateOf(engine);
    expect(station(after, "gs-a").status).toBe("operational");
    expect(after.metrics?.activeLinks).toBe(2);
    expect(entry(engine, "ops-evt-0001-completion").status).toBe("completed");
  });
});
