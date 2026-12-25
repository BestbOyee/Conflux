import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useAutonomyStore } from "@/store/autonomyStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useDesignStore } from "@/store/designStore";
import { DESIGN_STORAGE_KEY } from "@/lib/storage/designStorage";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import { createEmptyAutonomyActivity } from "@/lib/agents/experiments/autonomyExperiments";

function resetStores(): void {
  window.localStorage.clear();
  useSimulationStore.getState().reset();
  useOperationsStore.setState({ testedOutcomes: {} });
  useDesignStore.setState({
    designs: [],
    reports: [],
    currentDesign: null,
    savedFingerprint: null,
    evaluationReport: null,
    challengeEvaluations: {},
    proposedOptimization: null,
  });
  useInterfaceStore.setState({
    workspaceMode: "autonomy",
    inspectorTab: "inspect",
    selectedEntity: null,
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
    onboardingOpen: false,
    onboardingDismissed: false,
    selectedGuidedTrackId: null,
    analysisHighlight: null,
    previewInfrastructure: null,
  });
  useFeedbackStore.getState().clearToasts();
  useAutonomyStore.setState({
    activeTab: "network",
    initialized: false,
    initializedScenarioId: null,
    snapshot: null,
    selectedAgentId: null,
    selectedDecisionId: null,
    policyComparison: null,
    strategyComparison: null,
    demandSurgeApplied: false,
    tutorialOpen: false,
    activity: createEmptyAutonomyActivity(),
    notice: null,
    error: null,
  });
}

beforeEach(() => {
  resetStores();
});

afterEach(() => {
  useSimulationStore.getState().reset();
});

describe("Phase 14 store integration", () => {
  it("initializes agents from the active simulation, activates operations, and preserves saved design storage", () => {
    const savedDesignRaw = JSON.stringify([{ id: "saved-design-1", name: "Saved design" }]);
    window.localStorage.setItem(DESIGN_STORAGE_KEY, savedDesignRaw);
    const autonomy = useAutonomyStore.getState();
    autonomy.resetRuntime();
    const store = useAutonomyStore.getState();
    expect(store.error).toBeNull();
    expect(store.initialized).toBe(true);
    expect(store.snapshot).not.toBeNull();
    const types = new Set(store.snapshot!.agents.map((agent) => agent.type));
    expect(types.size).toBe(6);
    expect(useSimulationStore.getState().activeScenarioId).toBe(DEFAULT_SCENARIO_ID);
    expect(useSimulationStore.getState().simulationState.operations).not.toBeNull();
    expect(useOperationsStore.getState().ensureOperationsRun().accepted).toBe(true);
    expect(window.localStorage.getItem(DESIGN_STORAGE_KEY)).toBe(savedDesignRaw);
  });

  it("supports agent creation, policy updates, simulation start, and activity tracking through the store", () => {
    useAutonomyStore.getState().resetRuntime();
    const created = useAutonomyStore.getState().createAgent({
      name: "Custom mission agent",
      type: "mission-management",
      assignmentId: null,
      policyType: "cooperative",
      policyPreset: "mission-continuity",
      autonomyLevel: 3,
      objectiveLabel: "Protect critical tasks",
      objectiveDescription: "Coordinate with other agents to keep critical tasks on schedule.",
      communicationPeers: ["agent-network"],
    });
    expect(created.ok).toBe(true);
    const afterCreate = useAutonomyStore.getState();
    expect(afterCreate.activity.createdAgents).toBe(1);
    const custom = afterCreate.snapshot?.agents.find((agent) => agent.type === "mission-management" && agent.name === "Custom mission agent");
    expect(custom).toBeDefined();
    expect(custom?.objectives[0]?.label).toBe("Protect critical tasks");
    expect(custom?.autonomyLevel).toBe(3);
    expect(custom?.communicationPeers).toEqual(["agent-network"]);

    const policyUpdated = useAutonomyStore.getState().updatePolicy(custom!.id, {
      weights: { performance: 0.5, resilience: 0.3, communication: 0.15, resourceCost: 0.05 },
      thresholds: { lowPowerFraction: 0.4 },
      adaptationEnabled: true,
    });
    expect(policyUpdated.ok).toBe(true);
    const updatedAgent = useAutonomyStore.getState().snapshot?.agents.find((agent) => agent.id === custom!.id);
    expect(updatedAgent?.policy.weights.performance).toBe(0.5);
    expect(updatedAgent?.policy.adaptationEnabled).toBe(true);
    expect(updateWeightSum(updatedAgent?.policy.weights)).toBeCloseTo(1, 9);

    useAutonomyStore.getState().setActiveTab("laboratory");
    expect(useAutonomyStore.getState().activeTab).toBe("laboratory");

    useAutonomyStore.getState().startSimulation();
    expect(useSimulationStore.getState().clock.running).toBe(true);
    expect(useAutonomyStore.getState().activity.simulationStarted).toBe(true);
    useSimulationStore.getState().pause();
  });
});

function updateWeightSum(weights: { performance: number; resilience: number; communication: number; resourceCost: number } | undefined): number {
  if (weights === undefined) return 0;
  return weights.performance + weights.resilience + weights.communication + weights.resourceCost;
}
