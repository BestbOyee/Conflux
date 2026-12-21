import { describe, expect, it } from "vitest";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { createSpaceInitialState, SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import { buildDisruptionComparison } from "@/lib/simulation/failures/comparison";
import {
  CAPACITY_CRISIS_EXPERIMENT_ID,
  CAPACITY_CRISIS_INITIAL_DEMAND_MBPS,
  CAPACITY_CRISIS_STATION_CAPACITY_MBPS,
  GROUND_BLACKOUT_EXPERIMENT_ID,
  MISSING_SATELLITE_EXPERIMENT_ID,
} from "@/lib/scenarios/disruptionExperiments";
import {
  SCENARIO_SUMMARIES,
  createScenarioById,
  isDisruptionExperiment,
} from "@/lib/scenarios/scenarioRegistry";
import type { SimulationEventPayloads, SimulationEventType } from "@/types/simulation";
import { buildOverheadSatelliteEngine, stateOf } from "./phase4Fixtures";

function eventOf<K extends SimulationEventType>(
  type: K,
  payload: SimulationEventPayloads[K],
  id: string,
  occurredAtSimSeconds = 0,
) {
  return createSimulationEvent(type, payload, { id, occurredAtSimSeconds });
}

function buildScenarioEngine(scenarioId: string): SpaceSimulationEngine {
  const scenario = createScenarioById(scenarioId);
  const config = createSimulationConfig({ scenarioId: scenario.id });
  const initialState = createSpaceInitialState(
    {
      id: scenario.id,
      satellites: scenario.satellites,
      groundStations: scenario.groundStations,
      demandByNodeKey: scenario.initialDemandByNodeKey,
      failedLinkIds: scenario.initialFailedLinkIds,
    },
    config,
  );
  const engine = new SpaceSimulationEngine({
    interSatelliteLinksEnabled: scenario.network?.interSatelliteLinksEnabled ?? false,
    networkUpdateIntervalSeconds: scenario.network?.networkUpdateIntervalSeconds,
  });
  engine.initialize(initialState);
  return engine;
}

describe("cascading consequences and causal explanations", () => {
  it("records indirect connectivity consequences without marking surviving nodes failed", () => {
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent(
      eventOf(
        "GROUND_STATION_DISABLED",
        { groundStationId: "gs-one", reason: "Antenna fault" },
        "evt-outage",
      ),
    );
    const state = stateOf(engine);
    const record = state.eventHistory[0];
    expect(record).toBeDefined();
    if (record === undefined) return;

    expect(state.satellites[0]?.status).toBe("operational");
    expect(state.groundStations[0]?.status).toBe("offline");
    expect(state.activeDisruptions.map((entry) => entry.kind)).toEqual(["ground-station-disabled"]);
    expect(record.source).toBe("user");
    expect(record.eventType).toBe("GROUND_STATION_DISABLED");
    expect(record.affectedLinkIds).toEqual(["link-sg-sat-one-gs-one"]);
    expect(record.directEffects.some((line) => line.includes("marked offline"))).toBe(true);
    expect(record.consequences.every((consequence) => consequence.causeEventId === "evt-outage")).toBe(true);
    expect(record.consequences.map((consequence) => consequence.kind)).toEqual(
      expect.arrayContaining(["satellite-lost-ground-access", "satellite-disconnected", "component-split"]),
    );
    expect(record.affectedNodeKeys).toEqual(
      expect.arrayContaining(["satellite:sat-one", "ground-station:gs-one"]),
    );
    const consequenceIds = record.consequences.map((consequence) => consequence.id);
    expect(new Set(consequenceIds).size).toBe(consequenceIds.length);
  });

  it("ground station outage in the Global Ground Network affects dependent satellites while keeping them operational", () => {
    const engine = buildScenarioEngine("global-ground-network");
    const before = stateOf(engine);
    expect(before.links).toHaveLength(3);
    engine.dispatchEvent(
      eventOf("GROUND_STATION_DISABLED", { groundStationId: "gs-tokyo" }, "evt-tokyo-out"),
    );
    const after = stateOf(engine);
    expect(after.links).toHaveLength(2);
    expect(after.activeDisruptions).toHaveLength(1);
    expect(after.metrics?.operationalSatellites).toBe(12);
    expect(after.metrics?.operationalGroundStations).toBe(5);
    const record = after.eventHistory[0];
    expect(record?.directEffects.some((line) => line.includes("link-sg-demo-sat-10-gs-tokyo"))).toBe(true);
    expect(
      record?.consequences.some(
        (consequence) =>
          consequence.kind === "satellite-lost-ground-access" &&
          consequence.targetId.startsWith("demo-sat-"),
      ),
    ).toBe(true);
    const lost = record?.consequences
      .filter((consequence) => consequence.kind === "satellite-lost-ground-access")
      .map((consequence) => consequence.targetId);
    expect(lost?.length).toBeGreaterThanOrEqual(1);
    for (const satelliteId of lost ?? []) {
      expect(after.satellites.find((satellite) => satellite.id === satelliteId)?.status).toBe(
        "operational",
      );
    }
  });

  it("processes a power-threshold secondary event with a causal parent and no duplicate consequences", () => {
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent(
      eventOf("SATELLITE_POWER_CHANGED", { satelliteId: "sat-one", powerWh: 100 }, "evt-low"),
    );
    let state = stateOf(engine);
    expect(state.eventHistory.map((record) => record.eventType)).toEqual([
      "SATELLITE_POWER_CHANGED",
      "POWER_DEPLETED",
    ]);
    expect(state.eventHistory[1]?.source).toBe("automatic");
    expect(state.eventHistory[1]?.causedByEventId).toBe("evt-low");
    expect(state.eventHistory[1]?.directEffects.length).toBeGreaterThan(0);
    expect(state.eventHistory[1]?.consequences.length).toBeGreaterThan(0);
    expect(state.satellites[0]?.status).toBe("offline");
    expect(state.satellites[0]?.status).not.toBe("operational");

    // A second low power change while already power-depleted must not duplicate
    // the POWER_DEPLETED event or its consequences.
    engine.dispatchEvent(
      eventOf("SATELLITE_POWER_CHANGED", { satelliteId: "sat-one", powerWh: 50 }, "evt-lower"),
    );
    state = stateOf(engine);
    expect(state.eventHistory.filter((record) => record.eventType === "POWER_DEPLETED")).toHaveLength(1);
    expect(state.activeDisruptions.filter((entry) => entry.kind === "power-depleted")).toHaveLength(1);
    const allConsequenceIds = state.eventHistory.flatMap((record) =>
      record.consequences.map((consequence) => consequence.id),
    );
    expect(new Set(allConsequenceIds).size).toBe(allConsequenceIds.length);

    // Replaying the same primary event id is rejected and leaves state untouched.
    const beforeDuplicate = engine.getState();
    expect(
      engine.dispatchEvent(
        eventOf("SATELLITE_POWER_CHANGED", { satelliteId: "sat-one", powerWh: 100 }, "evt-low"),
      ).accepted,
    ).toBe(false);
    expect(engine.getState()).toBe(beforeDuplicate);

    // Recovery is automatic when the manual battery change crosses the threshold.
    engine.dispatchEvent(
      eventOf("SATELLITE_POWER_CHANGED", { satelliteId: "sat-one", powerWh: 1_000 }, "evt-high"),
    );
    state = stateOf(engine);
    expect(state.eventHistory.map((record) => record.eventType)).toEqual([
      "SATELLITE_POWER_CHANGED",
      "POWER_DEPLETED",
      "SATELLITE_POWER_CHANGED",
      "SATELLITE_POWER_CHANGED",
      "POWER_RESTORED",
    ]);
    expect(state.eventHistory[4]?.causedByEventId).toBe("evt-high");
    expect(state.satellites[0]?.status).toBe("operational");
    expect(state.activeDisruptions).toEqual([]);
  });

  it("terminates cascade processing deterministically for identical event sequences", () => {
    const run = () => {
      const { engine } = buildOverheadSatelliteEngine();
      engine.dispatchEvent(eventOf("SATELLITE_POWER_CHANGED", { satelliteId: "sat-one", powerWh: 200 }, "e1"));
      engine.dispatchEvent(eventOf("GROUND_STATION_DISABLED", { groundStationId: "gs-one" }, "e2"));
      engine.dispatchEvent(eventOf("POWER_RESTORED", { satelliteId: "sat-one" }, "e3"));
      engine.dispatchEvent(eventOf("GROUND_STATION_ENABLED", { groundStationId: "gs-one" }, "e4"));
      return stateOf(engine);
    };
    const first = run();
    const second = run();
    expect(second).toEqual(first);
    expect(first.eventHistory.length).toBeLessThan(16);
    expect(first.eventHistory.map((record) => record.id)).toEqual([
      "e1",
      "auto-power-depleted-sat-one-0",
      "e2",
      "e3",
      "e4",
    ]);
  });
});

describe("baseline comparison and experiment reset", () => {
  it("keeps baseline metrics unchanged after disruptions and compares current values", () => {
    const { engine, initialState } = buildOverheadSatelliteEngine();
    let state = stateOf(engine);
    const baseline = state.baselineMetrics;
    expect(baseline).not.toBeNull();
    if (baseline === null) return;

    engine.dispatchEvent(
      eventOf("SATELLITE_DISABLED", { satelliteId: "sat-one" }, "evt-disable"),
    );
    state = stateOf(engine);
    expect(state.baselineMetrics).toEqual(baseline);
    const current = state.metrics;
    expect(current).not.toBeNull();
    if (current === null) return;

    const rows = buildDisruptionComparison(baseline, current);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    expect(byKey.get("operationalSatellites")).toMatchObject({
      baseline: 1,
      current: 0,
      absoluteChange: -1,
      percentChange: -1,
    });
    expect(byKey.get("activeLinks")).toMatchObject({
      baseline: 1,
      current: 0,
      absoluteChange: -1,
      percentChange: -1,
    });
    expect(byKey.get("connectedComponents")).toMatchObject({
      baseline: 1,
      current: 2,
      absoluteChange: 1,
      percentChange: 1,
    });
    expect(byKey.get("isolatedNodes")).toMatchObject({
      baseline: 0,
      current: 2,
      absoluteChange: 2,
      percentChange: null,
    });
    expect(byKey.get("groundReachableSatellites")).toMatchObject({
      baseline: 1,
      current: 0,
      absoluteChange: -1,
      percentChange: -1,
    });
    expect(byKey.get("availableLinkCapacityMbps")).toMatchObject({
      baseline: 800,
      current: 0,
      absoluteChange: -800,
      percentChange: -1,
    });

    // Reset restores the original scenario state and baseline.
    engine.reset(initialState);
    const reset = stateOf(engine);
    expect(reset.satellites[0]?.status).toBe("operational");
    expect(reset.links).toHaveLength(1);
    expect(reset.activeDisruptions).toEqual([]);
    expect(reset.eventHistory).toEqual([]);
    expect(reset.baselineMetrics).toEqual(reset.metrics);
    expect(reset.metrics).toEqual(baseline);
  });
});

describe("predefined Phase 4 disruption experiments", () => {
  it("registers all three experiments with objectives, criteria, and concepts", () => {
    const ids = SCENARIO_SUMMARIES.map((summary) => summary.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        MISSING_SATELLITE_EXPERIMENT_ID,
        GROUND_BLACKOUT_EXPERIMENT_ID,
        CAPACITY_CRISIS_EXPERIMENT_ID,
      ]),
    );
    for (const id of [
      MISSING_SATELLITE_EXPERIMENT_ID,
      GROUND_BLACKOUT_EXPERIMENT_ID,
      CAPACITY_CRISIS_EXPERIMENT_ID,
    ]) {
      expect(isDisruptionExperiment(id)).toBe(true);
      const scenario = createScenarioById(id);
      expect(scenario.description.length).toBeGreaterThan(20);
      expect(scenario.objective?.length ?? 0).toBeGreaterThan(20);
      expect(scenario.completionCriteria?.length ?? 0).toBeGreaterThanOrEqual(3);
      expect(scenario.concepts?.length ?? 0).toBeGreaterThan(20);
      expect(scenario.satellites.length).toBeGreaterThanOrEqual(12);
      expect(scenario.groundStations.length).toBe(6);
    }
    expect(isDisruptionExperiment("global-ground-network")).toBe(false);
  });

  it("Experiment A and B start from a functioning multi-link network and mutate through events", () => {
    for (const id of [MISSING_SATELLITE_EXPERIMENT_ID, GROUND_BLACKOUT_EXPERIMENT_ID]) {
      const engine = buildScenarioEngine(id);
      expect(stateOf(engine).links.length).toBeGreaterThan(0);
      expect(stateOf(engine).metrics?.operationalSatellites).toBe(12);
    }
    const engine = buildScenarioEngine(MISSING_SATELLITE_EXPERIMENT_ID);
    const before = stateOf(engine);
    engine.dispatchEvent(
      eventOf("SATELLITE_DISABLED", { satelliteId: "demo-sat-10" }, "evt-exp-disable"),
    );
    const after = stateOf(engine);
    expect(after.links.length).toBeLessThan(before.links.length);
    expect(after.satellites.find((s) => s.id === "demo-sat-10")?.status).toBe("offline");
  });

  it("Experiment C starts with reduced station capacity and initial demand, and overload emerges from demand change", () => {
    const scenario = createScenarioById(CAPACITY_CRISIS_EXPERIMENT_ID);
    expect(
      scenario.groundStations.every(
        (station) => station.communicationCapacityMbps === CAPACITY_CRISIS_STATION_CAPACITY_MBPS,
      ),
    ).toBe(true);
    Object.values(scenario.initialDemandByNodeKey ?? {}).forEach((demand) => {
      expect(demand).toBe(CAPACITY_CRISIS_INITIAL_DEMAND_MBPS);
    });

    const engine = buildScenarioEngine(CAPACITY_CRISIS_EXPERIMENT_ID);
    const initial = stateOf(engine);
    expect(initial.metrics).toMatchObject({
      activeLinks: 3,
      unservedDemandMbps: 0,
      overloadedLinkCount: 0,
      overloadedNodeCount: 0,
      operationalSatellites: 12,
      operationalGroundStations: 6,
    });
    expect(initial.links.every((link) => link.offeredDemandMbps === 200)).toBe(true);

    engine.dispatchEvent(
      eventOf(
        "DEMAND_CHANGED",
        { node: { kind: "ground-station", id: "gs-tokyo" }, demandMbps: 1_000 },
        "evt-cap-crisis",
      ),
    );
    const overloaded = stateOf(engine);
    expect(overloaded.metrics?.unservedDemandMbps).toBeGreaterThan(0);
    expect(overloaded.metrics?.overloadedLinkCount).toBeGreaterThanOrEqual(1);
    expect(overloaded.metrics?.overloadedNodeCount).toBeGreaterThanOrEqual(1);
    expect(overloaded.metrics?.activeLinks).toBe(3);
    expect(overloaded.satellites.every((satellite) => satellite.status === "operational")).toBe(true);
    expect(overloaded.groundStations.every((station) => station.status === "operational")).toBe(true);
    expect(
      overloaded.eventHistory[0]?.consequences.some((consequence) => consequence.kind === "unserved-demand"),
    ).toBe(true);
  });
});
