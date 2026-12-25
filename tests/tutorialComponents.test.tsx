import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { OnboardingDialog } from "@/components/onboarding/OnboardingDialog";
import { TutorialOverlay } from "@/components/tutorial/TutorialOverlay";
import { TutorialProvider } from "@/components/tutorial/TutorialProvider";
import { useAcademyLauncher } from "@/components/tutorial/useAcademyLauncher";
import { ExplanationDialog } from "@/components/education/ExplanationDialog";
import { openExplanationForUser } from "@/components/education/ExplanationButton";
import { WhatAmILookingAt } from "@/components/education/WhatAmILookingAt";
import { SatelliteInspector } from "@/components/infrastructure/SatelliteInspector";
import { SimulationControls } from "@/components/simulation/SimulationControls";
import { EMPTY_TUTORIAL_OBSERVATION, createInitialTutorialProgress } from "@/lib/tutorial/tutorialEngine";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import { MISSING_SATELLITE_EXPERIMENT_ID } from "@/lib/scenarios/disruptionExperiments";
import { RESILIENT_CONSTELLATION_EXPERIMENT_ID } from "@/lib/scenarios/resilienceExperiment";
import { useDesignStore } from "@/store/designStore";
import { useTutorialStore } from "@/store/tutorialStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";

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

function resetAll(): void {
  window.localStorage.clear();
  delete document.body.dataset.helpInspect;
  const sim = useSimulationStore.getState();
  if (sim.activeScenarioId !== DEFAULT_SCENARIO_ID) sim.loadScenario(DEFAULT_SCENARIO_ID);
  useSimulationStore.getState().reset();
  useInterfaceStore.setState({
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
    workspaceMode: "simulation",
    inspectorTab: "inspect",
    selectedEntity: null,
    onboardingOpen: false,
    onboardingDismissed: false,
    activeExplanationId: null,
    whatAmILookingAtOpen: false,
    analysisHighlight: null,
    previewInfrastructure: null,
    highlightAffected: true,
  });
  useAnalyticsStore.setState({
    activeTab: "overview",
    optimizerResult: null,
    customDesign: null,
    criteriaOpen: false,
  });
  useTutorialStore.getState().resetProgress();
  useDesignStore.setState({ currentDesign: null, savedFingerprint: null });
  useFeedbackStore.getState().clearToasts();
  routerPush.mockClear();
}

beforeEach(() => {
  resetAll();
});

afterEach(() => {
  cleanup();
  delete document.body.dataset.helpInspect;
});

describe("first-time onboarding", () => {
  it("offers three clear entry points, can be skipped, and is non-modal", () => {
    useInterfaceStore.setState({ onboardingOpen: true });
    render(<OnboardingDialog />);
    const dialog = screen.getByRole("dialog", { name: /Explore interconnected space infrastructure/i });
    expect(dialog.getAttribute("aria-modal")).toBe("false");
    expect(screen.getByRole("button", { name: /Start Learning/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Explore a Simulation/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Start Building/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Skip for now/i }));
    expect(useInterfaceStore.getState().onboardingDismissed).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(useTutorialStore.getState().progress.activeMissionId).toBeNull();
    expect(useSimulationStore.getState().activeScenarioId).toBe(DEFAULT_SCENARIO_ID);
  });

  it("starts the introductory tutorial from Start Learning", () => {
    useInterfaceStore.setState({ onboardingOpen: true });
    render(<OnboardingDialog />);
    fireEvent.click(screen.getByRole("button", { name: /Start Learning/i }));
    expect(useInterfaceStore.getState().onboardingDismissed).toBe(true);
    expect(useTutorialStore.getState().progress.activeMissionId).toBe("space-environment");
    expect(useTutorialStore.getState().progress.activeStepId).toBe("m1-rotate");
    expect(routerPush).toHaveBeenCalledWith("/simulation");
  });

  it("opens a prepared simulation from Explore a Simulation using the real scenario registry", () => {
    useInterfaceStore.setState({ onboardingOpen: true });
    render(<OnboardingDialog />);
    fireEvent.click(screen.getByRole("button", { name: /Explore a Simulation/i }));
    expect(useInterfaceStore.getState().onboardingDismissed).toBe(true);
    expect(useSimulationStore.getState().activeScenarioId).toBe(MISSING_SATELLITE_EXPERIMENT_ID);
    expect(useSimulationStore.getState().simulationState.satellites.length).toBeGreaterThan(0);
    expect(routerPush).toHaveBeenCalledWith("/simulation");
  });

  it("opens the Infrastructure Designer with a baseline design from Start Building", () => {
    useInterfaceStore.setState({ onboardingOpen: true });
    render(<OnboardingDialog />);
    fireEvent.click(screen.getByRole("button", { name: /Start Building/i }));
    expect(useInterfaceStore.getState().onboardingDismissed).toBe(true);
    expect(useDesignStore.getState().currentDesign).not.toBeNull();
    expect(useInterfaceStore.getState().workspaceMode).toBe("design");
    expect(routerPush).toHaveBeenCalledWith("/engineering?tool=designer");
  });
});

describe("guided tutorial overlay", () => {
  it("blocks Continue until the real action is validated and supports pause, resume, and skip", () => {
    act(() => {
      useTutorialStore.getState().startMission("space-environment");
      useTutorialStore.getState().sync({ ...EMPTY_TUTORIAL_OBSERVATION, route: "/simulation" });
    });
    render(<TutorialOverlay />);
    expect(screen.getByRole("heading", { level: 2, name: "Rotate the globe" })).toBeTruthy();
    const continueButton = screen.getByRole("button", { name: /Continue/i }) as HTMLButtonElement;
    expect(continueButton.disabled).toBe(true);

    fireEvent.click(continueButton);
    expect(useTutorialStore.getState().progress.activeStepId).toBe("m1-rotate");

    act(() => {
      useTutorialStore.getState().recordViewportInteraction("rotate");
    });
    expect(useTutorialStore.getState().progress.stepComplete).toBe(true);
    expect((screen.getByRole("button", { name: /Continue/i }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    expect(useTutorialStore.getState().progress.activeStepId).toBe("m1-zoom");
    expect(screen.getByRole("heading", { level: 2, name: "Zoom the view" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Pause tutorial/i }));
    expect(useTutorialStore.getState().progress.paused).toBe(true);
    const resume = screen.getByRole("button", { name: /Resume Academy: Understanding the Space Environment/i });
    fireEvent.click(resume);
    expect(useTutorialStore.getState().progress.paused).toBe(false);
    expect(screen.getByRole("heading", { level: 2, name: "Zoom the view" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Skip step/i }));
    expect(useTutorialStore.getState().progress.activeStepId).toBe("m1-time");
    expect(useTutorialStore.getState().progress.skippedStepIds).toContain("m1-zoom");
  });

  it("does not allow skipping core interaction steps", () => {
    act(() => {
      useTutorialStore.getState().startMission("cause-disruption");
    });
    render(<TutorialOverlay />);
    expect(screen.getByRole("heading", { level: 2, name: /Pick a satellite with an active link/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Skip step/i })).toBeNull();
    expect((screen.getByRole("button", { name: /Continue/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows mission completion actions and replays a mission", () => {
    act(() => {
      useTutorialStore.setState({
        progress: {
          ...createInitialTutorialProgress(),
          activeMissionId: "space-environment",
          activeStepId: null,
          completedMissionIds: ["space-environment"],
          overlayVisible: true,
          started: true,
        },
      });
    });
    render(<TutorialOverlay />);
    expect(screen.getByRole("heading", { level: 2, name: "Understanding the Space Environment" })).toBeTruthy();
    expect(screen.getByText(/Academy mission complete/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Next mission/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Replay mission/i }));
    expect(useTutorialStore.getState().progress.activeMissionId).toBe("space-environment");
    expect(useTutorialStore.getState().progress.activeStepId).toBe("m1-rotate");
  });
});

describe("contextual explanations and persistent help", () => {
  it("opens explanations, follows related concepts, and closes with Escape", () => {
    render(<ExplanationDialog />);
    act(() => {
      openExplanationForUser("orbital-altitude");
    });
    expect(screen.getByRole("heading", { level: 2, name: "Orbital altitude" })).toBeTruthy();
    expect(screen.getByText(/height of a satellite above a reference surface/i)).toBeTruthy();
    expect(screen.getByText(/Why it matters/i)).toBeTruthy();
    expect(screen.getByText(/In CONFLUX/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Orbital period" }));
    expect(screen.getByRole("heading", { level: 2, name: "Orbital period" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(useInterfaceStore.getState().activeExplanationId).toBeNull();
  });

  it("inspects selected entities and interface elements in the help panel", () => {
    useInterfaceStore.setState({ whatAmILookingAtOpen: true });
    const satellite = useSimulationStore.getState().simulationState.satellites[0]!;
    act(() => {
      useInterfaceStore.getState().selectEntity({ kind: "satellite", id: satellite.id });
    });
    const { unmount } = render(<WhatAmILookingAt />);
    expect(screen.getByRole("heading", { level: 2, name: "What am I looking at?" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Selected satellite" })).toBeTruthy();
    expect(screen.getByText(new RegExp(satellite.name))).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Orbital altitude" }).length).toBeGreaterThan(0);

    const search = screen.getByRole("searchbox", { name: /Search concepts and interface elements/i });
    fireEvent.change(search, { target: { value: "ground station" } });
    expect(screen.getAllByRole("button", { name: /Ground stations/i }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /Inspect interface elements/i }));
    expect(document.body.dataset.helpInspect).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /^Ground station manager/i }));
    expect(screen.getByRole("heading", { level: 3, name: "Ground station manager" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Close what am I looking at/i }));
    expect(useInterfaceStore.getState().whatAmILookingAtOpen).toBe(false);
    unmount();
    expect(document.body.dataset.helpInspect).toBeUndefined();
  });

  it("provides explanations from the real satellite inspector and disables through the engine", () => {
    const satellite = useSimulationStore.getState().simulationState.satellites[0]!;
    const { container } = render(
      <>
        <SatelliteInspector satellite={satellite} onClear={() => undefined} />
        <ExplanationDialog />
      </>,
    );
    expect(container.querySelector('[data-explain-id="orbital-altitude"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Explain Orbital altitude" }));
    expect(screen.getByRole("heading", { level: 2, name: "Orbital altitude" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });

    const disableButton = container.querySelector('[data-tutorial-id="disable-selected-satellite"]');
    expect(disableButton).not.toBeNull();
    fireEvent.click(disableButton!);
    const updated = useSimulationStore.getState().simulationState.satellites.find(
      (entry) => entry.id === satellite.id,
    );
    expect(updated?.status).toBe("offline");
  });
});

describe("Academy launcher scenario linkage", () => {
  it("loads linked registered scenarios for missions and replays through the real registry", () => {
    const { result } = renderHook(() => useAcademyLauncher());
    act(() => {
      result.current.startMission("cause-disruption");
    });
    expect(useSimulationStore.getState().activeScenarioId).toBe(MISSING_SATELLITE_EXPERIMENT_ID);
    expect(useTutorialStore.getState().progress.activeMissionId).toBe("cause-disruption");
    expect(useTutorialStore.getState().progress.activeStepId).toBe("m3-select");
    expect(routerPush).toHaveBeenCalledWith("/simulation");

    act(() => {
      result.current.startMission("engineer-system");
    });
    expect(useSimulationStore.getState().activeScenarioId).toBe(
      RESILIENT_CONSTELLATION_EXPERIMENT_ID,
    );
    expect(useAnalyticsStore.getState().activeTab).toBe("overview");
    expect(useTutorialStore.getState().progress.activeMissionId).toBe("engineer-system");
    expect(routerPush).toHaveBeenCalledWith("/analytics");

    act(() => {
      result.current.replayMission("cause-disruption");
    });
    expect(useSimulationStore.getState().activeScenarioId).toBe(MISSING_SATELLITE_EXPERIMENT_ID);
    expect(useTutorialStore.getState().progress.activeStepId).toBe("m3-select");
  });
});

describe("tutorial provider wiring", () => {
  it("records a click on the real time-rate control and validates the step with live state", async () => {
    act(() => {
      useTutorialStore.getState().startMission("space-environment");
      useTutorialStore.getState().skipStep();
      useTutorialStore.getState().skipStep();
    });
    expect(useTutorialStore.getState().progress.activeStepId).toBe("m1-time");

    render(
      <>
        <TutorialProvider />
        <SimulationControls />
      </>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    const speedButton = screen.getByRole("button", { name: /10× speed/i });
    fireEvent.click(speedButton);
    await waitFor(() => {
      expect(useSimulationStore.getState().clockState.speedMultiplier).toBe(10);
      expect(useTutorialStore.getState().progress.stepComplete).toBe(true);
    });
  });
});
