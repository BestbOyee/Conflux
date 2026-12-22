import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTutorialStore } from "@/store/tutorialStore";
import {
  TUTORIAL_PROGRESS_STORAGE_KEY,
  createTutorialStorage,
} from "@/lib/tutorial/tutorialStorage";
import {
  EMPTY_TUTORIAL_OBSERVATION,
  createInitialTutorialProgress,
} from "@/lib/tutorial/tutorialEngine";
import { MemoryStorageAdapter, createDefaultStorageAdapter } from "@/lib/storage/storageAdapter";
import { SCENARIO_STORAGE_KEY, createScenarioStorage } from "@/lib/storage/scenarioStorage";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import { useSimulationStore } from "@/store/simulationStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";
import type { SavedScenario } from "@/types/scenarios";
import type { TutorialObservation } from "@/types/tutorial";

function observation(overrides: Partial<TutorialObservation> = {}): TutorialObservation {
  return { ...EMPTY_TUTORIAL_OBSERVATION, route: "/simulation", ...overrides };
}

function completeMissionOneThroughStore(
  store: ReturnType<typeof createTutorialStore>,
): void {
  const sim = useSimulationStore.getState();
  const satellite = sim.simulationState.satellites[0]!;
  const base = observation();
  const selected = observation({
    selectedEntity: { kind: "satellite", id: satellite.id },
    satellites: [{ id: satellite.id, status: satellite.status }],
    inspectorTab: "inspect",
  });
  store.getState().startMission("space-environment");
  store.getState().sync(base);
  store.getState().recordViewportInteraction("rotate");
  expect(store.getState().progress.stepComplete).toBe(true);
  store.getState().continueStep();
  store.getState().sync(base);
  store.getState().recordViewportInteraction("zoom");
  store.getState().continueStep();
  store.getState().sync(base);
  store.getState().recordParameterChange("time-rate");
  store.getState().continueStep();
  store.getState().sync(base);
  store.getState().recordParameterChange("layer-visibility");
  store.getState().continueStep();
  store.getState().sync(selected);
  expect(store.getState().progress.stepComplete).toBe(true);
  store.getState().continueStep();
  store.getState().sync(selected);
  store.getState().recordExplanationOpened("orbital-altitude");
  expect(store.getState().progress.stepComplete).toBe(true);
  store.getState().continueStep();
  store.getState().sync(selected);
  store.getState().recordExplanationOpened("orbital-inclination");
  store.getState().recordExplanationOpened("orbital-period");
  store.getState().continueStep();
}

describe("tutorial persistence", () => {
  it("saves current mission, step, skipped steps, and resume state through the shared storage adapter", () => {
    const adapter = new MemoryStorageAdapter();
    const storage = createTutorialStorage(adapter);
    const first = createTutorialStore(storage);
    first.getState().initialize();
    first.getState().startMission("space-environment");
    first.getState().skipStep();
    expect(first.getState().progress.activeStepId).toBe("m1-zoom");
    expect(first.getState().progress.skippedStepIds).toEqual(["m1-rotate"]);

    const raw = adapter.getItem(TUTORIAL_PROGRESS_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!)).toMatchObject({ version: 1 });

    const reloaded = createTutorialStore(storage);
    reloaded.getState().initialize();
    expect(reloaded.getState().hydrated).toBe(true);
    expect(reloaded.getState().progress.activeMissionId).toBe("space-environment");
    expect(reloaded.getState().progress.activeStepId).toBe("m1-zoom");
    expect(reloaded.getState().progress.skippedStepIds).toEqual(["m1-rotate"]);
    expect(reloaded.getState().progress.started).toBe(true);
    expect(reloaded.getState().progress.overlayVisible).toBe(true);
  });

  it("persists step validation, pause, exit, and completed missions", () => {
    const adapter = new MemoryStorageAdapter();
    const storage = createTutorialStorage(adapter);
    const store = createTutorialStore(storage);
    store.getState().initialize();
    store.getState().startMission("space-environment");
    store.getState().sync(observation());
    store.getState().recordViewportInteraction("rotate");
    expect(store.getState().progress.stepComplete).toBe(true);

    const afterStepReload = createTutorialStore(storage);
    afterStepReload.getState().initialize();
    expect(afterStepReload.getState().progress.stepComplete).toBe(true);
    expect(afterStepReload.getState().progress.activeStepId).toBe("m1-rotate");

    afterStepReload.getState().pause();
    const pausedReload = createTutorialStore(storage);
    pausedReload.getState().initialize();
    expect(pausedReload.getState().progress.paused).toBe(true);
    pausedReload.getState().resumeSession();
    pausedReload.getState().exit();
    const exitedReload = createTutorialStore(storage);
    exitedReload.getState().initialize();
    expect(exitedReload.getState().progress.overlayVisible).toBe(false);
    expect(exitedReload.getState().progress.activeMissionId).toBe("space-environment");
    exitedReload.getState().resumeSession();
    exitedReload.getState().resetProgress();

    completeMissionOneThroughStore(store);
    expect(store.getState().progress.completedMissionIds).toEqual(["space-environment"]);
    expect(store.getState().progress.activeStepId).toBeNull();
    expect(store.getState().progress.overlayVisible).toBe(true);

    const completedReload = createTutorialStore(storage);
    completedReload.getState().initialize();
    expect(completedReload.getState().progress.completedMissionIds).toEqual(["space-environment"]);
    expect(completedReload.getState().progress.activeMissionId).toBe("space-environment");
    expect(completedReload.getState().progress.activeStepId).toBeNull();
  });

  it("replays one mission without clearing other completed missions or saved skips", () => {
    const adapter = new MemoryStorageAdapter();
    const storage = createTutorialStorage(adapter);
    const store = createTutorialStore(storage);
    storage.save({
      ...createInitialTutorialProgress(),
      activeMissionId: "space-environment",
      activeStepId: "m1-orbit",
      completedMissionIds: ["space-environment", "build-network"],
      skippedStepIds: ["m2-link"],
      overlayVisible: true,
      started: true,
    });
    store.getState().initialize();
    expect(store.getState().progress.completedMissionIds).toEqual([
      "space-environment",
      "build-network",
    ]);
    store.getState().replayMission("space-environment");
    const progress = store.getState().progress;
    expect(progress.activeMissionId).toBe("space-environment");
    expect(progress.activeStepId).toBe("m1-rotate");
    expect(progress.completedMissionIds).toEqual(["build-network"]);
    expect(progress.skippedStepIds).toEqual(["m2-link"]);

    const reloaded = createTutorialStore(storage);
    reloaded.getState().initialize();
    expect(reloaded.getState().progress.activeMissionId).toBe("space-environment");
    expect(reloaded.getState().progress.activeStepId).toBe("m1-rotate");
    expect(reloaded.getState().progress.completedMissionIds).toEqual(["build-network"]);
    expect(reloaded.getState().progress.skippedStepIds).toEqual(["m2-link"]);
  });

  it("resets tutorial progress and storage without touching other data", () => {
    const adapter = new MemoryStorageAdapter();
    adapter.setItem("foreign-key", "keep-me");
    const storage = createTutorialStorage(adapter);
    const store = createTutorialStore(storage);
    store.getState().initialize();
    completeMissionOneThroughStore(store);
    store.getState().resetProgress();

    expect(store.getState().progress).toEqual(createInitialTutorialProgress());
    expect(adapter.getItem(TUTORIAL_PROGRESS_STORAGE_KEY)).toBeNull();
    expect(adapter.getItem("foreign-key")).toBe("keep-me");

    const reloaded = createTutorialStore(storage);
    reloaded.getState().initialize();
    expect(reloaded.getState().progress).toEqual(createInitialTutorialProgress());
  });

  it("ignores corrupt, foreign, and wrong-version tutorial data", () => {
    const adapter = new MemoryStorageAdapter();
    const storage = createTutorialStorage(adapter);
    adapter.setItem(TUTORIAL_PROGRESS_STORAGE_KEY, "{not valid json");
    expect(storage.load()).toBeNull();
    adapter.setItem(TUTORIAL_PROGRESS_STORAGE_KEY, JSON.stringify({ version: 99, progress: {} }));
    expect(storage.load()).toBeNull();
    adapter.setItem(
      TUTORIAL_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        progress: {
          ...createInitialTutorialProgress(),
          activeMissionId: "not-a-mission",
          activeStepId: "bad-step",
        },
      }),
    );
    expect(storage.load()).toBeNull();
    const store = createTutorialStore(storage);
    store.getState().initialize();
    expect(store.getState().progress).toEqual(createInitialTutorialProgress());
  });
});

function makeSavedScenario(id: string): SavedScenario {
  return {
    id,
    name: "Saved test scenario",
    description: "Must remain untouched by tutorial progress.",
    createdAtIso: "2026-01-01T00:00:00.000Z",
    simulationConfig: createSimulationConfig({ scenarioId: id }),
    satellites: [],
    groundStations: [],
  };
}

describe("tutorial state isolation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    const simulation = useSimulationStore.getState();
    if (simulation.activeScenarioId !== DEFAULT_SCENARIO_ID) {
      simulation.loadScenario(DEFAULT_SCENARIO_ID);
    }
    useSimulationStore.getState().reset();
    useInterfaceStore.setState({
      layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
      workspaceMode: "simulation",
      inspectorTab: "inspect",
      selectedEntity: null,
      onboardingOpen: false,
      onboardingDismissed: false,
    });
    useAnalyticsStore.setState({ activeTab: "overview", optimizerResult: null, customDesign: null });
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("never modifies simulation state or saved scenario configurations", () => {
    const adapter = createDefaultStorageAdapter();
    const scenarioStorage = createScenarioStorage(adapter);
    expect(scenarioStorage.save(makeSavedScenario("saved-alpha"))).toBe(true);
    const scenarioRawBefore = window.localStorage.getItem(SCENARIO_STORAGE_KEY);
    const simulationBefore = useSimulationStore.getState();
    const simulationStateReference = simulationBefore.simulationState;
    const scenarioIdBefore = simulationBefore.activeScenarioId;
    const savedBefore = scenarioStorage.get("saved-alpha");

    const tutorialStorage = createTutorialStorage(adapter);
    const tutorial = createTutorialStore(tutorialStorage);
    tutorial.getState().initialize();
    tutorial.getState().startMission("space-environment");
    tutorial.getState().skipStep();
    tutorial.getState().sync(observation());
    tutorial.getState().recordParameterChange("time-rate");
    tutorial.getState().recordViewportInteraction("rotate");
    tutorial.getState().resetProgress();

    expect(window.localStorage.getItem(SCENARIO_STORAGE_KEY)).toBe(scenarioRawBefore);
    expect(scenarioStorage.get("saved-alpha")).toEqual(savedBefore);
    expect(useSimulationStore.getState().simulationState).toBe(simulationStateReference);
    expect(useSimulationStore.getState().activeScenarioId).toBe(scenarioIdBefore);
    expect(window.localStorage.getItem(TUTORIAL_PROGRESS_STORAGE_KEY)).toBeNull();
  });
});
