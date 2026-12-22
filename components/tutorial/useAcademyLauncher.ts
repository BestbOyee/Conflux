"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { getMissionById } from "@/lib/tutorial/tutorialEngine";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import type { TutorialMissionId } from "@/types/tutorial";

/**
 * Starts, resumes, and replays Academy missions through the real scenario
 * registry and simulation store. Tutorial progress stays in its own store and
 * never writes saved scenario configurations.
 */
export function useAcademyLauncher() {
  const router = useRouter();

  const startMission = useCallback(
    (missionId: TutorialMissionId, options?: { replay?: boolean }) => {
      const mission = getMissionById(missionId);
      if (mission === null) return;

      const simulation = useSimulationStore.getState();
      const interfaceState = useInterfaceStore.getState();
      const scenarioSetup = mission.entry.scenario;
      let loadedScenario = false;

      if (scenarioSetup !== undefined) {
        const replay = options?.replay === true;
        const sameScenario = simulation.activeScenarioId === scenarioSetup.scenarioId;
        const hasUserSatelliteDisruption = simulation.simulationState.eventHistory.some(
          (record) => record.source === "user" && record.eventType === "SATELLITE_DISABLED",
        );
        let shouldLoad = false;
        switch (scenarioSetup.policy) {
          case "always":
            shouldLoad = true;
            break;
          case "if-missing":
            shouldLoad = !sameScenario;
            break;
          case "if-no-ground-stations":
            shouldLoad = replay || simulation.simulationState.groundStations.length === 0;
            break;
          case "unless-user-disruption":
            shouldLoad = replay || !sameScenario || !hasUserSatelliteDisruption;
            break;
        }
        if (shouldLoad) {
          simulation.loadScenario(scenarioSetup.scenarioId);
          interfaceState.selectEntity(null);
          interfaceState.clearAnalysisVisuals();
          loadedScenario = true;
        }
      }

      if (mission.entry.workspaceMode !== undefined) {
        interfaceState.setWorkspaceMode(mission.entry.workspaceMode);
      }
      if (mission.entry.inspectorTab !== undefined) {
        interfaceState.setInspectorTab(mission.entry.inspectorTab);
      }
      if (mission.entry.analyticsTab !== undefined) {
        useAnalyticsStore.getState().setActiveTab(mission.entry.analyticsTab);
      }

      useTutorialStore.getState().startMission(mission.id, { replay: options?.replay === true });

      if (loadedScenario) {
        useFeedbackStore.getState().notify({
          kind: "info",
          message: `${mission.title}: linked scenario loaded.`,
          detail: "Simulated time reset to T+00:00:00. The mission uses the registered experiment.",
        });
      }

      router.push(mission.entry.route);
    },
    [router],
  );

  const replayMission = useCallback(
    (missionId: TutorialMissionId) => {
      startMission(missionId, { replay: true });
    },
    [startMission],
  );

  const resumeMission = useCallback(
    (missionId: TutorialMissionId) => {
      const mission = getMissionById(missionId);
      if (mission === null) return;
      const simulation = useSimulationStore.getState();
      const interfaceState = useInterfaceStore.getState();
      const setup = mission.entry.scenario;
      if (setup !== undefined) {
        const sameScenario = simulation.activeScenarioId === setup.scenarioId;
        const hasUserSatelliteDisruption = simulation.simulationState.eventHistory.some(
          (record) => record.source === "user" && record.eventType === "SATELLITE_DISABLED",
        );
        let shouldLoad = false;
        if (setup.policy === "always") shouldLoad = !sameScenario;
        else if (setup.policy === "if-missing") shouldLoad = !sameScenario;
        else if (setup.policy === "if-no-ground-stations") {
          shouldLoad = simulation.simulationState.groundStations.length === 0;
        } else if (setup.policy === "unless-user-disruption") {
          shouldLoad = !sameScenario || !hasUserSatelliteDisruption;
        }
        if (shouldLoad) {
          simulation.loadScenario(setup.scenarioId);
          interfaceState.selectEntity(null);
          interfaceState.clearAnalysisVisuals();
        }
      }
      useTutorialStore.getState().resumeSession();
      if (typeof window !== "undefined" && window.location.pathname === "/academy") {
        if (mission.entry.workspaceMode !== undefined) {
          interfaceState.setWorkspaceMode(mission.entry.workspaceMode);
        }
        if (mission.entry.inspectorTab !== undefined) {
          interfaceState.setInspectorTab(mission.entry.inspectorTab);
        }
        if (mission.entry.analyticsTab !== undefined) {
          useAnalyticsStore.getState().setActiveTab(mission.entry.analyticsTab);
        }
        router.push(mission.entry.route);
      }
    },
    [router],
  );

  return { startMission, replayMission, resumeMission };
}
