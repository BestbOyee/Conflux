/**
 * Immutable infrastructure configurations, simulated cost model, and budget
 * validation (Phase 5).
 */

import { DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS } from "@/lib/simulation/shared/constants";
import { isValidGroundStation, isValidSatelliteDefinition } from "@/lib/simulation/shared/validation";
import type {
  InfrastructureBudget,
  InfrastructureConfiguration,
  InfrastructureCostBreakdown,
  OptimizationConstraints,
} from "@/types/analysis";
import type { ScenarioDefinition } from "@/types/scenarios";
import type { GroundStation, SatelliteDefinition } from "@/types/space";

/**
 * Default relative-cost model. These are simulated units for teaching budget
 * trade-offs, not commercial deployment prices.
 */
export const DEFAULT_INFRASTRUCTURE_BUDGET: Readonly<InfrastructureBudget> = Object.freeze({
  totalBudget: 100_000,
  satelliteCost: 100,
  groundStationCost: 60,
  capacityUpgradeCostPer100Mbps: 10,
  referenceSatelliteCapacityMbps: 1_000,
  referenceStationCapacityMbps: 800,
  maxSatellites: 60,
  maxGroundStations: 30,
});

export function cloneSatelliteDefinition(definition: SatelliteDefinition): SatelliteDefinition {
  return {
    ...definition,
    orbit: { ...definition.orbit },
  };
}

export function cloneGroundStationDefinition(station: GroundStation): GroundStation {
  return {
    ...station,
    visibleSatelliteIds: [],
    activeLinkIds: [],
  };
}

export function cloneBudget(budget: InfrastructureBudget): InfrastructureBudget {
  return { ...budget };
}

export function cloneInfrastructureConfiguration(
  config: InfrastructureConfiguration,
): InfrastructureConfiguration {
  return {
    ...config,
    satellites: config.satellites.map(cloneSatelliteDefinition),
    groundStations: config.groundStations.map(cloneGroundStationDefinition),
    demandByNodeKey: { ...config.demandByNodeKey },
    failedLinkIds: [...config.failedLinkIds],
    budget: cloneBudget(config.budget),
  };
}

/** Build a fresh immutable configuration from a code-defined scenario. */
export function configurationFromScenario(
  scenario: ScenarioDefinition,
  overrides: Partial<InfrastructureConfiguration> = {},
): InfrastructureConfiguration {
  const experimentBudget = scenario.resilienceExperiment?.budget;
  const budget: InfrastructureBudget = {
    ...DEFAULT_INFRASTRUCTURE_BUDGET,
    ...(experimentBudget ?? {}),
  };
  const epochUnixSeconds =
    scenario.simulationConfigOverrides?.epochUnixSeconds ??
    scenario.satellites[0]?.orbit.epochUnixSeconds ??
    DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS;
  return {
    id: scenario.id,
    name: scenario.name,
    description: scenario.description,
    epochUnixSeconds,
    satellites: scenario.satellites.map(cloneSatelliteDefinition),
    groundStations: scenario.groundStations.map(cloneGroundStationDefinition),
    interSatelliteLinksEnabled: scenario.network?.interSatelliteLinksEnabled ?? false,
    networkUpdateIntervalSeconds: scenario.network?.networkUpdateIntervalSeconds ?? 1,
    demandByNodeKey: { ...(scenario.initialDemandByNodeKey ?? {}) },
    failedLinkIds: [...(scenario.initialFailedLinkIds ?? [])].sort(),
    budget,
    ...overrides,
  };
}

/**
 * Simulated total cost. Capacity above the reference capacity for a node type
 * adds an upgrade cost proportional to the extra Mbps.
 */
export function calculateInfrastructureCost(
  config: Pick<InfrastructureConfiguration, "satellites" | "groundStations" | "budget">,
): InfrastructureCostBreakdown {
  const { budget } = config;
  const satelliteCost = config.satellites.length * budget.satelliteCost;
  const groundStationCost = config.groundStations.length * budget.groundStationCost;
  const satelliteUpgradeMbps = config.satellites.reduce(
    (sum, satellite) =>
      sum + Math.max(0, satellite.communicationCapacityMbps - budget.referenceSatelliteCapacityMbps),
    0,
  );
  const stationUpgradeMbps = config.groundStations.reduce(
    (sum, station) =>
      sum + Math.max(0, station.communicationCapacityMbps - budget.referenceStationCapacityMbps),
    0,
  );
  const capacityUpgradeCost =
    ((satelliteUpgradeMbps + stationUpgradeMbps) / 100) *
    budget.capacityUpgradeCostPer100Mbps;
  return {
    satelliteCost,
    groundStationCost,
    capacityUpgradeCost,
    totalCost: satelliteCost + groundStationCost + capacityUpgradeCost,
    satelliteCount: config.satellites.length,
    groundStationCount: config.groundStations.length,
  };
}

export interface ConfigurationValidationResult {
  valid: boolean;
  violations: string[];
}

/**
 * Validate structural and budget/count constraints. Performance constraints
 * that require simulation are checked during candidate evaluation.
 */
export function validateConfigurationStructure(
  config: InfrastructureConfiguration,
  constraints: OptimizationConstraints = {},
): ConfigurationValidationResult {
  const violations: string[] = [];
  const budget = config.budget;
  const cost = calculateInfrastructureCost(config);

  if (!Number.isFinite(budget.totalBudget) || budget.totalBudget < 0) {
    violations.push("Total budget must be a non-negative finite number.");
  }
  if (cost.totalCost > budget.totalBudget + 1e-6) {
    violations.push(
      `Total simulated cost ${cost.totalCost.toFixed(1)} exceeds budget ${budget.totalBudget.toFixed(1)}.`,
    );
  }
  if (!Number.isFinite(budget.satelliteCost) || budget.satelliteCost < 0) {
    violations.push("Satellite cost must be a non-negative finite number.");
  }
  if (!Number.isFinite(budget.groundStationCost) || budget.groundStationCost < 0) {
    violations.push("Ground station cost must be a non-negative finite number.");
  }
  if (
    !Number.isFinite(budget.capacityUpgradeCostPer100Mbps) ||
    budget.capacityUpgradeCostPer100Mbps < 0
  ) {
    violations.push("Capacity upgrade cost must be a non-negative finite number.");
  }

  const maxSatellites = constraints.maxSatellites ?? budget.maxSatellites;
  if (maxSatellites !== undefined && config.satellites.length > maxSatellites) {
    violations.push(
      `Satellite count ${config.satellites.length} exceeds maximum ${maxSatellites}.`,
    );
  }
  const maxStations = constraints.maxGroundStations ?? budget.maxGroundStations;
  if (maxStations !== undefined && config.groundStations.length > maxStations) {
    violations.push(
      `Ground station count ${config.groundStations.length} exceeds maximum ${maxStations}.`,
    );
  }

  const satelliteIds = new Set<string>();
  for (const satellite of config.satellites) {
    if (!isValidSatelliteDefinition(satellite)) {
      violations.push(`Satellite definition "${satellite.id}" is invalid.`);
    }
    if (satelliteIds.has(satellite.id)) {
      violations.push(`Duplicate satellite id "${satellite.id}".`);
    }
    satelliteIds.add(satellite.id);
  }
  const stationIds = new Set<string>();
  for (const station of config.groundStations) {
    if (!isValidGroundStation(station)) {
      violations.push(`Ground station definition "${station.id}" is invalid.`);
    }
    if (stationIds.has(station.id)) {
      violations.push(`Duplicate ground station id "${station.id}".`);
    }
    stationIds.add(station.id);
  }
  for (const key of Object.keys(config.demandByNodeKey)) {
    const value = config.demandByNodeKey[key];
    if (key.trim().length === 0 || value === undefined || !Number.isFinite(value) || value < 0) {
      violations.push(`Demand override "${key}" is invalid.`);
    }
  }
  if (!Number.isFinite(config.networkUpdateIntervalSeconds) || config.networkUpdateIntervalSeconds <= 0) {
    violations.push("Network update interval must be a positive finite number.");
  }
  if (!Number.isFinite(config.epochUnixSeconds)) {
    violations.push("Epoch must be a finite Unix timestamp.");
  }

  return { valid: violations.length === 0, violations };
}
