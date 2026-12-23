import { describe, expect, it } from "vitest";
import {
  EMPTY_TUTORIAL_OBSERVATION,
  EMPTY_TUTORIAL_SESSION,
  continueFromCurrentStep,
  createInitialTutorialProgress,
  evaluateCondition,
  evaluateStepCompletion,
  exitTutorialProgress,
  getMissionById,
  getNextMissionId,
  getStepById,
  isSimulationRequirementMet,
  isStepSkippable,
  normalizeTutorialProgress,
  pauseTutorialProgress,
  replayMissionProgress,
  resolveNextStepId,
  resumeTutorialProgress,
  skipCurrentStepProgress,
  startMissionProgress,
} from "@/lib/tutorial/tutorialEngine";
import {
  EXPLANATIONS,
  INTERFACE_EXPLANATIONS,
  REQUIRED_EXPLANATION_IDS,
  getExplanation,
  getInterfaceExplanation,
  listExplanations,
  searchExplanations,
} from "@/lib/tutorial/explanationRegistry";
import { TUTORIAL_MISSIONS } from "@/lib/tutorial/tutorialMissions";
import { SCENARIO_SUMMARIES } from "@/lib/scenarios/scenarioRegistry";
import type {
  TutorialCondition,
  TutorialMission,
  TutorialObservation,
  TutorialSessionSnapshot,
  TutorialStep,
} from "@/types/tutorial";
import type { SimulationEventRecord, SimulationMetrics } from "@/types/simulation";

function makeObservation(overrides: Partial<TutorialObservation> = {}): TutorialObservation {
  return { ...EMPTY_TUTORIAL_OBSERVATION, ...overrides };
}

function makeSession(overrides: Partial<TutorialSessionSnapshot> = {}): TutorialSessionSnapshot {
  return {
    ...EMPTY_TUTORIAL_SESSION,
    ...overrides,
    viewport: { ...EMPTY_TUTORIAL_SESSION.viewport, ...(overrides.viewport ?? {}) },
  };
}

function makeMetrics(overrides: Partial<SimulationMetrics> = {}): SimulationMetrics {
  return {
    totalSatellites: 4,
    totalGroundStations: 2,
    operationalSatellites: 4,
    operationalGroundStations: 2,
    activeLinks: 3,
    failedLinks: 0,
    satelliteGroundLinks: 2,
    interSatelliteLinks: 1,
    connectedComponents: 1,
    isolatedNodes: 0,
    satellitesWithoutGroundConnection: 0,
    groundReachableSatellites: 4,
    reachableOperationalGroundStations: 2,
    averageSatelliteGroundVisibilityFraction: 0.5,
    networkDensity: 0.4,
    averageNodeDegree: 1,
    largestComponentSize: 6,
    averageLinkUtilization: 0.3,
    availableLinkCapacityMbps: 900,
    totalAllocatedDemandMbps: 500,
    unservedDemandMbps: 0,
    overloadedLinkCount: 0,
    overloadedNodeCount: 0,
    degradedLinks: 0,
    temporarilyUnavailableLinks: 0,
    ...overrides,
  };
}

function makeEvent(overrides: Partial<SimulationEventRecord> = {}): SimulationEventRecord {
  return {
    id: "event-1",
    eventType: "SATELLITE_DISABLED",
    occurredAtSimSeconds: 10,
    source: "user",
    targetKind: "satellite",
    targetId: "sat-1",
    description: "Satellite disabled by operator.",
    directEffects: ["Removed 2 active links."],
    consequences: [],
    affectedNodeKeys: [],
    affectedLinkIds: ["link-1"],
    causedByEventId: null,
    ...overrides,
  };
}

function makeStep(overrides: Partial<TutorialStep> = {}): TutorialStep {
  return {
    id: "test-step",
    missionId: "space-environment",
    title: "Test step",
    instruction: "Do the thing.",
    completion: { type: "action", action: "review-event" },
    completionMessage: "Done.",
    ...overrides,
  };
}

describe("Academy mission definitions", () => {
  it("defines five ordered interactive missions covering the required topics", () => {
    expect(TUTORIAL_MISSIONS).toHaveLength(5);
    expect(TUTORIAL_MISSIONS.map((mission) => mission.id)).toEqual([
      "space-environment",
      "build-network",
      "cause-disruption",
      "measure-resilience",
      "engineer-system",
    ]);
    expect(TUTORIAL_MISSIONS.map((mission) => mission.order)).toEqual([1, 2, 3, 4, 5]);
    expect(TUTORIAL_MISSIONS.every((mission) => mission.steps.length >= 4)).toBe(true);
    const allSteps = TUTORIAL_MISSIONS.flatMap((mission) => mission.steps);
    expect(allSteps).toHaveLength(33);
    expect(new Set(allSteps.map((step) => step.id)).size).toBe(allSteps.length);
    for (const mission of TUTORIAL_MISSIONS) {
      for (const step of mission.steps) {
        expect(step.missionId).toBe(mission.id);
        expect(step.instruction.length).toBeGreaterThan(10);
        expect(step.completionMessage.length).toBeGreaterThan(3);
        expect(step.target?.selectors.length ?? 0).toBeGreaterThan(0);
      }
    }
    const requiredTypes = new Set(allSteps.map((step) => step.completion.type));
    expect(requiredTypes.has("viewport")).toBe(true);
    expect(requiredTypes.has("parameter-change")).toBe(true);
    expect(requiredTypes.has("selection")).toBe(true);
    expect(requiredTypes.has("panel")).toBe(true);
    expect(requiredTypes.has("disruption")).toBe(true);
    expect(requiredTypes.has("optimization")).toBe(true);
    expect(requiredTypes.has("event-reviewed")).toBe(true);
    expect(requiredTypes.has("explanation-opened")).toBe(true);
  });

  it("links missions to registered scenarios instead of duplicating scenarios", () => {
    const registeredIds = new Set(SCENARIO_SUMMARIES.map((summary) => summary.id));
    for (const mission of TUTORIAL_MISSIONS) {
      if (mission.linkedScenarioId !== undefined) {
        expect(registeredIds.has(mission.linkedScenarioId)).toBe(true);
      }
      if (mission.entry.scenario !== undefined) {
        expect(registeredIds.has(mission.entry.scenario.scenarioId)).toBe(true);
      }
    }
    expect(getMissionById("cause-disruption")?.linkedScenarioId).toBe(
      "experiment-missing-satellite",
    );
    expect(getMissionById("engineer-system")?.linkedScenarioId).toBe(
      "experiment-resilient-constellation",
    );
    expect(getNextMissionId("space-environment")).toBe("build-network");
    expect(getNextMissionId("engineer-system")).toBeNull();
  });

  it("provides every required concept with all four explanation sections", () => {
    for (const requiredId of REQUIRED_EXPLANATION_IDS) {
      const entry = getExplanation(requiredId);
      expect(entry, `missing concept ${requiredId}`).not.toBeNull();
      expect(entry!.definition.length).toBeGreaterThan(20);
      expect(entry!.whyItMatters.length).toBeGreaterThan(20);
      expect(entry!.inConflux.length).toBeGreaterThan(20);
      expect(entry!.relatedIds.length).toBeGreaterThan(0);
      for (const relatedId of entry!.relatedIds) {
        expect(getExplanation(relatedId)).not.toBeNull();
      }
    }
    expect(EXPLANATIONS.length).toBeGreaterThanOrEqual(REQUIRED_EXPLANATION_IDS.length);
    expect(listExplanations("orbit").some((entry) => entry.id === "orbital-altitude")).toBe(true);
    expect(EXPLANATIONS.every((entry) => entry.example !== undefined)).toBe(true);
  });

  it("supports contextual interface lookup and search from one registry", () => {
    expect(getInterfaceExplanation("satellite-inspector")?.whatItDoes).toMatch(/altitude/i);
    expect(getInterfaceExplanation("viewport")?.simulationEffect).toMatch(/camera/i);
    expect(getInterfaceExplanation("what-am-i-looking-at")?.whatItDoes).toMatch(/inspect/i);
    expect(getInterfaceExplanation("does-not-exist")).toBeNull();
    const requiredInterfaceIds = new Set(INTERFACE_EXPLANATIONS.map((entry) => entry.id));
    expect(requiredInterfaceIds.has("tutorial-card")).toBe(true);
    expect(requiredInterfaceIds.has("academy-catalog")).toBe(true);
    for (const entry of INTERFACE_EXPLANATIONS) {
      for (const conceptId of entry.conceptIds) {
        expect(getExplanation(conceptId)).not.toBeNull();
      }
    }
    const results = searchExplanations("orbital");
    expect(results.concepts.some((entry) => entry.id === "orbital-altitude")).toBe(true);
    expect(results.interfaceElements.some((entry) => entry.id === "satellite-inspector")).toBe(true);
    expect(searchExplanations("zzzz-no-match")).toEqual({ concepts: [], interfaceElements: [] });
  });
});

describe("typed condition evaluation", () => {
  it("checks viewport interactions independently", () => {
    const rotate: TutorialCondition = { type: "viewport", interaction: "rotate" };
    const zoom: TutorialCondition = { type: "viewport", interaction: "zoom" };
    const rotateSession = makeSession({ viewport: { rotate: 1, zoom: 0 } });
    const zoomSession = makeSession({ viewport: { rotate: 0, zoom: 1 } });
    expect(evaluateCondition(rotate, makeObservation(), rotateSession)).toBe(true);
    expect(evaluateCondition(zoom, makeObservation(), rotateSession)).toBe(false);
    expect(evaluateCondition(zoom, makeObservation(), zoomSession)).toBe(true);
    expect(evaluateCondition(rotate, makeObservation(), makeSession())).toBe(false);
  });

  it("requires the exact parameter, action, explanation, or panel", () => {
    const observation = makeObservation({ route: "/analytics", analyticsTab: "compare" });
    const session = makeSession({
      parameterChanges: ["time-rate"],
      actions: ["run-comparison"],
      openedExplanationIds: ["resilience"],
    });
    expect(evaluateCondition({ type: "parameter-change", parameter: "time-rate" }, observation, session)).toBe(true);
    expect(evaluateCondition({ type: "parameter-change", parameter: "layer-visibility" }, observation, session)).toBe(false);
    expect(evaluateCondition({ type: "action", action: "run-comparison" }, observation, session)).toBe(true);
    expect(evaluateCondition({ type: "action", action: "review-event" }, observation, session)).toBe(false);
    expect(evaluateCondition({ type: "explanation-opened", explanationId: "resilience" }, observation, session)).toBe(true);
    expect(evaluateCondition({ type: "explanation-opened", explanationId: "coverage" }, observation, session)).toBe(false);
    expect(evaluateCondition({ type: "panel", route: "/analytics", analyticsTab: "compare" }, observation, session)).toBe(true);
    expect(evaluateCondition({ type: "panel", route: "/analytics", analyticsTab: "overview" }, observation, session)).toBe(false);
    expect(evaluateCondition({ type: "panel", route: "/simulation" }, observation, session)).toBe(false);
  });

  it("validates selections against live nodes, links, link type, and active link requirement", () => {
    const observation = makeObservation({
      satellites: [
        { id: "sat-1", status: "operational" },
        { id: "sat-2", status: "operational" },
      ],
      groundStations: [{ id: "gs-1", status: "operational" }],
      links: [
        {
          id: "link-1",
          type: "satellite-ground",
          status: "active",
          sourceKind: "satellite",
          sourceId: "sat-1",
          destinationKind: "ground-station",
          destinationId: "gs-1",
        },
      ],
    });
    expect(
      evaluateCondition(
        { type: "selection", entityKind: "satellite" },
        makeObservation({ ...observation, selectedEntity: { kind: "satellite", id: "sat-1" } }),
        makeSession(),
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "selection", entityKind: "satellite", requireActiveLink: true },
        makeObservation({ ...observation, selectedEntity: { kind: "satellite", id: "sat-2" } }),
        makeSession(),
      ),
    ).toBe(false);
    expect(
      evaluateCondition(
        { type: "selection", entityKind: "satellite", requireActiveLink: true },
        makeObservation({ ...observation, selectedEntity: { kind: "satellite", id: "sat-1" } }),
        makeSession(),
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "selection", entityKind: "satellite" },
        makeObservation({ ...observation, selectedEntity: { kind: "ground-station", id: "gs-1" } }),
        makeSession(),
      ),
    ).toBe(false);
    expect(
      evaluateCondition(
        { type: "selection", entityKind: "communication-link", linkType: "satellite-ground" },
        makeObservation({ ...observation, selectedEntity: { kind: "communication-link", id: "link-1" } }),
        makeSession(),
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "selection", entityKind: "communication-link", linkType: "inter-satellite" },
        makeObservation({ ...observation, selectedEntity: { kind: "communication-link", id: "link-1" } }),
        makeSession(),
      ),
    ).toBe(false);
  });

  it("differentiates user disruptions from scenario events and checks affected links", () => {
    const userEvent = makeObservation({ eventHistory: [makeEvent()] });
    const scenarioEvent = makeObservation({
      eventHistory: [makeEvent({ source: "scenario", affectedLinkIds: [] })],
    });
    expect(
      evaluateCondition(
        { type: "disruption", kind: "satellite-disabled", requireAffectedLinks: true },
        userEvent,
        makeSession(),
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "disruption", kind: "satellite-disabled", requireAffectedLinks: true },
        scenarioEvent,
        makeSession(),
      ),
    ).toBe(false);
    expect(
      evaluateCondition(
        { type: "disruption", kind: "satellite-disabled", requireAffectedLinks: true },
        makeObservation({ eventHistory: [makeEvent({ affectedLinkIds: [] })] }),
        makeSession(),
      ),
    ).toBe(false);
    expect(
      evaluateCondition({ type: "disruption", kind: "ground-station-disabled" }, userEvent, makeSession()),
    ).toBe(false);
  });

  it("evaluates metric thresholds, baseline comparisons, optimization results, and event review", () => {
    const metric: TutorialCondition = {
      type: "metric",
      metric: "activeLinks",
      comparison: "gte",
      value: 3,
    };
    expect(evaluateCondition(metric, makeObservation({ metrics: makeMetrics({ activeLinks: 3 }) }), makeSession())).toBe(true);
    expect(evaluateCondition(metric, makeObservation({ metrics: makeMetrics({ activeLinks: 2 }) }), makeSession())).toBe(false);
    expect(evaluateCondition(metric, makeObservation({ metrics: null }), makeSession())).toBe(false);
    expect(
      evaluateCondition(
        { type: "metric", metric: "activeLinks", comparison: "lt", relativeToBaseline: true },
        makeObservation({
          metrics: makeMetrics({ activeLinks: 2 }),
          baselineMetrics: makeMetrics({ activeLinks: 4 }),
        }),
        makeSession(),
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "metric", metric: "activeLinks", comparison: "lt", relativeToBaseline: true },
        makeObservation({ metrics: makeMetrics({ activeLinks: 2 }), baselineMetrics: null }),
        makeSession(),
      ),
    ).toBe(false);
    expect(
      evaluateCondition({ type: "optimization", status: "completed" }, makeObservation(), makeSession()),
    ).toBe(false);
    expect(
      evaluateCondition(
        { type: "optimization", status: "completed" },
        makeObservation({ optimizer: { scenarioId: "s", status: "no-feasible-solution" } }),
        makeSession(),
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "optimization", status: "feasible" },
        makeObservation({ optimizer: { scenarioId: "s", status: "no-feasible-solution" } }),
        makeSession(),
      ),
    ).toBe(false);
    const eventObs = makeObservation({ eventHistory: [makeEvent()] });
    expect(evaluateCondition({ type: "event-reviewed", eventType: "SATELLITE_DISABLED" }, eventObs, makeSession())).toBe(false);
    expect(
      evaluateCondition(
        { type: "event-reviewed", eventType: "SATELLITE_DISABLED", requireAffectedLinks: true },
        eventObs,
        makeSession({ actions: ["review-event"] }),
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "event-reviewed", eventType: "GROUND_STATION_DISABLED" },
        eventObs,
        makeSession({ actions: ["review-event"] }),
      ),
    ).toBe(false);
  });

  it("handles all/any composition and simulation requirement mismatch", () => {
    const step = makeStep({
      simulationRequirement: { scenarioId: "expected-scenario", description: "Needs scenario." },
      completion: {
        type: "all",
        conditions: [
          { type: "panel", route: "/simulation" },
          { type: "any", conditions: [{ type: "explanation-opened", explanationId: "coverage" }] },
        ],
      },
    });
    const session = makeSession({ openedExplanationIds: ["coverage"] });
    const wrongScenario = makeObservation({ route: "/simulation", activeScenarioId: "other" });
    expect(isSimulationRequirementMet(step.simulationRequirement, wrongScenario)).toBe(false);
    expect(evaluateStepCompletion(step, wrongScenario, session)).toBe(false);
    const rightScenario = makeObservation({ route: "/simulation", activeScenarioId: "expected-scenario" });
    expect(evaluateStepCompletion(step, rightScenario, session)).toBe(true);
    expect(evaluateStepCompletion(step, rightScenario, makeSession())).toBe(false);
    expect(
      isSimulationRequirementMet({ minSatellites: 2, minGroundStations: 1, description: "min" }, makeObservation()),
    ).toBe(false);
  });
});

describe("progression, skipping, resume, and mission completion", () => {
  it("does not advance or complete when Continue is pressed before validation", () => {
    const started = startMissionProgress(createInitialTutorialProgress(), "space-environment");
    expect(started.activeMissionId).toBe("space-environment");
    expect(started.activeStepId).toBe("m1-rotate");
    expect(started.stepComplete).toBe(false);

    const observation = makeObservation({ route: "/simulation" });
    const afterContinue = continueFromCurrentStep(started, observation, makeSession());
    expect(afterContinue).toBe(started);
    expect(afterContinue.activeStepId).toBe("m1-rotate");
    expect(afterContinue.completedMissionIds).toEqual([]);
    expect(evaluateStepCompletion(makeStep(), observation, makeSession())).toBe(false);
  });

  it("advances only after validation and completes the mission at the final step", () => {
    const observation = makeObservation({ route: "/simulation" });
    let progress = startMissionProgress(createInitialTutorialProgress(), "space-environment");
    progress = { ...progress, stepComplete: true };
    const next = continueFromCurrentStep(progress, observation, makeSession());
    expect(next.activeStepId).toBe("m1-zoom");
    expect(next.stepComplete).toBe(false);

    const mission = getMissionById("engineer-system")!;
    const lastStep = mission.steps[mission.steps.length - 1]!;
    let finalProgress = startMissionProgress(createInitialTutorialProgress(), "engineer-system");
    finalProgress = {
      ...finalProgress,
      activeStepId: lastStep.id,
      stepComplete: true,
    };
    const completed = continueFromCurrentStep(finalProgress, observation, makeSession());
    expect(completed.activeStepId).toBeNull();
    expect(completed.completedMissionIds).toEqual(["engineer-system"]);
    expect(completed.overlayVisible).toBe(true);
  });

  it("skips optional steps but refuses to skip core interaction steps", () => {
    const observation = makeObservation();
    let progress = startMissionProgress(createInitialTutorialProgress(), "space-environment");
    expect(isStepSkippable(getStepById("m1-rotate")!)).toBe(true);
    expect(isStepSkippable(getStepById("m1-select")!)).toBe(false);

    progress = { ...progress, activeStepId: "m1-select" };
    const unattemptedCoreSkip = skipCurrentStepProgress(progress, observation, makeSession());
    expect(unattemptedCoreSkip).toBe(progress);
    expect(progress.activeStepId).toBe("m1-select");

    const firstStep = getStepById("m1-rotate")!;
    expect(isStepSkippable(firstStep)).toBe(true);
    progress = skipCurrentStepProgress(
      startMissionProgress(createInitialTutorialProgress(), "space-environment"),
      observation,
      makeSession(),
    );
    expect(progress.activeStepId).toBe("m1-zoom");
    expect(progress.skippedStepIds).toEqual(["m1-rotate"]);
    expect(progress.stepComplete).toBe(false);
  });

  it("supports pause, resume, exit, and replay without losing completed missions", () => {
    let progress = startMissionProgress(createInitialTutorialProgress(), "cause-disruption");
    progress = { ...progress, stepComplete: true };
    progress = continueFromCurrentStep(progress, makeObservation(), makeSession());
    expect(progress.activeStepId).toBe("m3-disable");

    const paused = pauseTutorialProgress(progress);
    expect(paused.paused).toBe(true);
    expect(paused.activeStepId).toBe("m3-disable");
    const resumed = resumeTutorialProgress(paused);
    expect(resumed.paused).toBe(false);
    expect(resumed.overlayVisible).toBe(true);
    const exited = exitTutorialProgress(resumed);
    expect(exited.overlayVisible).toBe(false);
    expect(exited.activeStepId).toBe("m3-disable");

    const withCompleted: typeof progress = {
      ...exited,
      completedMissionIds: ["space-environment", "build-network", "cause-disruption"],
      skippedStepIds: ["m3-review"],
    };
    const replayed = replayMissionProgress(withCompleted, "build-network");
    expect(replayed.activeMissionId).toBe("build-network");
    expect(replayed.activeStepId).toBe("m2-network");
    expect(replayed.completedMissionIds).toEqual(["space-environment", "cause-disruption"]);
    expect(replayed.skippedStepIds).toEqual(["m3-review"]);
  });

  it("resolves optional branching next-step rules in order", () => {
    const mission: TutorialMission = {
      ...getMissionById("space-environment")!,
      steps: [
        makeStep({
          id: "branch-a",
          next: [
            {
              when: { type: "explanation-opened", explanationId: "coverage" },
              to: "mission-complete",
            },
            { to: "next-step" },
          ],
        }),
        makeStep({ id: "branch-b" }),
      ],
    };
    const step = mission.steps[0]!;
    expect(
      resolveNextStepId(
        mission,
        step,
        makeObservation(),
        makeSession({ openedExplanationIds: ["coverage"] }),
      ),
    ).toBe("mission-complete");
    expect(resolveNextStepId(mission, step, makeObservation(), makeSession())).toBe("branch-b");
  });

  it("normalizes saved progress and rejects invalid shapes", () => {
    expect(normalizeTutorialProgress(null)).toBeNull();
    expect(normalizeTutorialProgress({ activeMissionId: "space-environment" })).toBeNull();
    expect(
      normalizeTutorialProgress({
        activeMissionId: "unknown-mission",
        activeStepId: "m1-rotate",
        stepComplete: false,
        completedMissionIds: [],
        skippedStepIds: [],
        overlayVisible: true,
        paused: false,
        started: true,
      }),
    ).toBeNull();
    const valid = startMissionProgress(createInitialTutorialProgress(), "build-network");
    const normalized = normalizeTutorialProgress({
      ...valid,
      completedMissionIds: ["space-environment", "bogus"],
      skippedStepIds: ["m2-disabled", "m2-link"],
    });
    expect(normalized).not.toBeNull();
    expect(normalized!.activeMissionId).toBe("build-network");
    expect(normalized!.completedMissionIds).toEqual(["space-environment"]);
    expect(normalized!.skippedStepIds).toEqual(["m2-link"]);
    expect(
      normalizeTutorialProgress({
        ...createInitialTutorialProgress(),
        activeMissionId: "space-environment",
        activeStepId: null,
        stepComplete: false,
      }),
    ).toBeNull();
  });
});
