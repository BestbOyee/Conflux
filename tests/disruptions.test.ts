import { describe, expect, it } from "vitest";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import type { SimulationEventPayloads, SimulationEventType } from "@/types/simulation";
import { buildOverheadSatelliteEngine, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch, buildEngine, stateOf } from "./phase4Fixtures";

function eventOf<K extends SimulationEventType>(
  type: K,
  payload: SimulationEventPayloads[K],
  id: string,
  occurredAtSimSeconds = 0,
) {
  return createSimulationEvent(type, payload, { id, occurredAtSimSeconds });
}

describe("satellite failures and restoration", () => {
  it("removes all links, updates the graph and metrics, and restores using current visibility", () => {
    const { engine } = buildOverheadSatelliteEngine();
    expect(stateOf(engine).links).toHaveLength(1);

    const disabled = engine.dispatchEvent(
      eventOf("SATELLITE_DISABLED", { satelliteId: "sat-one", reason: "Bus failure" }, "evt-disable"),
    );
    expect(disabled).toEqual({ accepted: true });
    let state = stateOf(engine);
    expect(state.satellites[0]?.status).toBe("offline");
    expect(state.links).toEqual([]);
    expect(state.metrics).toMatchObject({
      operationalSatellites: 0,
      activeLinks: 0,
      connectedComponents: 2,
      isolatedNodes: 2,
    });
    expect(state.eventHistory).toHaveLength(1);
    expect(state.eventHistory[0]?.directEffects.some((line) => line.includes("marked offline"))).toBe(true);
    expect(state.eventHistory[0]?.affectedLinkIds).toEqual(["link-sg-sat-one-gs-one"]);

    // Advance until the satellite is far beyond the station horizon while offline.
    engine.step(600);
    state = stateOf(engine);
    expect(state.satellites[0]?.status).toBe("offline");

    const restored = engine.dispatchEvent(
      eventOf(
        "SATELLITE_ENABLED",
        { satelliteId: "sat-one" },
        "evt-restore",
        600,
      ),
    );
    expect(restored).toEqual({ accepted: true });
    state = stateOf(engine);
    expect(state.satellites[0]?.status).toBe("operational");
    // Restoring does not recreate the former link at a new orbital position.
    expect(state.links).toEqual([]);
    expect(state.groundStations[0]?.visibleSatelliteIds).toEqual([]);
    expect(state.activeDisruptions).toEqual([]);
    expect(state.metrics?.activeLinks).toBe(0);
  });

  it("restores a link that is still geometrically visible at the current time", () => {
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent(eventOf("SATELLITE_DISABLED", { satelliteId: "sat-one" }, "evt-disable"));
    expect(stateOf(engine).links).toEqual([]);
    engine.step(1);
    engine.dispatchEvent(eventOf("SATELLITE_ENABLED", { satelliteId: "sat-one" }, "evt-restore", 1));
    expect(stateOf(engine).links).toHaveLength(1);
    expect(stateOf(engine).metrics?.activeLinks).toBe(1);
  });
});

describe("ground-station outages and restoration", () => {
  it("removes only the failed station's links and keeps alternative stations working", () => {
    // Two stations at the same sub-satellite point so both are visible.
    const stationA = makeStation({ id: "gs-one", name: "Station One" });
    const stationB = makeStation({ id: "gs-two", name: "Station Two" });
    const satellite = makeSatelliteDefinition("sat-one", {
      meanAnomalyAtEpochRad: orbitOverStationAtEpoch(stationA),
    });
    const { engine } = buildEngine({
      satellites: [satellite],
      groundStations: [stationA, stationB],
    });
    expect(stateOf(engine).links).toHaveLength(2);

    engine.dispatchEvent(
      eventOf("GROUND_STATION_DISABLED", { groundStationId: "gs-one" }, "evt-outage"),
    );
    let state = stateOf(engine);
    expect(state.groundStations.find((s) => s.id === "gs-one")?.status).toBe("offline");
    expect(state.groundStations.find((s) => s.id === "gs-two")?.status).toBe("operational");
    expect(state.links.map((link) => link.id)).toEqual(["link-sg-sat-one-gs-two"]);
    expect(state.metrics).toMatchObject({
      operationalGroundStations: 1,
      activeLinks: 1,
      connectedComponents: 2,
      isolatedNodes: 1,
      groundReachableSatellites: 1,
    });
    expect(
      state.eventHistory[0]?.consequences.some(
        (consequence) =>
          consequence.kind === "satellite-lost-ground-access" ||
          consequence.kind === "satellite-disconnected",
      ),
    ).toBe(false);

    engine.dispatchEvent(
      eventOf("GROUND_STATION_ENABLED", { groundStationId: "gs-one" }, "evt-restore", 0),
    );
    state = stateOf(engine);
    expect(state.links).toHaveLength(2);
    expect(state.activeDisruptions).toEqual([]);
    expect(state.metrics?.operationalGroundStations).toBe(2);
  });

  it("explains ground-access loss as an indirect consequence while the satellite stays operational", () => {
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent(
      eventOf(
        "GROUND_STATION_DISABLED",
        { groundStationId: "gs-one", reason: "Power outage" },
        "evt-outage",
      ),
    );
    const state = stateOf(engine);
    expect(state.satellites[0]?.status).toBe("operational");
    expect(state.satellites[0]?.status).not.toBe("offline");
    expect(state.activeDisruptions.map((entry) => entry.kind)).toEqual(["ground-station-disabled"]);
    const consequences = state.eventHistory[0]?.consequences ?? [];
    expect(
      consequences.some(
        (consequence) =>
          consequence.kind === "satellite-lost-ground-access" &&
          consequence.targetId === "sat-one" &&
          consequence.causeEventId === "evt-outage" &&
          consequence.description.includes("remains operational"),
      ),
    ).toBe(true);
    expect(state.metrics).toMatchObject({
      operationalSatellites: 1,
      operationalGroundStations: 0,
      groundReachableSatellites: 0,
      satellitesWithoutGroundConnection: 1,
    });
  });

  it("does not reconnect a restored station when the satellite is no longer visible", () => {
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent(
      eventOf("GROUND_STATION_DISABLED", { groundStationId: "gs-one" }, "evt-outage"),
    );
    engine.step(600);
    engine.dispatchEvent(
      eventOf("GROUND_STATION_ENABLED", { groundStationId: "gs-one" }, "evt-restore", 600),
    );
    const state = stateOf(engine);
    expect(state.groundStations[0]?.status).toBe("operational");
    expect(state.links).toEqual([]);
    expect(state.groundStations[0]?.visibleSatelliteIds).toEqual([]);
  });
});

describe("communication link failures", () => {
  it("persists a failed link as non-active until explicitly restored", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const linkId = "link-sg-sat-one-gs-one";
    expect(
      engine.dispatchEvent(
        eventOf("COMMUNICATION_FAILURE", { linkId, reason: "Interference" }, "evt-link-fail"),
      ),
    ).toEqual({ accepted: true });

    let state = stateOf(engine);
    expect(state.failedLinkIds).toEqual([linkId]);
    expect(state.links).toHaveLength(1);
    expect(state.links[0]?.status).toBe("failed");
    expect(state.metrics).toMatchObject({ activeLinks: 0, failedLinks: 1, isolatedNodes: 2 });
    expect(state.groundStations[0]?.activeLinkIds).toEqual([]);
    expect(state.eventHistory[0]?.affectedLinkIds).toContain(linkId);

    // Routine visibility rebuilds must not recreate the manually failed link.
    engine.step(1);
    state = stateOf(engine);
    expect(state.links[0]?.status).toBe("failed");
    expect(state.failedLinkIds).toEqual([linkId]);
    expect(state.metrics?.activeLinks).toBe(0);

    expect(
      engine.dispatchEvent(
        eventOf("COMMUNICATION_RESTORED", { linkId }, "evt-link-restore", 1),
      ),
    ).toEqual({ accepted: true });
    state = stateOf(engine);
    expect(state.failedLinkIds).toEqual([]);
    expect(state.links[0]?.status).toBe("active");
    expect(state.metrics).toMatchObject({ activeLinks: 1, failedLinks: 0 });
    expect(state.activeDisruptions).toEqual([]);
  });

  it("restores a failed link only if visibility permits it at the current time", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const linkId = "link-sg-sat-one-gs-one";
    engine.dispatchEvent(eventOf("COMMUNICATION_FAILURE", { linkId }, "evt-fail"));
    engine.step(600);
    expect(stateOf(engine).failedLinkIds).toEqual([linkId]);
    expect(stateOf(engine).links).toEqual([]);

    engine.dispatchEvent(eventOf("COMMUNICATION_RESTORED", { linkId }, "evt-restore", 600));
    const state = stateOf(engine);
    expect(state.failedLinkIds).toEqual([]);
    expect(state.links).toEqual([]);
    expect(state.metrics?.activeLinks).toBe(0);
  });

  it("rejects failing an already failed or unknown link and restoring a non-failed link", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const linkId = "link-sg-sat-one-gs-one";
    engine.dispatchEvent(eventOf("COMMUNICATION_FAILURE", { linkId }, "evt-fail"));
    const before = engine.getState();
    expect(
      engine.dispatchEvent(eventOf("COMMUNICATION_FAILURE", { linkId }, "evt-fail-again")).accepted,
    ).toBe(false);
    expect(
      engine.dispatchEvent(
        eventOf("COMMUNICATION_FAILURE", { linkId: "link-missing" }, "evt-fail-missing"),
      ).accepted,
    ).toBe(false);
    expect(
      engine.dispatchEvent(
        eventOf("COMMUNICATION_RESTORED", { linkId: "link-missing" }, "evt-restore-missing"),
      ).accepted,
    ).toBe(false);
    expect(engine.getState()).toBe(before);
  });
});

describe("satellite power model", () => {
  it("consumes power with simulated time and fails automatically below threshold", () => {
    const { engine } = buildOverheadSatelliteEngine({
      satelliteOverrides: {
        powerCapacityWh: 1_000,
        operationalPowerThresholdWh: 500,
        powerConsumptionRateWatts: 72_000,
        powerGenerationRateWatts: 0,
      },
    });
    expect(stateOf(engine).satellites[0]?.currentPowerWh).toBe(1_000);

    engine.step(25);
    expect(stateOf(engine).satellites[0]?.currentPowerWh).toBeCloseTo(500, 9);
    expect(stateOf(engine).satellites[0]?.status).toBe("operational");
    expect(stateOf(engine).links).toHaveLength(1);

    engine.step(1);
    const state = stateOf(engine);
    expect(state.satellites[0]?.status).toBe("offline");
    expect(state.satellites[0]?.currentPowerWh).toBe(0);
    expect(state.links).toEqual([]);
    expect(state.activeDisruptions).toHaveLength(1);
    expect(state.activeDisruptions[0]?.kind).toBe("power-depleted");
    expect(state.activeDisruptions[0]?.targetId).toBe("sat-one");

    const record = state.eventHistory[state.eventHistory.length - 1];
    expect(record?.eventType).toBe("POWER_DEPLETED");
    expect(record?.source).toBe("automatic");
    expect(record?.affectedLinkIds).toEqual(["link-sg-sat-one-gs-one"]);
    expect(record?.directEffects.some((line) => line.includes("Removed 1 active link"))).toBe(true);
  });

  it("generates power when generation exceeds consumption", () => {
    const { engine } = buildOverheadSatelliteEngine({
      satelliteOverrides: {
        powerCapacityWh: 1_000,
        operationalPowerThresholdWh: 100,
        powerConsumptionRateWatts: 100,
        powerGenerationRateWatts: 460,
      },
      // Start with less than full power by reducing after build is not needed:
      // consumption test covers drain; here net positive clamps at capacity.
    });
    const before = stateOf(engine).satellites[0]?.currentPowerWh ?? 0;
    engine.step(3600);
    expect(stateOf(engine).satellites[0]?.currentPowerWh).toBe(before);
  });

  it("restores power and recovers a power-depleted satellite", () => {
    const { engine } = buildOverheadSatelliteEngine({
      satelliteOverrides: {
        powerCapacityWh: 1_000,
        operationalPowerThresholdWh: 500,
        powerConsumptionRateWatts: 240,
        powerGenerationRateWatts: 0,
      },
    });
    engine.dispatchEvent(eventOf("POWER_DEPLETED", { satelliteId: "sat-one" }, "evt-deplete"));
    expect(stateOf(engine).satellites[0]?.status).toBe("offline");
    expect(stateOf(engine).links).toEqual([]);
    expect(
      engine.dispatchEvent(
        eventOf("SATELLITE_ENABLED", { satelliteId: "sat-one" }, "evt-enable-rejected"),
      ).accepted,
    ).toBe(false);

    expect(
      engine.dispatchEvent(
        eventOf("POWER_RESTORED", { satelliteId: "sat-one", powerWh: 1_000 }, "evt-power-on"),
      ),
    ).toEqual({ accepted: true });
    const state = stateOf(engine);
    expect(state.satellites[0]?.status).toBe("operational");
    expect(state.satellites[0]?.currentPowerWh).toBe(1_000);
    expect(state.links).toHaveLength(1);
    expect(state.activeDisruptions).toEqual([]);
  });

  it("rejects restoration below threshold or above capacity", () => {
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent(eventOf("POWER_DEPLETED", { satelliteId: "sat-one" }, "evt-deplete"));
    const before = engine.getState();
    expect(
      engine.dispatchEvent(
        eventOf("POWER_RESTORED", { satelliteId: "sat-one", powerWh: 300 }, "evt-low"),
      ).accepted,
    ).toBe(false);
    expect(
      engine.dispatchEvent(
        eventOf("POWER_RESTORED", { satelliteId: "sat-one", powerWh: 9_999 }, "evt-high"),
      ).accepted,
    ).toBe(false);
    expect(engine.getState()).toBe(before);
  });

  it("produces identical power states for identical inputs and event sequences", () => {
    const overrides = {
      powerCapacityWh: 1_000,
      operationalPowerThresholdWh: 999.5,
      powerConsumptionRateWatts: 3_600,
      powerGenerationRateWatts: 0,
    };
    const first = buildOverheadSatelliteEngine({ satelliteOverrides: overrides });
    const second = buildOverheadSatelliteEngine({ satelliteOverrides: overrides });
    for (const engine of [first.engine, second.engine]) {
      engine.step(1);
    }
    expect(stateOf(second.engine)).toEqual(stateOf(first.engine));
    for (const engine of [first.engine, second.engine]) {
      engine.dispatchEvent(eventOf("POWER_RESTORED", { satelliteId: "sat-one" }, "evt-restore", 1));
    }
    expect(stateOf(second.engine)).toEqual(stateOf(first.engine));
    expect(stateOf(first.engine).satellites[0]?.status).toBe("operational");
  });

  it("processes a low-battery manual change as a causal secondary depletion event", () => {
    const { engine } = buildOverheadSatelliteEngine({
      satelliteOverrides: {
        powerCapacityWh: 5_000,
        operationalPowerThresholdWh: 500,
        powerConsumptionRateWatts: 240,
        powerGenerationRateWatts: 150,
      },
    });
    engine.dispatchEvent(
      eventOf("SATELLITE_POWER_CHANGED", { satelliteId: "sat-one", powerWh: 400 }, "evt-power-low"),
    );
    let state = stateOf(engine);
    expect(state.satellites[0]?.status).toBe("offline");
    expect(state.eventHistory.map((record) => record.eventType)).toEqual([
      "SATELLITE_POWER_CHANGED",
      "POWER_DEPLETED",
    ]);
    expect(state.eventHistory[1]?.source).toBe("automatic");
    expect(state.eventHistory[1]?.causedByEventId).toBe("evt-power-low");
    expect(state.eventHistory[1]?.targetId).toBe("sat-one");

    engine.dispatchEvent(
      eventOf(
        "SATELLITE_POWER_CHANGED",
        { satelliteId: "sat-one", powerWh: 1_000 },
        "evt-power-high",
      ),
    );
    state = stateOf(engine);
    expect(state.satellites[0]?.status).toBe("operational");
    expect(state.satellites[0]?.currentPowerWh).toBe(1_000);
    expect(state.eventHistory.map((record) => record.eventType)).toEqual([
      "SATELLITE_POWER_CHANGED",
      "POWER_DEPLETED",
      "SATELLITE_POWER_CHANGED",
      "POWER_RESTORED",
    ]);
    expect(state.eventHistory[3]?.causedByEventId).toBe("evt-power-high");
    expect(state.links).toHaveLength(1);
    const ids = state.eventHistory.map((record) => record.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("rejects a manual power change above satellite capacity", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const before = engine.getState();
    expect(
      engine.dispatchEvent(
        eventOf(
          "SATELLITE_POWER_CHANGED",
          { satelliteId: "sat-one", powerWh: 9_999 },
          "evt-too-high",
        ),
      ).accepted,
    ).toBe(false);
    expect(engine.getState()).toBe(before);
  });
});

describe("communication demand, capacity, and overload", () => {
  it("handles demand below, equal to, and above available capacity", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const node = { kind: "satellite" as const, id: "sat-one" };

    engine.dispatchEvent(
      eventOf("DEMAND_CHANGED", { node, demandMbps: 300 }, "evt-d1"),
    );
    let link = stateOf(engine).links[0];
    expect(link).toMatchObject({
      offeredDemandMbps: 300,
      allocatedDemandMbps: 300,
      unservedDemandMbps: 0,
    });
    expect(link?.utilization).toBeCloseTo(300 / 800, 10);

    engine.dispatchEvent(
      eventOf("DEMAND_CHANGED", { node, demandMbps: 800 }, "evt-d2"),
    );
    link = stateOf(engine).links[0];
    expect(link).toMatchObject({
      offeredDemandMbps: 800,
      allocatedDemandMbps: 800,
      unservedDemandMbps: 0,
      remainingCapacityMbps: 0,
    });
    expect(link?.utilization).toBe(1);
    expect(stateOf(engine).metrics).toMatchObject({
      overloadedLinkCount: 0,
      overloadedNodeCount: 0,
      unservedDemandMbps: 0,
    });

    engine.dispatchEvent(
      eventOf("DEMAND_CHANGED", { node, demandMbps: 1_000 }, "evt-d3"),
    );
    const state = stateOf(engine);
    link = state.links[0];
    expect(link).toMatchObject({
      offeredDemandMbps: 1_000,
      allocatedDemandMbps: 800,
      unservedDemandMbps: 200,
      remainingCapacityMbps: 0,
    });
    expect(link?.utilization).toBe(1);
    expect(state.metrics).toMatchObject({
      availableLinkCapacityMbps: 800,
      totalAllocatedDemandMbps: 800,
      unservedDemandMbps: 200,
      overloadedLinkCount: 1,
      overloadedNodeCount: 1,
    });
    expect(state.satellites[0]?.status).toBe("operational");
    expect(state.groundStations[0]?.status).toBe("operational");
  });

  it("reports overloaded nodes when explicit demand exceeds node capacity and allows decrease", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const node = { kind: "ground-station" as const, id: "gs-one" };
    engine.dispatchEvent(
      eventOf("DEMAND_CHANGED", { node, demandMbps: 850 }, "evt-high"),
    );
    let state = stateOf(engine);
    expect(state.metrics).toMatchObject({
      overloadedLinkCount: 1,
      overloadedNodeCount: 1,
      unservedDemandMbps: 50,
    });
    expect(state.eventHistory[0]?.consequences.some((c) => c.kind === "unserved-demand")).toBe(true);
    expect(state.links[0]?.status).toBe("active");

    engine.dispatchEvent(
      eventOf("DEMAND_CHANGED", { node, demandMbps: 50 }, "evt-low"),
    );
    state = stateOf(engine);
    expect(state.links[0]).toMatchObject({
      offeredDemandMbps: 50,
      allocatedDemandMbps: 50,
      unservedDemandMbps: 0,
    });
    expect(state.links[0]?.utilization).toBeCloseTo(50 / 800, 10);
    expect(state.metrics).toMatchObject({
      unservedDemandMbps: 0,
      overloadedLinkCount: 0,
      overloadedNodeCount: 0,
    });
  });

  it("respects smaller endpoint capacity and does not fail unrelated infrastructure", () => {
    const { engine } = buildOverheadSatelliteEngine({ stationCapacityMbps: 100 });
    engine.dispatchEvent(
      eventOf(
        "DEMAND_CHANGED",
        { node: { kind: "ground-station", id: "gs-one" }, demandMbps: 300 },
        "evt-overload",
      ),
    );
    const state = stateOf(engine);
    expect(state.links[0]?.capacityMbps).toBe(100);
    expect(state.links[0]).toMatchObject({
      offeredDemandMbps: 300,
      allocatedDemandMbps: 100,
      unservedDemandMbps: 200,
    });
    expect(state.links[0]?.status).toBe("active");
    expect(state.satellites[0]?.status).toBe("operational");
    expect(state.groundStations[0]?.status).toBe("operational");
    expect(state.metrics?.activeLinks).toBe(1);
    expect(state.metrics).toMatchObject({
      overloadedLinkCount: 1,
      overloadedNodeCount: 1,
      unservedDemandMbps: 200,
    });
  });

  it("counts explicit demand with no active links as unserved demand", () => {
    const station = makeStation();
    const { engine } = buildEngine({
      satellites: [],
      groundStations: [station],
    });
    engine.dispatchEvent(
      eventOf(
        "DEMAND_CHANGED",
        { node: { kind: "ground-station", id: "gs-one" }, demandMbps: 250 },
        "evt-isolated-demand",
      ),
    );
    expect(stateOf(engine).metrics).toMatchObject({
      activeLinks: 0,
      unservedDemandMbps: 250,
      totalAllocatedDemandMbps: 0,
    });
  });

  it("rejects unknown demand targets and invalid values", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const before = engine.getState();
    expect(
      engine.dispatchEvent(
        eventOf(
          "DEMAND_CHANGED",
          { node: { kind: "satellite", id: "missing" }, demandMbps: 100 },
          "evt-missing",
        ),
      ).accepted,
    ).toBe(false);
    expect(
      engine.dispatchEvent(
        eventOf(
          "DEMAND_CHANGED",
          { node: { kind: "satellite", id: "sat-one" }, demandMbps: -10 },
          "evt-negative",
        ),
      ).accepted,
    ).toBe(false);
    expect(engine.getState()).toBe(before);
  });
});
