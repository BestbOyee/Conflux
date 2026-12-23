import { describe, expect, it } from "vitest";
import {
  createSimulationEvent,
  isSimulationEvent,
  isSimulationEventType,
  SIMULATION_EVENT_TYPES,
} from "@/lib/simulation/core/SimulationEvent";
import { validateSimulationEventPayload } from "@/lib/simulation/failures/eventValidation";
import {
  buildDisruptionComparison,
} from "@/lib/simulation/failures/comparison";
import { analyzeNodeRemovalImpact } from "@/lib/simulation/failures/impact";
import type { SimulationMetrics } from "@/types/simulation";
import { buildOverheadSatelliteEngine, stateOf } from "./phase4Fixtures";

describe("Phase 4 event system", () => {
  it("creates typed events with source, description, id, time, and payload", () => {
    const event = createSimulationEvent(
      "DEMAND_CHANGED",
      { node: { kind: "satellite", id: "sat-one" }, demandMbps: 400 },
      {
        id: "evt-1",
        occurredAtSimSeconds: 12,
        source: "scenario",
        description: "Scenario increased demand.",
      },
    );
    expect(event).toEqual({
      id: "evt-1",
      type: "DEMAND_CHANGED",
      occurredAtSimSeconds: 12,
      source: "scenario",
      description: "Scenario increased demand.",
      payload: { node: { kind: "satellite", id: "sat-one" }, demandMbps: 400 },
    });
    expect(isSimulationEvent(event)).toBe(true);
    expect(isSimulationEventType(event.type)).toBe(true);
    expect(SIMULATION_EVENT_TYPES).toContain("COMMUNICATION_RESTORED");
    expect(SIMULATION_EVENT_TYPES).toContain("POWER_RESTORED");
    expect(SIMULATION_EVENT_TYPES).toContain("SATELLITE_POWER_CHANGED");
  });

  it("defaults source to user and rejects invalid envelopes and sources", () => {
    const event = createSimulationEvent(
      "SATELLITE_ENABLED",
      { satelliteId: "sat-one" },
      { id: "evt-1", occurredAtSimSeconds: 0 },
    );
    expect(event.source).toBe("user");
    expect(isSimulationEvent({ ...event, source: undefined })).toBe(false);
    expect(isSimulationEvent({ ...event, source: "unknown" })).toBe(false);
    expect(isSimulationEvent({ ...event, id: "" })).toBe(false);
    expect(() =>
      createSimulationEvent(
        "SATELLITE_ENABLED",
        { satelliteId: "sat-one" },
        { id: "e", occurredAtSimSeconds: 0, source: "nonsense" as never },
      ),
    ).toThrow(RangeError);
  });

  it("validates demand and power payload bounds separately from state", () => {
    const validDemand = createSimulationEvent(
      "DEMAND_CHANGED",
      { node: { kind: "satellite", id: "sat-one" }, demandMbps: 100 },
      { id: "e1", occurredAtSimSeconds: 0 },
    );
    expect(validateSimulationEventPayload(validDemand)).toEqual({ valid: true });

    const negativeDemand = createSimulationEvent(
      "DEMAND_CHANGED",
      { node: { kind: "satellite", id: "sat-one" }, demandMbps: -1 },
      { id: "e2", occurredAtSimSeconds: 0 },
    );
    expect(validateSimulationEventPayload(negativeDemand)).toMatchObject({ valid: false });

    const nanPower = createSimulationEvent(
      "SATELLITE_POWER_CHANGED",
      { satelliteId: "sat-one", powerWh: Number.NaN },
      { id: "e3", occurredAtSimSeconds: 0 },
    );
    expect(validateSimulationEventPayload(nanPower)).toMatchObject({ valid: false });

    const badNode = createSimulationEvent(
      "DEMAND_CHANGED",
      { node: { kind: "network", id: "x" } as never, demandMbps: 100 },
      { id: "e4", occurredAtSimSeconds: 0 },
    );
    expect(validateSimulationEventPayload(badNode)).toMatchObject({ valid: false });
  });

  it("rejects invalid events without changing state and rejects duplicate event ids", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const before = engine.getState();
    const invalid = createSimulationEvent(
      "SATELLITE_POWER_CHANGED",
      { satelliteId: "sat-one", powerWh: Number.NaN },
      { id: "evt-bad", occurredAtSimSeconds: 0 },
    );
    expect(engine.dispatchEvent(invalid).accepted).toBe(false);
    expect(engine.getState()).toBe(before);

    const disable = createSimulationEvent(
      "SATELLITE_DISABLED",
      { satelliteId: "sat-one" },
      { id: "evt-same", occurredAtSimSeconds: 0 },
    );
    expect(engine.dispatchEvent(disable)).toEqual({ accepted: true });
    const afterFirst = engine.getState();
    const duplicate = engine.dispatchEvent(
      createSimulationEvent(
        "GROUND_STATION_DISABLED",
        { groundStationId: "gs-one" },
        { id: "evt-same", occurredAtSimSeconds: 0 },
      ),
    );
    expect(duplicate.accepted).toBe(false);
    expect(engine.getState()).toBe(afterFirst);
  });

  it("records history in deterministic simulation-time order with direct and indirect effects", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const events = [
      createSimulationEvent(
        "DEMAND_CHANGED",
        { node: { kind: "satellite", id: "sat-one" }, demandMbps: 300 },
        { id: "evt-1", occurredAtSimSeconds: 0, source: "user" },
      ),
      createSimulationEvent(
        "GROUND_STATION_DISABLED",
        { groundStationId: "gs-one", reason: "Scheduled outage" },
        { id: "evt-2", occurredAtSimSeconds: 5, source: "scenario" },
      ),
      createSimulationEvent(
        "GROUND_STATION_ENABLED",
        { groundStationId: "gs-one" },
        { id: "evt-3", occurredAtSimSeconds: 10, source: "user" },
      ),
    ];
    for (const event of events) {
      expect(engine.dispatchEvent(event)).toEqual({ accepted: true });
    }
    let state = stateOf(engine);
    expect(state.eventHistory.map((record) => record.id)).toEqual(["evt-1", "evt-2", "evt-3"]);
    expect(state.eventHistory.map((record) => record.occurredAtSimSeconds)).toEqual([0, 5, 10]);
    expect(state.eventHistory[1]?.source).toBe("scenario");
    expect(state.eventHistory[1]?.directEffects.some((text) => text.includes("marked offline"))).toBe(true);
    expect(
      state.eventHistory[1]?.consequences.some(
        (consequence) =>
          consequence.kind === "satellite-lost-ground-access" &&
          consequence.targetId === "sat-one" &&
          consequence.causeEventId === "evt-2" &&
          consequence.description.length > 0,
      ),
    ).toBe(true);

    // Apply the same event sequence to a fresh engine: history and state match.
    const second = buildOverheadSatelliteEngine();
    for (const event of events) {
      second.engine.dispatchEvent(event);
    }
    state = stateOf(engine);
    expect(stateOf(second.engine)).toEqual(state);
  });
});

describe("before-and-after comparison helpers", () => {
  function metrics(overrides: Partial<SimulationMetrics> = {}): SimulationMetrics {
    return {
      totalSatellites: 2,
      totalGroundStations: 1,
      operationalSatellites: 2,
      operationalGroundStations: 1,
      activeLinks: 1,
      failedLinks: 0,
      satelliteGroundLinks: 1,
      interSatelliteLinks: 0,
      connectedComponents: 2,
      isolatedNodes: 1,
      satellitesWithoutGroundConnection: 1,
      groundReachableSatellites: 1,
      reachableOperationalGroundStations: 1,
      averageSatelliteGroundVisibilityFraction: 0.5,
      networkDensity: 0.3,
      averageNodeDegree: 0.6,
      largestComponentSize: 2,
      averageLinkUtilization: 0.2,
      availableLinkCapacityMbps: 800,
      totalAllocatedDemandMbps: 120,
      unservedDemandMbps: 0,
      overloadedLinkCount: 0,
      overloadedNodeCount: 0,
      degradedLinks: 0,
      temporarilyUnavailableLinks: 0,
      ...overrides,
    };
  }

  it("computes absolute and percentage changes and handles zero denominators", () => {
    const baseline = metrics({ activeLinks: 4, unservedDemandMbps: 0, operationalSatellites: 12 });
    const current = metrics({ activeLinks: 2, unservedDemandMbps: 50, operationalSatellites: 9 });
    const rows = buildDisruptionComparison(baseline, current);
    const links = rows.find((row) => row.key === "activeLinks");
    expect(links).toMatchObject({ baseline: 4, current: 2, absoluteChange: -2, percentChange: -0.5 });
    const unserved = rows.find((row) => row.key === "unservedDemandMbps");
    expect(unserved).toMatchObject({ baseline: 0, current: 50, absoluteChange: 50, percentChange: null });
    const sats = rows.find((row) => row.key === "operationalSatellites");
    expect(sats).toMatchObject({ baseline: 12, current: 9, absoluteChange: -3, percentChange: -0.25 });
  });

  it("computes hypothetical node-removal impact without mutating the simulation", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const state = stateOf(engine);
    const beforeLinks = state.links;
    const impact = analyzeNodeRemovalImpact(
      state.satellites,
      state.groundStations,
      state.links,
      { kind: "ground-station", id: "gs-one" },
    );
    expect(impact.currentlyPresent).toBe(true);
    expect(impact.baseline.groundReachableSatellites).toBe(1);
    expect(impact.withoutNode.groundReachableSatellites).toBe(0);
    expect(impact.satellitesLosingGroundAccessIds).toEqual(["sat-one"]);
    expect(state.links).toBe(beforeLinks);
  });
});
