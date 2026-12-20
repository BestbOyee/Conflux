import { describe, expect, it } from "vitest";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import {
  createSpaceInitialState,
  SpaceSimulationEngine,
  type SpaceScenarioInput,
} from "@/lib/simulation/space/SpaceSimulationEngine";
import { createDemonstrationScenario } from "@/lib/scenarios/demonstrationConstellation";
import { DEFAULT_ENVIRONMENT_ID } from "@/lib/simulation/shared/constants";
import { degToRad } from "@/lib/simulation/shared/units";
import type { Satellite, SatelliteDefinition } from "@/types/space";
import type { SimulationState } from "@/types/simulation";

const FIXED_STEP = 1;

function buildScenario() {
  const scenario = createDemonstrationScenario();
  const config = createSimulationConfig({ scenarioId: scenario.id });
  const input: SpaceScenarioInput = {
    id: scenario.id,
    satellites: scenario.satellites,
    groundStations: scenario.groundStations,
  };
  const initialState = createSpaceInitialState(input, config);
  return { scenario, config, input, initialState };
}

function initializedEngine(): { engine: SpaceSimulationEngine; initialState: SimulationState } {
  const { initialState } = buildScenario();
  const engine = new SpaceSimulationEngine();
  engine.initialize(initialState);
  return { engine, initialState };
}

function findSatellite(state: Readonly<SimulationState>, id: string): Satellite {
  const satellite = state.satellites.find((candidate) => candidate.id === id);
  if (satellite === undefined) {
    throw new Error(`Satellite ${id} not found`);
  }
  return satellite;
}

describe("createSpaceInitialState", () => {
  it("builds runtime satellites from definitions at the config epoch", () => {
    const { initialState, config } = buildScenario();
    expect(initialState.scenarioId).toBe("demonstration-constellation");
    expect(initialState.simulationTimeSeconds).toBe(0);
    expect(initialState.epochUnixSeconds).toBe(config.epochUnixSeconds);
    expect(initialState.running).toBe(false);
    expect(initialState.satellites).toHaveLength(12);
    expect(initialState.groundStations).toEqual([]);
    expect(initialState.links).toEqual([]);
    expect(initialState.activeDisruptions).toEqual([]);
    expect(initialState.metrics).toBeNull();

    for (const satellite of initialState.satellites) {
      expect(satellite.status).toBe("operational");
      expect(satellite.currentPowerWh).toBe(satellite.powerCapacityWh);
      const expected = propagateOrbit(satellite.orbit, config.epochUnixSeconds);
      expect(satellite.positionEciMeters).toEqual(expected.positionEciMeters);
      expect(satellite.velocityEciMetersPerSecond).toEqual(expected.velocityEciMetersPerSecond);
      const radius = Math.hypot(
        satellite.positionEciMeters.x,
        satellite.positionEciMeters.y,
        satellite.positionEciMeters.z,
      );
      expect(radius).toBeCloseTo(satellite.orbit.semiMajorAxisMeters, 5);
    }
  });

  it("rejects duplicate satellite ids and invalid definitions", () => {
    const { scenario, config } = buildScenario();
    const first = scenario.satellites[0] as SatelliteDefinition;
    const duplicate: SpaceScenarioInput = {
      id: "duplicate",
      satellites: [first, { ...first, name: "Copy" }],
    };
    expect(() => createSpaceInitialState(duplicate, config)).toThrow(/Duplicate satellite id/);

    const invalid: SpaceScenarioInput = {
      id: "invalid",
      satellites: [{ ...first, id: "bad", communicationRangeMeters: -1 }],
    };
    expect(() => createSpaceInitialState(invalid, config)).toThrow(RangeError);

    const invalidOrbit: SpaceScenarioInput = {
      id: "invalid-orbit",
      satellites: [{ ...first, id: "bad-orbit", orbit: { ...first.orbit, semiMajorAxisMeters: 6_000_000 } }],
    };
    expect(() => createSpaceInitialState(invalidOrbit, config)).toThrow(RangeError);
  });
});

describe("SpaceSimulationEngine stepping", () => {
  it("exposes the space environment id", () => {
    expect(new SpaceSimulationEngine().environmentId).toBe(DEFAULT_ENVIRONMENT_ID);
  });

  it("throws when used before initialize", () => {
    const engine = new SpaceSimulationEngine();
    expect(() => engine.getState()).toThrow(/not initialized/);
    expect(() => engine.step(1)).toThrow(/not initialized/);
    expect(() =>
      engine.dispatchEvent(
        createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-01" }, { id: "e1", occurredAtSimSeconds: 0 }),
      ),
    ).toThrow(/not initialized/);
  });

  it("advances simulated time and recomputes every satellite position analytically", () => {
    const { engine, initialState } = initializedEngine();
    const epoch = initialState.epochUnixSeconds;

    engine.step(FIXED_STEP);
    engine.step(FIXED_STEP);
    engine.step(FIXED_STEP);

    const state = engine.getState();
    expect(state.simulationTimeSeconds).toBe(3);

    for (const satellite of state.satellites) {
      const expected = propagateOrbit(satellite.orbit, epoch + 3);
      expect(satellite.positionEciMeters).toEqual(expected.positionEciMeters);
      expect(satellite.velocityEciMetersPerSecond).toEqual(expected.velocityEciMetersPerSecond);
    }
  });

  it("rejects non-positive or non-finite step durations", () => {
    const { engine } = initializedEngine();
    expect(() => engine.step(0)).toThrow(RangeError);
    expect(() => engine.step(-1)).toThrow(RangeError);
    expect(() => engine.step(Number.NaN)).toThrow(RangeError);
    expect(engine.getState().simulationTimeSeconds).toBe(0);
  });

  it("normalizes a state by recomputing kinematics from orbital elements", () => {
    const { initialState } = buildScenario();
    const corrupted: SimulationState = {
      ...initialState,
      satellites: initialState.satellites.map((satellite) =>
        satellite.id === "demo-sat-01"
          ? { ...satellite, positionEciMeters: { x: 1, y: 2, z: 3 }, status: "offline" }
          : satellite,
      ),
    };

    const engine = new SpaceSimulationEngine();
    engine.initialize(corrupted);
    const state = engine.getState();
    const repaired = findSatellite(state, "demo-sat-01");
    const expected = propagateOrbit(repaired.orbit, state.epochUnixSeconds);
    expect(repaired.positionEciMeters).toEqual(expected.positionEciMeters);
    // Non-kinematic fields are preserved.
    expect(repaired.status).toBe("offline");
  });

  it("returns immutable snapshots that do not change after later steps", () => {
    const { engine } = initializedEngine();
    const before = engine.getState();
    const beforePosition = { ...findSatellite(before, "demo-sat-01").positionEciMeters };

    engine.step(60);

    expect(before.simulationTimeSeconds).toBe(0);
    expect(findSatellite(before, "demo-sat-01").positionEciMeters).toEqual(beforePosition);
    expect(engine.getState()).not.toBe(before);
    expect(engine.getState().simulationTimeSeconds).toBe(60);
  });
});

describe("SpaceSimulationEngine satellite events", () => {
  const T0 = 0;

  it("disables a satellite, marks it offline, moves it on orbit, and records a disruption", () => {
    const { engine } = initializedEngine();
    engine.step(5);

    const outcome = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId: "demo-sat-03", reason: "Planned outage" },
        { id: "evt-0001", occurredAtSimSeconds: 5 },
      ),
    );
    expect(outcome).toEqual({ accepted: true });

    const state = engine.getState();
    const target = findSatellite(state, "demo-sat-03");
    expect(target.status).toBe("offline");
    expect(state.activeDisruptions).toEqual([
      {
        id: "evt-0001",
        kind: "satellite-disabled",
        targetId: "demo-sat-03",
        startedAtSimSeconds: 5,
        description: "Planned outage",
      },
    ]);
    // The satellite is not deleted and still obeys orbital mechanics.
    expect(state.satellites).toHaveLength(12);
    expect(state.simulationTimeSeconds).toBe(5);

    engine.step(1);
    const moved = findSatellite(engine.getState(), "demo-sat-03");
    const expected = propagateOrbit(moved.orbit, state.epochUnixSeconds + 6);
    expect(moved.positionEciMeters).toEqual(expected.positionEciMeters);
    expect(moved.status).toBe("offline");
  });

  it("uses a default disruption description when none is given", () => {
    const { engine } = initializedEngine();
    engine.dispatchEvent(
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-01" }, { id: "evt-0001", occurredAtSimSeconds: T0 }),
    );
    expect(engine.getState().activeDisruptions[0]?.description).toBe("Satellite AURORA-01 disabled.");
  });

  it("rejects disabling an already offline, unknown, or invalid satellite without changing state", () => {
    const { engine } = initializedEngine();
    expect(
      engine.dispatchEvent(
        createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-02" }, { id: "e1", occurredAtSimSeconds: 0 }),
      ),
    ).toEqual({ accepted: true });

    const before = engine.getState();
    const alreadyOffline = engine.dispatchEvent(
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-02" }, { id: "e2", occurredAtSimSeconds: 0 }),
    );
    expect(alreadyOffline.accepted).toBe(false);
    if (!alreadyOffline.accepted) {
      expect(alreadyOffline.reason).toMatch(/already offline/);
    }

    const unknown = engine.dispatchEvent(
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "missing" }, { id: "e3", occurredAtSimSeconds: 0 }),
    );
    expect(unknown.accepted).toBe(false);
    if (!unknown.accepted) {
      expect(unknown.reason).toMatch(/does not exist/);
    }

    const invalid = engine.dispatchEvent(
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "" }, { id: "e4", occurredAtSimSeconds: 0 }),
    );
    expect(invalid.accepted).toBe(false);

    expect(engine.getState()).toBe(before);
  });

  it("re-enables an offline satellite and clears its disruption", () => {
    const { engine } = initializedEngine();
    engine.dispatchEvent(
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-04" }, { id: "e1", occurredAtSimSeconds: 0 }),
    );
    expect(engine.getState().activeDisruptions).toHaveLength(1);

    const outcome = engine.dispatchEvent(
      createSimulationEvent("SATELLITE_ENABLED", { satelliteId: "demo-sat-04" }, { id: "e2", occurredAtSimSeconds: 0 }),
    );
    expect(outcome).toEqual({ accepted: true });
    const state = engine.getState();
    expect(findSatellite(state, "demo-sat-04").status).toBe("operational");
    expect(state.activeDisruptions).toEqual([]);

    const again = engine.dispatchEvent(
      createSimulationEvent("SATELLITE_ENABLED", { satelliteId: "demo-sat-04" }, { id: "e3", occurredAtSimSeconds: 0 }),
    );
    expect(again.accepted).toBe(false);
    if (!again.accepted) {
      expect(again.reason).toMatch(/not offline/);
    }

    const unknown = engine.dispatchEvent(
      createSimulationEvent("SATELLITE_ENABLED", { satelliteId: "missing" }, { id: "e4", occurredAtSimSeconds: 0 }),
    );
    expect(unknown.accepted).toBe(false);
  });

  it("modifies an orbit, recomputes kinematics at the current time, and keeps other satellites unchanged", () => {
    const { engine } = initializedEngine();
    engine.step(30);
    const before = engine.getState();
    const targetBefore = findSatellite(before, "demo-sat-01");
    const otherBefore = findSatellite(before, "demo-sat-02");

    const newOrbit = {
      ...targetBefore.orbit,
      semiMajorAxisMeters: targetBefore.orbit.semiMajorAxisMeters + 250_000,
      raanRad: degToRad(15 + 20),
      eccentricity: 0,
    };
    const outcome = engine.dispatchEvent(
      createSimulationEvent(
        "ORBIT_MODIFIED",
        { satelliteId: "demo-sat-01", orbit: newOrbit },
        { id: "e1", occurredAtSimSeconds: 30 },
      ),
    );
    expect(outcome).toEqual({ accepted: true });

    const after = engine.getState();
    const targetAfter = findSatellite(after, "demo-sat-01");
    expect(targetAfter.orbit).toEqual(newOrbit);
    expect(targetAfter.orbit).not.toBe(newOrbit);
    const expected = propagateOrbit(newOrbit, after.epochUnixSeconds + 30);
    expect(targetAfter.positionEciMeters).toEqual(expected.positionEciMeters);
    expect(targetAfter.velocityEciMetersPerSecond).toEqual(expected.velocityEciMetersPerSecond);
    expect(targetAfter.positionEciMeters).not.toEqual(targetBefore.positionEciMeters);

    const otherAfter = findSatellite(after, "demo-sat-02");
    expect(otherAfter).toEqual(otherBefore);
    // The previous snapshot is unchanged.
    expect(targetBefore.orbit).not.toEqual(newOrbit);
  });

  it("rejects elliptical, invalid, and unknown-target orbit modifications without changing state", () => {
    const { engine } = initializedEngine();
    const before = engine.getState();
    const baseOrbit = findSatellite(before, "demo-sat-01").orbit;

    const elliptical = engine.dispatchEvent(
      createSimulationEvent(
        "ORBIT_MODIFIED",
        { satelliteId: "demo-sat-01", orbit: { ...baseOrbit, eccentricity: 0.2 } },
        { id: "e1", occurredAtSimSeconds: 0 },
      ),
    );
    expect(elliptical.accepted).toBe(false);
    if (!elliptical.accepted) {
      expect(elliptical.reason).toMatch(/Elliptical/);
    }

    const invalid = engine.dispatchEvent(
      createSimulationEvent(
        "ORBIT_MODIFIED",
        { satelliteId: "demo-sat-01", orbit: { ...baseOrbit, semiMajorAxisMeters: 1_000 } },
        { id: "e2", occurredAtSimSeconds: 0 },
      ),
    );
    expect(invalid.accepted).toBe(false);

    const malformed = engine.dispatchEvent({
      id: "e3",
      type: "ORBIT_MODIFIED",
      occurredAtSimSeconds: 0,
      payload: { satelliteId: "demo-sat-01", orbit: null },
    } as unknown as Parameters<SpaceSimulationEngine["dispatchEvent"]>[0]);
    expect(malformed.accepted).toBe(false);

    const unknown = engine.dispatchEvent(
      createSimulationEvent(
        "ORBIT_MODIFIED",
        { satelliteId: "missing", orbit: baseOrbit },
        { id: "e4", occurredAtSimSeconds: 0 },
      ),
    );
    expect(unknown.accepted).toBe(false);

    expect(engine.getState()).toBe(before);
  });

  it("rejects malformed event envelopes and events scheduled for later phases", () => {
    const { engine } = initializedEngine();
    const before = engine.getState();

    expect(engine.dispatchEvent({ type: "SATELLITE_DISABLED" } as unknown as Parameters<SpaceSimulationEngine["dispatchEvent"]>[0])).toEqual({
      accepted: false,
      reason: "Invalid simulation event envelope.",
    });

    const unsupported = [
      createSimulationEvent("GROUND_STATION_DISABLED", { groundStationId: "gs-1" }, { id: "u1", occurredAtSimSeconds: 0 }),
      createSimulationEvent("GROUND_STATION_ENABLED", { groundStationId: "gs-1" }, { id: "u2", occurredAtSimSeconds: 0 }),
      createSimulationEvent("COMMUNICATION_FAILURE", { linkId: "link-1" }, { id: "u3", occurredAtSimSeconds: 0 }),
      createSimulationEvent("POWER_DEPLETED", { satelliteId: "demo-sat-01" }, { id: "u4", occurredAtSimSeconds: 0 }),
      createSimulationEvent(
        "DEMAND_CHANGED",
        { node: { kind: "satellite", id: "demo-sat-01" }, demandMbps: 100 },
        { id: "u5", occurredAtSimSeconds: 0 },
      ),
    ] as const;

    for (const event of unsupported) {
      const outcome = engine.dispatchEvent(event);
      expect(outcome.accepted).toBe(false);
      if (!outcome.accepted) {
        expect(outcome.reason).toMatch(/not supported by the space engine yet/);
      }
    }

    expect(engine.getState()).toBe(before);
  });

  it("keeps independent disruptions and removes only the enabled satellite's disruption", () => {
    const { engine } = initializedEngine();
    engine.dispatchEvent(
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-01" }, { id: "e1", occurredAtSimSeconds: 0 }),
    );
    engine.dispatchEvent(
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-02" }, { id: "e2", occurredAtSimSeconds: 0 }),
    );
    expect(engine.getState().activeDisruptions.map((entry) => entry.targetId)).toEqual([
      "demo-sat-01",
      "demo-sat-02",
    ]);

    engine.dispatchEvent(
      createSimulationEvent("SATELLITE_ENABLED", { satelliteId: "demo-sat-01" }, { id: "e3", occurredAtSimSeconds: 0 }),
    );
    const state = engine.getState();
    expect(findSatellite(state, "demo-sat-01").status).toBe("operational");
    expect(findSatellite(state, "demo-sat-02").status).toBe("offline");
    expect(state.activeDisruptions.map((entry) => entry.targetId)).toEqual(["demo-sat-02"]);
  });
});

describe("SpaceSimulationEngine reset and determinism", () => {
  it("resets to the provided initial state and clears disruptions", () => {
    const { engine, initialState } = initializedEngine();
    engine.step(10);
    engine.dispatchEvent(
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-05" }, { id: "e1", occurredAtSimSeconds: 10 }),
    );

    engine.reset(initialState);
    const state = engine.getState();
    expect(state.simulationTimeSeconds).toBe(0);
    expect(state.activeDisruptions).toEqual([]);
    expect(state.satellites).toEqual(initialState.satellites);
    expect(engine.getState()).not.toBe(initialState);
  });

  it("produces identical states for identical step and event sequences", () => {
    const { engine: first } = initializedEngine();
    const { engine: second } = initializedEngine();

    const events = [
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-06" }, { id: "e1", occurredAtSimSeconds: 2 }),
      createSimulationEvent("SATELLITE_ENABLED", { satelliteId: "demo-sat-06" }, { id: "e2", occurredAtSimSeconds: 5 }),
      createSimulationEvent("SATELLITE_DISABLED", { satelliteId: "demo-sat-11" }, { id: "e3", occurredAtSimSeconds: 5 }),
    ];

    for (const engine of [first, second]) {
      engine.step(2);
      engine.dispatchEvent(events[0] as (typeof events)[number]);
      engine.step(3);
      engine.dispatchEvent(events[1] as (typeof events)[number]);
      engine.dispatchEvent(events[2] as (typeof events)[number]);
      engine.step(120);
    }

    expect(second.getState()).toEqual(first.getState());
  });
});
