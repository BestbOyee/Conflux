import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import { SOLAR_STORM_SCENARIO_ID } from "@/lib/scenarios/advancedScenarios";
import { MISSING_SATELLITE_EXPERIMENT_ID } from "@/lib/scenarios/disruptionExperiments";
import { pickDefaultEntitySelection } from "@/lib/simulation/selection/defaultEntity";
import { useSimulationStore } from "@/store/simulationStore";

function resetToDefaultScenario(): void {
  const store = useSimulationStore.getState();
  if (store.activeScenarioId !== DEFAULT_SCENARIO_ID) {
    store.loadScenario(DEFAULT_SCENARIO_ID);
  }
  useSimulationStore.getState().reset();
}

describe("simulation timeline scrubbing and state teardown", () => {
  beforeEach(() => {
    resetToDefaultScenario();
  });

  it("solves the default network on load and picks a connected default entity", () => {
    const state = useSimulationStore.getState();
    expect(state.clockState.timeSeconds).toBe(0);
    expect(state.clockState.running).toBe(false);
    expect(state.simulationState.links.filter((link) => link.status === "active")).toHaveLength(15);
    expect(state.simulationState.metrics?.activeLinks).toBe(15);

    const selection = pickDefaultEntitySelection(
      state.simulationState.satellites,
      state.simulationState.groundStations,
      state.simulationState.links,
    );
    expect(selection).not.toBeNull();
    expect(selection?.kind).toBe("satellite");
    const selectedSatellite = state.simulationState.satellites.find(
      (satellite) => satellite.id === selection?.id,
    );
    expect(selectedSatellite).toBeDefined();
    expect(
      state.simulationState.links.some(
        (link) =>
          link.status === "active" &&
          (link.source.id === selection?.id || link.destination.id === selection?.id),
      ),
    ).toBe(true);
  });

  it("recalculates positions, links, outages, history, and metrics at the target timestamp", () => {
    useSimulationStore.getState().loadScenario(SOLAR_STORM_SCENARIO_ID);
    useSimulationStore.getState().seekTo(60);
    let state = useSimulationStore.getState();
    expect(state.clockState.timeSeconds).toBe(60);
    expect(state.clockState.running).toBe(false);
    expect(state.simulationState.environmentalEffects).toHaveLength(1);
    expect(state.simulationState.satellites.filter((satellite) => satellite.status === "degraded")).toHaveLength(9);
    expect(
      state.simulationState.eventHistory.some((record) => record.eventType === "SPACE_WEATHER_STARTED"),
    ).toBe(true);

    state.disableSatellite("demo-sat-01", "test disruption");
    state.seekTo(120);
    state = useSimulationStore.getState();
    expect(state.clockState.timeSeconds).toBe(120);
    expect(state.simulationState.satellites.find((satellite) => satellite.id === "demo-sat-01")?.status).toBe("offline");
    const forwardSnapshot = JSON.stringify(state.simulationState);

    state.seekTo(0);
    state = useSimulationStore.getState();
    expect(state.clockState.timeSeconds).toBe(0);
    expect(state.simulationState.eventHistory).toHaveLength(0);
    expect(state.simulationState.environmentalEffects).toHaveLength(0);
    expect(state.simulationState.satellites.find((satellite) => satellite.id === "demo-sat-01")?.status).toBe("operational");

    state.seekTo(120);
    state = useSimulationStore.getState();
    expect(JSON.stringify(state.simulationState)).toBe(forwardSnapshot);

    state.seekTo(5000);
    state = useSimulationStore.getState();
    expect(state.clockState.timeSeconds).toBe(900);
    expect(state.simulationState.scenarioRun?.completed).toBe(true);
  });

  it("reset clears time, disruptions, event history, and restores baseline metrics", () => {
    useSimulationStore.getState().seekTo(60);
    useSimulationStore.getState().disableSatellite("demo-sat-10", "test disruption");
    let state = useSimulationStore.getState();
    expect(state.simulationState.eventHistory).toHaveLength(1);
    expect(state.simulationState.activeDisruptions.length).toBeGreaterThan(0);

    state.reset();
    state = useSimulationStore.getState();
    expect(state.clockState.timeSeconds).toBe(0);
    expect(state.clockState.running).toBe(false);
    expect(state.simulationState.eventHistory).toHaveLength(0);
    expect(state.simulationState.activeDisruptions).toHaveLength(0);
    expect(state.simulationState.satellites.find((satellite) => satellite.id === "demo-sat-10")?.status).toBe("operational");
    expect(state.simulationState.links.filter((link) => link.status === "active")).toHaveLength(15);
    expect(state.simulationState.metrics?.activeLinks).toBe(
      state.simulationState.baselineMetrics?.activeLinks,
    );
    expect(state.simulationState.metrics?.groundReachableSatellites).toBe(
      state.simulationState.baselineMetrics?.groundReachableSatellites,
    );
  });

  it("scenario switch tears down events, running clock, and disruptions", () => {
    useSimulationStore.getState().seekTo(60);
    useSimulationStore.getState().disableSatellite("demo-sat-10", "test disruption");
    useSimulationStore.getState().start();
    expect(useSimulationStore.getState().clockState.running).toBe(true);

    useSimulationStore.getState().loadScenario(MISSING_SATELLITE_EXPERIMENT_ID);
    const state = useSimulationStore.getState();
    expect(state.activeScenarioId).toBe(MISSING_SATELLITE_EXPERIMENT_ID);
    expect(state.clockState.timeSeconds).toBe(0);
    expect(state.clockState.running).toBe(false);
    expect(state.simulationState.eventHistory).toHaveLength(0);
    expect(state.simulationState.activeDisruptions).toHaveLength(0);
    expect(state.simulationState.metrics?.activeLinks).toBe(
      state.simulationState.baselineMetrics?.activeLinks,
    );
    const selection = pickDefaultEntitySelection(
      state.simulationState.satellites,
      state.simulationState.groundStations,
      state.simulationState.links,
    );
    expect(selection?.kind).toBe("satellite");
    expect(state.simulationState.satellites.some((satellite) => satellite.id === selection?.id)).toBe(true);
  });
});
