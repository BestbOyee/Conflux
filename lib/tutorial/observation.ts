/**
 * Pure projection from real application state into the tutorial observation
 * contract. Used by the tutorial provider and by integration tests so both
 * evaluate exactly the same live state fields.
 */

import type { AnalyticsTabId, InspectorTabId, LayerVisibility, WorkspaceMode } from "@/types/interface";
import type { EntitySelection, SimulationState } from "@/types/simulation";
import type {
  TutorialObservation,
  TutorialOptimizerSnapshot,
} from "@/types/tutorial";

export interface TutorialObservationInput {
  route: string;
  workspaceMode: WorkspaceMode;
  inspectorTab: InspectorTabId;
  analyticsTab: AnalyticsTabId;
  activeScenarioId: string;
  selectedEntity: EntitySelection | null;
  simulationState: SimulationState;
  optimizer: TutorialOptimizerSnapshot | null;
  layerVisibility: LayerVisibility;
}

export function buildTutorialObservation(input: TutorialObservationInput): TutorialObservation {
  const state = input.simulationState;
  return {
    route: input.route,
    workspaceMode: input.workspaceMode,
    inspectorTab: input.inspectorTab,
    analyticsTab: input.analyticsTab,
    activeScenarioId: input.activeScenarioId,
    selectedEntity: input.selectedEntity,
    satellites: state.satellites.map((satellite) => ({
      id: satellite.id,
      status: satellite.status,
    })),
    groundStations: state.groundStations.map((station) => ({
      id: station.id,
      status: station.status,
    })),
    links: state.links.map((link) => ({
      id: link.id,
      type: link.type,
      status: link.status,
      sourceKind: link.source.kind,
      sourceId: link.source.id,
      destinationKind: link.destination.kind,
      destinationId: link.destination.id,
    })),
    metrics: state.metrics,
    baselineMetrics: state.baselineMetrics,
    eventHistory: state.eventHistory,
    optimizer: input.optimizer,
    layerVisibility: input.layerVisibility,
  };
}
