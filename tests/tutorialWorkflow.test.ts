import { beforeEach, describe, expect, it } from "vitest";
import { useTutorialStore } from "@/store/tutorialStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { buildTutorialObservation } from "@/lib/tutorial/observation";
import { openExplanationForUser } from "@/components/education/ExplanationButton";
import { DEFAULT_SCENARIO_ID, SCENARIO_SUMMARIES } from "@/lib/scenarios/scenarioRegistry";
import { GLOBAL_GROUND_NETWORK_SCENARIO_ID } from "@/lib/scenarios/globalGroundNetwork";
import { MISSING_SATELLITE_EXPERIMENT_ID } from "@/lib/scenarios/disruptionExperiments";
import { RESILIENT_CONSTELLATION_EXPERIMENT_ID } from "@/lib/scenarios/resilienceExperiment";
import { createResilientConstellationExperiment } from "@/lib/scenarios/resilienceExperiment";
import { configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import { createDefaultOptimizationSettings } from "@/lib/simulation/optimization/candidates";
import { optimizeNetwork } from "@/lib/simulation/optimization/optimizer";
import { DEFAULT_RESILIENCE_WEIGHTS } from "@/lib/simulation/analysis/defaults";
import { DEFAULT_COVERAGE_UI } from "@/components/analytics/types";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";
import type { OptimizationCandidateSet } from "@/types/analysis";

function resetState(): void {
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
    activeExplanationId: null,
    whatAmILookingAtOpen: false,
    onboardingOpen: false,
    onboardingDismissed: false,
    analysisHighlight: null,
    previewInfrastructure: null,
    highlightAffected: true,
  });
  useAnalyticsStore.setState({
    activeTab: "overview",
    weights: { ...DEFAULT_RESILIENCE_WEIGHTS },
    coverage: DEFAULT_COVERAGE_UI,
    optimizerResult: null,
    customDesign: null,
    criteriaOpen: false,
  });
  useTutorialStore.getState().resetProgress();
  useFeedbackStore.getState().clearToasts();
}

function syncTutorial(route: string): void {
  const simulation = useSimulationStore.getState();
  const interfaceState = useInterfaceStore.getState();
  const analytics = useAnalyticsStore.getState();
  const activeScenarioId = simulation.activeScenarioId;
  const storedOptimizer = analytics.optimizerResult;
  const settingsKey = JSON.stringify({
    scenarioId: activeScenarioId,
    weights: analytics.weights,
    coverage: analytics.coverage,
  });
  const optimizer =
    storedOptimizer !== null &&
    storedOptimizer.scenarioId === activeScenarioId &&
    storedOptimizer.settingsKey === settingsKey
      ? { scenarioId: storedOptimizer.scenarioId, status: storedOptimizer.result.status }
      : null;

  useTutorialStore.getState().sync(
    buildTutorialObservation({
      route,
      workspaceMode: interfaceState.workspaceMode,
      inspectorTab: interfaceState.inspectorTab,
      analyticsTab: analytics.activeTab,
      activeScenarioId,
      selectedEntity: interfaceState.selectedEntity,
      simulationState: simulation.simulationState,
      optimizer,
      layerVisibility: interfaceState.layerVisibility,
    }),
  );
}

function tutorial() {
  return useTutorialStore.getState();
}

function requireStep(stepId: string): void {
  expect(tutorial().progress.activeStepId, "unexpected tutorial step").toBe(stepId);
}

function currentRoute(): string {
  const mode = useInterfaceStore.getState().workspaceMode;
  return mode === "analysis" || mode === "optimization" ? "/analytics" : "/simulation";
}

/** Mirrors the provider's post-advance observation sync for tests without React. */
function advance(): void {
  tutorial().continueStep();
  syncTutorial(currentRoute());
}

function findActiveSatelliteGroundLink() {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    const link = useSimulationStore
      .getState()
      .simulationState.links.find(
        (entry) => entry.status === "active" && entry.type === "satellite-ground",
      );
    if (link !== undefined) return link;
    useSimulationStore.getState().step();
  }
  throw new Error("No active satellite-ground link appeared in the scenario.");
}

function satelliteIdForLink(link: {
  source: { kind: string; id: string };
  destination: { kind: string; id: string };
}): string {
  if (link.source.kind === "satellite") return link.source.id;
  if (link.destination.kind === "satellite") return link.destination.id;
  throw new Error("Link has no satellite endpoint.");
}

function openConcept(explanationId: string): void {
  openExplanationForUser(explanationId);
  useInterfaceStore.getState().closeExplanation();
}

describe("complete five-mission Academy workflow with the real simulation", () => {
  beforeEach(() => {
    resetState();
  });

  it("Mission 1: validates real viewport, parameter, selection, and inspector explanations", () => {
    tutorial().startMission("space-environment");
    syncTutorial("/simulation");
    requireStep("m1-rotate");
    expect(tutorial().progress.stepComplete).toBe(false);

    // Continue cannot complete or advance an unvalidated step.
    advance();
    requireStep("m1-rotate");
    expect(tutorial().progress.stepComplete).toBe(false);

    // The wrong viewport interaction does not satisfy rotation.
    tutorial().recordViewportInteraction("zoom");
    expect(tutorial().progress.stepComplete).toBe(false);

    tutorial().recordViewportInteraction("rotate");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m1-zoom");

    tutorial().recordViewportInteraction("zoom");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m1-time");

    tutorial().recordParameterChange("time-rate");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m1-layers");

    tutorial().recordParameterChange("layer-visibility");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m1-select");

    const satellite = useSimulationStore.getState().simulationState.satellites[0]!;
    // Selecting the wrong entity type fails validation.
    const station = useSimulationStore.getState().simulationState.groundStations[0]!;
    useInterfaceStore.getState().selectEntity({ kind: "ground-station", id: station.id });
    syncTutorial("/simulation");
    expect(tutorial().progress.stepComplete).toBe(false);

    useInterfaceStore.getState().selectEntity({ kind: "satellite", id: satellite.id });
    useInterfaceStore.getState().setInspectorTab("inspect");
    syncTutorial("/simulation");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m1-altitude");

    openConcept("orbital-altitude");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m1-orbit");

    openConcept("orbital-inclination");
    expect(tutorial().progress.stepComplete).toBe(false);
    openConcept("orbital-period");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();

    expect(tutorial().progress.activeStepId).toBeNull();
    expect(tutorial().progress.completedMissionIds).toContain("space-environment");
    expect(tutorial().progress.overlayVisible).toBe(true);
  });

  it("runs all five missions to completion against registered scenarios and live engine state", () => {
    // Mission 1 — Space Environment.
    tutorial().startMission("space-environment");
    syncTutorial("/simulation");
    tutorial().recordViewportInteraction("rotate");
    advance();
    tutorial().recordViewportInteraction("zoom");
    advance();
    tutorial().recordParameterChange("time-rate");
    advance();
    tutorial().recordParameterChange("layer-visibility");
    advance();
    const firstSatellite = useSimulationStore.getState().simulationState.satellites[0]!;
    useInterfaceStore.getState().selectEntity({ kind: "satellite", id: firstSatellite.id });
    syncTutorial("/simulation");
    advance();
    openConcept("orbital-altitude");
    advance();
    openConcept("orbital-inclination");
    openConcept("orbital-period");
    advance();
    expect(tutorial().progress.completedMissionIds).toEqual(["space-environment"]);

    // Mission 2 — Building the Network on the registered Global Ground Network scenario.
    expect(SCENARIO_SUMMARIES.some((entry) => entry.id === GLOBAL_GROUND_NETWORK_SCENARIO_ID)).toBe(true);
    useSimulationStore.getState().loadScenario(GLOBAL_GROUND_NETWORK_SCENARIO_ID);
    useInterfaceStore.getState().selectEntity(null);
    useInterfaceStore.getState().setWorkspaceMode("simulation");
    useInterfaceStore.getState().setInspectorTab("inspect");
    tutorial().startMission("build-network");
    syncTutorial("/simulation");
    requireStep("m2-network");
    useInterfaceStore.getState().setInspectorTab("network");
    syncTutorial("/simulation");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m2-link");

    const activeLink = findActiveSatelliteGroundLink();
    useInterfaceStore.getState().selectEntity({ kind: "communication-link", id: activeLink.id });
    syncTutorial("/simulation");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m2-station");

    const station = useSimulationStore.getState().simulationState.groundStations[0]!;
    useInterfaceStore.getState().selectEntity({ kind: "ground-station", id: station.id });
    syncTutorial("/simulation");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m2-ground");

    useInterfaceStore.getState().setInspectorTab("inspect");
    syncTutorial("/simulation");
    openConcept("ground-stations");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m2-links");

    openConcept("line-of-sight");
    expect(tutorial().progress.stepComplete).toBe(false);
    openConcept("communication-links");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m2-connectivity");

    useInterfaceStore.getState().setInspectorTab("network");
    syncTutorial("/simulation");
    openConcept("network-connectivity");
    expect(tutorial().progress.stepComplete).toBe(false);
    openConcept("connected-components");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    expect(tutorial().progress.completedMissionIds).toEqual([
      "space-environment",
      "build-network",
    ]);

    // Mission 3 — Causing a real disruption in The Missing Satellite scenario.
    useSimulationStore.getState().loadScenario(MISSING_SATELLITE_EXPERIMENT_ID);
    useInterfaceStore.getState().selectEntity(null);
    useInterfaceStore.getState().setWorkspaceMode("simulation");
    useInterfaceStore.getState().setInspectorTab("inspect");
    tutorial().startMission("cause-disruption");
    syncTutorial("/simulation");
    requireStep("m3-select");

    const disruptionLink = findActiveSatelliteGroundLink();
    const disruptionSatelliteId = satelliteIdForLink(disruptionLink);
    useInterfaceStore
      .getState()
      .selectEntity({ kind: "satellite", id: disruptionSatelliteId });
    syncTutorial("/simulation");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m3-disable");

    const disableOutcome = useSimulationStore
      .getState()
      .disableSatellite(disruptionSatelliteId, "Disabled during Academy mission 3 test.");
    expect(disableOutcome.accepted).toBe(true);
    syncTutorial("/simulation");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m3-review");

    const eventHistory = useSimulationStore.getState().simulationState.eventHistory;
    const disabledRecord = eventHistory.find(
      (record) =>
        record.source === "user" &&
        record.eventType === "SATELLITE_DISABLED" &&
        record.affectedLinkIds.length > 0,
    );
    expect(disabledRecord).toBeDefined();
    tutorial().recordAction("review-event");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m3-cascade");

    openConcept("cascading-failures");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    expect(tutorial().progress.completedMissionIds).toEqual([
      "space-environment",
      "build-network",
      "cause-disruption",
    ]);

    // Mission 4 — Measuring Resilience after a real disruption in Analysis.
    useSimulationStore.getState().loadScenario(MISSING_SATELLITE_EXPERIMENT_ID);
    useInterfaceStore.getState().selectEntity(null);
    useInterfaceStore.getState().setWorkspaceMode("simulation");
    useInterfaceStore.getState().setInspectorTab("inspect");
    useAnalyticsStore.getState().setActiveTab("overview");
    tutorial().startMission("measure-resilience");
    syncTutorial("/simulation");
    requireStep("m4-disrupt");

    const measurementLink = findActiveSatelliteGroundLink();
    const measurementSatelliteId = satelliteIdForLink(measurementLink);
    useInterfaceStore
      .getState()
      .selectEntity({ kind: "satellite", id: measurementSatelliteId });
    syncTutorial("/simulation");
    expect(
      useSimulationStore
        .getState()
        .disableSatellite(measurementSatelliteId, "Disabled during Academy mission 4 test.")
        .accepted,
    ).toBe(true);
    syncTutorial("/simulation");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m4-analysis");

    useInterfaceStore.getState().setWorkspaceMode("analysis");
    useAnalyticsStore.getState().setActiveTab("overview");
    syncTutorial("/analytics");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m4-resilience");

    openConcept("resilience");
    advance();
    requireStep("m4-coverage");
    openConcept("coverage");
    advance();
    requireStep("m4-connectivity");
    openConcept("network-connectivity");
    openConcept("connected-components");
    advance();
    requireStep("m4-capacity");
    openConcept("communication-capacity");
    advance();
    requireStep("m4-compare");
    openConcept("baseline-performance");
    advance();
    requireStep("m4-availability");
    openConcept("infrastructure-availability");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    expect(tutorial().progress.completedMissionIds).toEqual([
      "space-environment",
      "build-network",
      "cause-disruption",
      "measure-resilience",
    ]);

    // Mission 5 — Engineering a Better System with real optimization and comparison actions.
    useSimulationStore.getState().loadScenario(RESILIENT_CONSTELLATION_EXPERIMENT_ID);
    useInterfaceStore.getState().selectEntity(null);
    useInterfaceStore.getState().setWorkspaceMode("analysis");
    useAnalyticsStore.getState().setActiveTab("overview");
    tutorial().startMission("engineer-system");
    syncTutorial("/analytics");
    requireStep("m5-open-optimize");

    useInterfaceStore.getState().setWorkspaceMode("optimization");
    useAnalyticsStore.getState().setActiveTab("optimize");
    syncTutorial("/analytics");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m5-constraints");

    openConcept("optimization");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m5-bottlenecks");

    useAnalyticsStore.getState().setActiveTab("bottlenecks");
    useInterfaceStore.getState().setWorkspaceMode("analysis");
    syncTutorial("/analytics");
    expect(tutorial().progress.stepComplete).toBe(false);
    openConcept("bottlenecks");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m5-back-optimize");

    useAnalyticsStore.getState().setActiveTab("optimize");
    useInterfaceStore.getState().setWorkspaceMode("optimization");
    syncTutorial("/analytics");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m5-run");

    // Run the real optimizer on the registered Experiment D configuration.
    const scenario = createResilientConstellationExperiment();
    const meta = scenario.resilienceExperiment!;
    const baseline = configurationFromScenario(scenario);
    const candidateSet: OptimizationCandidateSet = {
      satellites: meta.candidateSatellites,
      groundStations: meta.candidateGroundStations,
      orbitAdjustments: meta.candidateOrbitAdjustments,
    };
    const settings = createDefaultOptimizationSettings({
      objective: meta.objective,
      constraints: meta.constraints,
      disruptionTests: meta.disruptionTests,
      evaluationTimesSeconds: [0, 1_800, 3_600],
      maxEvaluations: 90,
      maxIterations: 5,
    });
    const optimizationResult = optimizeNetwork(baseline, settings, candidateSet);
    expect(optimizationResult.status).toBe("feasible");
    expect(optimizationResult.best).not.toBeNull();
    const analytics = useAnalyticsStore.getState();
    useAnalyticsStore.getState().setStoredOptimizer({
      scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
      settingsKey: JSON.stringify({
        scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
        weights: analytics.weights,
        coverage: analytics.coverage,
      }),
      result: optimizationResult,
    });
    syncTutorial("/analytics");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m5-open-compare");

    useAnalyticsStore.getState().setActiveTab("compare");
    useInterfaceStore.getState().setWorkspaceMode("analysis");
    syncTutorial("/analytics");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m5-compare-run");

    tutorial().recordAction("run-comparison");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();
    requireStep("m5-evaluate");

    openConcept("resilience");
    expect(tutorial().progress.stepComplete).toBe(true);
    advance();

    expect(tutorial().progress.completedMissionIds).toEqual([
      "space-environment",
      "build-network",
      "cause-disruption",
      "measure-resilience",
      "engineer-system",
    ]);
    expect(tutorial().progress.activeMissionId).toBe("engineer-system");
    expect(tutorial().progress.activeStepId).toBeNull();
    expect(tutorial().progress.overlayVisible).toBe(true);
    expect(window.localStorage.getItem("conflux:tutorial-progress:v1")).not.toBeNull();
  });
});
