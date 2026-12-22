import { beforeEach, describe, expect, it } from "vitest";
import {
  GUIDED_EXPERIMENT_TRACKS,
  getPrimaryTrackForScenario,
  getTracksForScenario,
} from "@/lib/scenarios/guidedExperiments";
import { evaluateExperimentProgress } from "@/lib/scenarios/experimentProgress";
import {
  createScenarioById,
  DEFAULT_SCENARIO_ID,
} from "@/lib/scenarios/scenarioRegistry";
import { evaluateConfigurationAt } from "@/lib/simulation/analysis/evaluation";
import { configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import { useSimulationStore } from "@/store/simulationStore";

const REQUIRED_TITLES = [
  "The Broken Constellation",
  "The Coverage Challenge",
  "The Communication Blackout",
  "The Global Ground Network",
  "The Missing Satellite",
  "The Ground Network Blackout",
  "The Capacity Crisis",
  "Design a Resilient Constellation",
] as const;

describe("guided experiment tracks", () => {
  it("supports every required named track by reusing registered scenarios", () => {
    expect(GUIDED_EXPERIMENT_TRACKS.map((track) => track.title)).toEqual(
      expect.arrayContaining([...REQUIRED_TITLES]),
    );
    expect(new Set(GUIDED_EXPERIMENT_TRACKS.map((track) => track.id)).size).toBe(
      GUIDED_EXPERIMENT_TRACKS.length,
    );
    for (const track of GUIDED_EXPERIMENT_TRACKS) {
      expect(() => createScenarioById(track.scenarioId)).not.toThrow();
      expect(track.learningObjective.length).toBeGreaterThan(10);
      expect(track.instructions.length).toBeGreaterThan(0);
      expect(track.indicators.length).toBeGreaterThan(0);
      expect(track.completionCriteria.length).toBeGreaterThan(0);
      expect(track.explanation.length).toBeGreaterThan(10);
    }
    expect(getTracksForScenario("experiment-missing-satellite").map((track) => track.title)).toEqual(
      expect.arrayContaining(["The Missing Satellite", "The Broken Constellation"]),
    );
    expect(getTracksForScenario("experiment-ground-blackout").map((track) => track.title)).toEqual(
      expect.arrayContaining(["The Ground Network Blackout", "The Communication Blackout"]),
    );
    expect(getTracksForScenario("experiment-resilient-constellation").map((track) => track.title)).toEqual(
      expect.arrayContaining(["Design a Resilient Constellation", "The Coverage Challenge"]),
    );
    expect(getPrimaryTrackForScenario(DEFAULT_SCENARIO_ID)?.title).toBe("The Global Ground Network");
    expect(GUIDED_EXPERIMENT_TRACKS.find((track) => track.title === "The Missing Satellite")?.recommended).toBe(true);
  });

  it("keeps completion criteria consistent with the scenario metadata", () => {
    for (const scenarioId of [
      "experiment-missing-satellite",
      "experiment-ground-blackout",
      "experiment-capacity-crisis",
    ]) {
      const scenario = createScenarioById(scenarioId);
      const primary = getTracksForScenario(scenarioId)[0]!;
      expect(primary.scenarioId).toBe(scenario.id);
      expect(primary.completionCriteria.length).toBeGreaterThanOrEqual(3);
      expect((scenario.completionCriteria ?? []).length).toBeGreaterThanOrEqual(3);
    }
    const designScenario = createScenarioById("experiment-resilient-constellation");
    const designTrack = GUIDED_EXPERIMENT_TRACKS.find(
      (track) => track.id === "design-resilient-constellation",
    )!;
    expect(designTrack.completionCriteria).toEqual(
      designScenario.resilienceExperiment?.completionCriteria,
    );
  });

  it("derives initial metrics from the real engine consistently with the scenario", () => {
    for (const track of GUIDED_EXPERIMENT_TRACKS) {
      const scenario = createScenarioById(track.scenarioId);
      const config = configurationFromScenario(scenario);
      const sample = evaluateConfigurationAt(config, 0);
      expect(sample.state.satellites).toHaveLength(scenario.satellites.length);
      expect(sample.state.groundStations).toHaveLength(scenario.groundStations.length);
      expect(sample.state.metrics?.activeLinks).toBe(
        sample.state.links.filter((link) => link.status === "active").length,
      );
    }
  });
});

describe("guided experiment progress", () => {
  beforeEach(() => {
    const state = useSimulationStore.getState();
    if (state.activeScenarioId !== "experiment-missing-satellite") {
      state.loadScenario("experiment-missing-satellite");
    }
    useSimulationStore.getState().reset();
  });

  it("tracks satellite disable, observed impact, restore, and reset for The Missing Satellite", () => {
    let scenario = "experiment-missing-satellite";
    expect(evaluateExperimentProgress(scenario, useSimulationStore.getState().simulationState)).toMatchObject({
      completedCount: 0,
      totalCount: 3,
      complete: false,
    });

    const state = useSimulationStore.getState().simulationState;
    const link = state.links.find((entry) => entry.status === "active");
    expect(link).toBeDefined();
    const satelliteNode = link!.source.kind === "satellite" ? link!.source : link!.destination;
    const disabled = useSimulationStore.getState().disableSatellite(satelliteNode.id, "Guided test");
    expect(disabled).toEqual({ accepted: true });
    let progress = evaluateExperimentProgress(scenario, useSimulationStore.getState().simulationState);
    expect(progress.steps[0]?.complete).toBe(true);
    expect(progress.steps[1]?.complete).toBe(true);
    expect(progress.steps[2]?.complete).toBe(false);

    expect(useSimulationStore.getState().enableSatellite(satelliteNode.id)).toEqual({ accepted: true });
    progress = evaluateExperimentProgress(scenario, useSimulationStore.getState().simulationState);
    expect(progress.complete).toBe(true);
    expect(progress.completedCount).toBe(3);

    useSimulationStore.getState().reset();
    progress = evaluateExperimentProgress(scenario, useSimulationStore.getState().simulationState);
    expect(progress.completedCount).toBe(0);
    expect(progress.complete).toBe(false);

    // Reload the ground-blackout scenario for the next test file state.
    useSimulationStore.getState().loadScenario("experiment-ground-blackout");
    scenario = "experiment-ground-blackout";
    expect(scenario).toBe("experiment-ground-blackout");
  });

  it("tracks station disable and restore for The Ground Network Blackout", () => {
    useSimulationStore.getState().loadScenario("experiment-ground-blackout");
    useSimulationStore.getState().reset();
    const scenario = "experiment-ground-blackout";
    const state = useSimulationStore.getState().simulationState;
    const station = state.groundStations.find((entry) => entry.status === "operational" && entry.activeLinkIds.length > 0)
      ?? state.groundStations[0]!;
    expect(useSimulationStore.getState().disableGroundStation(station.id, "Guided test")).toEqual({
      accepted: true,
    });
    let progress = evaluateExperimentProgress(scenario, useSimulationStore.getState().simulationState);
    expect(progress.steps[0]?.complete).toBe(true);
    expect(progress.steps[2]?.complete).toBe(false);
    expect(useSimulationStore.getState().enableGroundStation(station.id)).toEqual({ accepted: true });
    progress = evaluateExperimentProgress(scenario, useSimulationStore.getState().simulationState);
    expect(progress.complete).toBe(true);
  });

  it("tracks demand increase, overload observation, and demand relief for The Capacity Crisis", () => {
    useSimulationStore.getState().loadScenario("experiment-capacity-crisis");
    useSimulationStore.getState().reset();
    const scenario = "experiment-capacity-crisis";
    const state = useSimulationStore.getState().simulationState;
    const link = state.links.find((entry) => entry.status === "active");
    expect(link).toBeDefined();
    const node = link!.source.kind === "satellite" ? link!.source : link!.destination;

    expect(useSimulationStore.getState().setDemand(node, 5_000)).toEqual({ accepted: true });
    let progress = evaluateExperimentProgress(scenario, useSimulationStore.getState().simulationState);
    expect(progress.steps[0]?.complete).toBe(true);
    expect(progress.steps[1]?.complete).toBe(true);
    expect(progress.steps[2]?.complete).toBe(false);

    expect(useSimulationStore.getState().setDemand(node, 10)).toEqual({ accepted: true });
    progress = evaluateExperimentProgress(scenario, useSimulationStore.getState().simulationState);
    expect(progress.steps[2]?.complete).toBe(true);
    expect(progress.complete).toBe(true);
  });
});
