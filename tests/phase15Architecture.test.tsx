import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  usePathname: () => "/simulation",
  useRouter: () => ({ push: routerPush }),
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

vi.mock("@/components/design/DesignLaboratory", () => ({
  DesignLaboratory: () => <div>Designer stub</div>,
}));
vi.mock("@/components/operations/OperationsWorkspace", () => ({
  OperationsWorkspace: () => <div>Operations stub</div>,
}));
vi.mock("@/components/analytics/ResilienceWorkspace", () => ({
  ResilienceWorkspace: ({ lockedGroup }: { lockedGroup?: string }) => (
    <div data-testid="resilience-stub" data-locked={lockedGroup ?? "none"}>
      Resilience stub
    </div>
  ),
}));
vi.mock("@/components/intelligence/IntelligenceWorkspace", () => ({
  IntelligenceWorkspace: () => <div>Intelligence stub</div>,
}));
vi.mock("@/components/autonomy/AutonomyWorkspace", () => ({
  AutonomyWorkspace: () => <div>Autonomy stub</div>,
}));
vi.mock("@/components/real-world/RealWorldWorkspace", () => ({
  RealWorldWorkspace: () => <div>Real-world stub</div>,
}));
vi.mock("@/components/sustainability/SustainabilityWorkspace", () => ({
  SustainabilityWorkspace: () => <div>Sustainability stub</div>,
}));
vi.mock("@/components/tutorial/AcademyCatalog", () => ({
  AcademyCatalog: () => <div>Academy stub</div>,
}));
vi.mock("@/components/experiments/ExperimentCatalog", () => ({
  ExperimentCatalog: () => <div>Experiments stub</div>,
}));

import { EngineeringEnvironment } from "@/components/environments/EngineeringEnvironment";
import { IntelligenceEnvironment } from "@/components/environments/IntelligenceEnvironment";
import { ExploreEnvironment } from "@/components/environments/ExploreEnvironment";
import { LandingPage } from "@/components/landing/LandingPage";
import { AgentInspector } from "@/components/infrastructure/AgentInspector";
import { GroupInspector, useOrbitalPlaneGroups } from "@/components/infrastructure/GroupInspector";
import { InfrastructurePanel } from "@/components/infrastructure/InfrastructurePanel";
import {
  PRIMARY_NAV_ENTRIES,
  environmentForPathname,
  environmentHref,
  defaultWorkspaceModeForEnvironment,
  parseEngineeringTool,
  parseIntelligenceSection,
  parseExploreSection,
  parseAcademyView,
} from "@/lib/navigation/environments";
import {
  configurationFromSavedScenario,
  savedScenarioFromSimulation,
} from "@/lib/storage/savedScenarioConfiguration";
import {
  RECENT_WORK_STORAGE_KEY,
  clearRecentWork,
  readRecentWork,
  recordRecentEnvironment,
} from "@/lib/storage/recentWorkStorage";
import { MemoryStorageAdapter } from "@/lib/storage/storageAdapter";
import {
  entitySelectionFromNodeKey,
  primaryAffectedSelection,
  useInspectInSimulation,
} from "@/hooks/useInspectInSimulation";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import { MISSING_SATELLITE_EXPERIMENT_ID } from "@/lib/scenarios/disruptionExperiments";
import { useAutonomyStore } from "@/store/autonomyStore";
import { useDesignStore } from "@/store/designStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";

function resetStores(): void {
  window.localStorage.clear();
  const sim = useSimulationStore.getState();
  if (sim.activeScenarioId !== DEFAULT_SCENARIO_ID) sim.loadScenario(DEFAULT_SCENARIO_ID);
  useSimulationStore.getState().reset();
  useInterfaceStore.setState({
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
    workspaceMode: "simulation",
    inspectorTab: "inspect",
    selectedEntity: null,
    selectedAgentId: null,
    selectedGroupKey: null,
    onboardingOpen: false,
    onboardingDismissed: false,
    activeExplanationId: null,
    whatAmILookingAtOpen: false,
    analysisHighlight: null,
    previewInfrastructure: null,
    highlightAffected: true,
  });
  useDesignStore.setState({
    designs: [],
    reports: [],
    currentDesign: null,
    savedFingerprint: null,
    evaluationReport: null,
    challengeEvaluations: {},
    proposedOptimization: null,
  });
  useAutonomyStore.setState({ snapshot: null, initialized: false, initializedScenarioId: null });
  useTutorialStore.getState().resetProgress();
  routerPush.mockClear();
}

beforeEach(() => {
  resetStores();
});

afterEach(() => {
  cleanup();
});

describe("Phase 15 environment model", () => {
  it("defines exactly four primary environments and legacy route resolution", () => {
    expect(PRIMARY_NAV_ENTRIES.map((entry) => entry.label)).toEqual([
      "Simulation",
      "Engineering",
      "Intelligence",
      "Explore",
    ]);
    expect(PRIMARY_NAV_ENTRIES.map((entry) => entry.href)).toEqual([
      "/simulation",
      "/engineering",
      "/intelligence",
      "/explore",
    ]);
    expect(environmentForPathname("/", "simulation")).toBeNull();
    expect(environmentForPathname("/simulation", "simulation")).toBe("simulation");
    expect(environmentForPathname("/engineering", "design")).toBe("engineering");
    expect(environmentForPathname("/intelligence", "autonomy")).toBe("intelligence");
    expect(environmentForPathname("/explore", "sustainability")).toBe("explore");
    expect(environmentForPathname("/design", "simulation")).toBe("engineering");
    expect(environmentForPathname("/operations", "simulation")).toBe("engineering");
    expect(environmentForPathname("/analytics", "analysis")).toBe("intelligence");
    expect(environmentForPathname("/analytics", "optimization")).toBe("engineering");
    expect(environmentForPathname("/autonomy", "simulation")).toBe("intelligence");
    expect(environmentForPathname("/real-world", "simulation")).toBe("explore");
    expect(environmentForPathname("/sustainability", "simulation")).toBe("explore");
    expect(environmentForPathname("/academy", "simulation")).toBe("explore");
    expect(environmentForPathname("/experiments", "simulation")).toBe("explore");

    expect(defaultWorkspaceModeForEnvironment("engineering")).toBe("design");
    expect(defaultWorkspaceModeForEnvironment("intelligence")).toBe("intelligence");
    expect(defaultWorkspaceModeForEnvironment("explore")).toBe("real-world");
    expect(defaultWorkspaceModeForEnvironment("simulation")).toBe("simulation");

    expect(environmentHref("engineering", "planner")).toBe("/engineering?tool=planner");
    expect(environmentHref("intelligence", "resilience")).toBe("/intelligence?section=resilience");
    expect(environmentHref("explore", "academy", "experiments")).toBe(
      "/explore?section=academy&view=experiments",
    );
    expect(parseEngineeringTool("planner")).toBe("planner");
    expect(parseEngineeringTool("unknown")).toBeNull();
    expect(parseIntelligenceSection("autonomy")).toBe("autonomy");
    expect(parseExploreSection("sustainability")).toBe("sustainability");
    expect(parseAcademyView("experiments")).toBe("experiments");
  });
});

describe("Phase 15 consolidated environment wrappers", () => {
  it("Engineering switches between the three tools using shared state", () => {
    render(<EngineeringEnvironment initialTool="designer" />);
    expect(screen.getByText("Designer stub")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Infrastructure Designer/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Mission and Operations Planner/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Mission and Operations Planner/i }));
    expect(screen.getByText("Operations stub")).toBeTruthy();
    expect(useInterfaceStore.getState().workspaceMode).toBe("operations");

    fireEvent.click(screen.getByRole("button", { name: /Optimization Laboratory/i }));
    expect(screen.getByTestId("resilience-stub").dataset.locked).toBe("optimization");
    expect(useInterfaceStore.getState().workspaceMode).toBe("optimization");
    expect(useInterfaceStore.getState().inspectorTab).toBe("inspect");
  });

  it("Intelligence switches between analysis, resilience, and autonomy", () => {
    render(<IntelligenceEnvironment initialSection="analysis" />);
    expect(screen.getByText("Intelligence stub")).toBeTruthy();
    expect(useInterfaceStore.getState().workspaceMode).toBe("intelligence");

    fireEvent.click(screen.getByRole("button", { name: /Resilience and Risk/i }));
    expect(screen.getByTestId("resilience-stub").dataset.locked).toBe("analysis");
    expect(useInterfaceStore.getState().workspaceMode).toBe("analysis");

    fireEvent.click(screen.getByRole("button", { name: /Autonomous Systems/i }));
    expect(screen.getByText("Autonomy stub")).toBeTruthy();
    expect(useInterfaceStore.getState().workspaceMode).toBe("autonomy");
  });

  it("Explore switches between real-world, sustainability, academy, and experiments", () => {
    render(<ExploreEnvironment initialSection="real-world" />);
    expect(screen.getByText("Real-world stub")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Space Sustainability/i }));
    expect(screen.getByText("Sustainability stub")).toBeTruthy();
    expect(useInterfaceStore.getState().workspaceMode).toBe("sustainability");

    fireEvent.click(screen.getByRole("button", { name: /Academy and Experiments/i }));
    expect(screen.getByText("Academy stub")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Experiments/i }));
    expect(screen.getByText("Experiments stub")).toBeTruthy();
    expect(useInterfaceStore.getState().workspaceMode).toBe("experiments");
  });

  it("legacy route wrappers keep existing workspaces reachable", async () => {
    const { default: DesignPage } = await import("@/app/design/page");
    const { default: OperationsPage } = await import("@/app/operations/page");
    const { default: AutonomyPage } = await import("@/app/autonomy/page");
    const { default: RealWorldPage } = await import("@/app/real-world/page");
    const { default: SustainabilityPage } = await import("@/app/sustainability/page");
    const { default: AcademyPage } = await import("@/app/academy/page");
    const { default: ExperimentsPage } = await import("@/app/experiments/page");

    const design = render(<DesignPage />);
    expect(screen.getByText("Designer stub")).toBeTruthy();
    design.unmount();

    const operations = render(<OperationsPage />);
    expect(screen.getByText("Operations stub")).toBeTruthy();
    operations.unmount();

    const autonomy = render(<AutonomyPage />);
    expect(screen.getByText("Autonomy stub")).toBeTruthy();
    autonomy.unmount();

    const realWorld = render(<RealWorldPage />);
    expect(screen.getByText("Real-world stub")).toBeTruthy();
    realWorld.unmount();

    const sustainability = render(<SustainabilityPage />);
    expect(screen.getByText("Sustainability stub")).toBeTruthy();
    sustainability.unmount();

    const academy = render(<AcademyPage />);
    expect(screen.getByText("Academy stub")).toBeTruthy();
    academy.unmount();

    const experiments = render(<ExperimentsPage />);
    expect(screen.getByText("Experiments stub")).toBeTruthy();
    experiments.unmount();
  });
});

describe("Phase 15 landing screen", () => {
  it("introduces CONFLUX with the four environments, resume, experiments, and Academy", () => {
    recordRecentEnvironment("intelligence", Date.now());
    render(<LandingPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: /Understand interconnected space infrastructure/i }),
    ).toBeTruthy();
    const allLinks = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(allLinks).toContain("/simulation");
    expect(allLinks).toContain("/engineering?tool=designer");
    expect(allLinks).toContain("/explore?section=academy");
    expect(allLinks).toContain("/engineering");
    expect(allLinks).toContain("/intelligence");
    expect(allLinks).toContain("/explore");
    expect(screen.getByText("Last environment")).toBeTruthy();
    expect(screen.getByText("Four environments, one platform")).toBeTruthy();
    expect(screen.getByText("Recommended experiments")).toBeTruthy();

    const experimentTitle = screen.getByRole("heading", { name: /The Missing Satellite/i });
    const article = experimentTitle.closest("article");
    expect(article).not.toBeNull();
    fireEvent.click(within(article as HTMLElement).getByRole("button", { name: /Start experiment/i }));
    expect(useSimulationStore.getState().activeScenarioId).toBe(MISSING_SATELLITE_EXPERIMENT_ID);
    expect(routerPush).toHaveBeenCalledWith("/simulation");
  });
});

describe("Phase 15 cross-environment transitions", () => {
  it("inspects selected infrastructure in Simulation without changing simulation state", () => {
    const { result } = renderHook(() => useInspectInSimulation());
    useSimulationStore.getState().step();
    const before = useSimulationStore.getState();
    const satellite = before.simulationState.satellites[0]!;
    const scenarioId = before.activeScenarioId;
    const time = before.clockState.timeSeconds;

    act(() => {
      result.current({ kind: "satellite", id: satellite.id });
    });

    expect(routerPush).toHaveBeenCalledWith("/simulation");
    expect(useInterfaceStore.getState().selectedEntity).toEqual({
      kind: "satellite",
      id: satellite.id,
    });
    expect(useInterfaceStore.getState().inspectorTab).toBe("inspect");
    expect(useInterfaceStore.getState().workspaceMode).toBe("infrastructure");
    expect(useInterfaceStore.getState().selectedAgentId).toBeNull();
    expect(useInterfaceStore.getState().selectedGroupKey).toBeNull();

    const after = useSimulationStore.getState();
    expect(after.activeScenarioId).toBe(scenarioId);
    expect(after.clockState.timeSeconds).toBe(time);
    expect(after.simulationState.satellites.length).toBe(before.simulationState.satellites.length);
  });

  it("converts vulnerability affected keys to inspectable infrastructure", () => {
    expect(entitySelectionFromNodeKey("satellite:sat-1")).toEqual({
      kind: "satellite",
      id: "sat-1",
    });
    expect(entitySelectionFromNodeKey("ground-station:gs-1")).toEqual({
      kind: "ground-station",
      id: "gs-1",
    });
    expect(entitySelectionFromNodeKey("link:l-1")).toBeNull();
    expect(
      primaryAffectedSelection({ affectedNodeKeys: ["ground-station:gs-1"], affectedLinkIds: ["l-1"] }),
    ).toEqual({ kind: "ground-station", id: "gs-1" });
    expect(primaryAffectedSelection({ affectedNodeKeys: [], affectedLinkIds: ["l-1"] })).toEqual({
      kind: "communication-link",
      id: "l-1",
    });
    expect(primaryAffectedSelection({ affectedNodeKeys: [], affectedLinkIds: [] })).toBeNull();
  });
});

describe("Phase 15 contextual inspectors", () => {
  it("renders agent overview, technical details, relationships, and real pause action", () => {
    useAutonomyStore.getState().resetRuntime();
    const snapshot = useAutonomyStore.getState().snapshot;
    expect(snapshot).not.toBeNull();
    const agent = snapshot!.agents[0]!;
    useInterfaceStore.getState().selectEntity(null);
    useInterfaceStore.getState().selectAgent(agent.id);

    render(<AgentInspector />);
    expect(screen.getByRole("heading", { name: agent.name })).toBeTruthy();
    expect(screen.getByText("Overview")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Technical details/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Relationships/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Technical details/i }));
    expect(screen.getByText("Autonomy", { exact: false })).toBeTruthy();

    const toggle = screen.getByRole("button", { name: /Pause agent|Resume agent/i });
    fireEvent.click(toggle);
    const updated = useAutonomyStore.getState().snapshot!.agents.find((entry) => entry.id === agent.id);
    expect(updated?.paused).toBe(!agent.paused);
  });

  it("renders orbital-plane group overview, technical details, relationships, and selects a member", () => {
    const { result } = renderHook(() => useOrbitalPlaneGroups());
    expect(result.current.length).toBeGreaterThan(0);
    const group = result.current[0]!;
    useInterfaceStore.getState().selectEntity(null);
    useInterfaceStore.getState().selectGroup(group.key);

    render(<GroupInspector group={group} />);
    expect(screen.getByRole("heading", { name: group.label })).toBeTruthy();
    expect(screen.getByText("Overview")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Technical details/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Relationships/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Technical details/i }));
    expect(screen.getByText("Semi-major axis")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Inspect first satellite/i }));
    expect(useInterfaceStore.getState().selectedGroupKey).toBeNull();
    expect(useInterfaceStore.getState().selectedEntity).toEqual({
      kind: "satellite",
      id: group.satellites[0]!.id,
    });
  });

  it("Integrates infrastructure groups and agent lists into the Simulation contextual panel", () => {
    useAutonomyStore.getState().resetRuntime();
    const agent = useAutonomyStore.getState().snapshot!.agents[0]!;
    render(<InfrastructurePanel />);
    expect(screen.getByText("Infrastructure groups")).toBeTruthy();
    expect(screen.getByText("Autonomous agents")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Autonomous agents/i }));
    const agentListButton = screen.getByRole("button", { name: new RegExp(agent.name, "i") });
    fireEvent.click(agentListButton);
    expect(useInterfaceStore.getState().selectedAgentId).toBe(agent.id);
    expect(screen.getByRole("button", { name: /Pause agent|Resume agent/i })).toBeTruthy();
  });
});

describe("Phase 15 persistence and saved data compatibility", () => {
  it("round-trips saved scenario definitions through the existing storage shape safely", () => {
    const sim = useSimulationStore.getState();
    const saved = savedScenarioFromSimulation({
      scenario: sim.activeScenario,
      state: sim.simulationState,
      epochUnixSeconds: sim.clockState.epochUnixSeconds,
      fixedStepSeconds: sim.clockState.fixedStepSeconds,
      nowUnixMs: 1_700_000_000_000,
    });
    expect(saved.id).toMatch(/^saved-/);
    expect(saved.satellites.length).toBe(sim.simulationState.satellites.length);
    expect(saved.groundStations.length).toBe(sim.simulationState.groundStations.length);
    expect(saved.groundStations[0]?.activeLinkIds).toEqual([]);

    const config = configurationFromSavedScenario(saved);
    expect(config.satellites.length).toBe(saved.satellites.length);
    expect(config.groundStations.length).toBe(saved.groundStations.length);
    expect(config.epochUnixSeconds).toBe(saved.simulationConfig.epochUnixSeconds);
    expect(config.satellites[0]?.orbit).not.toBe(saved.satellites[0]?.orbit);
  });

  it("records recent work in its own versioned key and ignores invalid data safely", () => {
    const storage = new MemoryStorageAdapter();
    expect(readRecentWork(storage)).toEqual({ environment: null, path: null, visitedAtIso: null });
    expect(recordRecentEnvironment("explore", 1_700_000_000_000, storage)).toBe(true);
    expect(readRecentWork(storage)).toEqual({
      environment: "explore",
      path: "/explore",
      visitedAtIso: new Date(1_700_000_000_000).toISOString(),
    });

    storage.setItem(RECENT_WORK_STORAGE_KEY, "{not-json");
    expect(readRecentWork(storage)).toEqual({ environment: null, path: null, visitedAtIso: null });

    storage.setItem(
      RECENT_WORK_STORAGE_KEY,
      JSON.stringify({ version: 99, environment: "simulation", path: "/simulation", visitedAtIso: new Date().toISOString() }),
    );
    expect(readRecentWork(storage)).toEqual({ environment: null, path: null, visitedAtIso: null });

    storage.setItem(
      RECENT_WORK_STORAGE_KEY,
      JSON.stringify({ version: 1, environment: "simulation", path: "/evil", visitedAtIso: new Date().toISOString() }),
    );
    expect(readRecentWork(storage)).toEqual({ environment: null, path: null, visitedAtIso: null });

    clearRecentWork(storage);
    expect(readRecentWork(storage)).toEqual({ environment: null, path: null, visitedAtIso: null });
  });

  it("does not alter existing browser storage keys when recording recent work", () => {
    const existingKeys = {
      "conflux.scenarios.v1": JSON.stringify([{ id: "saved-1" }]),
      "conflux.designs.v1": JSON.stringify([{ id: "design-1" }]),
      "conflux:layer-preferences:v1": JSON.stringify({ linkLabels: false }),
      "conflux:onboarding-dismissed:v1": "1",
    };
    for (const [key, value] of Object.entries(existingKeys)) {
      window.localStorage.setItem(key, value);
    }
    recordRecentEnvironment("engineering", Date.now());
    for (const [key, value] of Object.entries(existingKeys)) {
      expect(window.localStorage.getItem(key)).toBe(value);
    }
    expect(window.localStorage.getItem(RECENT_WORK_STORAGE_KEY)).not.toBeNull();
  });
});
