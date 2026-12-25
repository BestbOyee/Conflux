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
  GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_ID,
  GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_NAME,
  GLOBAL_GROUND_NETWORK_SCENARIO_ID,
  GLOBAL_GROUND_NETWORK_SCENARIO_NAME,
  createGlobalGroundNetworkExpandedScenario,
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
import {
  ADVANCED_SCENARIO_IDS,
  COMMS_CRISIS_SCENARIO_ID,
  COMMS_CRISIS_SCENARIO_NAME,
  COMPOUND_FAILURE_SCENARIO_ID,
  COMPOUND_FAILURE_SCENARIO_NAME,
  CONGESTED_ORBIT_SCENARIO_ID,
  HIDDEN_BOTTLENECK_SCENARIO_ID,
  HIDDEN_BOTTLENECK_SCENARIO_NAME,
  CONGESTED_ORBIT_SCENARIO_NAME,
  SOLAR_STORM_SCENARIO_ID,
  SOLAR_STORM_SCENARIO_NAME,
  createAdvancedScenarioById,
} from "./advancedScenarios";
import {
  OPERATIONS_SCENARIO_IDS_LIST,
  OPS_72H_SCENARIO_ID,
  OPS_CRISIS_SCENARIO_ID,
  OPS_EMERGENCY_SCENARIO_ID,
  OPS_MAINTENANCE_SCENARIO_ID,
  createOperationsScenarioById,
} from "./operationsScenarios";
import type { ScenarioDefinition, ScenarioBuildOptions } from "@/types/scenarios";

export interface ScenarioSummary {
  id: string;
  name: string;
}

export const DEFAULT_SCENARIO_ID = GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_ID;
/** Satellite selected in the inspector before the first user click. */
export const DEFAULT_PRESELECTED_SATELLITE_ID = "demo-sat-10";
export const DISRUPTION_EXPERIMENT_IDS: readonly string[] = [
  MISSING_SATELLITE_EXPERIMENT_ID,
  GROUND_BLACKOUT_EXPERIMENT_ID,
  CAPACITY_CRISIS_EXPERIMENT_ID,
];
export const RESILIENCE_EXPERIMENT_IDS: readonly string[] = [
  RESILIENT_CONSTELLATION_EXPERIMENT_ID,
];

export const SCENARIO_SUMMARIES: readonly ScenarioSummary[] = [
  { id: GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_ID, name: GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_NAME },
  { id: GLOBAL_GROUND_NETWORK_SCENARIO_ID, name: GLOBAL_GROUND_NETWORK_SCENARIO_NAME },
  { id: DEMONSTRATION_SCENARIO_ID, name: DEMONSTRATION_SCENARIO_NAME },
  { id: MISSING_SATELLITE_EXPERIMENT_ID, name: "Experiment A — The Missing Satellite" },
  { id: GROUND_BLACKOUT_EXPERIMENT_ID, name: "Experiment B — The Ground Network Blackout" },
  { id: CAPACITY_CRISIS_EXPERIMENT_ID, name: "Experiment C — The Capacity Crisis" },
  { id: RESILIENT_CONSTELLATION_EXPERIMENT_ID, name: RESILIENT_CONSTELLATION_EXPERIMENT_NAME },
  { id: SOLAR_STORM_SCENARIO_ID, name: SOLAR_STORM_SCENARIO_NAME },
  { id: COMMS_CRISIS_SCENARIO_ID, name: COMMS_CRISIS_SCENARIO_NAME },
  { id: CONGESTED_ORBIT_SCENARIO_ID, name: CONGESTED_ORBIT_SCENARIO_NAME },
  { id: COMPOUND_FAILURE_SCENARIO_ID, name: COMPOUND_FAILURE_SCENARIO_NAME },
  { id: HIDDEN_BOTTLENECK_SCENARIO_ID, name: HIDDEN_BOTTLENECK_SCENARIO_NAME },
  { id: OPS_72H_SCENARIO_ID, name: "Challenge 1 — The 72-Hour Communications Mission" },
  { id: OPS_EMERGENCY_SCENARIO_ID, name: "Challenge 2 — Emergency Network Activation" },
  { id: OPS_MAINTENANCE_SCENARIO_ID, name: "Challenge 3 — Maintenance Without Blackout" },
  { id: OPS_CRISIS_SCENARIO_ID, name: "Challenge 4 — The Resource Allocation Crisis" },
];

export { ADVANCED_SCENARIO_IDS };

/** Build a fresh scenario definition by id. Throws RangeError for unknown ids. */
export function createScenarioById(
  scenarioId: string,
  options?: ScenarioBuildOptions,
): ScenarioDefinition {
  const advanced = createAdvancedScenarioById(scenarioId, options);
  if (advanced !== null) {
    return advanced;
  }
  const operations = createOperationsScenarioById(scenarioId);
  if (operations !== null) {
    return operations;
  }
  switch (scenarioId) {
    case GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_ID:
      return createGlobalGroundNetworkExpandedScenario();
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

/** Finite scenario duration in simulated seconds, or null for open-ended sandboxes. */
export function getScenarioDurationSimSeconds(scenario: ScenarioDefinition): number | null {
  return scenario.advancedScenario?.durationSimSeconds ?? scenario.operationsSetup?.durationSimSeconds ?? null;
}

/** True when the scenario is one of the Phase 7 multi-stage advanced scenarios. */
export function isAdvancedScenario(scenarioId: string): boolean {
  return ADVANCED_SCENARIO_IDS.includes(scenarioId);
}

/** True when the scenario is one of the Phase 11 operations challenge scenarios. */
export function isOperationsChallengeScenario(scenarioId: string): boolean {
  return OPERATIONS_SCENARIO_IDS_LIST.includes(scenarioId);
}

export { OPERATIONS_SCENARIO_IDS_LIST };
export {
  OPS_72H_SCENARIO_ID,
  OPS_EMERGENCY_SCENARIO_ID,
  OPS_MAINTENANCE_SCENARIO_ID,
  OPS_CRISIS_SCENARIO_ID,
};
