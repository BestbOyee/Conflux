import type { GroundStation, SatelliteDefinition } from "./space";
import type { NetworkConfiguration } from "./network";
import type { SimulationConfig } from "./simulation";
import type { ResilienceExperimentDefinition } from "./analysis";

/**
 * A predefined scenario (for example a demonstration constellation or a future
 * experiment). Scenarios are registered in code; UI components never hardcode
 * scenario content.
 */
export interface ScenarioDefinition {
  id: string;
  name: string;
  description: string;
  /**
   * Explicit seed for deterministic generation of initial conditions. Scenarios
   * that use no randomness still carry a seed for traceability.
   */
  seed: number;
  /** Initial satellite definitions. Runtime kinematics are computed by the engine. */
  satellites: SatelliteDefinition[];
  groundStations: GroundStation[];
  /** Optional network model settings. Inter-satellite links are off when absent. */
  network?: NetworkConfiguration;
  /** Optional investigation prompts shown with the scenario. */
  investigationQuestions?: string[];
  /** Optional short objective shown for disruption experiments. */
  objective?: string;
  /** Optional completion criteria shown for disruption experiments. */
  completionCriteria?: string[];
  /** Optional concept summary shown for disruption experiments. */
  concepts?: string;
  /** Optional initial node demand overrides, keyed by `kind:id`. Mbps. */
  initialDemandByNodeKey?: Record<string, number>;
  /** Optional link ids that start manually failed. */
  initialFailedLinkIds?: string[];
  /** Optional simulation config overrides for this scenario. */
  simulationConfigOverrides?: Partial<SimulationConfig>;
  /** Optional Phase 5 resilience design experiment metadata. */
  resilienceExperiment?: ResilienceExperimentDefinition;
}

/**
 * A scenario saved by a user.
 *
 * Definitions contain only initial conditions: satellites are stored as
 * definitions without derived positions and velocities. The engine rebuilds
 * runtime state from these inputs when the scenario is loaded.
 */
export interface SavedScenario {
  id: string;
  name: string;
  description: string;
  /** ISO-8601 UTC timestamp of when the scenario was saved. */
  createdAtIso: string;
  simulationConfig: SimulationConfig;
  satellites: SatelliteDefinition[];
  groundStations: GroundStation[];
}
