import { beforeEach, describe, expect, it } from "vitest";
import { optimizeNetwork } from "@/lib/simulation/optimization/optimizer";
import {
  createDefaultOptimizationSettings,
} from "@/lib/simulation/optimization/candidates";
import { createScenarioById, DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import {
  useSimulationStore,
  WORKING_SCENARIO_ID,
} from "@/store/simulationStore";
import type { OptimizationCandidateSet } from "@/types/analysis";
import { makeOverheadConfiguration } from "./phase5Fixtures";
import { makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch } from "./phase4Fixtures";

function oppositeSatellite() {
  const station = makeStation();
  return makeSatelliteDefinition("opposite-sat", {
    meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, Math.PI),
  });
}

describe("working scenario from configuration", () => {
  beforeEach(() => {
    const state = useSimulationStore.getState();
    if (state.activeScenarioId !== DEFAULT_SCENARIO_ID) {
      state.loadScenario(DEFAULT_SCENARIO_ID);
    }
    useSimulationStore.getState().reset();
  });

  it("loads an isolated working scenario and keeps the registry baseline unchanged", () => {
    const config = makeOverheadConfiguration({ name: "My optimized configuration" });
    const baselineBefore = createScenarioById("global-ground-network");
    useSimulationStore.getState().loadWorkingScenario(config, "Working scenario · Optimizer best-found");
    const loaded = useSimulationStore.getState();
    expect(loaded.activeScenarioId).toBe(WORKING_SCENARIO_ID);
    expect(loaded.activeScenario.name).toBe("Working scenario · Optimizer best-found");
    expect(loaded.isWorkingScenarioActive()).toBe(true);
    expect(loaded.simulationState.satellites).toHaveLength(config.satellites.length);
    expect(loaded.simulationState.groundStations).toHaveLength(config.groundStations.length);
    expect(loaded.simulationState.links.length).toBeGreaterThan(0);

    // Registry baseline is read fresh and is not mutated by loading a working scenario.
    expect(createScenarioById("global-ground-network")).toEqual(baselineBefore);

    // Edits to the working scenario persist until reset, which restores its starting config.
    const workingSatelliteId = loaded.simulationState.satellites[0]!.id;
    expect(useSimulationStore.getState().removeSatellite(workingSatelliteId)).toEqual({
      accepted: true,
    });
    expect(useSimulationStore.getState().simulationState.satellites).toHaveLength(
      config.satellites.length - 1,
    );
    useSimulationStore.getState().reset();
    expect(useSimulationStore.getState().simulationState.satellites).toHaveLength(
      config.satellites.length,
    );
    expect(useSimulationStore.getState().activeScenarioId).toBe(WORKING_SCENARIO_ID);

    // Switching back loads the baseline scenario; the registry scenario is intact.
    useSimulationStore.getState().loadScenario(DEFAULT_SCENARIO_ID);
    expect(useSimulationStore.getState().activeScenarioId).toBe(DEFAULT_SCENARIO_ID);
    expect(useSimulationStore.getState().isWorkingScenarioActive()).toBe(false);
    expect(useSimulationStore.getState().simulationState.satellites).toHaveLength(
      baselineBefore.satellites.length,
    );
  });

  it("applies a best-found optimizer result to a separate working scenario without altering the baseline", () => {
    const baseline = makeOverheadConfiguration();
    const candidateSet: OptimizationCandidateSet = {
      satellites: [oppositeSatellite()],
      groundStations: [],
      orbitAdjustments: [],
      capacityUpgrades: [],
    };
    const settings = createDefaultOptimizationSettings({
      objective: "maximize-coverage",
      evaluationTimesSeconds: [0],
      maxEvaluations: 20,
      maxIterations: 2,
    });
    const progress: { evaluated: number; max: number; iterations: number }[] = [];
    const result = optimizeNetwork(baseline, settings, candidateSet, (snapshot) => {
      progress.push({
        evaluated: snapshot.evaluatedConfigurations,
        max: snapshot.maxEvaluations,
        iterations: snapshot.iterations,
      });
    });
    expect(result.status).toBe("feasible");
    expect(result.best).not.toBeNull();
    expect(progress.length).toBeGreaterThan(0);
    expect(progress[0]).toEqual({ evaluated: 1, max: 20, iterations: 0 });
    expect(progress.at(-1)!.evaluated).toBe(result.evaluatedConfigurations);
    expect(result.best!.satellites.length).toBeGreaterThan(baseline.satellites.length);

    const baselineSnapshot = JSON.stringify(baseline);
    useSimulationStore.getState().loadWorkingScenario(result.best!, "Working scenario · Optimizer best-found");
    const loaded = useSimulationStore.getState();
    expect(loaded.isWorkingScenarioActive()).toBe(true);
    expect(loaded.simulationState.satellites).toHaveLength(result.best!.satellites.length);
    expect(loaded.simulationState.groundStations).toHaveLength(result.best!.groundStations.length);
    // The optimizer input and the registry baseline remain unchanged.
    expect(JSON.stringify(baseline)).toBe(baselineSnapshot);
    expect(optimizeNetwork(baseline, settings, candidateSet)).toEqual(result);
  });
});
