/**
 * Code-defined scenarios available to the workspace.
 *
 * Phase 3 exposes the Phase 2 demonstration constellation and the Phase 3
 * "The Global Ground Network" scenario. Both use the same simulation engine,
 * visibility rules, and network graph.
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
import type { ScenarioDefinition } from "@/types/scenarios";

export interface ScenarioSummary {
  id: string;
  name: string;
}

export const DEFAULT_SCENARIO_ID = GLOBAL_GROUND_NETWORK_SCENARIO_ID;

export const SCENARIO_SUMMARIES: readonly ScenarioSummary[] = [
  { id: GLOBAL_GROUND_NETWORK_SCENARIO_ID, name: GLOBAL_GROUND_NETWORK_SCENARIO_NAME },
  { id: DEMONSTRATION_SCENARIO_ID, name: DEMONSTRATION_SCENARIO_NAME },
];

/** Build a fresh scenario definition by id. Throws RangeError for unknown ids. */
export function createScenarioById(scenarioId: string): ScenarioDefinition {
  switch (scenarioId) {
    case GLOBAL_GROUND_NETWORK_SCENARIO_ID:
      return createGlobalGroundNetworkScenario();
    case DEMONSTRATION_SCENARIO_ID:
      return createDemonstrationScenario();
    default:
      throw new RangeError(`Unknown scenario id "${scenarioId}".`);
  }
}
