import { describe, expect, it } from "vitest";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import {
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  EARTH_MEAN_RADIUS_METERS,
} from "@/lib/simulation/shared/constants";
import { degToRad, kmToMeters, normalizeAngleRad } from "@/lib/simulation/shared/units";
import { gmstRadFromUnixSeconds } from "@/lib/simulation/space/coordinateTransforms";
import { createConfiguredGroundStation } from "@/lib/simulation/space/groundStations";
import {
  createSpaceInitialState,
  SpaceSimulationEngine,
  type SpaceScenarioInput,
  type SpaceSimulationEngineOptions,
} from "@/lib/simulation/space/SpaceSimulationEngine";
import {
  allocateLinkCapacities,
  INTER_SATELLITE_LINK_DEMAND_MBPS,
  SATELLITE_GROUND_LINK_DEMAND_MBPS,
} from "@/lib/simulation/network/capacity";
import {
  analyzeNetworkGraph,
  getSatelliteConnectivitySummary,
} from "@/lib/simulation/network/networkModel";
import { createGlobalGroundNetworkScenario } from "@/lib/scenarios/globalGroundNetwork";
import type { GroundStation, SatelliteDefinition } from "@/types/space";
import type { CommunicationLink, NetworkNodeRef } from "@/types/network";
import type { SimulationEvent, SimulationState } from "@/types/simulation";

const EPOCH = DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS;
const R = EARTH_MEAN_RADIUS_METERS;

function equatorialSatelliteDefinition(
  id: string,
  options: {
    orbitRadiusMeters?: number;
    meanAnomalyAtEpochRad?: number;
    rangeMeters?: number;
    capacityMbps?: number;
  } = {},
): SatelliteDefinition {
  const orbitRadiusMeters = options.orbitRadiusMeters ?? R + kmToMeters(500);
  return {
    id,
    name: id.toUpperCase(),
    category: "communication",
    orbit: {
      semiMajorAxisMeters: orbitRadiusMeters,
      eccentricity: 0,
      inclinationRad: 0,
      raanRad: 0,
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: normalizeAngleRad(options.meanAnomalyAtEpochRad ?? 0),
      epochUnixSeconds: EPOCH,
    },
    communicationRangeMeters: options.rangeMeters ?? kmToMeters(5_000),
    communicationCapacityMbps: options.capacityMbps ?? 1_000,
    powerCapacityWh: 5_000,
    powerConsumptionRateWatts: 240,
    powerGenerationRateWatts: 150,
    operationalPowerThresholdWh: 500,
  };
}

function testStation(overrides: {
  id?: string;
  name?: string;
  latitudeRad?: number;
  longitudeRad?: number;
  minimumElevationRad?: number;
  communicationRangeMeters?: number;
  communicationCapacityMbps?: number;
} = {}): GroundStation {
  return createConfiguredGroundStation(overrides.id ?? "gs-one", {
    name: overrides.name ?? "Station One",
    latitudeRad: overrides.latitudeRad ?? 0,
    longitudeRad: overrides.longitudeRad ?? 0,
    altitudeMeters: 0,
    minimumElevationRad: overrides.minimumElevationRad ?? degToRad(10),
    communicationRangeMeters: overrides.communicationRangeMeters ?? kmToMeters(2_600),
    communicationCapacityMbps: overrides.communicationCapacityMbps ?? 800,
  });
}

function orbitOverStationAtEpoch(station: GroundStation, offsetRad = 0): number {
  // Circular equatorial orbit with RAAN = 0: argument of latitude equals mean anomaly.
  // A satellite directly over a station has ECI right ascension GMST + longitude.
  return normalizeAngleRad(
    gmstRadFromUnixSeconds(EPOCH) + station.longitudeRad + offsetRad,
  );
}

interface TestEngine {
  engine: SpaceSimulationEngine;
  station: GroundStation;
  definition: SatelliteDefinition;
  initialState: SimulationState;
}

function buildEngineWithOneStation(options: {
  engineOptions?: SpaceSimulationEngineOptions;
  phaseOffsetRad?: number;
  station?: GroundStation;
  satellite?: SatelliteDefinition;
} = {}): TestEngine {
  const station = options.station ?? testStation();
  const definition =
    options.satellite ??
    equatorialSatelliteDefinition("sat-one", {
      meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, options.phaseOffsetRad ?? 0),
    });
  const config = createSimulationConfig({ scenarioId: "network-test" });
  const initialState = createSpaceInitialState(
    { id: "network-test", satellites: [definition], groundStations: [station] },
    config,
  );
  const engine = new SpaceSimulationEngine(options.engineOptions);
  engine.initialize(initialState);
  return { engine, station, definition, initialState };
}

function stateOf(engine: SpaceSimulationEngine): SimulationState {
  return engine.getState() as SimulationState;
}

function disableStationEvent(stationId: string, id = "e-station-off"): SimulationEvent {
  return createSimulationEvent(
    "GROUND_STATION_DISABLED",
    { groundStationId: stationId, reason: "Test outage" },
    { id, occurredAtSimSeconds: 0 },
  );
}

describe("dynamic satellite-ground links", () => {
  it("creates a real link at epoch with capacity, utilization, latency, and elevation", () => {
    const { engine } = buildEngineWithOneStation();
    const state = stateOf(engine);

    expect(state.groundStations).toHaveLength(1);
    expect(state.links).toHaveLength(1);
    const [link] = state.links;
    expect(link).toBeDefined();
    if (link === undefined) return;

    expect(link.id).toBe("link-sg-sat-one-gs-one");
    expect(link.type).toBe("satellite-ground");
    expect(link.status).toBe("active");
    expect(link.source).toEqual({ kind: "satellite", id: "sat-one" });
    expect(link.destination).toEqual({ kind: "ground-station", id: "gs-one" });
    expect(link.distanceMeters).toBeCloseTo(kmToMeters(500), 2);
    expect(link.elevationRad).toBeCloseTo(Math.PI / 2, 6);
    expect(link.capacityMbps).toBe(800); // min(satellite 1000, station 800)
    expect(link.allocatedDemandMbps).toBe(SATELLITE_GROUND_LINK_DEMAND_MBPS);
    expect(link.utilization).toBeCloseTo(SATELLITE_GROUND_LINK_DEMAND_MBPS / 800, 10);
    expect(link.remainingCapacityMbps).toBeCloseTo(800 - SATELLITE_GROUND_LINK_DEMAND_MBPS, 10);
    expect(link.latencyMs).toBeCloseTo((link.distanceMeters / 299_792_458) * 1_000, 10);

    const station = state.groundStations[0];
    expect(station?.visibleSatelliteIds).toEqual(["sat-one"]);
    expect(station?.activeLinkIds).toEqual(["link-sg-sat-one-gs-one"]);

    const metrics = state.metrics;
    expect(metrics).not.toBeNull();
    expect(metrics).toMatchObject({
      totalSatellites: 1,
      totalGroundStations: 1,
      operationalSatellites: 1,
      operationalGroundStations: 1,
      activeLinks: 1,
      satelliteGroundLinks: 1,
      interSatelliteLinks: 0,
      connectedComponents: 1,
      isolatedNodes: 0,
      satellitesWithoutGroundConnection: 0,
      reachableOperationalGroundStations: 1,
      averageSatelliteGroundVisibilityFraction: 1,
      networkDensity: 1,
      averageNodeDegree: 1,
      largestComponentSize: 2,
    });
    expect(metrics?.averageLinkUtilization).toBeCloseTo(
      SATELLITE_GROUND_LINK_DEMAND_MBPS / 800,
      10,
    );
  });

  it("removes the link when the satellite moves beyond the station horizon", () => {
    const { engine } = buildEngineWithOneStation();
    expect(stateOf(engine).links).toHaveLength(1);

    let firstInactiveStep: number | null = null;
    for (let step = 1; step <= 600; step += 1) {
      engine.step(1);
      if (firstInactiveStep === null && stateOf(engine).links.length === 0) {
        firstInactiveStep = step;
      }
    }

    // At 500 km and 10 degree minimum elevation the pass lasts roughly 5-6 minutes.
    expect(firstInactiveStep).not.toBeNull();
    expect(firstInactiveStep).toBeGreaterThan(100);
    expect(firstInactiveStep).toBeLessThan(500);

    const state = stateOf(engine);
    expect(state.links).toEqual([]);
    expect(state.groundStations[0]?.visibleSatelliteIds).toEqual([]);
    expect(state.groundStations[0]?.activeLinkIds).toEqual([]);
    expect(state.metrics).toMatchObject({
      activeLinks: 0,
      satelliteGroundLinks: 0,
      interSatelliteLinks: 0,
      connectedComponents: 2,
      isolatedNodes: 2,
      satellitesWithoutGroundConnection: 1,
      reachableOperationalGroundStations: 0,
      averageSatelliteGroundVisibilityFraction: 0,
      networkDensity: 0,
      averageNodeDegree: 0,
      largestComponentSize: 1,
      averageLinkUtilization: 0,
    });
  });

  it("adds the link when a satellite later comes into view", () => {
    // Start half an orbit away from the station, then step until the pass begins.
    const { engine } = buildEngineWithOneStation({ phaseOffsetRad: Math.PI });
    expect(stateOf(engine).links).toEqual([]);
    expect(stateOf(engine).metrics?.activeLinks).toBe(0);

    let appearedAtStep: number | null = null;
    for (let step = 1; step <= 3_500; step += 1) {
      engine.step(1);
      if (appearedAtStep === null && stateOf(engine).links.length === 1) {
        appearedAtStep = step;
      }
    }

    expect(appearedAtStep).not.toBeNull();
    const state = stateOf(engine);
    // The link is present near the end of this loop only if the satellite is
    // still in view; regardless, it must have appeared at some point. Check
    // that the station/network state stayed internally consistent at the end.
    if (state.links.length === 1) {
      expect(state.groundStations[0]?.visibleSatelliteIds).toEqual(["sat-one"]);
      expect(state.metrics?.activeLinks).toBe(1);
    }
  });

  it("updates links immediately when a satellite is disabled and re-enabled", () => {
    const { engine } = buildEngineWithOneStation();
    expect(stateOf(engine).links).toHaveLength(1);

    const disabled = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId: "sat-one", reason: "Maintenance" },
        { id: "e1", occurredAtSimSeconds: 0 },
      ),
    );
    expect(disabled).toEqual({ accepted: true });
    let state = stateOf(engine);
    expect(state.links).toEqual([]);
    expect(state.groundStations[0]?.visibleSatelliteIds).toEqual([]);
    expect(state.groundStations[0]?.activeLinkIds).toEqual([]);
    expect(state.metrics?.operationalSatellites).toBe(0);
    expect(state.metrics?.activeLinks).toBe(0);
    expect(state.activeDisruptions).toHaveLength(1);
    expect(state.activeDisruptions[0]?.kind).toBe("satellite-disabled");

    const enabled = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_ENABLED",
        { satelliteId: "sat-one" },
        { id: "e2", occurredAtSimSeconds: 0 },
      ),
    );
    expect(enabled).toEqual({ accepted: true });
    state = stateOf(engine);
    expect(state.links).toHaveLength(1);
    expect(state.groundStations[0]?.visibleSatelliteIds).toEqual(["sat-one"]);
    expect(state.metrics?.operationalSatellites).toBe(1);
    expect(state.activeDisruptions).toEqual([]);
  });

  it("removes and restores links when a station is disabled and enabled", () => {
    const { engine } = buildEngineWithOneStation();
    expect(stateOf(engine).links).toHaveLength(1);

    const disabled = engine.dispatchEvent(disableStationEvent("gs-one"));
    expect(disabled).toEqual({ accepted: true });
    let state = stateOf(engine);
    expect(state.groundStations[0]?.status).toBe("offline");
    expect(state.links).toEqual([]);
    expect(state.groundStations[0]?.visibleSatelliteIds).toEqual([]);
    expect(state.groundStations[0]?.activeLinkIds).toEqual([]);
    expect(state.metrics).toMatchObject({
      operationalGroundStations: 0,
      activeLinks: 0,
      satelliteGroundLinks: 0,
      reachableOperationalGroundStations: 0,
      satellitesWithoutGroundConnection: 1,
    });
    expect(state.activeDisruptions).toEqual([
      {
        id: "e-station-off",
        kind: "ground-station-disabled",
        targetId: "gs-one",
        startedAtSimSeconds: 0,
        description: "Test outage",
      },
    ]);

    // Time stepping while the station is offline must not recreate links.
    engine.step(1);
    expect(stateOf(engine).links).toEqual([]);

    const enabled = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_ENABLED",
        { groundStationId: "gs-one" },
        { id: "e-station-on", occurredAtSimSeconds: 1 },
      ),
    );
    expect(enabled).toEqual({ accepted: true });
    state = stateOf(engine);
    expect(state.groundStations[0]?.status).toBe("operational");
    expect(state.links).toHaveLength(1);
    expect(state.activeDisruptions).toEqual([]);
    expect(state.metrics?.operationalGroundStations).toBe(1);
  });

  it("updates the network immediately after an orbit modification", () => {
    const { engine, definition } = buildEngineWithOneStation();
    expect(stateOf(engine).links).toHaveLength(1);

    const hiddenOrbit = {
      ...definition.orbit,
      meanAnomalyAtEpochRad: normalizeAngleRad(orbitOverStationAtEpoch(testStation()) + Math.PI),
    };
    const movedAway = engine.dispatchEvent(
      createSimulationEvent(
        "ORBIT_MODIFIED",
        { satelliteId: "sat-one", orbit: hiddenOrbit },
        { id: "e-move", occurredAtSimSeconds: 0 },
      ),
    );
    expect(movedAway).toEqual({ accepted: true });
    let state = stateOf(engine);
    expect(state.links).toEqual([]);
    expect(state.groundStations[0]?.visibleSatelliteIds).toEqual([]);
    expect(state.metrics?.activeLinks).toBe(0);

    const movedBack = engine.dispatchEvent(
      createSimulationEvent(
        "ORBIT_MODIFIED",
        { satelliteId: "sat-one", orbit: definition.orbit },
        { id: "e-back", occurredAtSimSeconds: 0 },
      ),
    );
    expect(movedBack).toEqual({ accepted: true });
    state = stateOf(engine);
    expect(state.links).toHaveLength(1);
    expect(state.metrics?.activeLinks).toBe(1);
  });
});

describe("inter-satellite links", () => {
  function buildTwoSatelliteEngine(options: {
    separationDeg: number;
    rangeMeters?: number;
    enabled?: boolean;
  }): SpaceSimulationEngine {
    const config = createSimulationConfig({ scenarioId: "inter-sat-test" });
    const first = equatorialSatelliteDefinition("sat-a", {
      meanAnomalyAtEpochRad: 0,
      rangeMeters: options.rangeMeters ?? kmToMeters(5_000),
    });
    const second = equatorialSatelliteDefinition("sat-b", {
      meanAnomalyAtEpochRad: degToRad(options.separationDeg),
      rangeMeters: options.rangeMeters ?? kmToMeters(5_000),
    });
    const initialState = createSpaceInitialState(
      { id: "inter-sat-test", satellites: [first, second], groundStations: [] },
      config,
    );
    const engine = new SpaceSimulationEngine({
      interSatelliteLinksEnabled: options.enabled ?? true,
    });
    engine.initialize(initialState);
    return engine;
  }

  it("is configurable: disabled by default and enabled by option", () => {
    const disabled = buildTwoSatelliteEngine({ separationDeg: 2, enabled: false });
    expect(stateOf(disabled).links).toEqual([]);
    expect(stateOf(disabled).metrics?.activeLinks).toBe(0);

    const enabled = buildTwoSatelliteEngine({ separationDeg: 2, enabled: true });
    const state = stateOf(enabled);
    expect(state.links).toHaveLength(1);
    const [link] = state.links;
    expect(link?.id).toBe("link-is-sat-a-sat-b");
    expect(link?.type).toBe("inter-satellite");
    expect(link?.status).toBe("active");
    expect(link?.source).toEqual({ kind: "satellite", id: "sat-a" });
    expect(link?.destination).toEqual({ kind: "satellite", id: "sat-b" });
    expect(link?.elevationRad).toBeNull();
    expect(link?.capacityMbps).toBe(1_000);
    expect(link?.allocatedDemandMbps).toBe(INTER_SATELLITE_LINK_DEMAND_MBPS);
    expect(link?.utilization).toBeCloseTo(INTER_SATELLITE_LINK_DEMAND_MBPS / 1_000, 10);
    expect(link?.remainingCapacityMbps).toBeCloseTo(
      1_000 - INTER_SATELLITE_LINK_DEMAND_MBPS,
      10,
    );
    expect(link?.distanceMeters).toBeGreaterThan(200_000);
    expect(link?.distanceMeters).toBeLessThan(300_000);
    expect(link?.latencyMs).toBeGreaterThan(0);
    expect(state.metrics).toMatchObject({
      activeLinks: 1,
      satelliteGroundLinks: 0,
      interSatelliteLinks: 1,
      connectedComponents: 1,
      largestComponentSize: 2,
      isolatedNodes: 0,
    });
  });

  it("does not link satellites when Earth obstructs the path", () => {
    const engine = buildTwoSatelliteEngine({
      separationDeg: 180,
      rangeMeters: kmToMeters(20_000),
      enabled: true,
    });
    const state = stateOf(engine);
    expect(state.links).toEqual([]);
    expect(state.metrics?.interSatelliteLinks).toBe(0);
    expect(state.metrics?.connectedComponents).toBe(2);
    expect(state.metrics?.isolatedNodes).toBe(2);
  });

  it("applies the smaller communication range of the two satellites", () => {
    const shortRange = buildTwoSatelliteEngine({
      separationDeg: 2,
      rangeMeters: kmToMeters(100),
      enabled: true,
    });
    expect(stateOf(shortRange).links).toEqual([]);

    const sufficientRange = buildTwoSatelliteEngine({
      separationDeg: 2,
      rangeMeters: kmToMeters(5_000),
      enabled: true,
    });
    expect(stateOf(sufficientRange).links).toHaveLength(1);
  });

  it("removes inter-satellite links when either satellite is disabled", () => {
    const engine = buildTwoSatelliteEngine({ separationDeg: 2, enabled: true });
    engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId: "sat-b" },
        { id: "e-disable-b", occurredAtSimSeconds: 0 },
      ),
    );
    expect(stateOf(engine).links).toEqual([]);
    expect(stateOf(engine).metrics?.activeLinks).toBe(0);

    engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_ENABLED",
        { satelliteId: "sat-b" },
        { id: "e-enable-b", occurredAtSimSeconds: 0 },
      ),
    );
    expect(stateOf(engine).links).toHaveLength(1);
  });

  it("keeps inter-satellite geometry consistent with ground visibility at the same time", () => {
    const engine = buildTwoSatelliteEngine({ separationDeg: 2, enabled: true });
    engine.step(30);
    const state = stateOf(engine);
    expect(state.links).toHaveLength(1);
    const link = state.links[0];
    expect(link).toBeDefined();
    if (link === undefined) return;
    expect(link.elevationRad).toBeNull();
    expect(Number.isFinite(link.distanceMeters)).toBe(true);
    expect(link.distanceMeters).toBeLessThanOrEqual(2 * (R + kmToMeters(500)));
    // After 30 s the satellites are still close and on the same side of Earth.
    expect(link.distanceMeters).toBeLessThan(kmToMeters(5_000));
  });
});

describe("ground-station management events", () => {
  it("adds a station, builds its links, edits it, and removes it", () => {
    const { engine } = buildEngineWithOneStation();
    expect(stateOf(engine).links).toHaveLength(1);

    const secondStation = testStation({ id: "gs-two", name: "Station Two" });
    const added = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_ADDED",
        { groundStation: secondStation },
        { id: "e-add", occurredAtSimSeconds: 0 },
      ),
    );
    expect(added).toEqual({ accepted: true });
    let state = stateOf(engine);
    expect(state.groundStations).toHaveLength(2);
    expect(state.links).toHaveLength(2);
    expect(state.metrics).toMatchObject({
      totalGroundStations: 2,
      operationalGroundStations: 2,
      activeLinks: 2,
      satelliteGroundLinks: 2,
      connectedComponents: 1,
      largestComponentSize: 3,
      reachableOperationalGroundStations: 2,
    });
    const addedState = state.groundStations.find((station) => station.id === "gs-two");
    expect(addedState?.visibleSatelliteIds).toEqual(["sat-one"]);
    expect(addedState?.activeLinkIds).toEqual(["link-sg-sat-one-gs-two"]);

    // Duplicate id is rejected and leaves state untouched.
    const duplicateBefore = state;
    const duplicate = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_ADDED",
        { groundStation: testStation({ id: "gs-two" }) },
        { id: "e-dup", occurredAtSimSeconds: 0 },
      ),
    );
    expect(duplicate.accepted).toBe(false);
    expect(stateOf(engine)).toBe(duplicateBefore);

    // Invalid station payload is rejected.
    const invalidStation = { ...testStation({ id: "gs-bad" }), latitudeRad: degToRad(95) };
    const invalid = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_ADDED",
        { groundStation: invalidStation },
        { id: "e-bad", occurredAtSimSeconds: 0 },
      ),
    );
    expect(invalid.accepted).toBe(false);
    expect(stateOf(engine)).toBe(duplicateBefore);

    // Shrink range below the 500 km overhead distance: satellite stays
    // geometrically visible but its link is removed.
    const edited = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_MODIFIED",
        {
          groundStationId: "gs-two",
          changes: {
            communicationRangeMeters: kmToMeters(100),
            minimumElevationRad: degToRad(15),
            region: "Test Region",
          },
        },
        { id: "e-edit", occurredAtSimSeconds: 0 },
      ),
    );
    expect(edited).toEqual({ accepted: true });
    state = stateOf(engine);
    expect(state.links).toHaveLength(1);
    const editedStation = state.groundStations.find((station) => station.id === "gs-two");
    expect(editedStation?.communicationRangeMeters).toBe(kmToMeters(100));
    expect(editedStation?.minimumElevationRad).toBeCloseTo(degToRad(15), 12);
    expect(editedStation?.region).toBe("Test Region");
    expect(editedStation?.visibleSatelliteIds).toEqual(["sat-one"]);
    expect(editedStation?.activeLinkIds).toEqual([]);
    expect(state.metrics?.activeLinks).toBe(1);
    expect(state.metrics?.totalGroundStations).toBe(2);

    // Invalid edit is rejected without changing state.
    const beforeInvalidEdit = state;
    const invalidEdit = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_MODIFIED",
        { groundStationId: "gs-two", changes: { minimumElevationRad: degToRad(100) } },
        { id: "e-invalid-edit", occurredAtSimSeconds: 0 },
      ),
    );
    expect(invalidEdit.accepted).toBe(false);
    expect(stateOf(engine)).toBe(beforeInvalidEdit);

    // Move the station to the opposite side of Earth: no longer visible.
    const moved = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_MODIFIED",
        { groundStationId: "gs-two", changes: { longitudeRad: degToRad(180) } },
        { id: "e-move", occurredAtSimSeconds: 0 },
      ),
    );
    expect(moved).toEqual({ accepted: true });
    state = stateOf(engine);
    const movedStation = state.groundStations.find((station) => station.id === "gs-two");
    expect(movedStation?.visibleSatelliteIds).toEqual([]);
    expect(movedStation?.activeLinkIds).toEqual([]);

    // Remove the station and its incident links.
    const removed = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_REMOVED",
        { groundStationId: "gs-two" },
        { id: "e-remove", occurredAtSimSeconds: 0 },
      ),
    );
    expect(removed).toEqual({ accepted: true });
    state = stateOf(engine);
    expect(state.groundStations).toHaveLength(1);
    expect(state.groundStations[0]?.id).toBe("gs-one");
    expect(state.links).toHaveLength(1);
    expect(state.metrics).toMatchObject({ totalGroundStations: 1, activeLinks: 1 });

    const unknownRemove = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_REMOVED",
        { groundStationId: "gs-two" },
        { id: "e-remove-again", occurredAtSimSeconds: 0 },
      ),
    );
    expect(unknownRemove.accepted).toBe(false);
  });

  it("clears a disabled station's disruption when the station is removed", () => {
    const { engine } = buildEngineWithOneStation();
    engine.dispatchEvent(disableStationEvent("gs-one"));
    expect(stateOf(engine).activeDisruptions).toHaveLength(1);

    const removed = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_REMOVED",
        { groundStationId: "gs-one" },
        { id: "e-remove-disabled", occurredAtSimSeconds: 0 },
      ),
    );
    expect(removed).toEqual({ accepted: true });
    const state = stateOf(engine);
    expect(state.activeDisruptions).toEqual([]);
    expect(state.groundStations).toEqual([]);
    expect(state.metrics).toMatchObject({
      totalGroundStations: 0,
      operationalGroundStations: 0,
      activeLinks: 0,
      satellitesWithoutGroundConnection: 1,
      reachableOperationalGroundStations: 0,
    });
  });

  it("rejects malformed station events and invalid link failures without changes", () => {
    const { engine } = buildEngineWithOneStation();
    const before = engine.getState();

    const badEnvelope = engine.dispatchEvent({
      id: "e1",
      type: "GROUND_STATION_ADDED",
      occurredAtSimSeconds: 0,
      payload: { groundStation: null },
    } as unknown as SimulationEvent);
    expect(badEnvelope.accepted).toBe(false);

    const badChanges = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_MODIFIED",
        {
          groundStationId: "gs-one",
          changes: null as unknown as Record<string, unknown>,
        } as unknown as { groundStationId: string; changes: Record<string, never> },
        { id: "e2", occurredAtSimSeconds: 0 },
      ),
    );
    expect(badChanges.accepted).toBe(false);

    const unknownDisable = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_DISABLED",
        { groundStationId: "missing" },
        { id: "e3", occurredAtSimSeconds: 0 },
      ),
    );
    expect(unknownDisable.accepted).toBe(false);

    const unknownFailure = engine.dispatchEvent(
      createSimulationEvent(
        "COMMUNICATION_FAILURE",
        { linkId: "missing-link" },
        { id: "e4", occurredAtSimSeconds: 0 },
      ),
    );
    expect(unknownFailure.accepted).toBe(false);

    expect(engine.getState()).toBe(before);
  });
});

describe("capacity allocation constraints", () => {
  function makeLink(id: string, source: NetworkNodeRef, destination: NetworkNodeRef): CommunicationLink {
    return {
      id,
      source,
      destination,
      type: source.kind === "satellite" && destination.kind === "satellite" ? "inter-satellite" : "satellite-ground",
      status: "active",
      capacityMbps: 800,
      utilization: 0,
      latencyMs: 1,
      distanceMeters: 500_000,
      elevationRad: null,
      offeredDemandMbps: 120,
      allocatedDemandMbps: 0,
      unservedDemandMbps: 120,
      remainingCapacityMbps: 800,
    };
  }

  it("constrains links by endpoint capacity and shares remaining node capacity deterministically", () => {
    const station: NetworkNodeRef = { kind: "ground-station", id: "gs-limited" };
    const satA: NetworkNodeRef = { kind: "satellite", id: "sat-a" };
    const satB: NetworkNodeRef = { kind: "satellite", id: "sat-b" };
    const satC: NetworkNodeRef = { kind: "satellite", id: "sat-c" };
    const links = [
      makeLink("link-c", satC, station),
      makeLink("link-a", satA, station),
      makeLink("link-b", satB, station),
    ];
    const capacities = new Map<string, number>([
      ["ground-station:gs-limited", 150],
      ["satellite:sat-a", 1_000],
      ["satellite:sat-b", 1_000],
      ["satellite:sat-c", 1_000],
    ]);

    const allocations = allocateLinkCapacities(links, capacities);
    // Sorted link ids allocate link-a first, then link-b gets the 30 Mbps left
    // at the shared station, and link-c gets nothing.
    expect(allocations.get("link-a")).toMatchObject({
      allocatedDemandMbps: 120,
      utilization: 120 / 800,
      remainingCapacityMbps: 680,
    });
    expect(allocations.get("link-b")).toMatchObject({
      allocatedDemandMbps: 30,
      utilization: 30 / 800,
      remainingCapacityMbps: 770,
    });
    expect(allocations.get("link-c")).toMatchObject({
      allocatedDemandMbps: 0,
      utilization: 0,
      remainingCapacityMbps: 800,
    });
  });

  it("caps a link at its own capacity and reports remaining capacity", () => {
    const station: NetworkNodeRef = { kind: "ground-station", id: "gs-small" };
    const satellite: NetworkNodeRef = { kind: "satellite", id: "sat-a" };
    const link = { ...makeLink("link-small", satellite, station), capacityMbps: 100 };
    const allocations = allocateLinkCapacities(
      [link],
      new Map([
        ["ground-station:gs-small", 800],
        ["satellite:sat-a", 1_000],
      ]),
    );
    expect(allocations.get("link-small")).toMatchObject({
      offeredDemandMbps: SATELLITE_GROUND_LINK_DEMAND_MBPS,
      allocatedDemandMbps: 100,
      utilization: 1,
      remainingCapacityMbps: 0,
    });
  });
});

describe("Global Ground Network scenario integration and determinism", () => {
  function initializeGlobalEngine(engine: SpaceSimulationEngine): SpaceSimulationEngine {
    const scenario = createGlobalGroundNetworkScenario();
    const config = createSimulationConfig({ scenarioId: scenario.id });
    const input: SpaceScenarioInput = {
      id: scenario.id,
      satellites: scenario.satellites,
      groundStations: scenario.groundStations,
    };
    engine.initialize(createSpaceInitialState(input, config));
    return engine;
  }

  it("computes links and metrics consistent with the graph at t = 0", () => {
    const engine = initializeGlobalEngine(
      new SpaceSimulationEngine({ interSatelliteLinksEnabled: true }),
    );
    const state = stateOf(engine);
    expect(state.satellites).toHaveLength(12);
    expect(state.groundStations).toHaveLength(6);
    expect(state.metrics).not.toBeNull();
    const metrics = state.metrics;
    if (metrics === null) return;

    expect(metrics.totalSatellites).toBe(12);
    expect(metrics.totalGroundStations).toBe(6);
    expect(metrics.operationalSatellites).toBe(12);
    expect(metrics.operationalGroundStations).toBe(6);
    expect(metrics.activeLinks).toBe(state.links.length);
    expect(metrics.satelliteGroundLinks + metrics.interSatelliteLinks).toBe(metrics.activeLinks);
    expect(metrics.connectedComponents).toBeGreaterThanOrEqual(1);
    expect(metrics.largestComponentSize).toBeGreaterThanOrEqual(1);
    expect(metrics.largestComponentSize).toBeLessThanOrEqual(18);
    expect(metrics.isolatedNodes).toBeGreaterThanOrEqual(0);
    expect(metrics.averageLinkUtilization).toBeGreaterThanOrEqual(0);
    expect(metrics.averageLinkUtilization).toBeLessThanOrEqual(1);
    expect(metrics.averageSatelliteGroundVisibilityFraction).toBeGreaterThanOrEqual(0);
    expect(metrics.averageSatelliteGroundVisibilityFraction).toBeLessThanOrEqual(1);

    const analysis = analyzeNetworkGraph(state.satellites, state.groundStations, state.links);
    expect(analysis.components).toHaveLength(metrics.connectedComponents);
    expect(analysis.isolatedNodes).toHaveLength(metrics.isolatedNodes);
    expect(analysis.components[0]?.size).toBe(metrics.largestComponentSize);
    expect(Object.keys(analysis.reachableGroundStationIdsBySatelliteId)).toHaveLength(12);
    expect(Object.keys(analysis.reachableSatelliteIdsByGroundStationId)).toHaveLength(6);

    for (const link of state.links) {
      expect(link.status).toBe("active");
      expect(link.capacityMbps).toBeGreaterThan(0);
      expect(link.utilization).toBeGreaterThanOrEqual(0);
      expect(link.utilization).toBeLessThanOrEqual(1);
      expect(link.remainingCapacityMbps).toBeCloseTo(
        link.capacityMbps - link.allocatedDemandMbps,
        9,
      );
      expect(link.latencyMs).not.toBeNull();
      expect(link.distanceMeters).toBeGreaterThan(0);

      if (link.type === "satellite-ground") {
        const satellite = state.satellites.find((entry) => entry.id === link.source.id);
        const station = state.groundStations.find((entry) => entry.id === link.destination.id);
        expect(satellite).toBeDefined();
        expect(station).toBeDefined();
        if (satellite === undefined || station === undefined) continue;
        expect(link.capacityMbps).toBe(
          Math.min(satellite.communicationCapacityMbps, station.communicationCapacityMbps),
        );
        expect(link.distanceMeters).toBeLessThanOrEqual(
          Math.min(satellite.communicationRangeMeters, station.communicationRangeMeters),
        );
        expect(link.elevationRad).not.toBeNull();
        if (link.elevationRad !== null) {
          expect(link.elevationRad).toBeGreaterThanOrEqual(station.minimumElevationRad);
        }
        expect(station.activeLinkIds).toContain(link.id);
        expect(station.visibleSatelliteIds).toContain(satellite.id);
      } else {
        const source = state.satellites.find((entry) => entry.id === link.source.id);
        const destination = state.satellites.find((entry) => entry.id === link.destination.id);
        expect(source).toBeDefined();
        expect(destination).toBeDefined();
        if (source === undefined || destination === undefined) continue;
        expect(link.capacityMbps).toBe(
          Math.min(source.communicationCapacityMbps, destination.communicationCapacityMbps),
        );
        expect(link.distanceMeters).toBeLessThanOrEqual(
          Math.min(source.communicationRangeMeters, destination.communicationRangeMeters),
        );
        expect(link.elevationRad).toBeNull();
      }
    }

    const summary = getSatelliteConnectivitySummary(
      "demo-sat-01",
      state.satellites,
      state.groundStations,
      state.links,
    );
    expect(summary).not.toBeNull();
    expect(summary?.activeLinkIds.sort()).toEqual(
      state.links
        .filter(
          (link) =>
            (link.source.kind === "satellite" && link.source.id === "demo-sat-01") ||
            (link.destination.kind === "satellite" && link.destination.id === "demo-sat-01"),
        )
        .map((link) => link.id)
        .sort(),
    );
  });

  it("produces identical states for identical steps and events", () => {
    const options: SpaceSimulationEngineOptions = {
      interSatelliteLinksEnabled: true,
      networkUpdateIntervalSeconds: 5,
    };
    const first = initializeGlobalEngine(new SpaceSimulationEngine(options));
    const second = initializeGlobalEngine(new SpaceSimulationEngine(options));

    const events: SimulationEvent[] = [
      createSimulationEvent(
        "GROUND_STATION_DISABLED",
        { groundStationId: "gs-tokyo" },
        { id: "evt-0001", occurredAtSimSeconds: 30 },
      ),
      createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId: "demo-sat-04" },
        { id: "evt-0002", occurredAtSimSeconds: 60 },
      ),
      createSimulationEvent(
        "GROUND_STATION_MODIFIED",
        { groundStationId: "gs-boulder", changes: { minimumElevationRad: degToRad(15) } },
        { id: "evt-0003", occurredAtSimSeconds: 60 },
      ),
    ];

    for (const engine of [first, second]) {
      engine.step(30);
      engine.dispatchEvent(events[0] as SimulationEvent);
      engine.step(30);
      engine.dispatchEvent(events[1] as SimulationEvent);
      engine.dispatchEvent(events[2] as SimulationEvent);
      for (let step = 0; step < 60; step += 1) {
        engine.step(1);
      }
    }

    expect(second.getState()).toEqual(first.getState());
    const state = stateOf(first);
    expect(state.groundStations.find((station) => station.id === "gs-tokyo")?.status).toBe("offline");
    expect(state.satellites.find((satellite) => satellite.id === "demo-sat-04")?.status).toBe("offline");
    expect(state.links.some((link) => link.destination.id === "gs-tokyo")).toBe(false);
    expect(
      state.links.some(
        (link) =>
          (link.source.kind === "satellite" && link.source.id === "demo-sat-04") ||
          (link.destination.kind === "satellite" && link.destination.id === "demo-sat-04"),
      ),
    ).toBe(false);
  });

  it("rebuilds the graph on the configured interval while stepping", () => {
    const { engine } = buildEngineWithOneStation({
      engineOptions: { networkUpdateIntervalSeconds: 5 },
    });
    const initialLinks = stateOf(engine).links.length;
    expect(initialLinks).toBe(1);

    // With a 5 s interval and 1 s propagation steps, one step does not rebuild.
    const before = stateOf(engine).links[0]?.distanceMeters;
    engine.step(1);
    expect(stateOf(engine).links[0]?.distanceMeters).toBe(before); // link snapshot unchanged
    engine.step(4);
    expect(stateOf(engine).links[0]?.distanceMeters).not.toBe(before);
  });
});
