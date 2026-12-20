import { describe, expect, it } from "vitest";
import {
  createDemonstrationScenario,
  DEMONSTRATION_ALTITUDE_METERS,
  DEMONSTRATION_BASE_RAAN_RAD,
  DEMONSTRATION_INCLINATION_RAD,
  DEMONSTRATION_PLANE_COUNT,
  DEMONSTRATION_RAAN_STEP_RAD,
  DEMONSTRATION_SATELLITES_PER_PLANE,
  DEMONSTRATION_SCENARIO_ID,
  DEMONSTRATION_SEED,
} from "@/lib/scenarios/demonstrationConstellation";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import {
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  EARTH_MEAN_RADIUS_METERS,
} from "@/lib/simulation/shared/constants";
import { normalizeAngleRad } from "@/lib/simulation/shared/units";
import { getCircularOrbitPlaneKey } from "@/lib/simulation/space/orbitalMechanics";
import { createSpaceInitialState } from "@/lib/simulation/space/SpaceSimulationEngine";

describe("demonstration constellation definition", () => {
  it("is deterministic for the same seed and epoch", () => {
    const first = createDemonstrationScenario();
    const second = createDemonstrationScenario({ seed: DEMONSTRATION_SEED });
    expect(second).toEqual(first);
  });

  it("changes initial phases when the seed changes", () => {
    const first = createDemonstrationScenario({ seed: 1 });
    const second = createDemonstrationScenario({ seed: 2 });
    expect(second.satellites).toHaveLength(first.satellites.length);
    const firstPhases = first.satellites.map((satellite) => satellite.orbit.meanAnomalyAtEpochRad);
    const secondPhases = second.satellites.map((satellite) => satellite.orbit.meanAnomalyAtEpochRad);
    expect(secondPhases).not.toEqual(firstPhases);
    // Plane geometry stays fixed regardless of seed.
    expect(second.satellites.map((satellite) => satellite.orbit.raanRad)).toEqual(
      first.satellites.map((satellite) => satellite.orbit.raanRad),
    );
  });

  it("builds 12 communication satellites in 3 planes of 4 at 1,200 km and 53 degrees", () => {
    const scenario = createDemonstrationScenario();
    expect(scenario.id).toBe(DEMONSTRATION_SCENARIO_ID);
    expect(scenario.seed).toBe(DEMONSTRATION_SEED);
    expect(scenario.name.length).toBeGreaterThan(0);
    expect(scenario.groundStations).toEqual([]);
    expect(scenario.satellites).toHaveLength(
      DEMONSTRATION_PLANE_COUNT * DEMONSTRATION_SATELLITES_PER_PLANE,
    );

    const expectedSemiMajorAxis = EARTH_MEAN_RADIUS_METERS + DEMONSTRATION_ALTITUDE_METERS;
    const ids = new Set<string>();

    for (const satellite of scenario.satellites) {
      expect(ids.has(satellite.id)).toBe(false);
      ids.add(satellite.id);
      expect(satellite.name.length).toBeGreaterThan(0);
      expect(satellite.category).toBe("communication");
      expect(satellite.orbit.semiMajorAxisMeters).toBe(expectedSemiMajorAxis);
      expect(satellite.orbit.eccentricity).toBe(0);
      expect(satellite.orbit.inclinationRad).toBe(DEMONSTRATION_INCLINATION_RAD);
      expect(satellite.orbit.epochUnixSeconds).toBe(DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS);
      expect(satellite.orbit.meanAnomalyAtEpochRad).toBeGreaterThanOrEqual(0);
      expect(satellite.orbit.meanAnomalyAtEpochRad).toBeLessThan(2 * Math.PI);
      expect(satellite.communicationRangeMeters).toBeGreaterThan(0);
      expect(satellite.communicationCapacityMbps).toBeGreaterThan(0);
      expect(satellite.powerCapacityWh).toBeGreaterThan(0);
    }

    expect([...ids].sort()).toEqual(
      Array.from({ length: 12 }, (_, index) => `demo-sat-${(index + 1).toString().padStart(2, "0")}`),
    );

    const raanValues = [...new Set(scenario.satellites.map((satellite) => satellite.orbit.raanRad))].sort(
      (a, b) => a - b,
    );
    const expectedRaans = Array.from({ length: DEMONSTRATION_PLANE_COUNT }, (_, plane) =>
      normalizeAngleRad(DEMONSTRATION_BASE_RAAN_RAD + plane * DEMONSTRATION_RAAN_STEP_RAD),
    ).sort((a, b) => a - b);
    expect(raanValues).toHaveLength(DEMONSTRATION_PLANE_COUNT);
    for (let index = 0; index < expectedRaans.length; index += 1) {
      expect(raanValues[index]).toBeCloseTo(expectedRaans[index] ?? Number.NaN, 12);
    }

    for (const raan of raanValues) {
      const inPlane = scenario.satellites.filter((satellite) => satellite.orbit.raanRad === raan);
      expect(inPlane).toHaveLength(DEMONSTRATION_SATELLITES_PER_PLANE);
      expect(new Set(inPlane.map((satellite) => satellite.orbit.meanAnomalyAtEpochRad)).size).toBe(
        DEMONSTRATION_SATELLITES_PER_PLANE,
      );
    }
  });

  it("uses the epoch and seed options", () => {
    const epoch = 1_800_000_000;
    const scenario = createDemonstrationScenario({ epochUnixSeconds: epoch, seed: 42 });
    expect(scenario.seed).toBe(42);
    for (const satellite of scenario.satellites) {
      expect(satellite.orbit.epochUnixSeconds).toBe(epoch);
    }
    // Different plane phases because the generator uses the seed stream.
    expect(createDemonstrationScenario({ epochUnixSeconds: epoch, seed: 42 })).toEqual(scenario);
  });

  it("loads into the space engine with unique orbital planes and distinct positions", () => {
    const scenario = createDemonstrationScenario();
    const config = createSimulationConfig({ scenarioId: scenario.id });
    const state = createSpaceInitialState(
      { id: scenario.id, satellites: scenario.satellites, groundStations: scenario.groundStations },
      config,
    );
    expect(state.satellites).toHaveLength(12);

    const planeKeys = new Set(state.satellites.map((satellite) => getCircularOrbitPlaneKey(satellite.orbit)));
    expect(planeKeys.size).toBe(DEMONSTRATION_PLANE_COUNT);

    // No two demonstration satellites start at the same position.
    for (let i = 0; i < state.satellites.length; i += 1) {
      for (let j = i + 1; j < state.satellites.length; j += 1) {
        const a = state.satellites[i];
        const b = state.satellites[j];
        if (a === undefined || b === undefined) {
          throw new Error("missing satellite");
        }
        const distance = Math.hypot(
          a.positionEciMeters.x - b.positionEciMeters.x,
          a.positionEciMeters.y - b.positionEciMeters.y,
          a.positionEciMeters.z - b.positionEciMeters.z,
        );
        expect(distance).toBeGreaterThan(100_000);
      }
    }
  });
});
