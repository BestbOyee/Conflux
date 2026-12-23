import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DesignLaboratory } from "@/components/design/DesignLaboratory";
import { DESIGN_STORAGE_KEY } from "@/lib/storage/designStorage";
import { useDesignStore } from "@/store/designStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useSimulationStore } from "@/store/simulationStore";

vi.mock("next/dynamic", () => ({
  default: () =>
    function MockDesignScene() {
      return <div data-testid="design-scene-mock">Design scene preview</div>;
    },
}));

function resetDesignStore(): void {
  localStorage.removeItem(DESIGN_STORAGE_KEY);
  useDesignStore.setState({
    designs: [],
    reports: [],
    currentDesign: null,
    savedFingerprint: null,
    evaluationReport: null,
    challengeEvaluations: {},
    proposedOptimization: null,
  });
}

function simulationSnapshot(): string {
  return JSON.stringify({
    simulationState: useSimulationStore.getState().simulationState,
    activeScenarioId: useSimulationStore.getState().activeScenarioId,
  });
}

beforeEach(() => {
  resetDesignStore();
  useFeedbackStore.getState().clearToasts();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Phase 9 Engineering Design Laboratory workspace", () => {
  it("starts from the baseline, exposes all five stages, edits infrastructure, and saves a draft", async () => {
    render(<DesignLaboratory />);
    expect(screen.getByRole("heading", { name: /Engineering Design Laboratory/i })).toBeTruthy();
    await waitFor(() => expect(useDesignStore.getState().currentDesign).not.toBeNull());

    const nav = screen.getByRole("navigation", { name: /Engineering design stages/i });
    const stageButtons = within(nav).getAllByRole("button");
    expect(stageButtons).toHaveLength(5);
    expect(screen.getByTestId("design-scene-mock")).toBeTruthy();
    expect(screen.getByText("Unsaved changes")).toBeTruthy();

    fireEvent.click(within(nav).getByRole("button", { name: /Build Infrastructure/i }));
    const addButton = await screen.findByRole("button", { name: /Add satellite/i });
    fireEvent.click(addButton);
    await waitFor(() => expect(useDesignStore.getState().currentDesign?.satellites).toHaveLength(13));
    expect(screen.getByText("Unsaved changes")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Save design/i }));
    await waitFor(() => expect(useDesignStore.getState().designs).toHaveLength(1));
    expect(useDesignStore.getState().savedFingerprint).not.toBeNull();
    expect(screen.queryByText("Unsaved changes")).toBeNull();
    expect(screen.getByText("Saved")).toBeTruthy();
    expect(useDesignStore.getState().designs[0]?.satellites).toHaveLength(13);

    fireEvent.click(within(nav).getByRole("button", { name: /Define Objectives/i }));
    await waitFor(() => expect(screen.getAllByText(/Primary engineering objective/i).length).toBeGreaterThan(0));
  });

  it("starts a design challenge, evaluates it through the isolated engine, and leaves the active simulation unchanged", async () => {
    const beforeSimulation = simulationSnapshot();
    render(<DesignLaboratory />);
    await waitFor(() => expect(useDesignStore.getState().currentDesign).not.toBeNull());

    const nav = screen.getByRole("navigation", { name: /Engineering design stages/i });
    fireEvent.click(within(nav).getByRole("button", { name: /Define Objectives/i }));
    const startButton = await screen.findByRole("button", {
      name: /Start Challenge A:/i,
    });
    fireEvent.click(startButton);
    await waitFor(() =>
      expect(useDesignStore.getState().currentDesign?.challengeId).toBe("global-communication-network"),
    );

    fireEvent.click(within(nav).getByRole("button", { name: /Simulate & Test/i }));
    const evaluateButton = await screen.findByRole("button", { name: /^Evaluate design$/i });
    fireEvent.click(evaluateButton);

    await waitFor(
      () => {
        const report = useDesignStore.getState().evaluationReport;
        expect(report).not.toBeNull();
        expect(report?.valid).toBe(true);
      },
      { timeout: 15_000 },
    );
    const report = useDesignStore.getState().evaluationReport!;
    expect(report.designId).toBe(useDesignStore.getState().currentDesign?.id);
    expect(report.inventory.satelliteCount).toBeGreaterThan(0);
    expect(report.disruptions.length).toBeGreaterThan(0);
    expect(report.summary.reasons.length).toBeGreaterThan(0);
    expect(report.limitations.length).toBeGreaterThan(0);

    const challengeEvaluation = useDesignStore.getState().challengeEvaluations["global-communication-network"];
    expect(challengeEvaluation).toBeDefined();
    expect(challengeEvaluation?.complete).toBe(false);
    expect(challengeEvaluation?.totalCount).toBeGreaterThan(0);

    await waitFor(() => expect(screen.getByRole("heading", { name: /Design report ·/i })).toBeTruthy());
    expect(screen.getByText(/Constraint checks and violations/i)).toBeTruthy();
    expect(simulationSnapshot()).toBe(beforeSimulation);
  }, 30_000);
});
