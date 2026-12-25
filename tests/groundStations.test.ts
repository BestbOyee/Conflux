import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  EARTH_MEAN_RADIUS_METERS,
  EARTH_SIDEREAL_DAY_SECONDS,
  J2000_UNIX_SECONDS,
  MAX_GROUND_STATION_ALTITUDE_METERS,
  MAX_GROUND_STATION_CAPACITY_MBPS,
  MAX_GROUND_STATION_RANGE_METERS,
  MIN_GROUND_STATION_RANGE_METERS,
} from "@/lib/simulation/shared/constants";
import { degToRad, normalizeAngleRad, wrapLongitudeRad } from "@/lib/simulation/shared/units";
import {
  geodeticToEcef,
  geodeticToEci,
  gmstRadFromUnixSeconds,
} from "@/lib/simulation/space/coordinateTransforms";
import {
  applyGroundStationChanges,
  createConfiguredGroundStation,
  createGroundStationId,
  groundStationEcefMeters,
  groundStationEciMeters,
  groundStationLocalUpEci,
  type GroundStationConfiguration,
} from "@/lib/simulation/space/groundStations";
import {
  GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_ID,
  GLOBAL_GROUND_NETWORK_SCENARIO_ID,
  GLOBAL_GROUND_NETWORK_SCENARIO_NAME,
  createGlobalGroundNetworkScenario,
  createGlobalGroundStations,
} from "@/lib/scenarios/globalGroundNetwork";
import {
  DEMONSTRATION_SCENARIO_ID,
  createDemonstrationScenario,
} from "@/lib/scenarios/demonstrationConstellation";
import { createScenarioById, DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";

function baseConfiguration(overrides: Partial<GroundStationConfiguration> = {}): GroundStationConfiguration {
  return {
    name: "Test Station",
    latitudeRad: 0,
    longitudeRad: 0,
    altitudeMeters: 0,
    minimumElevationRad: degToRad(10),
    communicationRangeMeters: 2_600_000,
    communicationCapacityMbps: 800,
    ...overrides,
  };
}

describe("ground-station geodetic conversion", () => {
  it("places known cardinal locations on the documented ECEF axes", () => {
    const R = EARTH_MEAN_RADIUS_METERS;
    const equatorGreenwich = groundStationEcefMeters(
      createConfiguredGroundStation("gs-1", baseConfiguration({ latitudeRad: 0, longitudeRad: 0 })),
    );
    expect(equatorGreenwich.x).toBeCloseTo(R, 6);
    expect(equatorGreenwich.y).toBeCloseTo(0, 6);
    expect(equatorGreenwich.z).toBeCloseTo(0, 6);

    const equatorEast90 = groundStationEcefMeters(
      createConfiguredGroundStation("gs-2", baseConfiguration({ latitudeRad: 0, longitudeRad: Math.PI / 2 })),
    );
    expect(equatorEast90.x).toBeCloseTo(0, 6);
    expect(equatorEast90.y).toBeCloseTo(R, 6);
    expect(equatorEast90.z).toBeCloseTo(0, 6);

    const northPole = groundStationEcefMeters(
      createConfiguredGroundStation(
        "gs-3",
        baseConfiguration({ latitudeRad: Math.PI / 2, longitudeRad: 1.2 }),
      ),
    );
    expect(northPole.x).toBeCloseTo(0, 6);
    expect(northPole.y).toBeCloseTo(0, 6);
    expect(northPole.z).toBeCloseTo(R, 6);
  });

  it("accounts for station elevation along the local radial direction", () => {
    const altitudeMeters = 5_000;
    const station = createConfiguredGroundStation(
      "gs-elevated",
      baseConfiguration({ latitudeRad: degToRad(40), longitudeRad: degToRad(-105), altitudeMeters }),
    );
    const ecef = groundStationEcefMeters(station);
    expect(Math.hypot(ecef.x, ecef.y, ecef.z)).toBeCloseTo(EARTH_MEAN_RADIUS_METERS + altitudeMeters, 6);
    expect(ecef).toEqual(
      geodeticToEcef({
        latitudeRad: degToRad(40),
        longitudeRad: degToRad(-105),
        altitudeMeters,
      }),
    );

    const up = groundStationLocalUpEci(station, DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS);
    expect(Math.hypot(up.x, up.y, up.z)).toBeCloseTo(1, 12);
    const eci = groundStationEciMeters(station, DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS);
    expect(Math.hypot(eci.x, eci.y, eci.z)).toBeCloseTo(EARTH_MEAN_RADIUS_METERS + altitudeMeters, 6);
  });

  it("uses the shared GMST transform so station ECI positions rotate with Earth", () => {
    const station = createConfiguredGroundStation(
      "gs-rotating",
      baseConfiguration({ latitudeRad: 0, longitudeRad: 0 }),
    );

    const atJ2000 = groundStationEciMeters(station, J2000_UNIX_SECONDS);
    const gmst = gmstRadFromUnixSeconds(J2000_UNIX_SECONDS);
    expect(atJ2000.x).toBeCloseTo(EARTH_MEAN_RADIUS_METERS * Math.cos(gmst), 6);
    expect(atJ2000.y).toBeCloseTo(EARTH_MEAN_RADIUS_METERS * Math.sin(gmst), 6);
    expect(atJ2000.z).toBeCloseTo(0, 6);
    expect(atJ2000).toEqual(
      geodeticToEci(
        { latitudeRad: 0, longitudeRad: 0, altitudeMeters: 0 },
        J2000_UNIX_SECONDS,
      ),
    );

    // One sidereal day later the same geographic point returns to the same ECI direction.
    const nextDay = groundStationEciMeters(station, J2000_UNIX_SECONDS + EARTH_SIDEREAL_DAY_SECONDS);
    expect(nextDay.x).toBeCloseTo(atJ2000.x, 3);
    expect(nextDay.y).toBeCloseTo(atJ2000.y, 3);
    expect(nextDay.z).toBeCloseTo(atJ2000.z, 5);

    // A quarter sidereal day rotates the equatorial station by 90 degrees in ECI.
    const quarterDay = groundStationEciMeters(
      station,
      J2000_UNIX_SECONDS + EARTH_SIDEREAL_DAY_SECONDS / 4,
    );
    expect(quarterDay.x).toBeCloseTo(-atJ2000.y, 5);
    expect(quarterDay.y).toBeCloseTo(atJ2000.x, 5);
  });

  it("uses longitude 90E consistently at an arbitrary simulated time", () => {
    const unixSeconds = DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS + 12_345;
    const station = createConfiguredGroundStation(
      "gs-east",
      baseConfiguration({ latitudeRad: 0, longitudeRad: Math.PI / 2 }),
    );
    const eci = groundStationEciMeters(station, unixSeconds);
    const theta = normalizeAngleRad(gmstRadFromUnixSeconds(unixSeconds) + Math.PI / 2);
    expect(eci.x).toBeCloseTo(EARTH_MEAN_RADIUS_METERS * Math.cos(theta), 6);
    expect(eci.y).toBeCloseTo(EARTH_MEAN_RADIUS_METERS * Math.sin(theta), 6);
    expect(eci.z).toBeCloseTo(0, 6);
  });
});

describe("ground-station validation and edits", () => {
  it("normalizes longitude and trims metadata", () => {
    const station = createConfiguredGroundStation(
      "gs-1",
      baseConfiguration({
        name: "  Pacific Site  ",
        longitudeRad: degToRad(190),
        region: "  Oceania  ",
        country: "  Fiji  ",
      }),
    );
    expect(station.name).toBe("Pacific Site");
    expect(station.longitudeRad).toBeCloseTo(wrapLongitudeRad(degToRad(190)), 12);
    expect(station.region).toBe("Oceania");
    expect(station.country).toBe("Fiji");
    expect(station.status).toBe("operational");
    expect(station.visibleSatelliteIds).toEqual([]);
    expect(station.activeLinkIds).toEqual([]);
  });

  it("rejects out-of-range coordinates and parameters with RangeError", () => {
    expect(() =>
      createConfiguredGroundStation("bad", baseConfiguration({ latitudeRad: degToRad(91) })),
    ).toThrow(RangeError);
    expect(() =>
      createConfiguredGroundStation("bad", baseConfiguration({ latitudeRad: degToRad(-91) })),
    ).toThrow(RangeError);
    expect(() =>
      createConfiguredGroundStation(
        "bad",
        baseConfiguration({ altitudeMeters: MAX_GROUND_STATION_ALTITUDE_METERS + 1 }),
      ),
    ).toThrow(RangeError);
    expect(() =>
      createConfiguredGroundStation(
        "bad",
        baseConfiguration({ minimumElevationRad: degToRad(91) }),
      ),
    ).toThrow(RangeError);
    expect(() =>
      createConfiguredGroundStation(
        "bad",
        baseConfiguration({ communicationRangeMeters: MIN_GROUND_STATION_RANGE_METERS - 1 }),
      ),
    ).toThrow(RangeError);
    expect(() =>
      createConfiguredGroundStation(
        "bad",
        baseConfiguration({ communicationRangeMeters: MAX_GROUND_STATION_RANGE_METERS + 1 }),
      ),
    ).toThrow(RangeError);
    expect(() =>
      createConfiguredGroundStation(
        "bad",
        baseConfiguration({ communicationCapacityMbps: MAX_GROUND_STATION_CAPACITY_MBPS + 1 }),
      ),
    ).toThrow(RangeError);
    expect(() => createConfiguredGroundStation("bad", baseConfiguration({ name: "   " }))).toThrow(
      RangeError,
    );
  });

  it("applies edits while preserving id, status, and runtime network fields", () => {
    const original = createConfiguredGroundStation(
      "gs-edit",
      baseConfiguration({ latitudeRad: degToRad(10), longitudeRad: degToRad(20) }),
    );
    const offlineWithRuntime = {
      ...original,
      status: "offline" as const,
      visibleSatelliteIds: ["sat-1"],
      activeLinkIds: ["link-sg-sat-1-gs-edit"],
    };

    const edited = applyGroundStationChanges(offlineWithRuntime, {
      latitudeRad: degToRad(-23.5),
      longitudeRad: degToRad(190),
      minimumElevationRad: degToRad(15),
      communicationRangeMeters: 3_000_000,
      communicationCapacityMbps: 500,
      region: "South America",
      country: "Chile",
    });

    expect(edited.id).toBe("gs-edit");
    expect(edited.status).toBe("offline");
    expect(edited.latitudeRad).toBeCloseTo(degToRad(-23.5), 12);
    expect(edited.longitudeRad).toBeCloseTo(wrapLongitudeRad(degToRad(190)), 12);
    expect(edited.minimumElevationRad).toBeCloseTo(degToRad(15), 12);
    expect(edited.communicationRangeMeters).toBe(3_000_000);
    expect(edited.communicationCapacityMbps).toBe(500);
    expect(edited.region).toBe("South America");
    expect(edited.country).toBe("Chile");
    expect(edited.visibleSatelliteIds).toEqual(["sat-1"]);
    expect(edited.activeLinkIds).toEqual(["link-sg-sat-1-gs-edit"]);
    // The original object is not mutated.
    expect(original.latitudeRad).toBeCloseTo(degToRad(10), 12);
    expect(original.status).toBe("operational");
  });

  it("rejects invalid edits without clamping", () => {
    const station = createConfiguredGroundStation("gs-edit", baseConfiguration());
    expect(() => applyGroundStationChanges(station, { latitudeRad: degToRad(95) })).toThrow(RangeError);
    expect(() => applyGroundStationChanges(station, { communicationCapacityMbps: 0 })).toThrow(
      RangeError,
    );
    expect(() => applyGroundStationChanges(station, { name: "" })).toThrow(RangeError);
  });

  it("creates deterministic unused station ids", () => {
    expect(createGroundStationId([])).toBe("gs-custom-01");
    expect(createGroundStationId(["gs-custom-01"])).toBe("gs-custom-02");
    expect(createGroundStationId(["gs-custom-01", "gs-custom-03"])).toBe("gs-custom-02");
  });
});

describe("The Global Ground Network scenario", () => {
  it("contains the 12-satellite constellation and six regional stations", () => {
    const scenario = createGlobalGroundNetworkScenario();
    expect(scenario.id).toBe(GLOBAL_GROUND_NETWORK_SCENARIO_ID);
    expect(scenario.name).toBe(GLOBAL_GROUND_NETWORK_SCENARIO_NAME);
    expect(scenario.satellites).toHaveLength(12);
    expect(scenario.groundStations).toHaveLength(6);
    expect(scenario.network?.interSatelliteLinksEnabled).toBe(true);
    expect(scenario.network?.networkUpdateIntervalSeconds).toBe(1);
    expect(scenario.investigationQuestions).toHaveLength(5);

    const regions = scenario.groundStations.map((station) => station.region).sort();
    expect(regions).toEqual(
      ["Africa", "Asia", "Europe", "North America", "Oceania", "South America"].sort(),
    );

    // Continents span the globe rather than clustering in one longitude band.
    const longitudesDeg = scenario.groundStations.map((station) => (station.longitudeRad * 180) / Math.PI);
    const eastMost = Math.max(...longitudesDeg);
    const westMost = Math.min(...longitudesDeg);
    expect(eastMost - westMost).toBeGreaterThan(200);
    expect(scenario.groundStations.every((station) => station.status === "operational")).toBe(true);
    expect(scenario.groundStations.every((station) => station.country !== undefined)).toBe(true);
  });

  it("builds fresh station objects and leaves the demonstration scenario unchanged", () => {
    const first = createGlobalGroundStations();
    const second = createGlobalGroundStations();
    expect(first).not.toBe(second);
    expect(first[0]).not.toBe(second[0]);
    expect(first.map((station) => station.id)).toEqual(second.map((station) => station.id));

    expect(createDemonstrationScenario().groundStations).toEqual([]);
    expect(DEFAULT_SCENARIO_ID).toBe(GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_ID);
    expect(createScenarioById(GLOBAL_GROUND_NETWORK_SCENARIO_ID).groundStations).toHaveLength(6);
    expect(createScenarioById(DEFAULT_SCENARIO_ID).groundStations).toHaveLength(6);
    expect(createScenarioById(DEMONSTRATION_SCENARIO_ID).groundStations).toEqual([]);
    expect(() => createScenarioById("missing")).toThrow(RangeError);
  });
});
