import type { GroundStation, OperationalStatus, SatelliteDefinition } from "./space";
import type { NetworkConfiguration } from "./network";
import type { ScenarioScheduledEvent, SimulationConfig } from "./simulation";
import type { OrbitalCongestionConfig } from "./environment";
import type { ResilienceExperimentDefinition } from "./analysis";
import type { OperationsChallengeId, OperationsSetup } from "./operations";

export type ScenarioObjectiveMetric =
  | "satelliteCount"
  | "operationalSatellites"
  | "degradedSatellites"
  | "offlineSatellites"
  | "minimumSatellitePowerWh"
  | "operationalGroundStations"
  | "groundReachableSatellites"
  | "activeLinks"
  | "connectedComponents"
  | "overloadedLinkCount"
  | "unservedDemandMbps"
  | "operationalSatelliteFraction"
  | "operationalGroundStationFraction"
  | "groundReachableSatelliteFraction"
  | "largestComponentFraction"
  | "maxRegionDensityPerBillionKm3"
  | "congestedRegionCount";

export type ScenarioComparisonOperator = ">=" | "<=" | ">" | "<" | "===";

/** One measurable objective or failure condition for an advanced scenario. */
export interface ScenarioObjective {
  id: string;
  label: string;
  metric: ScenarioObjectiveMetric;
  operator: ScenarioComparisonOperator;
  threshold: number;
  unit?: "fraction" | "Mbps" | "count" | "density" | "Wh";
  description?: string;
}

export interface AdvancedScenarioDefinition {
  /** One-sentence summary of what is happening. */
  whatIsHappening: string;
  /** One-sentence summary of why it matters. */
  whyItMatters: string;
  /** What the user is expected to investigate. */
  investigationPrompt: string;
  /** What success looks like. */
  successDescription: string;
  difficulty: "Starter" | "Intermediate" | "Advanced";
  estimatedMinutes: number;
  /** Simulated time from t = 0 at which the scenario completes. */
  durationSimSeconds: number;
  schedule: ScenarioScheduledEvent[];
  objectives: ScenarioObjective[];
  failureConditions?: ScenarioObjective[];
  hints?: string[];
  modelAssumptions: string[];
  /** Optional orbital congestion configuration used by congestion scenarios. */
  congestion?: OrbitalCongestionConfig;
  /** Documents whether the scenario permits adding infrastructure. */
  interventionsAllowed?: string[];
}

/** Optional build parameters for configurable scenarios (currently congested orbit). */
export interface ScenarioBuildOptions {
  congestedOrbit?: {
    satellitesPerPlane?: number;
    planeCount?: number;
    clusterSatellites?: number;
  };
}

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
  /** Optional initial battery energy overrides keyed by satellite id. Watt-hours. */
  initialSatellitePowerWhBySatelliteId?: Record<string, number>;
  /** Optional link ids that start manually failed. */
  initialFailedLinkIds?: string[];
  /** Optional simulation config overrides for this scenario. */
  simulationConfigOverrides?: Partial<SimulationConfig>;
  /** Optional Phase 5 resilience design experiment metadata. */
  resilienceExperiment?: ResilienceExperimentDefinition;
  /** Optional Phase 7 multi-stage advanced scenario metadata. */
  advancedScenario?: AdvancedScenarioDefinition;
  /** Optional initial satellite statuses keyed by satellite id. */
  initialSatelliteStatusBySatelliteId?: Record<string, OperationalStatus>;
  /** Optional Phase 11 operations layer setup (duration, schedule, demand, missions). */
  operationsSetup?: OperationsSetup;
  /** Optional Phase 11 operational challenge id evaluated from simulation results. */
  operationsChallengeId?: OperationsChallengeId;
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
