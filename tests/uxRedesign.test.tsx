import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Collapsible } from "@/components/ui/Collapsible";
import { SatelliteInspector } from "@/components/infrastructure/SatelliteInspector";
import { ExperimentCatalog } from "@/components/experiments/ExperimentCatalog";
import { ResilienceWorkspace } from "@/components/analytics/ResilienceWorkspace";
import { useSimulationStore } from "@/store/simulationStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useTutorialStore } from "@/store/tutorialStore";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  usePathname: () => "/simulation",
  useRouter: () => ({ push: routerPush }),
}));

function resetUi(): void {
  window.localStorage.clear();
  const simulation = useSimulationStore.getState();
  if (simulation.activeScenarioId !== DEFAULT_SCENARIO_ID) simulation.loadScenario(DEFAULT_SCENARIO_ID);
  useSimulationStore.getState().reset();
  useInterfaceStore.setState({
    workspaceMode: "simulation",
    inspectorTab: "inspect",
    selectedEntity: null,
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
    onboardingOpen: false,
    onboardingDismissed: false,
    selectedGuidedTrackId: null,
    analysisHighlight: null,
    previewInfrastructure: null,
  });
  useAnalyticsStore.setState({
    activeTab: "overview",
    optimizerResult: null,
    customDesign: null,
    criteriaOpen: false,
  });
  useFeedbackStore.getState().clearToasts();
  useTutorialStore.getState().resetProgress();
  routerPush.mockClear();
}

beforeEach(() => {
  resetUi();
});

afterEach(() => {
  cleanup();
});

describe("progressive disclosure and compact inspector", () => {
  it("toggles an accessible disclosure with aria-expanded and aria-controls", () => {
    render(
      <Collapsible title="Advanced settings">
        <p>Hidden parameter</p>
      </Collapsible>,
    );
    const trigger = screen.getByRole("button", { name: /Advanced settings/i });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-controls")).toBeTruthy();
    expect(screen.queryByText("Hidden parameter")).toBeNull();

    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Hidden parameter")).toBeTruthy();
  });

  it("shows essential satellite data first and puts orbit editing behind a disclosure", () => {
    const satellite = useSimulationStore.getState().simulationState.satellites[0]!;
    const { container } = render(
      <SatelliteInspector satellite={satellite} onClear={() => undefined} />,
    );

    // Essential values and tutorial explanation targets stay visible.
    expect(screen.getAllByText("Altitude").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Period").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Inclination").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Explain Orbital altitude" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Explain Orbital inclination" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Explain Orbital period" })).toBeTruthy();

    // Advanced fields and editor are not forced into the initial view.
    expect(screen.queryByRole("button", { name: "Apply orbit" })).toBeNull();
    const orbitToggle = screen.getByRole("button", { name: /Orbit, position & editing/i });
    expect(orbitToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(orbitToggle);
    expect(orbitToggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Apply orbit" })).toBeTruthy();

    // Primary action remains available and uses the real engine event.
    const disableButton = container.querySelector('[data-tutorial-id="disable-selected-satellite"]');
    expect(disableButton).not.toBeNull();
    fireEvent.click(disableButton!);
    const updated = useSimulationStore.getState().simulationState.satellites.find(
      (entry) => entry.id === satellite.id,
    );
    expect(updated?.status).toBe("offline");
  });
});

describe("simplified experiment discovery", () => {
  it("leads with title, difficulty, objective, and start action; details are expandable", () => {
    render(<ExperimentCatalog />);

    expect(screen.getByRole("heading", { level: 2, name: "The Missing Satellite" })).toBeTruthy();
    expect(screen.getByText(/Starter · ~5 min/)).toBeTruthy();
    expect(screen.getByText(/Learning objective/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Start experiment/i })).toBeTruthy();

    // Detailed sections are collapsed and not in the initial DOM.
    const initialToggle = screen.getByRole("button", { name: /Initial configuration & metrics/i });
    expect(initialToggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Registered scenario")).toBeNull();
    const howToggle = screen.getByRole("button", { name: /How to run this experiment/i });
    expect(howToggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText(/Select a satellite from the 3D scene/i)).toBeNull();

    fireEvent.click(initialToggle);
    expect(screen.getByText("Registered scenario")).toBeTruthy();
    fireEvent.click(howToggle);
    expect(screen.getByText(/Select a satellite from the 3D scene/i)).toBeTruthy();

    // Mobile selector and difficulty update with the selected experiment.
    fireEvent.change(screen.getByRole("combobox", { name: /Choose an experiment/i }), {
      target: { value: "design-resilient-constellation" },
    });
    expect(
      screen.getByRole("heading", { level: 2, name: "Design a Resilient Constellation" }),
    ).toBeTruthy();
    expect(screen.getByText(/Advanced · ~12 min/)).toBeTruthy();
  });
});

describe("workspace-focused analytics navigation", () => {
  it("shows only the active workspace tabs and switches between Analysis and Optimization", () => {
    useInterfaceStore.setState({ workspaceMode: "analysis" });
    useAnalyticsStore.setState({ activeTab: "overview" });
    const { container } = render(<ResilienceWorkspace />);

    expect(screen.getByRole("heading", { level: 1, name: "Analysis" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Overview/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Bottlenecks/i })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Optimize/i })).toBeNull();
    expect(screen.queryByRole("tab", { name: /My design/i })).toBeNull();

    const optimizeSwitch = container.querySelector('[data-tutorial-id="workspace-switch-optimization"]');
    expect(optimizeSwitch).not.toBeNull();
    fireEvent.click(optimizeSwitch!);

    expect(useInterfaceStore.getState().workspaceMode).toBe("optimization");
    expect(useAnalyticsStore.getState().activeTab).toBe("optimize");
    expect(screen.getByRole("heading", { level: 1, name: "Optimization" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Optimize/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /My design/i })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Overview/i })).toBeNull();
  });
});
