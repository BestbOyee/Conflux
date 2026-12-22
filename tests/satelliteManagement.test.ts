import { beforeEach, describe, expect, it } from "vitest";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import {
  applySatelliteChanges,
  createConfiguredSatellite,
  createSatelliteId,
} from "@/lib/simulation/space/satellites";
import { useSimulationStore } from "@/store/simulationStore";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import type { SatelliteDefinition } from "@/types/space";
import {
  buildEngine,
  makeSatelliteDefinition,
  makeStation,
  orbitOverStationAtEpoch,
  stateOf,
} from "./phase4Fixtures";

function overheadDefinition(id: string, station = makeStation(), offsetRad = 0): SatelliteDefinition {
  return makeSatelliteDefinition(id, {
    meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, offsetRad),
  });
}

describe("satellite definition helpers", () => {
  it("builds a validated definition and generates unused ids", () => {
    const base = makeSatelliteDefinition("sat-01");
    const built = createConfiguredSatellite("sat-new", {
      name: "  New Relay  ",
      category: "communication",
      orbit: base.orbit,
      communicationRangeMeters: base.communicationRangeMeters,
      communicationCapacityMbps: base.communicationCapacityMbps,
      powerCapacityWh: base.powerCapacityWh,
      powerConsumptionRateWatts: base.powerConsumptionRateWatts,
      powerGenerationRateWatts: base.powerGenerationRateWatts,
      operationalPowerThresholdWh: base.operationalPowerThresholdWh,
    });
    expect(built.id).toBe("sat-new");
    expect(built.name).toBe("New Relay");
    expect(createSatelliteId(["sat-01", "sat-02"], "sat")).toBe("sat-03");
    expect(() => createConfiguredSatellite("", { ...built })).toThrow(/non-empty/);
    expect(() =>
      createConfiguredSatellite("bad", {
        name: "Bad",
        category: "communication",
        orbit: base.orbit,
        communicationRangeMeters: 0,
        communicationCapacityMbps: 100,
        powerCapacityWh: 100,
        powerConsumptionRateWatts: 10,
        powerGenerationRateWatts: 10,
        operationalPowerThresholdWh: 10,
      }),
    ).toThrow(/Communication range/);
  });

  it("applies non-orbit changes while preserving orbit and runtime fields", () => {
    const { engine } = buildEngine({
      satellites: [overheadDefinition("sat-one")],
      groundStations: [makeStation()],
    });
    engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_POWER_CHANGED",
        { satelliteId: "sat-one", powerWh: 1200 },
        { id: "evt-p", occurredAtSimSeconds: 0 },
      ),
    );
    const runtime = stateOf(engine).satellites[0]!;
    const changed = applySatelliteChanges(runtime, {
      name: "Renamed",
      communicationCapacityMbps: 640,
    });
    expect(changed.name).toBe("Renamed");
    expect(changed.communicationCapacityMbps).toBe(640);
    expect(changed.orbit).toEqual(runtime.orbit);
    expect(changed.status).toBe(runtime.status);
    expect(changed.currentPowerWh).toBe(1200);
    expect(changed.positionEciMeters).toEqual(runtime.positionEciMeters);
  });
});

describe("satellite engine events", () => {
  it("adds a satellite, recalculates links, and rejects a duplicate id", () => {
    const station = makeStation();
    const { engine } = buildEngine({ satellites: [], groundStations: [station] });
    expect(stateOf(engine).links).toHaveLength(0);

    const add = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_ADDED",
        { satellite: overheadDefinition("sat-added", station) },
        { id: "evt-add", occurredAtSimSeconds: 0, description: "Satellite added for test." },
      ),
    );
    expect(add).toEqual({ accepted: true });
    const state = stateOf(engine);
    expect(state.satellites.map((satellite) => satellite.id)).toEqual(["sat-added"]);
    expect(state.links).toHaveLength(1);
    expect(state.eventHistory[0]).toMatchObject({
      eventType: "SATELLITE_ADDED",
      targetKind: "satellite",
      targetId: "sat-added",
    });

    const stateBefore = state;
    const duplicate = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_ADDED",
        { satellite: overheadDefinition("sat-added", station) },
        { id: "evt-add-2", occurredAtSimSeconds: 0 },
      ),
    );
    expect(duplicate.accepted).toBe(false);
    expect(stateOf(engine)).toBe(stateBefore);
  });

  it("modifies and removes satellites; removal drops links and failed link ids", () => {
    const station = makeStation();
    const { engine } = buildEngine({
      satellites: [overheadDefinition("sat-one", station)],
      groundStations: [station],
    });
    const linkId = stateOf(engine).links[0]!.id;

    expect(
      engine.dispatchEvent(
        createSimulationEvent(
          "COMMUNICATION_FAILURE",
          { linkId, reason: "Test link failure" },
          { id: "evt-fail", occurredAtSimSeconds: 0 },
        ),
      ),
    ).toEqual({ accepted: true });
    expect(stateOf(engine).failedLinkIds).toEqual([linkId]);

    const modify = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_MODIFIED",
        { satelliteId: "sat-one", changes: { name: "Relay One", communicationCapacityMbps: 500 } },
        { id: "evt-mod", occurredAtSimSeconds: 0 },
      ),
    );
    expect(modify).toEqual({ accepted: true });
    expect(stateOf(engine).satellites[0]).toMatchObject({
      name: "Relay One",
      communicationCapacityMbps: 500,
    });

    const invalid = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_MODIFIED",
        { satelliteId: "sat-one", changes: { operationalPowerThresholdWh: 9000 } },
        { id: "evt-mod-invalid", occurredAtSimSeconds: 0 },
      ),
    );
    expect(invalid.accepted).toBe(false);

    const remove = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_REMOVED",
        { satelliteId: "sat-one" },
        { id: "evt-remove", occurredAtSimSeconds: 0 },
      ),
    );
    expect(remove).toEqual({ accepted: true });
    const finalState = stateOf(engine);
    expect(finalState.satellites).toEqual([]);
    expect(finalState.links).toEqual([]);
    expect(finalState.failedLinkIds).toEqual([]);
    expect(finalState.eventHistory.at(-1)?.eventType).toBe("SATELLITE_REMOVED");
  });

  it("rejects malformed satellite payloads without changing state", () => {
    const { engine } = buildEngine({ satellites: [makeSatelliteDefinition("sat-one")] });
    const before = stateOf(engine);
    const badDefinition = {
      ...makeSatelliteDefinition("sat-bad"),
      name: "",
    };
    const badAdd = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_ADDED",
        { satellite: badDefinition },
        { id: "evt-bad", occurredAtSimSeconds: 0 },
      ),
    );
    expect(badAdd.accepted).toBe(false);
    expect(stateOf(engine)).toBe(before);
    const missing = engine.dispatchEvent(
      createSimulationEvent(
        "SATELLITE_MODIFIED",
        { satelliteId: "missing", changes: { name: "X" } },
        { id: "evt-missing", occurredAtSimSeconds: 0 },
      ),
    );
    expect(missing.accepted).toBe(false);
  });
});

describe("simulation store satellite management actions", () => {
  beforeEach(() => {
    const state = useSimulationStore.getState();
    if (state.activeScenarioId !== DEFAULT_SCENARIO_ID) {
      state.loadScenario(DEFAULT_SCENARIO_ID);
    }
    useSimulationStore.getState().reset();
  });

  it("adds, updates, disables, restores, and removes a satellite through typed events", () => {
    const before = useSimulationStore.getState().simulationState;
    const id = createSatelliteId(before.satellites.map((satellite) => satellite.id));
    const definition = createConfiguredSatellite(id, {
      name: "Test Relay",
      category: "communication",
      orbit: { ...before.satellites[0]!.orbit, epochUnixSeconds: before.epochUnixSeconds },
      communicationRangeMeters: 2_500_000,
      communicationCapacityMbps: 600,
      powerCapacityWh: 1_200,
      powerConsumptionRateWatts: 240,
      powerGenerationRateWatts: 150,
      operationalPowerThresholdWh: 500,
    });

    const added = useSimulationStore.getState().addSatellite(definition);
    expect(added).toEqual({ accepted: true });
    expect(useSimulationStore.getState().simulationState.satellites).toHaveLength(
      before.satellites.length + 1,
    );

    const updated = useSimulationStore
      .getState()
      .updateSatellite(id, { name: "Renamed Relay", communicationCapacityMbps: 700 });
    expect(updated).toEqual({ accepted: true });
    expect(
      useSimulationStore.getState().simulationState.satellites.find((satellite) => satellite.id === id),
    ).toMatchObject({ name: "Renamed Relay", communicationCapacityMbps: 700 });

    const stateBeforeRejected = useSimulationStore.getState().simulationState;
    const rejected = useSimulationStore
      .getState()
      .updateSatellite(id, { operationalPowerThresholdWh: 5_000 });
    expect(rejected.accepted).toBe(false);
    expect(useSimulationStore.getState().simulationState).toBe(stateBeforeRejected);

    const disabled = useSimulationStore.getState().disableSatellite(id, "Test disable");
    expect(disabled).toEqual({ accepted: true });
    expect(
      useSimulationStore.getState().simulationState.satellites.find((satellite) => satellite.id === id)?.status,
    ).toBe("offline");
    expect(useSimulationStore.getState().enableSatellite(id)).toEqual({ accepted: true });
    expect(useSimulationStore.getState().removeSatellite(id)).toEqual({ accepted: true });
    expect(useSimulationStore.getState().simulationState.satellites).toHaveLength(before.satellites.length);
  });
});
