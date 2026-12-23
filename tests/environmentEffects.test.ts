import { describe, expect, it } from "vitest";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { createSpaceInitialState, SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import {
  DEFAULT_ORBITAL_CONGESTION_CONFIG,
  assessOrbitalCongestion,
  validateOrbitalCongestionConfig,
} from "@/lib/simulation/environment/orbitalCongestion";
import {
  getEnvironmentAffectedStationIds,
  getLinkDemandModifier,
  getSatelliteEnvironmentModifiers,
  getWeatherAffectedSatelliteIds,
} from "@/lib/simulation/environment/effects";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { buildOverheadSatelliteEngine, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch, stateOf } from "./phase4Fixtures";
import type { EnvironmentalEffect } from "@/types/environment";
import type { SatelliteDefinition } from "@/types/space";
import type { ScenarioRunState } from "@/types/simulation";

const FIXED_STEP = 1;

function weatherEffect(overrides: Partial<Extract<EnvironmentalEffect, { kind: "space-weather" }>> = {}): Extract<EnvironmentalEffect, { kind: "space-weather" }> {
  return {
    id: "weather-1",
    kind: "space-weather",
    label: "Test storm",
    startedAtSimSeconds: 0,
    endsAtSimSeconds: 10,
    affectedSatelliteIds: ["sat-one"],
    powerGenerationMultiplier: 0.2,
    powerConsumptionMultiplier: 2,
    communicationCapacityMultiplier: 0.5,
    degradeAvailability: true,
    startedByEventId: "evt-weather",
    source: "scenario",
    ...overrides,
  };
}

describe("environment effect matching helpers", () => {
  it("aggregates multiple space-weather effects for one satellite", () => {
    const effects: EnvironmentalEffect[] = [
      weatherEffect({ id: "w1", powerGenerationMultiplier: 0.5, powerConsumptionMultiplier: 2, communicationCapacityMultiplier: 0.7 }),
      weatherEffect({ id: "w2", powerGenerationMultiplier: 0.2, powerConsumptionMultiplier: 1.5, communicationCapacityMultiplier: 0.9 }),
      weatherEffect({ id: "w3", affectedSatelliteIds: ["other"], degradeAvailability: false }),
    ];
    const modifiers = getSatelliteEnvironmentModifiers("sat-one", effects);
    expect(modifiers.powerGenerationMultiplier).toBeCloseTo(0.2);
    expect(modifiers.powerConsumptionMultiplier).toBeCloseTo(2);
    expect(modifiers.communicationCapacityMultiplier).toBeCloseTo(0.7);
    expect(modifiers.availabilityDegraded).toBe(true);
    expect(modifiers.effectIds).toEqual(["w1", "w2"]);
    expect(getWeatherAffectedSatelliteIds(effects, [{ id: "sat-one" }, { id: "other" }, { id: "sat-three" }])).toEqual(
      new Set(["sat-one", "other"]),
    );
  });

  it("matches station regions and explicit node keys for demand and interference", () => {
    const boulder = makeStation({ id: "gs-boulder", name: "Boulder" });
    boulder.region = "North America";
    const tokyo = makeStation({ id: "gs-tokyo", name: "Tokyo" });
    tokyo.region = "Asia";
    const link = {
      id: "link-sg-sat-one-gs-boulder",
      source: { kind: "satellite" as const, id: "sat-one" },
      destination: { kind: "ground-station" as const, id: "gs-boulder" },
    };
    const demandEffect: EnvironmentalEffect = {
      id: "surge-1",
      kind: "demand-surge",
      label: "Regional surge",
      startedAtSimSeconds: 0,
      endsAtSimSeconds: 10,
      affectedRegions: ["North America"],
      affectedNodeKeys: [],
      allNodes: false,
      demandMultiplier: 2,
      addedDemandMbps: 30,
      startedByEventId: "evt-demand",
      source: "scenario",
    };
    expect(getLinkDemandModifier(link, [demandEffect], [boulder, tokyo])).toEqual({
      multiplier: 2,
      addedDemandMbps: 30,
      effectIds: ["surge-1"],
    });
    const asiaOnly = { ...demandEffect, affectedRegions: ["Asia"] };
    expect(getLinkDemandModifier(link, [asiaOnly], [boulder, tokyo]).effectIds).toEqual([]);

    const keyed = {
      ...demandEffect,
      affectedRegions: [],
      affectedNodeKeys: [nodeKey({ kind: "satellite", id: "sat-one" })],
    };
    expect(getLinkDemandModifier(link, [keyed], [boulder, tokyo]).multiplier).toBe(2);

    const interference: EnvironmentalEffect = {
      id: "int-1",
      kind: "communication-interference",
      label: "Interference",
      startedAtSimSeconds: 0,
      endsAtSimSeconds: 10,
      affectedLinkIds: [],
      affectedGroundStationIds: [],
      affectedRegions: ["North America"],
      allLinks: false,
      capacityMultiplier: 0.4,
      unavailable: false,
      startedByEventId: "evt-int",
      source: "scenario",
    };
    expect(getEnvironmentAffectedStationIds([interference], [boulder, tokyo])).toEqual(
      new Set(["gs-boulder"]),
    );
  });
});

describe("space-weather engine effects", () => {
  it("degrades satellites and capacity during the window, then recovers automatically", () => {
    const { engine: weatherEngine } = buildOverheadSatelliteEngine({ satelliteOverrides: { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(makeStation()) } });
    const { engine: baselineEngine } = buildOverheadSatelliteEngine({
      satelliteOverrides: { meanAnomalyAtEpochRad: orbitOverStationAtEpoch(makeStation()) },
    });

    weatherEngine.dispatchEvent(
      createSimulationEvent(
        "SPACE_WEATHER_STARTED",
        {
          effectId: "storm-1",
          label: "Solar storm",
          durationSeconds: 5,
          affectedSatelliteIds: ["sat-one"],
          powerGenerationMultiplier: 0.2,
          powerConsumptionMultiplier: 2,
          communicationCapacityMultiplier: 0.5,
          degradeAvailability: true,
        },
        { id: "evt-weather-start", occurredAtSimSeconds: 0, source: "scenario" },
      ),
    );
    weatherEngine.step(FIXED_STEP);
    baselineEngine.step(FIXED_STEP);

    const during = stateOf(weatherEngine);
    const baseline = stateOf(baselineEngine);
    expect(during.satellites[0]?.status).toBe("degraded");
    expect(during.satellites[0]?.currentPowerWh).toBeLessThan(baseline.satellites[0]!.currentPowerWh);
    expect(during.environmentalEffects).toHaveLength(1);
    expect(during.environmentalEffects[0]?.endsAtSimSeconds).toBe(5);
    expect(during.metrics?.degradedLinks).toBe(1);
    const duringLink = during.links.find((link) => link.status === "active");
    expect(duringLink?.capacityMbps).toBeCloseTo(500);
    expect(duringLink?.degraded).toBe(true);
    expect(duringLink?.effectIds).toEqual(["storm-1"]);

    for (let step = 0; step < 5; step += 1) weatherEngine.step(FIXED_STEP);
    const after = stateOf(weatherEngine);
    expect(after.simulationTimeSeconds).toBe(6);
    expect(after.environmentalEffects).toEqual([]);
    expect(after.satellites[0]?.status).toBe("operational");
    expect(after.metrics?.degradedLinks).toBe(0);
    const recoveredLink = after.links.find((link) => link.status === "active");
    expect(recoveredLink?.capacityMbps).toBeCloseTo(800);
    expect(recoveredLink?.degraded).not.toBe(true);
    expect(after.eventHistory.some((record) => record.eventType === "SPACE_WEATHER_ENDED")).toBe(true);
    expect(after.eventHistory.some((record) => record.eventType === "SPACE_WEATHER_STARTED")).toBe(true);
  });

  it("keeps a power-depleted satellite offline after the weather window ends", () => {
    const station = makeStation();
    const satellite: SatelliteDefinition = makeSatelliteDefinition("sat-low", {
      meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station),
      powerCapacityWh: 5_000,
      operationalPowerThresholdWh: 500,
      powerConsumptionRateWatts: 240,
      powerGenerationRateWatts: 150,
    });
    const config = createSimulationConfig({ scenarioId: "weather-depletion-test" });
    const initialState = createSpaceInitialState(
      {
        id: "weather-depletion-test",
        satellites: [satellite],
        groundStations: [station],
        initialSatellitePowerWhBySatelliteId: { "sat-low": 502 },
      },
      config,
    );
    const engine = new SpaceSimulationEngine();
    engine.initialize(initialState);
    engine.dispatchEvent(
      createSimulationEvent(
        "SPACE_WEATHER_STARTED",
        {
          effectId: "storm-deplete",
          label: "Severe storm",
          durationSeconds: 20,
          affectedSatelliteIds: ["sat-low"],
          powerGenerationMultiplier: 0,
          powerConsumptionMultiplier: 5,
          communicationCapacityMultiplier: 1,
          degradeAvailability: true,
        },
        { id: "evt-storm-deplete", occurredAtSimSeconds: 0, source: "scenario" },
      ),
    );

    for (let step = 0; step < 20; step += 1) engine.step(FIXED_STEP);
    const state = stateOf(engine);
    expect(state.environmentalEffects).toEqual([]);
    expect(state.satellites[0]?.status).toBe("offline");
    expect(state.activeDisruptions.some((entry) => entry.kind === "power-depleted")).toBe(true);
    expect(state.eventHistory.some((record) => record.eventType === "POWER_DEPLETED")).toBe(true);
  });

  it("rejects invalid space-weather payloads without changing state", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const before = stateOf(engine);
    const invalid = engine.dispatchEvent(
      createSimulationEvent(
        "SPACE_WEATHER_STARTED",
        {
          effectId: "bad-storm",
          label: "Bad",
          durationSeconds: 0,
          affectedSatelliteIds: ["missing-satellite"],
          powerGenerationMultiplier: 3,
          powerConsumptionMultiplier: 1,
          communicationCapacityMultiplier: 1,
          degradeAvailability: false,
        },
        { id: "evt-bad", occurredAtSimSeconds: 0 },
      ),
    );
    expect(invalid.accepted).toBe(false);
    expect(stateOf(engine)).toBe(before);
  });
});

describe("communication interference and demand surges", () => {
  it("reduces effective link capacity and reports degraded links", () => {
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent(
      createSimulationEvent(
        "COMMUNICATION_INTERFERENCE_STARTED",
        {
          effectId: "int-1",
          label: "Interference",
          durationSeconds: 5,
          affectedLinkIds: [],
          affectedGroundStationIds: ["gs-one"],
          affectedRegions: [],
          allLinks: false,
          capacityMultiplier: 0.35,
          unavailable: false,
        },
        { id: "evt-int-start", occurredAtSimSeconds: 0, source: "scenario" },
      ),
    );
    engine.step(FIXED_STEP);
    const during = stateOf(engine);
    const link = during.links.find((entry) => entry.status === "active");
    expect(link?.capacityMbps).toBeCloseTo(800 * 0.35);
    expect(link?.degraded).toBe(true);
    expect(during.metrics?.degradedLinks).toBe(1);
    expect(during.metrics?.temporarilyUnavailableLinks).toBe(0);

    for (let step = 0; step < 5; step += 1) engine.step(FIXED_STEP);
    const after = stateOf(engine);
    expect(after.environmentalEffects).toEqual([]);
    expect(after.links.find((entry) => entry.status === "active")?.capacityMbps).toBeCloseTo(800);
    expect(after.eventHistory.some((record) => record.eventType === "COMMUNICATION_INTERFERENCE_ENDED")).toBe(true);
  });

  it("marks matching links temporarily unavailable, distinct from permanent failure", () => {
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent(
      createSimulationEvent(
        "COMMUNICATION_INTERFERENCE_STARTED",
        {
          effectId: "int-outage",
          label: "Temporary outage",
          durationSeconds: 3,
          affectedLinkIds: [],
          affectedGroundStationIds: [],
          affectedRegions: [],
          allLinks: true,
          capacityMultiplier: 1,
          unavailable: true,
        },
        { id: "evt-temp-start", occurredAtSimSeconds: 0, source: "scenario" },
      ),
    );
    engine.step(FIXED_STEP);
    const during = stateOf(engine);
    expect(during.metrics?.activeLinks).toBe(0);
    expect(during.metrics?.temporarilyUnavailableLinks).toBe(1);
    const failed = during.links.find((entry) => entry.status === "failed");
    expect(failed?.failureKind).toBe("temporary");
    expect(failed?.failureReason).toMatch(/Temporarily unavailable/i);

    for (let step = 0; step < 3; step += 1) engine.step(FIXED_STEP);
    const after = stateOf(engine);
    expect(after.metrics?.activeLinks).toBe(1);
    expect(after.metrics?.temporarilyUnavailableLinks).toBe(0);
    expect(after.links.find((entry) => entry.status === "active")?.failureKind).toBeUndefined();
  });

  it("applies demand surges through real capacity allocation and restores base demand", () => {
    const { engine } = buildOverheadSatelliteEngine({ stationCapacityMbps: 300 });
    engine.step(FIXED_STEP);
    const before = stateOf(engine);
    expect(before.metrics?.unservedDemandMbps).toBe(0);
    expect(before.metrics?.overloadedLinkCount).toBe(0);

    engine.dispatchEvent(
      createSimulationEvent(
        "DEMAND_SURGE_STARTED",
        {
          effectId: "surge-1",
          label: "Demand surge",
          durationSeconds: 5,
          affectedRegions: [],
          affectedNodeKeys: [],
          allNodes: true,
          demandMultiplier: 3,
          addedDemandMbps: 80,
        },
        { id: "evt-surge-start", occurredAtSimSeconds: 1, source: "scenario" },
      ),
    );
    engine.step(FIXED_STEP);
    const surge = stateOf(engine);
    const link = surge.links.find((entry) => entry.status === "active");
    expect(link?.offeredDemandMbps).toBeCloseTo(120 * 3 + 80);
    expect(link?.capacityMbps).toBeCloseTo(300);
    expect(link?.unservedDemandMbps).toBeCloseTo(140);
    expect(surge.metrics?.unservedDemandMbps).toBeCloseTo(140);
    expect(surge.metrics?.overloadedLinkCount).toBe(1);

    for (let step = 0; step < 5; step += 1) engine.step(FIXED_STEP);
    const after = stateOf(engine);
    expect(after.environmentalEffects).toEqual([]);
    expect(after.links.find((entry) => entry.status === "active")?.offeredDemandMbps).toBeCloseTo(120);
    expect(after.metrics?.unservedDemandMbps).toBe(0);
    expect(after.metrics?.overloadedLinkCount).toBe(0);
    expect(after.eventHistory.some((record) => record.eventType === "DEMAND_SURGE_ENDED")).toBe(true);
  });
});

describe("orbital congestion indicators", () => {
  function satelliteAt(id: string, altitudeMeters: number, raanDeg: number): SatelliteDefinition {
    const definition = makeSatelliteDefinition(id, {
      orbitRadiusMeters: 6_371_000 + altitudeMeters,
      meanAnomalyAtEpochRad: 0,
    });
    definition.orbit.raanRad = (raanDeg * Math.PI) / 180;
    return definition;
  }

  it("computes shell density and shared-plane occupancy from real orbital elements", () => {
    const satellites = [
      ...Array.from({ length: 16 }, (_, index) => satelliteAt(`cluster-${index}`, 850_000, 60)),
      ...Array.from({ length: 4 }, (_, index) => satelliteAt(`plane-${index}`, 600_000, 15)),
    ];
    const assessment = assessOrbitalCongestion(satellites, DEFAULT_ORBITAL_CONGESTION_CONFIG);
    const shell = assessment.regions.find((region) => region.id === "shell-700-1000");
    expect(shell?.satelliteCount).toBe(16);
    expect(shell?.busiestPlaneSatelliteCount).toBe(16);
    expect(shell?.status).toBe("high");
    expect(shell?.densityPerBillionKm3).toBeGreaterThan(0.07);
    expect(shell?.densityPerBillionKm3).toBeLessThan(0.09);
    expect(assessment.congestedRegionIds).toContain("shell-700-1000");
    expect(assessment.collisionRiskModeled).toBe(false);
    expect(assessment.limitations).toMatch(/not collision probability/i);
  });

  it("supports user-defined thresholds and validates configuration", () => {
    const satellites = Array.from({ length: 16 }, (_, index) => satelliteAt(`cluster-${index}`, 850_000, 60));
    const relaxed = assessOrbitalCongestion(satellites, {
      ...DEFAULT_ORBITAL_CONGESTION_CONFIG,
      densityWarningPerBillionKm3: 0.1,
      densityHighPerBillionKm3: 0.2,
      planeWarningSatellites: 20,
      planeHighSatellites: 25,
    });
    const shell = relaxed.regions.find((region) => region.id === "shell-700-1000");
    expect(shell?.status).toBe("low");
    expect(relaxed.congestedRegionIds).toEqual([]);

    expect(() =>
      validateOrbitalCongestionConfig({
        ...DEFAULT_ORBITAL_CONGESTION_CONFIG,
        densityWarningPerBillionKm3: 0.2,
        densityHighPerBillionKm3: 0.1,
      }),
    ).toThrow(/densityHighPerBillionKm3/);
    expect(() =>
      validateOrbitalCongestionConfig({
        ...DEFAULT_ORBITAL_CONGESTION_CONFIG,
        planeWarningSatellites: 10,
        planeHighSatellites: 5,
      }),
    ).toThrow(/planeHighSatellites/);
    expect(() =>
      validateOrbitalCongestionConfig({
        ...DEFAULT_ORBITAL_CONGESTION_CONFIG,
        regions: [
          { id: "dup", label: "A", minAltitudeMeters: 300_000, maxAltitudeMeters: 700_000 },
          { id: "dup", label: "B", minAltitudeMeters: 700_000, maxAltitudeMeters: 1_000_000 },
        ],
      }),
    ).toThrow(/Duplicate/);
    expect(() =>
      validateOrbitalCongestionConfig({
        ...DEFAULT_ORBITAL_CONGESTION_CONFIG,
        regions: [{ id: "bad", label: "Bad", minAltitudeMeters: 700_000, maxAltitudeMeters: 600_000 }],
      }),
    ).toThrow(RangeError);
  });

  it("scenario run state survives initial-state normalization and cloning inputs", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const initial = stateOf(engine);
    expect(initial.scenarioRun).toBeNull();
    const run: ScenarioRunState = {
      scenarioId: "test-run",
      schedule: [],
      durationSimSeconds: 10,
      firedScheduleIds: [],
      skippedScheduleIds: [],
      completed: false,
      completedAtSimSeconds: null,
      lowestGroundReachableSatellites: null,
      lowestOperationalSatellites: null,
      lowestActiveLinks: null,
      highestUnservedDemandMbps: 0,
      highestOverloadedLinkCount: 0,
      highestConnectedComponents: 0,
      lastScenarioDisruptionSimSeconds: null,
      recoveredToBaselineAtSimSeconds: null,
      scenarioDisruptionEventIds: [],
      userInterventionEventIds: [],
    };
    const config = createSimulationConfig({ scenarioId: "test-run" });
    const state = createSpaceInitialState(
      {
        id: "test-run",
        satellites: [makeSatelliteDefinition("sat-one")],
        scenarioRun: run,
      },
      config,
    );
    expect(state.scenarioRun?.scenarioId).toBe("test-run");
  });
});
