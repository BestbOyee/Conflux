import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ScenarioPanel } from "@/components/scenarios/ScenarioPanel";
import { ScenarioTimeline } from "@/components/scenarios/ScenarioTimeline";
import { CongestionOverview } from "@/components/scenarios/CongestionOverview";
import { LayerControls } from "@/components/simulation/LayerControls";
import { getRecoveryHighlights, isRecoveryEventType } from "@/components/space/stateVisuals";
import { COMMS_CRISIS_SCENARIO_ID, CONGESTED_ORBIT_SCENARIO_ID } from "@/lib/scenarios/advancedScenarios";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";

vi.mock("next/navigation", () => ({
  usePathname: () => "/simulation",
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: function MockLink({
    href,
    children,
    onClick,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    onClick?: () => void;
    [key: string]: unknown;
  }) {
    return (
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault();
          onClick?.();
        }}
        {...rest}
      >
        {children}
      </a>
    );
  },
}));

function loadFresh(scenarioId: string): void {
  useSimulationStore.getState().loadScenario(scenarioId);
  useSimulationStore.getState().reset();
}

beforeEach(() => {
  window.localStorage.clear();
  useInterfaceStore.setState({
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
    workspaceMode: "simulation",
    inspectorTab: "inspect",
    selectedEntity: null,
    onboardingOpen: false,
    onboardingDismissed: false,
    selectedGuidedTrackId: null,
    isSidebarOpen: false,
    analysisHighlight: null,
    previewInfrastructure: null,
    highlightAffected: true,
    congestionThresholds: null,
  });
  useFeedbackStore.getState().clearToasts();
  loadFresh(DEFAULT_SCENARIO_ID);
});

afterEach(() => {
  cleanup();
});

describe("ScenarioPanel and timeline", () => {
  it("shows live objectives, scheduled timeline events, and records restore interventions", () => {
    loadFresh(COMMS_CRISIS_SCENARIO_ID);
    render(<ScenarioPanel />);
    expect(screen.getAllByText(/Scenario/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Objectives & progress")).toBeTruthy();
    expect(screen.getByText("Event timeline")).toBeTruthy();
    expect(screen.getByText("Multi-region demand surge")).toBeTruthy();
    expect(screen.getByText("Tokyo ground station fails")).toBeTruthy();
    expect(screen.getByText(/not a scrubber/i)).toBeTruthy();
    expect(screen.getByText("In progress")).toBeTruthy();

    act(() => {
      for (let step = 0; step < 100; step += 1) useSimulationStore.getState().step();
    });

    expect(useSimulationStore.getState().simulationState.groundStations.find((station) => station.id === "gs-tokyo")?.status).toBe("offline");
    expect(screen.getByText(/offline component/i)).toBeTruthy();
    const restoreButtons = screen.getAllByRole("button", { name: /^Restore$/i });
    expect(restoreButtons.length).toBeGreaterThan(0);
    fireEvent.click(restoreButtons[0]!);
    expect(useSimulationStore.getState().simulationState.groundStations.find((station) => station.id === "gs-tokyo")?.status).toBe("operational");
    expect(useSimulationStore.getState().simulationState.eventHistory.at(-1)?.source).toBe("user");
    expect(screen.getByText(/Tokyo Ground Station restored|Tokyo.*restored/i)).toBeTruthy();

    act(() => {
      for (let step = 0; step < 200; step += 1) useSimulationStore.getState().step();
    });
    expect(screen.getByText("Results summary")).toBeTruthy();
    expect(screen.getByText("User interventions")).toBeTruthy();
    expect(screen.getAllByText(/Objectives achieved/i).length).toBeGreaterThan(0);
  });

  it("shows completion results summary and objective criteria after scenario completion", () => {
    loadFresh(COMMS_CRISIS_SCENARIO_ID);
    render(<ScenarioPanel />);
    act(() => {
      for (let step = 0; step < 300; step += 1) useSimulationStore.getState().step();
    });
    expect(useSimulationStore.getState().simulationState.scenarioRun?.completed).toBe(true);
    expect(screen.getByText("Results summary")).toBeTruthy();
    expect(screen.getByText("Lowest observed performance")).toBeTruthy();
    expect(screen.getByText("Criteria used")).toBeTruthy();
    expect(screen.getByText(/Objectives not achieved at completion/i)).toBeTruthy();
    expect(screen.getAllByText(/All six ground stations operational/i).length).toBeGreaterThan(0);
  });

  it("renders timeline sources separately for scenario and user events without a scrubber", () => {
    loadFresh(COMMS_CRISIS_SCENARIO_ID);
    const { container } = render(<ScenarioTimeline />);
    expect(screen.getByText("Scenario start")).toBeTruthy();
    expect(container.querySelector('input[type="range"]')).toBeNull();
    act(() => {
      for (let step = 0; step < 31; step += 1) useSimulationStore.getState().step();
    });
    expect(screen.getByText("Multi-region demand surge")).toBeTruthy();
    expect(screen.getByText("Active now")).toBeTruthy();
    expect(screen.getByText(/Offered demand on regional links is multiplied by 3/i)).toBeTruthy();
  });

  it("exposes recovery visual helpers for 3D state presentation", () => {
    expect(isRecoveryEventType("SPACE_WEATHER_ENDED")).toBe(true);
    expect(isRecoveryEventType("SATELLITE_ENABLED")).toBe(true);
    expect(isRecoveryEventType("SATELLITE_DISABLED")).toBe(false);
    const record = {
      id: "evt-end",
      eventType: "SPACE_WEATHER_ENDED" as const,
      occurredAtSimSeconds: 10,
      source: "automatic" as const,
      targetKind: "network" as const,
      targetId: "storm",
      description: "Storm ended",
      directEffects: [],
      consequences: [],
      affectedNodeKeys: ["satellite:demo-sat-01", "satellite:demo-sat-02"],
      affectedLinkIds: ["link-sg-demo-sat-01-gs-boulder"],
      causedByEventId: null,
    };
    const highlights = getRecoveryHighlights([record]);
    expect([...highlights.nodeKeys]).toEqual(["satellite:demo-sat-01", "satellite:demo-sat-02"]);
    expect([...highlights.linkIds]).toEqual(["link-sg-demo-sat-01-gs-boulder"]);
  });
});

describe("CongestionOverview and layers", () => {
  it("shows density indicators, applies user thresholds, and restarts with a new population", () => {
    loadFresh(CONGESTED_ORBIT_SCENARIO_ID);
    render(<CongestionOverview />);
    expect(screen.getByText("Orbital congestion indicators")).toBeTruthy();
    expect(screen.getAllByText(/Not collision probability/i).length).toBeGreaterThan(0);
    expect(screen.getByText("700–1,000 km")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Congestion thresholds/i }));

    fireEvent.change(screen.getByLabelText("Density warning (/bn km³)"), {
      target: { value: "0.2" },
    });
    fireEvent.change(screen.getByLabelText("Density high (/bn km³)"), {
      target: { value: "0.3" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Apply thresholds/i }));
    expect(useInterfaceStore.getState().congestionThresholds).toEqual({
      densityWarningPerBillionKm3: 0.2,
      densityHighPerBillionKm3: 0.3,
      planeWarningSatellites: 6,
      planeHighSatellites: 10,
    });
    expect(useSimulationStore.getState().simulationState.simulationTimeSeconds).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: /^Reset$/i }));
    expect(useInterfaceStore.getState().congestionThresholds).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Orbital population/i }));
    fireEvent.change(screen.getByLabelText("Cluster sats"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /Apply & restart scenario/i }));
    expect(useSimulationStore.getState().simulationState.scenarioRun?.schedule).toHaveLength(4);
    expect(useSimulationStore.getState().activeScenario.id).toBe(CONGESTED_ORBIT_SCENARIO_ID);
  });

  it("toggles new 3D layers independently without changing simulation state", () => {
    loadFresh(CONGESTED_ORBIT_SCENARIO_ID);
    const before = useSimulationStore.getState().simulationState;
    render(<LayerControls />);
    fireEvent.click(screen.getByRole("button", { name: /Layers/i }));
    const congested = screen.getByLabelText(/Congested orbital regions/i) as HTMLInputElement;
    expect(congested.checked).toBe(false);
    fireEvent.click(congested);
    expect(useInterfaceStore.getState().layerVisibility.congestedOrbitalRegions).toBe(true);
    expect(useSimulationStore.getState().simulationState).toBe(before);
    expect(screen.getByLabelText(/Disconnected components/i)).toBeTruthy();
    expect(screen.getByLabelText(/Degraded coverage areas/i)).toBeTruthy();
    expect(screen.getByLabelText(/Environmental effects/i)).toBeTruthy();
  });
});
