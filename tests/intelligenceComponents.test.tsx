import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { OverviewPanel } from "@/components/intelligence/OverviewPanel";
import { DependencyExplorerPanel } from "@/components/intelligence/DependencyExplorerPanel";
import { VulnerabilityAssessmentPanel } from "@/components/intelligence/VulnerabilityAssessmentPanel";
import { StressTestingPanel } from "@/components/intelligence/StressTestingPanel";
import { TopologyPanel } from "@/components/intelligence/TopologyPanel";
import { computeIntelligenceReport } from "@/lib/simulation/intelligence/intelligenceEngine";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useSimulationStore } from "@/store/simulationStore";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import { HIDDEN_BOTTLENECK_SCENARIO_ID } from "@/lib/scenarios/advancedScenarios";
import type { InfrastructureIntelligenceReport, IntelligenceStateInput } from "@/types/intelligence";

vi.mock("next/navigation", () => ({
  usePathname: () => "/intelligence",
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

function inputFromStore(): IntelligenceStateInput {
  const state = useSimulationStore.getState().simulationState;
  if (state.metrics === null) throw new Error("Expected metrics");
  return {
    satellites: state.satellites,
    groundStations: state.groundStations,
    links: state.links,
    metrics: state.metrics,
    failedLinkIds: state.failedLinkIds,
    demandByNodeKey: state.demandByNodeKey,
    environmentalEffects: state.environmentalEffects,
    epochUnixSeconds: state.epochUnixSeconds,
    simulationTimeSeconds: state.simulationTimeSeconds,
    baselineMetrics: state.baselineMetrics,
  };
}

function buildReport(options: { interSatelliteLinksEnabled: boolean; includeRecommendations?: boolean }): InfrastructureIntelligenceReport {
  return computeIntelligenceReport(inputFromStore(), {
    interSatelliteLinksEnabled: options.interSatelliteLinksEnabled,
    coverageStepDeg: 30,
    dependencySampleStepDeg: 30,
    includeRecommendations: options.includeRecommendations ?? true,
    scenarioId: useSimulationStore.getState().activeScenarioId,
  });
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
  });
  useFeedbackStore.getState().clearToasts();
  useSimulationStore.getState().loadScenario(DEFAULT_SCENARIO_ID);
  useSimulationStore.getState().reset();
});

afterEach(() => {
  cleanup();
});

describe("intelligence 3D layer controls", () => {
  it("defaults every new intelligence layer off and toggles them without changing simulation state", () => {
    const layerIds = [
      "criticalInfrastructure",
      "vulnerableInfrastructure",
      "dependencyConnections",
      "capacityBottlenecks",
      "coverageWeaknesses",
    ] as const;
    for (const id of layerIds) {
      expect(DEFAULT_LAYER_VISIBILITY[id]).toBe(false);
      expect(useInterfaceStore.getState().layerVisibility[id]).toBe(false);
    }
    const stateBefore = useSimulationStore.getState().simulationState;
    const clockBefore = useSimulationStore.getState().clockState;
    for (const id of layerIds) {
      useInterfaceStore.getState().toggleLayer(id);
      expect(useInterfaceStore.getState().layerVisibility[id]).toBe(true);
    }
    expect(useSimulationStore.getState().simulationState).toBe(stateBefore);
    expect(useSimulationStore.getState().clockState).toBe(clockBefore);
    for (const id of layerIds) {
      useInterfaceStore.getState().setLayerVisible(id, false);
      expect(useInterfaceStore.getState().layerVisibility[id]).toBe(false);
    }
    expect(useSimulationStore.getState().simulationState).toBe(stateBefore);
  });
});

describe("Infrastructure Intelligence panels", () => {
  it("shows overview metrics, critical components, vulnerabilities, and tested recommendations", () => {
    const report = buildReport({ interSatelliteLinksEnabled: true });
    const onOpenTab = vi.fn();
    const onSelectNode = vi.fn();
    render(<OverviewPanel report={report} onOpenTab={onOpenTab} onSelectNode={onSelectNode} showRecommendations />);
    expect(screen.getByText("Most critical components")).toBeTruthy();
    expect(screen.getByText("Main vulnerabilities")).toBeTruthy();
    expect(screen.getByText("Capacity bottlenecks")).toBeTruthy();
    expect(screen.getByText("Recommended interventions")).toBeTruthy();
    expect(screen.getAllByText(/simulated findings are not real-world|model findings, not real-world/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /#1 AURORA-10/i }));
    expect(onSelectNode).toHaveBeenCalledWith({ kind: "satellite", id: "demo-sat-10" });
    expect(onOpenTab).toHaveBeenCalledWith("dependencies");

    fireEvent.click(screen.getByRole("button", { name: /All findings/i }));
    expect(onOpenTab).toHaveBeenCalledWith("vulnerabilities");
  });

  it("explores dependencies, selects another node, and reports evidence for the selection", () => {
    const report = buildReport({ interSatelliteLinksEnabled: true, includeRecommendations: false });
    const onSelectEntity = vi.fn();
    render(
      <DependencyExplorerPanel
        report={report}
        selectedEntity={{ kind: "ground-station", id: "gs-tokyo" }}
        onSelectEntity={onSelectEntity}
      />,
    );
    expect(screen.getByText("Why it was identified as critical")).toBeTruthy();
    expect(screen.getByText("Operational dependencies")).toBeTruthy();
    expect(screen.getAllByText(/Tokyo/).length).toBeGreaterThan(0);
    const select = screen.getByLabelText("Select infrastructure component for dependency analysis") as HTMLSelectElement;
    expect(select.value).toBe("ground-station:gs-tokyo");
    fireEvent.change(select, { target: { value: "satellite:demo-sat-10" } });
    expect(onSelectEntity).toHaveBeenCalledWith({ kind: "satellite", id: "demo-sat-10" });
    expect(screen.getByText(/Composite components/)).toBeTruthy();
  });

  it("lists vulnerability findings with severity basis, evidence, cause, consequences, and mitigations", () => {
    const report = buildReport({ interSatelliteLinksEnabled: true, includeRecommendations: false });
    render(<VulnerabilityAssessmentPanel report={report} />);
    expect(screen.getAllByText("Vulnerability assessment").length).toBeGreaterThan(0);
    const first = report.vulnerabilities.vulnerabilities[0]!;
    expect(screen.getAllByText(first.name).length).toBeGreaterThan(0);
    expect(screen.getByText("Severity criteria & model limits")).toBeTruthy();
    expect(screen.getByText("Simulation evidence")).toBeTruthy();
    expect(screen.getByText("Potential consequences")).toBeTruthy();
    expect(screen.getByText("Possible mitigations")).toBeTruthy();
    expect(screen.getAllByText(first.evidence[0]!).length).toBeGreaterThan(0);
  });

  it("runs a hypothetical stress test without mutating the active simulation state", () => {
    const report = buildReport({ interSatelliteLinksEnabled: true, includeRecommendations: false });
    const stateBefore = useSimulationStore.getState().simulationState;
    const snapshotBefore = JSON.stringify(stateBefore);
    render(<StressTestingPanel report={report} interSatelliteLinksEnabled />);
    expect(screen.getByText("System stress testing")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Choose a quick stress test"), {
      target: { value: "std-remove-gs-gs-tokyo" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Run test$/i }));
    expect(screen.getByText("Selected isolated test")).toBeTruthy();
    expect(screen.getByText(/active simulation unchanged/)).toBeTruthy();
    expect(screen.getByText("Failure propagation chain")).toBeTruthy();
    expect(screen.getByText(/Direct effect: Remove ground station gs-tokyo/i)).toBeTruthy();
    expect(screen.getAllByText(/Network disconnection/).length).toBeGreaterThan(0);
    expect(useSimulationStore.getState().simulationState).toBe(stateBefore);
    expect(JSON.stringify(useSimulationStore.getState().simulationState)).toBe(snapshotBefore);
  });

  it("renders the optional topology view with a selectable node and inspector handoff", () => {
    const report = buildReport({ interSatelliteLinksEnabled: true, includeRecommendations: false });
    const onOpenTab = vi.fn();
    render(<TopologyPanel report={report} onOpenTab={onOpenTab} />);
    expect(screen.getByText("Network topology analysis")).toBeTruthy();
    const graph = screen.getByRole("img", { name: /Network topology graph/i });
    expect(graph.tagName.toLowerCase()).toBe("svg");
    expect(screen.getAllByText("Connected components").length).toBeGreaterThan(0);
    expect(screen.getByText("Redundancy & isolation distribution")).toBeTruthy();
    const node = within(graph).getByRole("button", { name: /Select AURORA-10/i });
    fireEvent.click(node);
    expect(useInterfaceStore.getState().selectedEntity).toEqual({ kind: "satellite", id: "demo-sat-10" });
    expect(screen.getByText("Selected topology node")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Open infrastructure inspector/i }));
    expect(useInterfaceStore.getState().inspectorTab).toBe("inspect");
    expect(useInterfaceStore.getState().workspaceMode).toBe("infrastructure");
    fireEvent.click(screen.getByRole("button", { name: /^Dependency profile$/i }));
    expect(onOpenTab).toHaveBeenCalledWith("dependencies");
  });

  it("shows the Hidden Bottleneck scenario investigation banner inside the workspace", async () => {
    useSimulationStore.getState().loadScenario(HIDDEN_BOTTLENECK_SCENARIO_ID);
    useSimulationStore.getState().reset();
    const { IntelligenceWorkspace } = await import("@/components/intelligence/IntelligenceWorkspace");
    render(<IntelligenceWorkspace />);
    expect(screen.getByText("Infrastructure Intelligence")).toBeTruthy();
    expect(screen.getAllByText(/The Hidden Bottleneck/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: /Overview/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Dependencies/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Vulnerabilities/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Stress Testing/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Topology/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /3D intelligence layers/i })).toBeTruthy();
  });
});
