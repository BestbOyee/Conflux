import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_LAYER_VISIBILITY,
  LAYER_METADATA,
  type LayerVisibility,
  type VisualizationLayerId,
} from "@/types/interface";
import {
  LAYER_PREFERENCES_STORAGE_KEY,
  useInterfaceStore,
} from "@/store/interfaceStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useSimulationStore } from "@/store/simulationStore";

const allLayerIds = LAYER_METADATA.map((layer) => layer.id);

describe("visualization layer preferences", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useInterfaceStore.setState({
      layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
      workspaceMode: "simulation",
      inspectorTab: "inspect",
      selectedEntity: null,
      highlightAffected: true,
      analysisHighlight: null,
      previewInfrastructure: null,
      onboardingOpen: false,
      onboardingDismissed: false,
      selectedGuidedTrackId: null,
      isSidebarOpen: false,
    });
  });

  it("supports every required layer with sensible default visibility", () => {
    expect(allLayerIds).toEqual(
      expect.arrayContaining([
        "earthSurface",
        "atmosphere",
        "orbitalTrajectories",
        "satelliteMarkers",
        "groundStationMarkers",
        "activeLinks",
        "networkConnectivity",
        "geographicCoverage",
        "failedInfrastructure",
        "analyticalHighlights",
      ]),
    );
    expect(new Set(allLayerIds).size).toBe(allLayerIds.length);
    expect(DEFAULT_LAYER_VISIBILITY.earthSurface).toBe(true);
    expect(DEFAULT_LAYER_VISIBILITY.activeLinks).toBe(true);
    expect(DEFAULT_LAYER_VISIBILITY.networkConnectivity).toBe(false);
    expect(DEFAULT_LAYER_VISIBILITY.geographicCoverage).toBe(false);
  });

  it("toggles layers without changing simulation state", () => {
    const stateBefore = useSimulationStore.getState().simulationState;
    const clockBefore = useSimulationStore.getState().clockState;
    const store = useInterfaceStore.getState();
    const id: VisualizationLayerId = "geographicCoverage";
    store.toggleLayer(id);
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(true);
    useInterfaceStore.getState().setLayerVisible(id, false);
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(false);
    expect(useSimulationStore.getState().simulationState).toBe(stateBefore);
    expect(useSimulationStore.getState().clockState).toBe(clockBefore);
  });

  it("saves, loads, and resets preferences in browser storage", () => {
    const store = useInterfaceStore.getState();
    store.toggleLayer("geographicCoverage");
    store.toggleLayer("orbitalTrajectories");
    expect(store.saveLayerPreferences()).toBe(true);
    expect(useInterfaceStore.getState().hasSavedLayerPreferences).toBe(true);
    const raw = window.localStorage.getItem(LAYER_PREFERENCES_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const saved = JSON.parse(raw!) as Partial<LayerVisibility>;
    expect(saved.geographicCoverage).toBe(true);
    expect(saved.orbitalTrajectories).toBe(false);

    useInterfaceStore.setState({ layerVisibility: { ...DEFAULT_LAYER_VISIBILITY } });
    expect(useInterfaceStore.getState().applySavedLayerPreferences()).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.orbitalTrajectories).toBe(false);

    useInterfaceStore.getState().resetLayerPreferences();
    expect(useInterfaceStore.getState().layerVisibility).toEqual(DEFAULT_LAYER_VISIBILITY);
    expect(window.localStorage.getItem(LAYER_PREFERENCES_STORAGE_KEY)).toBeNull();
    expect(useInterfaceStore.getState().applySavedLayerPreferences()).toBe(false);
  });
});

describe("interface state, onboarding, and feedback", () => {
  beforeEach(() => {
    useInterfaceStore.setState({
      workspaceMode: "simulation",
      inspectorTab: "inspect",
      selectedEntity: null,
      onboardingOpen: false,
      onboardingDismissed: false,
      isSidebarOpen: false,
    });
    useFeedbackStore.getState().clearToasts();
  });

  it("switches workspace modes, inspector tabs, and clears selection consistently", () => {
    useInterfaceStore.getState().setWorkspaceMode("infrastructure");
    useInterfaceStore.getState().setInspectorTab("manage");
    expect(useInterfaceStore.getState().workspaceMode).toBe("infrastructure");
    expect(useInterfaceStore.getState().inspectorTab).toBe("manage");
    useInterfaceStore.getState().selectEntity({ kind: "satellite", id: "demo-sat-01" });
    expect(useInterfaceStore.getState().selectedEntity).toEqual({
      kind: "satellite",
      id: "demo-sat-01",
    });
    useInterfaceStore.getState().selectEntity({ kind: "ground-station", id: "gs-boulder" });
    expect(useInterfaceStore.getState().selectedEntity).toEqual({
      kind: "ground-station",
      id: "gs-boulder",
    });
    useInterfaceStore.getState().selectEntity(null);
    expect(useInterfaceStore.getState().selectedEntity).toBeNull();
  });

  it("dismisses and reopens onboarding and persists dismissal", () => {
    window.localStorage.clear();
    useInterfaceStore.getState().dismissOnboarding();
    expect(useInterfaceStore.getState().onboardingOpen).toBe(false);
    expect(useInterfaceStore.getState().onboardingDismissed).toBe(true);
    expect(window.localStorage.getItem("conflux:onboarding-dismissed:v1")).toBe("1");
    useInterfaceStore.getState().reopenOnboarding();
    expect(useInterfaceStore.getState().onboardingOpen).toBe(true);
  });

  it("keeps a short bounded queue of concise notifications", () => {
    const notify = useFeedbackStore.getState().notify;
    for (let index = 0; index < 6; index += 1) {
      notify({ kind: "info", message: `Message ${index}` });
    }
    expect(useFeedbackStore.getState().toasts).toHaveLength(4);
    expect(useFeedbackStore.getState().toasts[0]?.message).toBe("Message 2");
    const id = useFeedbackStore.getState().toasts[0]!.id;
    useFeedbackStore.getState().dismissToast(id);
    expect(useFeedbackStore.getState().toasts).toHaveLength(3);
    useFeedbackStore.getState().clearToasts();
    expect(useFeedbackStore.getState().toasts).toEqual([]);
  });
});
