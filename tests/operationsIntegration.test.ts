import { beforeEach, describe, expect, it } from "vitest";
import { designToConfiguration, designFingerprint } from "@/lib/simulation/design/designConfig";
import {
  EMPTY_TUTORIAL_OBSERVATION,
  EMPTY_TUTORIAL_SESSION,
  evaluateStepCompletion,
  getMissionById,
} from "@/lib/tutorial/tutorialEngine";
import { ALL_TUTORIAL_MISSIONS } from "@/lib/tutorial/allTutorialMissions";
import { TUTORIAL_MISSIONS } from "@/lib/tutorial/tutorialMissions";
import { useDesignStore } from "@/store/designStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { OperationsIntervention } from "@/types/operations";

beforeEach(() => {
  window.localStorage.clear();
  useSimulationStore.getState().loadScenario("global-ground-network");
  useSimulationStore.getState().reset();
  useDesignStore.getState().refresh();
});

describe("Operations Control store integration", () => {
  it("starts an operations layer on a sandbox scenario, seeds transparent demand, and remains idempotent", () => {
    const simulation = useSimulationStore.getState();
    expect(simulation.simulationState.operations).toBeNull();
    expect(simulation.simulationState.metrics?.activeLinks ?? 0).toBeGreaterThan(0);

    const first = useOperationsStore.getState().ensureOperationsRun();
    expect(first.accepted).toBe(true);
    const state = useSimulationStore.getState().simulationState;
    expect(state.operations).not.toBeNull();
    expect(state.operations?.allocationPolicy).toBe("priority");
    expect(Object.keys(state.operations?.demandByNodeKeyByPriority ?? {})).toHaveLength(
      state.groundStations.length,
    );
    for (const station of state.groundStations) {
      expect(state.operations?.demandByNodeKeyByPriority[`ground-station:${station.id}`]?.general).toBe(300);
    }
    expect(state.metrics?.totalAllocatedDemandMbps ?? 0).toBeGreaterThan(0);

    const second = useOperationsStore.getState().ensureOperationsRun();
    expect(second.accepted).toBe(true);
    expect(useSimulationStore.getState().simulationState.operations?.id).toBe(state.operations?.id);
  });

  it("schedules, applies policy/demand changes, tests isolated interventions, and applies only when requested", () => {
    useOperationsStore.getState().ensureOperationsRun();
    const before = useSimulationStore.getState().simulationState;
    const sat = before.satellites[0]!;

    const scheduled = useOperationsStore.getState().scheduleEvent({
      type: "satellite-deactivation",
      targetKind: "satellite",
      targetId: sat.id,
      scheduledAtSimSeconds: before.simulationTimeSeconds,
      parameters: { reason: "integration test" },
    });
    expect(scheduled.accepted).toBe(true);
    const afterSchedule = useSimulationStore.getState().simulationState;
    expect(afterSchedule.satellites.find((entry) => entry.id === sat.id)?.status).toBe("offline");
    expect(afterSchedule.operations?.schedule.some((entry) => entry.id === scheduled.eventId && entry.status === "completed")).toBe(true);

    const station = afterSchedule.groundStations[0]!;
    const rejected = useOperationsStore.getState().scheduleEvent({
      type: "satellite-deactivation",
      targetKind: "satellite",
      targetId: "missing-satellite",
      scheduledAtSimSeconds: afterSchedule.simulationTimeSeconds,
      parameters: {},
    });
    expect(rejected.accepted).toBe(false);

    expect(
      useOperationsStore.getState().setDemand(
        { kind: "ground-station", id: station.id },
        "general",
        2_000,
      ).accepted,
    ).toBe(true);
    const overloaded = useSimulationStore.getState().simulationState;
    expect(overloaded.operations?.demandByNodeKeyByPriority[`ground-station:${station.id}`]?.general).toBe(2_000);
    const unservedBefore = overloaded.metrics?.unservedDemandMbps ?? 0;
    expect(unservedBefore).toBeGreaterThan(0);

    const intervention: OperationsIntervention = {
      kind: "reduce-priority-demand",
      node: { kind: "ground-station", id: station.id },
      priority: "general",
      reductionFraction: 0.5,
    };
    const tested = useOperationsStore.getState().testIntervention(intervention);
    expect(tested.isolated).toBe(true);
    expect(tested.supported).toBe(true);
    expect(tested.after.unservedDemandMbps).toBeLessThan(tested.before.unservedDemandMbps);
    // Isolated test does not change the active simulation or store state.
    expect(useSimulationStore.getState().simulationState.operations?.demandByNodeKeyByPriority[`ground-station:${station.id}`]?.general).toBe(2_000);
    expect(useOperationsStore.getState().testedOutcomes[JSON.stringify(intervention)]?.supported).toBe(true);

    const applied = useOperationsStore.getState().applyIntervention(intervention);
    expect(applied.supported).toBe(true);
    const afterApply = useSimulationStore.getState().simulationState;
    expect(afterApply.operations?.demandByNodeKeyByPriority[`ground-station:${station.id}`]?.general).toBe(1_000);
    expect(afterApply.metrics?.unservedDemandMbps ?? Number.POSITIVE_INFINITY).toBeLessThan(unservedBefore);

    expect(useOperationsStore.getState().setAllocationPolicy("proportional").accepted).toBe(true);
    expect(useSimulationStore.getState().simulationState.operations?.allocationPolicy).toBe("proportional");
  });

  it("preserves existing scenarios, resets, and saved designs while operating a working scenario", () => {
    // Save a design in the real browser-backed design store.
    const design = useDesignStore.getState().startFromBaseline();
    expect(useDesignStore.getState().saveCurrentDesign()).toBe(true);
    const savedDesign = useDesignStore.getState().currentDesign!;
    const savedFingerprint = designFingerprint(savedDesign);
    expect(useDesignStore.getState().designs).toHaveLength(1);
    expect(designToConfiguration(savedDesign).satellites.length).toBe(savedDesign.satellites.length);

    // Load the saved design into a working scenario for operations; the saved design is not overwritten.
    useSimulationStore.getState().loadWorkingScenario(
      designToConfiguration(savedDesign),
      `Operated design: ${savedDesign.name}`,
    );
    expect(useSimulationStore.getState().activeScenarioId).toBe("working-scenario");
    expect(useSimulationStore.getState().simulationState.operations).toBeNull();
    expect(useOperationsStore.getState().ensureOperationsRun().accepted).toBe(true);
    const opsState = useSimulationStore.getState().simulationState;
    expect(opsState.operations).not.toBeNull();

    useDesignStore.getState().refresh();
    expect(useDesignStore.getState().designs).toHaveLength(1);
    const stored = useDesignStore.getState().designs.find((entry) => entry.id === savedDesign.id);
    expect(stored).toBeDefined();
    expect(designFingerprint(stored!)).toBe(savedFingerprint);
    expect(savedDesign.name).toBe(useDesignStore.getState().designs[0]?.name);

    // Existing scenarios keep working and reset removes operational state for sandbox scenarios.
    useSimulationStore.getState().loadScenario("global-ground-network");
    expect(useSimulationStore.getState().simulationState.operations).toBeNull();
    expect(useSimulationStore.getState().simulationState.metrics?.activeLinks ?? 0).toBeGreaterThan(0);
    useSimulationStore.getState().step();
    expect(useSimulationStore.getState().simulationState.simulationTimeSeconds).toBeGreaterThan(0);
    useSimulationStore.getState().reset();
    expect(useSimulationStore.getState().simulationState.simulationTimeSeconds).toBe(0);
    expect(useSimulationStore.getState().simulationState.operations).toBeNull();
    void design;
  });
});

describe("operations tutorial and Academy compatibility", () => {
  it("keeps original five missions unchanged and adds one six-step operations mission", () => {
    expect(TUTORIAL_MISSIONS).toHaveLength(5);
    expect(TUTORIAL_MISSIONS.flatMap((mission) => mission.steps)).toHaveLength(33);
    expect(ALL_TUTORIAL_MISSIONS).toHaveLength(6);
    const mission = getMissionById("operations-control");
    expect(mission).not.toBeNull();
    expect(mission?.id).toBe("operations-control");
    expect(mission?.entry.route).toBe("/operations");
    expect(mission?.entry.workspaceMode).toBe("operations");
    expect(mission?.entry.scenario?.scenarioId).toBe("global-ground-network");
    expect(mission?.steps).toHaveLength(6);
    expect(mission?.steps.map((step) => step.id)).toEqual([
      "ops-inspect",
      "ops-create-mission",
      "ops-schedule-event",
      "ops-advance-time",
      "ops-respond-warning",
      "ops-evaluate-mission",
    ]);
    expect(mission?.steps.map((step) => step.title)).toEqual([
      "Inspect infrastructure status",
      "Create a mission",
      "Schedule an operational event",
      "Advance simulation time",
      "Respond to a resource warning",
      "Evaluate mission performance",
    ]);
  });

  it("completes tutorial steps only from real selections and accepted actions", () => {
    const mission = getMissionById("operations-control")!;
    const baseObservation = {
      ...EMPTY_TUTORIAL_OBSERVATION,
      route: "/operations",
      workspaceMode: "operations" as const,
      satellites: [{ id: "demo-sat-01", status: "operational" }],
    };
    const sessionWithActions = {
      ...EMPTY_TUTORIAL_SESSION,
      actions: [
        "create-mission",
        "schedule-event",
        "advance-time",
        "respond-warning",
        "evaluate-mission",
      ],
    };

    // Step 1 needs a real satellite selection on the Operations route.
    expect(evaluateStepCompletion(mission.steps[0]!, baseObservation, EMPTY_TUTORIAL_SESSION)).toBe(false);
    expect(
      evaluateStepCompletion(
        mission.steps[0]!,
        { ...baseObservation, selectedEntity: { kind: "satellite", id: "demo-sat-01" } },
        EMPTY_TUTORIAL_SESSION,
      ),
    ).toBe(true);
    // A satellite selection on another route does not complete it.
    expect(
      evaluateStepCompletion(
        mission.steps[0]!,
        { ...baseObservation, route: "/simulation", selectedEntity: { kind: "satellite", id: "demo-sat-01" } },
        EMPTY_TUTORIAL_SESSION,
      ),
    ).toBe(false);

    const actionSteps = mission.steps.slice(1);
    for (const step of actionSteps) {
      expect(evaluateStepCompletion(step, baseObservation, EMPTY_TUTORIAL_SESSION)).toBe(false);
      expect(evaluateStepCompletion(step, baseObservation, sessionWithActions)).toBe(true);
      // Actions only count on the Operations route panel.
      expect(
        evaluateStepCompletion(step, { ...baseObservation, route: "/simulation" }, sessionWithActions),
      ).toBe(false);
    }
  });
});
