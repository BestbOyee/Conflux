"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { buildTutorialObservation } from "@/lib/tutorial/observation";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import type { TutorialParameterName } from "@/types/tutorial";

function buildCurrentObservation(route: string) {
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

  return buildTutorialObservation({
    route,
    workspaceMode: interfaceState.workspaceMode,
    inspectorTab: interfaceState.inspectorTab,
    analyticsTab: analytics.activeTab,
    activeScenarioId,
    selectedEntity: interfaceState.selectedEntity,
    simulationState: simulation.simulationState,
    optimizer,
    layerVisibility: interfaceState.layerVisibility,
  });
}

function isTutorialParameter(value: string | undefined): value is TutorialParameterName {
  return value === "time-rate" || value === "layer-visibility" || value === "affected-highlight";
}

/**
 * Bridges the real application to the pure tutorial engine. It does not render
 * UI. It feeds the current observation into the tutorial store and records
 * clicks on annotated real controls (`data-tutorial-action` and
 * `data-tutorial-param`). Observation work is skipped when no step is active or
 * the current step is already validated.
 */
export function TutorialProvider() {
  const pathname = usePathname() ?? "/";
  const pathRef = useRef(pathname);

  useEffect(() => {
    useTutorialStore.getState().initialize();
  }, []);

  useEffect(() => {
    pathRef.current = pathname;
    let scheduled = false;
    let disposed = false;

    const runSync = (): void => {
      if (disposed) return;
      const tutorial = useTutorialStore.getState();
      if (!tutorial.hydrated) return;
      const progress = tutorial.progress;
      if (progress.activeMissionId === null || progress.activeStepId === null) return;
      if (progress.stepComplete) return;
      const observation = buildCurrentObservation(pathRef.current);
      tutorial.sync(observation);
    };

    const schedule = (): void => {
      if (scheduled || disposed) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        runSync();
      });
    };

    const handleDocumentClick = (event: MouseEvent): void => {
      if (!(event.target instanceof Element)) return;
      const actionElement = event.target.closest("[data-tutorial-action]");
      if (actionElement instanceof HTMLElement) {
        const action = actionElement.dataset.tutorialAction;
        if (action !== undefined && action.length > 0) {
          useTutorialStore.getState().recordAction(action);
        }
      }
      const parameterElement = event.target.closest("[data-tutorial-param]");
      if (parameterElement instanceof HTMLElement) {
        const parameter = parameterElement.dataset.tutorialParam;
        if (isTutorialParameter(parameter)) {
          useTutorialStore.getState().recordParameterChange(parameter);
        }
      }
    };

    const unsubscribers = [
      useSimulationStore.subscribe(schedule),
      useInterfaceStore.subscribe(schedule),
      useAnalyticsStore.subscribe(schedule),
      useTutorialStore.subscribe(schedule),
    ];
    document.addEventListener("click", handleDocumentClick, true);
    schedule();

    return () => {
      disposed = true;
      for (const unsubscribe of unsubscribers) unsubscribe();
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [pathname]);

  return null;
}
