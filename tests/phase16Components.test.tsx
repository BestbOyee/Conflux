import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

import { EarthViewModeSelector } from "@/components/space/earth/EarthQualitySettings";
import { GeographicInspector } from "@/components/space/geography/GeographicInspector";
import { GeographicSearch } from "@/components/space/geography/GeographicSearch";
import { LayerControls } from "@/components/simulation/LayerControls";
import {
  EARTH_SETTINGS_STORAGE_KEY,
  useEarthStore,
} from "@/store/earthStore";
import {
  LAYER_PREFERENCES_STORAGE_KEY,
  useInterfaceStore,
} from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";

function resetStores(): void {
  window.localStorage.clear();
  useEarthStore.setState({
    qualityPreference: "auto",
    effectiveQuality: "medium",
    cloudOpacity: 0.56,
    atmosphereIntensity: 0.62,
    visualizationMode: "natural",
    selectedGeographicLocation: null,
    cameraFocusRequest: null,
  });
  useInterfaceStore.setState({
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
    selectedEntity: null,
    selectedAgentId: null,
    selectedGroupKey: null,
    inspectorTab: "inspect",
    viewResetNonce: 0,
    workspaceMode: "simulation",
  });
}

beforeEach(() => {
  resetStores();
});

afterEach(() => {
  cleanup();
});

describe("Phase 16 Earth rendering controls", () => {
  it("exposes Earth view modes, quality settings, and new environment layers", () => {
    const simulationBefore = useSimulationStore.getState().simulationState;
    render(<LayerControls />);
    fireEvent.click(screen.getByRole("button", { name: /Layers/i }));

    const modeGroup = screen.getByRole("group", { name: "Earth visualization mode" });
    expect(modeGroup).toBeTruthy();
    expect(screen.getByRole("button", { name: "Natural Earth" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Infrastructure" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Coverage" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Terrain" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sustainability" })).toBeTruthy();

    const quality = screen.getByLabelText("Earth quality") as HTMLSelectElement;
    expect(quality.value).toBe("auto");
    fireEvent.change(quality, { target: { value: "high" } });
    expect(useEarthStore.getState().qualityPreference).toBe("high");
    expect(useEarthStore.getState().effectiveQuality).toBe("high");
    expect(window.localStorage.getItem(EARTH_SETTINGS_STORAGE_KEY)).not.toBeNull();

    fireEvent.change(screen.getByLabelText("Cloud opacity"), { target: { value: "0.3" } });
    expect(useEarthStore.getState().cloudOpacity).toBeCloseTo(0.3, 6);
    fireEvent.change(screen.getByLabelText("Atmosphere intensity"), { target: { value: "0.85" } });
    expect(useEarthStore.getState().atmosphereIntensity).toBeCloseTo(0.85, 6);

    expect((screen.getByLabelText(/^Clouds/i) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/^Terrain/i) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/^Night lights/i) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/^Geographic boundaries/i) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/^Latitude\/longitude grid/i) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText(/^Geographic labels/i) as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByLabelText(/^Clouds/i));
    expect(useInterfaceStore.getState().layerVisibility.clouds).toBe(false);
    fireEvent.click(screen.getByLabelText(/^Latitude\/longitude grid/i));
    expect(useInterfaceStore.getState().layerVisibility.latitudeLongitudeGrid).toBe(true);
    expect(useSimulationStore.getState().simulationState).toBe(simulationBefore);
  });

  it("switches visualization modes without changing simulation state", () => {
    const simulationBefore = useSimulationStore.getState().simulationState;
    render(<EarthViewModeSelector />);

    fireEvent.click(screen.getByRole("button", { name: "Coverage" }));
    expect(useEarthStore.getState().visualizationMode).toBe("coverage");
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.degradedCoverageAreas).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.clouds).toBe(false);
    expect(useSimulationStore.getState().simulationState).toBe(simulationBefore);

    fireEvent.click(screen.getByRole("button", { name: "Terrain" }));
    expect(useEarthStore.getState().visualizationMode).toBe("terrain");
    expect(useInterfaceStore.getState().layerVisibility.terrain).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.latitudeLongitudeGrid).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Infrastructure" }));
    expect(useInterfaceStore.getState().layerVisibility.networkConnectivity).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.geographicLabels).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Natural Earth" }));
    expect(useEarthStore.getState().visualizationMode).toBe("natural");
    expect(useInterfaceStore.getState().layerVisibility.clouds).toBe(true);
    expect(useInterfaceStore.getState().layerVisibility.geographicLabels).toBe(true);
    expect(useSimulationStore.getState().simulationState).toBe(simulationBefore);
  });

  it("loads older saved layer preferences with defaults for new layers", () => {
    window.localStorage.setItem(
      LAYER_PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        earthSurface: true,
        atmosphere: false,
        geographicCoverage: true,
        orbitalTrajectories: false,
      }),
    );
    expect(useInterfaceStore.getState().applySavedLayerPreferences()).toBe(true);
    const layers = useInterfaceStore.getState().layerVisibility;
    expect(layers.atmosphere).toBe(false);
    expect(layers.geographicCoverage).toBe(true);
    expect(layers.orbitalTrajectories).toBe(false);
    // New Phase 16 layers are absent from the old payload and use defaults.
    expect(layers.clouds).toBe(DEFAULT_LAYER_VISIBILITY.clouds);
    expect(layers.terrain).toBe(DEFAULT_LAYER_VISIBILITY.terrain);
    expect(layers.geographicBoundaries).toBe(DEFAULT_LAYER_VISIBILITY.geographicBoundaries);
    expect(layers.latitudeLongitudeGrid).toBe(DEFAULT_LAYER_VISIBILITY.latitudeLongitudeGrid);
    expect(layers.geographicLabels).toBe(DEFAULT_LAYER_VISIBILITY.geographicLabels);
  });
});

describe("Phase 16 geographic inspection and search", () => {
  it("shows geographic details for a selected click point and keeps entity selection", () => {
    act(() => {
      useInterfaceStore.getState().selectEntity({ kind: "satellite", id: "sat-1" });
      useEarthStore.getState().selectGeographicLocation({
        latitudeDeg: 48.8566,
        longitudeDeg: 2.3522,
      });
    });
    render(<GeographicInspector />);

    expect(screen.getByLabelText("Geographic location inspector")).toBeTruthy();
    expect(screen.getByText("France")).toBeTruthy();
    expect(screen.getByText(/Paris/)).toBeTruthy();
    expect(screen.getByText(/48\.86° N/)).toBeTruthy();
    expect(screen.getByText(/2\.35° E/)).toBeTruthy();
    expect(screen.getByText(/Approx\. elevation/i)).toBeTruthy();
    expect(screen.getByText(/approximate/i)).toBeTruthy();
    expect(useInterfaceStore.getState().selectedEntity).toEqual({ kind: "satellite", id: "sat-1" });

    fireEvent.click(screen.getByRole("button", { name: /Focus camera/i }));
    expect(useEarthStore.getState().cameraFocusRequest?.target).toMatchObject({
      kind: "geographic",
      latitudeDeg: 48.8566,
      longitudeDeg: 2.3522,
    });
    expect(useEarthStore.getState().selectedGeographicLocation?.latitudeDeg).toBeCloseTo(48.8566, 6);
    expect(useInterfaceStore.getState().selectedEntity).toEqual({ kind: "satellite", id: "sat-1" });

    fireEvent.click(screen.getByRole("button", { name: "Close geographic inspector" }));
    expect(useEarthStore.getState().selectedGeographicLocation).toBeNull();
  });

  it("renders nothing without a geographic selection", () => {
    render(<GeographicInspector />);
    expect(screen.queryByLabelText("Geographic location inspector")).toBeNull();
  });

  it("searches coordinates, places, ground stations, and satellites", () => {
    render(<GeographicSearch />);
    fireEvent.click(screen.getByRole("button", { name: /Find/i }));
    const input = screen.getByLabelText("Search geography and infrastructure");

    fireEvent.change(input, { target: { value: "48.8566, 2.3522" } });
    expect(screen.getByRole("button", { name: /48\.857°/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /48\.857°/i }));
    const coordinateSelection = useEarthStore.getState().selectedGeographicLocation;
    expect(coordinateSelection?.latitudeDeg).toBeCloseTo(48.8566, 4);
    expect(coordinateSelection?.longitudeDeg).toBeCloseTo(2.3522, 4);
    expect(useEarthStore.getState().cameraFocusRequest?.target).toMatchObject({
      kind: "geographic",
      latitudeDeg: 48.8566,
      longitudeDeg: 2.3522,
    });
    expect(screen.queryByLabelText("Search geography and infrastructure")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Find/i }));
    fireEvent.change(screen.getByLabelText("Search geography and infrastructure"), {
      target: { value: "France" },
    });
    fireEvent.click(screen.getByRole("button", { name: /France/ }));
    expect(useEarthStore.getState().selectedGeographicLocation?.latitudeDeg).toBeCloseTo(46.7, 1);
    expect(useEarthStore.getState().cameraFocusRequest?.target).toMatchObject({ kind: "geographic" });

    const station = useSimulationStore.getState().simulationState.groundStations[0]!;
    fireEvent.click(screen.getByRole("button", { name: /Find/i }));
    fireEvent.change(screen.getByLabelText("Search geography and infrastructure"), {
      target: { value: station.name },
    });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(station.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }));
    expect(useInterfaceStore.getState().selectedEntity).toEqual({
      kind: "ground-station",
      id: station.id,
    });
    expect(useEarthStore.getState().cameraFocusRequest?.target).toEqual({
      kind: "ground-station",
      id: station.id,
    });
    expect(useInterfaceStore.getState().inspectorTab).toBe("inspect");

    const satellite = useSimulationStore.getState().simulationState.satellites[0]!;
    fireEvent.click(screen.getByRole("button", { name: /Find/i }));
    fireEvent.change(screen.getByLabelText("Search geography and infrastructure"), {
      target: { value: satellite.name },
    });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(satellite.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }));
    expect(useInterfaceStore.getState().selectedEntity).toEqual({
      kind: "satellite",
      id: satellite.id,
    });
    expect(useEarthStore.getState().cameraFocusRequest?.target).toEqual({
      kind: "satellite",
      id: satellite.id,
    });
  });
});
