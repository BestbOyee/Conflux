import { describe, expect, it } from "vitest";
import {
  createDemonstrationScenario,
  DEMONSTRATION_BASE_RAAN_RAD,
  DEMONSTRATION_PLANE_COUNT,
  DEMONSTRATION_PLANES,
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
import { normalizeAngleRad, radToDeg } from "@/lib/simulation/shared/units";
import {
  computeOrbitalPeriodSeconds,
  getCircularOrbitPlaneKey,
} from "@/lib/simulation/space/orbitalMechanics";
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
    expect(second.satellites.map((satellite) => satellite.orbit.semiMajorAxisMeters)).toEqual(
      first.satellites.map((satellite) => satellite.orbit.semiMajorAxisMeters),
    );
    expect(second.satellites.map((satellite) => satellite.orbit.inclinationRad)).toEqual(
      first.satellites.map((satellite) => satellite.orbit.inclinationRad),
    );
  });

  it("defines three planes with different altitudes, inclinations, RAAN, and categories", () => {
    expect(DEMONSTRATION_PLANES).toHaveLength(DEMONSTRATION_PLANE_COUNT);

    const expectedPlanes = [
      { altitudeMeters: 1_200_000, inclinationDeg: 53, raanDeg: 15, category: "communication" },
      { altitudeMeters: 700_000, inclinationDeg: 98, raanDeg: 75, category: "earth-observation" },
      { altitudeMeters: 1_800_000, inclinationDeg: 28.5, raanDeg: 135, category: "weather" },
    ] as const;
    expect(expectedPlanes).toHaveLength(DEMONSTRATION_PLANE_COUNT);

    for (let index = 0; index < expectedPlanes.length; index += 1) {
      const expected = expectedPlanes[index];
      const plane = DEMONSTRATION_PLANES[index];
      if (expected === undefined || plane === undefined) {
        throw new Error("missing demonstration plane");
      }
      expect(plane.altitudeMeters).toBe(expected.altitudeMeters);
      expect(radToDeg(plane.inclinationRad)).toBeCloseTo(expected.inclinationDeg, 9);
      expect(radToDeg(plane.raanRad)).toBeCloseTo(expected.raanDeg, 9);
      expect(plane.category).toBe(expected.category);
    }

    expect(new Set(DEMONSTRATION_PLANES.map((plane) => plane.altitudeMeters)).size).toBe(
      DEMONSTRATION_PLANE_COUNT,
    );
    expect(new Set(DEMONSTRATION_PLANES.map((plane) => plane.inclinationRad)).size).toBe(
      DEMONSTRATION_PLANE_COUNT,
    );
    expect(new Set(DEMONSTRATION_PLANES.map((plane) => plane.raanRad)).size).toBe(
      DEMONSTRATION_PLANE_COUNT,
    );
    expect(new Set(DEMONSTRATION_PLANES.map((plane) => plane.category)).size).toBe(
      DEMONSTRATION_PLANE_COUNT,
    );

    // Different altitudes give different orbital periods.
    const periods = DEMONSTRATION_PLANES.map((plane) =>
      computeOrbitalPeriodSeconds(EARTH_MEAN_RADIUS_METERS + plane.altitudeMeters),
    );
    expect(new Set(periods.map((period) => period.toFixed(6))).size).toBe(DEMONSTRATION_PLANE_COUNT);
  });

  it("builds 12 satellites in 3 planes of 4 satellites each", () => {
    const scenario = createDemonstrationScenario();
    expect(scenario.id).toBe(DEMONSTRATION_SCENARIO_ID);
    expect(scenario.seed).toBe(DEMONSTRATION_SEED);
    expect(scenario.name.length).toBeGreaterThan(0);
    expect(scenario.groundStations).toEqual([]);
    expect(scenario.satellites).toHaveLength(
      DEMONSTRATION_PLANE_COUNT * DEMONSTRATION_SATELLITES_PER_PLANE,
    );

    const ids = new Set<string>();
    for (const satellite of scenario.satellites) {
      expect(ids.has(satellite.id)).toBe(false);
      ids.add(satellite.id);
      expect(satellite.name.length).toBeGreaterThan(0);
      expect(satellite.orbit.eccentricity).toBe(0);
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

    // Every satellite belongs to exactly one plane geometry and shares its
    // plane's altitude, inclination, RAAN, and category.
    const matchedIds = new Set<string>();
    for (const plane of DEMONSTRATION_PLANES) {
      const expectedRadius = EARTH_MEAN_RADIUS_METERS + plane.altitudeMeters;
      const inPlane = scenario.satellites.filter(
        (satellite) =>
          satellite.orbit.semiMajorAxisMeters === expectedRadius &&
          satellite.orbit.inclinationRad === plane.inclinationRad &&
          satellite.orbit.raanRad === plane.raanRad,
      );
      expect(inPlane).toHaveLength(DEMONSTRATION_SATELLITES_PER_PLANE);
      expect(
        new Set(inPlane.map((satellite) => satellite.orbit.meanAnomalyAtEpochRad)).size,
      ).toBe(DEMONSTRATION_SATELLITES_PER_PLANE);
      for (const satellite of inPlane) {
        expect(satellite.category).toBe(plane.category);
        expect(matchedIds.has(satellite.id)).toBe(false);
        matchedIds.add(satellite.id);
      }
    }
    expect(matchedIds.size).toBe(scenario.satellites.length);

    const raanValues = [
      ...new Set(scenario.satellites.map((satellite) => satellite.orbit.raanRad)),
    ].sort((a, b) => a - b);
    expect(raanValues).toHaveLength(DEMONSTRATION_PLANE_COUNT);
    for (let index = 0; index < DEMONSTRATION_PLANE_COUNT; index += 1) {
      const expectedRaan = normalizeAngleRad(
        DEMONSTRATION_BASE_RAAN_RAD + index * DEMONSTRATION_RAAN_STEP_RAD,
      );
      expect(raanValues[index]).toBeCloseTo(expectedRaan, 12);
    }
  });

  it("uses the epoch and seed options", () => {
    const epoch = 1_800_000_000;
    const scenario = createDemonstrationScenario({ epochUnixSeconds: epoch, seed: 42 });
    expect(scenario.seed).toBe(42);
    for (const satellite of scenario.satellites) {
      expect(satellite.orbit.epochUnixSeconds).toBe(epoch);
    }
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

    const planeKeys = new Set(
      state.satellites.map((satellite) => getCircularOrbitPlaneKey(satellite.orbit)),
    );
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
