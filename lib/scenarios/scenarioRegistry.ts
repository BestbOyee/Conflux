/**
 * Code-defined scenarios available to the workspace.
 *
 * The registry exposes the Phase 2 demonstration constellation, the Phase 3
 * Global Ground Network, and the three Phase 4 disruption experiments. All use
 * the same simulation engine, visibility rules, network graph, power model, and
 * event processor.
 */

import {
  DEMONSTRATION_SCENARIO_ID,
  DEMONSTRATION_SCENARIO_NAME,
  createDemonstrationScenario,
} from "./demonstrationConstellation";
import {
  GLOBAL_GROUND_NETWORK_SCENARIO_ID,
  GLOBAL_GROUND_NETWORK_SCENARIO_NAME,
  createGlobalGroundNetworkScenario,
} from "./globalGroundNetwork";
import {
  CAPACITY_CRISIS_EXPERIMENT_ID,
  GROUND_BLACKOUT_EXPERIMENT_ID,
  MISSING_SATELLITE_EXPERIMENT_ID,
  createCapacityCrisisExperiment,
  createGroundBlackoutExperiment,
  createMissingSatelliteExperiment,
} from "./disruptionExperiments";
import {
  RESILIENT_CONSTELLATION_EXPERIMENT_ID,
  RESILIENT_CONSTELLATION_EXPERIMENT_NAME,
  createResilientConstellationExperiment,
} from "./resilienceExperiment";
import type { ScenarioDefinition } from "@/types/scenarios";

export interface ScenarioSummary {
  id: string;
  name: string;
}

export const DEFAULT_SCENARIO_ID = GLOBAL_GROUND_NETWORK_SCENARIO_ID;
export const DISRUPTION_EXPERIMENT_IDS: readonly string[] = [
  MISSING_SATELLITE_EXPERIMENT_ID,
  GROUND_BLACKOUT_EXPERIMENT_ID,
  CAPACITY_CRISIS_EXPERIMENT_ID,
];
export const RESILIENCE_EXPERIMENT_IDS: readonly string[] = [
  RESILIENT_CONSTELLATION_EXPERIMENT_ID,
];

export const SCENARIO_SUMMARIES: readonly ScenarioSummary[] = [
  { id: GLOBAL_GROUND_NETWORK_SCENARIO_ID, name: GLOBAL_GROUND_NETWORK_SCENARIO_NAME },
  { id: DEMONSTRATION_SCENARIO_ID, name: DEMONSTRATION_SCENARIO_NAME },
  { id: MISSING_SATELLITE_EXPERIMENT_ID, name: "Experiment A — The Missing Satellite" },
  { id: GROUND_BLACKOUT_EXPERIMENT_ID, name: "Experiment B — The Ground Network Blackout" },
  { id: CAPACITY_CRISIS_EXPERIMENT_ID, name: "Experiment C — The Capacity Crisis" },
  { id: RESILIENT_CONSTELLATION_EXPERIMENT_ID, name: RESILIENT_CONSTELLATION_EXPERIMENT_NAME },
];

/** Build a fresh scenario definition by id. Throws RangeError for unknown ids. */
export function createScenarioById(scenarioId: string): ScenarioDefinition {
  switch (scenarioId) {
    case GLOBAL_GROUND_NETWORK_SCENARIO_ID:
      return createGlobalGroundNetworkScenario();
    case DEMONSTRATION_SCENARIO_ID:
      return createDemonstrationScenario();
    case MISSING_SATELLITE_EXPERIMENT_ID:
      return createMissingSatelliteExperiment();
    case GROUND_BLACKOUT_EXPERIMENT_ID:
      return createGroundBlackoutExperiment();
    case CAPACITY_CRISIS_EXPERIMENT_ID:
      return createCapacityCrisisExperiment();
    case RESILIENT_CONSTELLATION_EXPERIMENT_ID:
      return createResilientConstellationExperiment();
    default:
      throw new RangeError(`Unknown scenario id "${scenarioId}".`);
  }
}

/** True when the scenario is one of the predefined disruption experiments. */
export function isDisruptionExperiment(scenarioId: string): boolean {
  return DISRUPTION_EXPERIMENT_IDS.includes(scenarioId);
}
