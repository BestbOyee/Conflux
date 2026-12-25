/**
 * Engineering design configuration, defaults, cost summary, validation, and
 * pure editing helpers (Phase 9).
 *
 * A design reuses the existing `SatelliteDefinition` and `GroundStation` data
 * models and the shared validation helpers. Pure helpers never clamp or
 * overwrite user values silently: invalid input throws RangeError and is
 * reported by validation. Timestamps are not changed by pure structural
 * helpers; the workspace store updates `updatedAtIso` when a user edits or
 * saves a design.
 */

import {
  DEFAULT_SATELLITE_OPERATIONAL_POWER_THRESHOLD_WH,
  DEFAULT_SATELLITE_POWER_CONSUMPTION_WATTS,
  DEFAULT_SATELLITE_POWER_GENERATION_WATTS,
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  MAX_GROUND_STATION_CAPACITY_MBPS,
  MAX_GROUND_STATION_RANGE_METERS,
  MIN_GROUND_STATION_RANGE_METERS,
} from "@/lib/simulation/shared/constants";
import { degToRad, kmToMeters, normalizeAngleRad, radToDeg } from "@/lib/simulation/shared/units";
import { assertValidOrbitalElements } from "@/lib/simulation/shared/validation";
import {
  calculateInfrastructureCost,
  cloneGroundStationDefinition,
  cloneInfrastructureConfiguration,
  cloneSatelliteDefinition,
  configurationFromScenario,
  validateConfigurationStructure,
} from "@/lib/simulation/analysis/configuration";
import { COVERAGE_REGIONS, DEFAULT_RESILIENCE_WEIGHTS } from "@/lib/simulation/analysis/resilience";
import { applyGroundStationChanges, createConfiguredGroundStation } from "@/lib/simulation/space/groundStations";
import {
  altitudeToOrbitalRadiusMeters,
  createConfiguredCircularOrbit,
  orbitalRadiusToAltitudeMeters,
} from "@/lib/simulation/space/orbitalMechanics";
import { applySatelliteChanges, createConfiguredSatellite, createSatelliteId } from "@/lib/simulation/space/satellites";
import type { ScenarioDefinition } from "@/types/scenarios";
import type { InfrastructureBudget, InfrastructureConfiguration, InfrastructureCostBreakdown } from "@/types/analysis";
import type {
  DesignComponentChangeStatus,
  DesignComponentPreview,
  DesignConstraints,
  DesignDisruptionId,
  DesignEvaluationSettings,
  DesignObjectives,
  DesignObjectiveWeights,
  EngineeringDesign,
} from "@/types/design";
import type { GroundStation, GroundStationChanges, OperationalStatus, OrbitalElements, SatelliteCategory, SatelliteDefinition } from "@/types/space";
import type { CoverageRegionId } from "@/types/analysis";

export const DESIGN_STORAGE_SCHEMA_VERSION = 1;
export const DEFAULT_DESIGN_TIMESTAMP_ISO = "2026-01-01T00:00:00.000Z";

/**
 * Transparent, illustrative lab cost model. Costs are simulated relative units
 * for teaching budget trade-offs, not real launch, manufacturing, or
 * construction prices. Components:
 * - each satellite: `satelliteCost`
 * - each ground station: `groundStationCost`
 * - capacity above node reference: `capacityUpgradeCostPer100Mbps` per 100 Mbps
 * The same formula is used by the existing Phase 5 budget model.
 */
export const DEFAULT_LAB_BUDGET: Readonly<InfrastructureBudget> = Object.freeze({
  totalBudget: 3_000,
  satelliteCost: 100,
  groundStationCost: 60,
  capacityUpgradeCostPer100Mbps: 10,
  referenceSatelliteCapacityMbps: 1_000,
  referenceStationCapacityMbps: 800,
  maxSatellites: 24,
  maxGroundStations: 12,
});

export const COST_MODEL_NOTE =
  "Costs are simplified illustrative relative units from the shared CONFLUX budget model: satellite count × satellite cost + ground station count × ground station cost + capacity above each node type's reference capacity × upgrade cost per 100 Mbps. They are not real deployment prices.";

export const DEFAULT_DESIGN_OBJECTIVE_WEIGHTS: Readonly<DesignObjectiveWeights> = Object.freeze({
  coverage: 0.25,
  connectivity: 0.2,
  resilience: 0.2,
  capacity: 0.2,
  costEfficiency: 0.15,
});

export const DEFAULT_DESIGN_OBJECTIVES: Readonly<DesignObjectives> = Object.freeze({
  primary: "coverage" as const,
  weights: { ...DEFAULT_DESIGN_OBJECTIVE_WEIGHTS },
  targetRegions: ["global"] as CoverageRegionId[],
  coverageDefinition: "operational-coverage" as const,
});

export const DEFAULT_DESIGN_CONSTRAINTS: Readonly<DesignConstraints> = Object.freeze({
  minTotalCapacityMbps: 0,
  minGeographicCoverage: 0,
  minNetworkConnectivity: 0,
  minResilience: 0,
  minPerformanceAfterDisruption: 0,
});

export const DEFAULT_DESIGN_EVALUATION: Readonly<DesignEvaluationSettings> = Object.freeze({
  evaluationTimesSeconds: [0, 1_800],
  coverageSamplingStepDeg: 30,
  coverageMinimumElevationDeg: 10,
  resilienceWeights: { ...DEFAULT_RESILIENCE_WEIGHTS },
});

export const DEFAULT_DESIGN_DISRUPTIONS: readonly DesignDisruptionId[] = Object.freeze([
  "single-satellite-failure",
  "ground-station-outage",
]);

export const DESIGN_SATELLITE_CATEGORIES: readonly { value: SatelliteCategory; label: string }[] = [
  { value: "communication", label: "Communication" },
  { value: "navigation", label: "Navigation" },
  { value: "earth-observation", label: "Earth observation" },
  { value: "weather", label: "Weather" },
  { value: "scientific-research", label: "Scientific research" },
];

export interface OrbitPreset {
  id: string;
  label: string;
  description: string;
  altitudeKm: number;
  inclinationDeg: number;
}

/** Sensible circular-orbit presets. Users are not restricted to these presets. */
export const DESIGN_ORBIT_PRESETS: readonly OrbitPreset[] = [
  {
    id: "leo-550-53",
    label: "LEO 550 km · 53°",
    description: "Low Earth orbit with mid-latitude coverage; a common communication shell.",
    altitudeKm: 550,
    inclinationDeg: 53,
  },
  {
    id: "leo-1200-53",
    label: "LEO 1,200 km · 53°",
    description: "Higher low-orbit shell with a longer period and wider view.",
    altitudeKm: 1_200,
    inclinationDeg: 53,
  },
  {
    id: "sso-700-98",
    label: "Sun-synchronous 700 km · 98°",
    description: "Near-polar orbit that passes over high latitudes and the poles.",
    altitudeKm: 700,
    inclinationDeg: 98,
  },
  {
    id: "meo-20200-55",
    label: "MEO 20,200 km · 55°",
    description: "Medium Earth orbit used by navigation constellations; long period.",
    altitudeKm: 20_200,
    inclinationDeg: 55,
  },
  {
    id: "geo-35786-0",
    label: "GEO 35,786 km · 0°",
    description: "Geostationary altitude. The simplified two-body model does not enforce station-keeping.",
    altitudeKm: 35_786,
    inclinationDeg: 0,
  },
];

export const DESIGN_SINGLE_OBJECTIVE_IDS = [
  "coverage",
  "connectivity",
  "resilience",
  "capacity",
  "cost-efficiency",
] as const;

export const DESIGN_OBJECTIVE_LABELS: Record<EngineeringDesign["objectives"]["primary"], string> = {
  coverage: "Coverage optimization",
  connectivity: "Connectivity optimization",
  resilience: "Resilience optimization",
  capacity: "Capacity optimization",
  "cost-efficiency": "Cost efficiency",
  balanced: "Balanced design",
};

export const DESIGN_OBJECTIVE_DESCRIPTIONS: Record<EngineeringDesign["objectives"]["primary"], string> = {
  coverage:
    "Maximize modeled geographic coverage for the selected target regions. Uses the sampled operational coverage grid and the selected coverage definition.",
  connectivity:
    "Maximize modeled network connectivity and alternative paths. Measured as the average of ground-connected satellite share and largest-component share.",
  resilience:
    "Improve modeled performance under the selected disruption tests. Measured as the average post-disruption composite resilience score (or baseline resilience when no disruption is selected).",
  capacity:
    "Maximize modeled communication demand served while respecting capacity and resource constraints. Measured as allocated demand / offered demand.",
  "cost-efficiency":
    "Minimize modeled infrastructure cost while meeting the defined performance requirements. Cost efficiency score = 1 − total simulated cost / total budget.",
  balanced:
    "Combine several objectives using explicit normalized weights. All individual objective values are shown separately so tradeoffs are not hidden behind one score.",
};

export const DESIGN_OBJECTIVE_FORMULAS: Record<EngineeringDesign["objectives"]["primary"], string> = {
  coverage:
    "coverage = mean over evaluation times and target regions of the selected coverage definition fraction from 0 to 1.",
  connectivity:
    "connectivity = 0.5 × groundConnectedSatelliteFraction + 0.5 × largestComponentFraction, averaged over evaluation times.",
  resilience:
    "resilience = mean post-disruption composite resilience score ÷ 100 over selected disruptions and evaluation samples; baseline average resilience ÷ 100 when no disruption is selected.",
  capacity:
    "capacity = mean servedDemandFraction = allocated demand ÷ offered demand over evaluation times.",
  "cost-efficiency":
    "costEfficiency = 1 − total simulated cost ÷ total budget, floored at 0.",
  balanced:
    "balanced = Σ wᵢ × objectiveValueᵢ over coverage, connectivity, resilience, capacity, and costEfficiency. Weights wᵢ are normalized from the user's non-negative importance values and sum to 1.",
};

export const DESIGN_DISRUPTION_OPTIONS: readonly {
  id: DesignDisruptionId;
  label: string;
  description: string;
}[] = [
  {
    id: "single-satellite-failure",
    label: "Individual satellite failure",
    description: "Disables the first operational satellite in deterministic id order, recalculates the network, then restores it.",
  },
  {
    id: "multiple-satellite-failures",
    label: "Multiple satellite failures",
    description: "Disables the first two operational satellites in deterministic id order and compares the recalculated network.",
  },
  {
    id: "ground-station-outage",
    label: "Ground station outage",
    description: "Disables the first operational ground station in deterministic id order and compares the recalculated network.",
  },
  {
    id: "communication-interference",
    label: "Communication interference",
    description: "Applies a temporary modeled interference effect that reduces active link capacity to 50%.",
  },
  {
    id: "capacity-surge",
    label: "Capacity surge / demand increase",
    description: "Applies a temporary network-wide demand surge of ×2 offered demand plus 100 Mbps through the engine demand model.",
  },
  {
    id: "space-weather",
    label: "Simplified space weather",
    description: "Applies a temporary space-weather effect with ×0.3 generation, ×1.5 consumption, ×0.6 communication capacity, and degraded availability.",
  },
  {
    id: "compound-failure",
    label: "Compound infrastructure failures",
    description: "Disables one satellite and one ground station together and applies a capacity overload, then restores them.",
  },
];

export function nowIso(): string {
  return new Date().toISOString();
}

export function cloneDesign(design: EngineeringDesign): EngineeringDesign {
  return {
    ...design,
    satellites: design.satellites.map(cloneSatelliteDefinition),
    groundStations: design.groundStations.map(cloneGroundStationDefinition),
    demandByNodeKey: { ...design.demandByNodeKey },
    failedLinkIds: [...design.failedLinkIds],
    budget: { ...design.budget },
    constraints: { ...design.constraints },
    objectives: {
      ...design.objectives,
      weights: { ...design.objectives.weights },
      targetRegions: [...design.objectives.targetRegions],
    },
    disruptions: [...design.disruptions],
    evaluation: {
      ...design.evaluation,
      evaluationTimesSeconds: [...design.evaluation.evaluationTimesSeconds],
      resilienceWeights: { ...design.evaluation.resilienceWeights },
    },
  };
}

export function uniqueId(base: string, existing: ReadonlySet<string>): string {
  if (!existing.has(base)) return base;
  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

export function uniqueDesignId(existingIds: readonly string[]): string {
  return uniqueId("design-01", new Set(existingIds));
}

export function satelliteWithId(
  definition: Omit<SatelliteDefinition, "id">,
  id: string,
): SatelliteDefinition {
  return { ...definition, id, orbit: { ...definition.orbit } };
}

export function buildDefaultOrbit(
  epochUnixSeconds: number,
  options: { altitudeKm?: number; inclinationDeg?: number; raanDeg?: number; meanAnomalyDeg?: number } = {},
): OrbitalElements {
  const altitudeMeters = kmToMeters(options.altitudeKm ?? 550);
  return {
    semiMajorAxisMeters: altitudeToOrbitalRadiusMeters(altitudeMeters),
    eccentricity: 0,
    inclinationRad: degToRad(options.inclinationDeg ?? 53),
    raanRad: normalizeAngleRad(degToRad(options.raanDeg ?? 0)),
    argumentOfPeriapsisRad: 0,
    meanAnomalyAtEpochRad: normalizeAngleRad(degToRad(options.meanAnomalyDeg ?? 0)),
    epochUnixSeconds,
  };
}

export function createDefaultSatelliteConfiguration(
  epochUnixSeconds: number,
  options: {
    category?: SatelliteCategory;
    presetId?: string;
    raanDeg?: number;
    meanAnomalyDeg?: number;
  } = {},
): Omit<SatelliteDefinition, "id"> {
  const preset = DESIGN_ORBIT_PRESETS.find((entry) => entry.id === options.presetId) ?? DESIGN_ORBIT_PRESETS[0]!;
  return {
    name: "New Satellite",
    category: options.category ?? "communication",
    orbit: buildDefaultOrbit(epochUnixSeconds, {
      altitudeKm: preset.altitudeKm,
      inclinationDeg: preset.inclinationDeg,
      raanDeg: options.raanDeg ?? 0,
      meanAnomalyDeg: options.meanAnomalyDeg ?? 0,
    }),
    communicationRangeMeters: kmToMeters(5_000),
    communicationCapacityMbps: 1_000,
    powerCapacityWh: 5_000,
    powerConsumptionRateWatts: DEFAULT_SATELLITE_POWER_CONSUMPTION_WATTS,
    powerGenerationRateWatts: DEFAULT_SATELLITE_POWER_GENERATION_WATTS,
    operationalPowerThresholdWh: DEFAULT_SATELLITE_OPERATIONAL_POWER_THRESHOLD_WH,
  };
}

/** Build a fresh design from a scenario definition, using the lab defaults. */
export function createDesignFromScenario(
  scenario: ScenarioDefinition,
  overrides: Partial<EngineeringDesign> = {},
): EngineeringDesign {
  const config = configurationFromScenario(scenario);
  const createdAtIso = overrides.createdAtIso ?? DEFAULT_DESIGN_TIMESTAMP_ISO;
  const base: EngineeringDesign = {
    id: overrides.id ?? "design-01",
    name: overrides.name ?? `${scenario.name} — design`,
    description:
      overrides.description ??
      `Engineering design started from the scenario "${scenario.name}". Edits are saved separately and never change the scenario baseline.`,
    createdAtIso,
    updatedAtIso: overrides.updatedAtIso ?? createdAtIso,
    baseScenarioId: scenario.id,
    challengeId: null,
    epochUnixSeconds: config.epochUnixSeconds,
    satellites: config.satellites.map(cloneSatelliteDefinition),
    groundStations: config.groundStations.map(cloneGroundStationDefinition),
    interSatelliteLinksEnabled: config.interSatelliteLinksEnabled,
    networkUpdateIntervalSeconds: config.networkUpdateIntervalSeconds,
    demandByNodeKey: { ...config.demandByNodeKey },
    failedLinkIds: [...config.failedLinkIds],
    budget: { ...DEFAULT_LAB_BUDGET },
    constraints: { ...DEFAULT_DESIGN_CONSTRAINTS },
    objectives: {
      ...DEFAULT_DESIGN_OBJECTIVES,
      weights: { ...DEFAULT_DESIGN_OBJECTIVES.weights },
      targetRegions: [...DEFAULT_DESIGN_OBJECTIVES.targetRegions],
    },
    disruptions: [...DEFAULT_DESIGN_DISRUPTIONS],
    evaluation: {
      ...DEFAULT_DESIGN_EVALUATION,
      evaluationTimesSeconds: [...DEFAULT_DESIGN_EVALUATION.evaluationTimesSeconds],
      resilienceWeights: { ...DEFAULT_DESIGN_EVALUATION.resilienceWeights },
    },
    ...overrides,
  };
  return cloneDesign(base);
}

export function createBlankDesign(overrides: Partial<EngineeringDesign> = {}): EngineeringDesign {
  const base: EngineeringDesign = {
    id: "design-blank",
    name: "Untitled Design",
    description: "A blank engineering design. Add satellites and ground stations to begin.",
    createdAtIso: DEFAULT_DESIGN_TIMESTAMP_ISO,
    updatedAtIso: DEFAULT_DESIGN_TIMESTAMP_ISO,
    baseScenarioId: null,
    challengeId: null,
    epochUnixSeconds: DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
    satellites: [],
    groundStations: [],
    interSatelliteLinksEnabled: false,
    networkUpdateIntervalSeconds: 1,
    demandByNodeKey: {},
    failedLinkIds: [],
    budget: { ...DEFAULT_LAB_BUDGET },
    constraints: { ...DEFAULT_DESIGN_CONSTRAINTS },
    objectives: {
      ...DEFAULT_DESIGN_OBJECTIVES,
      weights: { ...DEFAULT_DESIGN_OBJECTIVES.weights },
      targetRegions: [...DEFAULT_DESIGN_OBJECTIVES.targetRegions],
    },
    disruptions: [],
    evaluation: {
      ...DEFAULT_DESIGN_EVALUATION,
      evaluationTimesSeconds: [...DEFAULT_DESIGN_EVALUATION.evaluationTimesSeconds],
      resilienceWeights: { ...DEFAULT_DESIGN_EVALUATION.resilienceWeights },
    },
    ...overrides,
  };
  return cloneDesign(base);
}

/** Convert a design to the immutable configuration used by shared engines. */
export function designToConfiguration(design: EngineeringDesign): InfrastructureConfiguration {
  return cloneInfrastructureConfiguration({
    id: design.id,
    name: design.name,
    description: design.description,
    epochUnixSeconds: design.epochUnixSeconds,
    satellites: design.satellites,
    groundStations: design.groundStations,
    interSatelliteLinksEnabled: design.interSatelliteLinksEnabled,
    networkUpdateIntervalSeconds: design.networkUpdateIntervalSeconds,
    demandByNodeKey: design.demandByNodeKey,
    failedLinkIds: [...design.failedLinkIds].sort(),
    budget: design.budget,
  });
}

/** Replace editable content from a configuration while keeping design metadata. */
export function withConfiguration(
  design: EngineeringDesign,
  configuration: InfrastructureConfiguration,
): EngineeringDesign {
  return cloneDesign({
    ...design,
    epochUnixSeconds: configuration.epochUnixSeconds,
    satellites: configuration.satellites.map(cloneSatelliteDefinition),
    groundStations: configuration.groundStations.map(cloneGroundStationDefinition),
    interSatelliteLinksEnabled: configuration.interSatelliteLinksEnabled,
    networkUpdateIntervalSeconds: configuration.networkUpdateIntervalSeconds,
    demandByNodeKey: { ...configuration.demandByNodeKey },
    failedLinkIds: [...configuration.failedLinkIds],
    budget: { ...configuration.budget },
  });
}

export function calculateDesignCost(
  design: Pick<EngineeringDesign, "satellites" | "groundStations" | "budget">,
): InfrastructureCostBreakdown {
  return calculateInfrastructureCost({
    satellites: design.satellites,
    groundStations: design.groundStations,
    budget: design.budget,
  });
}

export function totalConfiguredCapacityMbps(
  design: Pick<EngineeringDesign, "satellites" | "groundStations">,
): { total: number; satellite: number; station: number } {
  const satellite = design.satellites.reduce((sum, entry) => sum + entry.communicationCapacityMbps, 0);
  const station = design.groundStations.reduce((sum, entry) => sum + entry.communicationCapacityMbps, 0);
  return { total: satellite + station, satellite, station };
}

export function validateObjectiveWeights(weights: DesignObjectiveWeights): string[] {
  const violations: string[] = [];
  const entries: [string, number][] = [
    ["coverage", weights.coverage],
    ["connectivity", weights.connectivity],
    ["resilience", weights.resilience],
    ["capacity", weights.capacity],
    ["costEfficiency", weights.costEfficiency],
  ];
  for (const [key, value] of entries) {
    if (!Number.isFinite(value) || value < 0) {
      violations.push(`Objective importance "${key}" must be a finite non-negative number.`);
    }
  }
  const sum = entries.reduce((total, [, value]) => total + (Number.isFinite(value) && value >= 0 ? value : 0), 0);
  if (sum <= 0) {
    violations.push("At least one objective importance value must be greater than zero.");
  }
  return violations;
}

export function validateDesignStructure(design: EngineeringDesign): string[] {
  const violations: string[] = [];
  if (typeof design.name !== "string" || design.name.trim().length === 0) {
    violations.push("Design name must not be empty.");
  }
  if (typeof design.id !== "string" || design.id.trim().length === 0) {
    violations.push("Design id must not be empty.");
  }
  const config = designToConfiguration(design);
  const structure = validateConfigurationStructure(config, {
    maxSatellites: design.budget.maxSatellites,
    maxGroundStations: design.budget.maxGroundStations,
  });
  violations.push(...structure.violations);

  if (design.budget.maxSatellites !== undefined) {
    if (!Number.isInteger(design.budget.maxSatellites) || design.budget.maxSatellites < 0) {
      violations.push("Maximum satellite count must be a non-negative integer.");
    }
  }
  if (design.budget.maxGroundStations !== undefined) {
    if (!Number.isInteger(design.budget.maxGroundStations) || design.budget.maxGroundStations < 0) {
      violations.push("Maximum ground station count must be a non-negative integer.");
    }
  }

  for (const satellite of design.satellites) {
    if (satellite.orbit.eccentricity !== 0) {
      violations.push(
        `Satellite "${satellite.name}" uses eccentricity ${satellite.orbit.eccentricity}. Elliptical propagation is not supported by the current engine; eccentricity must be 0.`,
      );
    }
  }
  for (const station of design.groundStations) {
    if (station.communicationCapacityMbps > MAX_GROUND_STATION_CAPACITY_MBPS) {
      violations.push(`Ground station "${station.name}" capacity exceeds the supported maximum.`);
    }
    if (
      station.communicationRangeMeters < MIN_GROUND_STATION_RANGE_METERS ||
      station.communicationRangeMeters > MAX_GROUND_STATION_RANGE_METERS
    ) {
      violations.push(`Ground station "${station.name}" range is outside the supported bounds.`);
    }
  }

  const times = design.evaluation.evaluationTimesSeconds;
  if (!Array.isArray(times) || times.length === 0) {
    violations.push("At least one evaluation time is required.");
  } else if (times.some((time) => !Number.isFinite(time) || time < 0)) {
    violations.push("Evaluation times must be finite non-negative numbers of seconds from t = 0.");
  }
  const step = design.evaluation.coverageSamplingStepDeg;
  if (!Number.isFinite(step) || step < 1 || step > 90) {
    violations.push("Coverage sampling step must be between 1 and 90 degrees.");
  }
  const minElevation = design.evaluation.coverageMinimumElevationDeg;
  if (!Number.isFinite(minElevation) || minElevation < 0 || minElevation > 90) {
    violations.push("Coverage minimum elevation must be between 0 and 90 degrees.");
  }

  const constraints = design.constraints;
  const constraintEntries: [string, number, number][] = [
    ["Minimum total capacity", constraints.minTotalCapacityMbps, 0],
    ["Minimum geographic coverage", constraints.minGeographicCoverage, 0],
    ["Minimum network connectivity", constraints.minNetworkConnectivity, 0],
    ["Minimum resilience", constraints.minResilience, 0],
    ["Minimum post-disruption resilience", constraints.minPerformanceAfterDisruption, 0],
  ];
  for (const [label, value] of constraintEntries) {
    if (!Number.isFinite(value) || value < 0) {
      violations.push(`${label} must be a finite non-negative number.`);
    }
  }
  if (constraints.minGeographicCoverage > 1) {
    violations.push("Minimum geographic coverage must be between 0 and 1.");
  }
  if (constraints.minNetworkConnectivity > 1) {
    violations.push("Minimum network connectivity must be between 0 and 1.");
  }
  if (constraints.minResilience > 100) {
    violations.push("Minimum resilience must be between 0 and 100.");
  }
  if (constraints.minPerformanceAfterDisruption > 100) {
    violations.push("Minimum post-disruption resilience must be between 0 and 100.");
  }

  const capacity = totalConfiguredCapacityMbps(design);
  if (
    Number.isFinite(constraints.minTotalCapacityMbps) &&
    constraints.minTotalCapacityMbps > 0 &&
    capacity.total < constraints.minTotalCapacityMbps - 1e-6
  ) {
    violations.push(
      `Total configured capacity ${capacity.total.toFixed(0)} Mbps is below the required minimum ${constraints.minTotalCapacityMbps.toFixed(0)} Mbps.`,
    );
  }

  violations.push(...validateObjectiveWeights(design.objectives.weights));
  if (design.objectives.targetRegions.length === 0) {
    violations.push("Select at least one target region for coverage evaluation.");
  }
  for (const region of design.objectives.targetRegions) {
    const validRegion = region === "global" || Object.prototype.hasOwnProperty.call(COVERAGE_REGIONS, region);
    if (!validRegion) {
      violations.push(`Unknown target region "${String(region)}".`);
    }
  }
  const validDefinitions = ["geometric-visibility", "operational-coverage", "ground-network-access"];
  if (!validDefinitions.includes(design.objectives.coverageDefinition)) {
    violations.push("Unsupported coverage definition.");
  }

  return [...new Set(violations)];
}

/** True when the design can be submitted for simulation evaluation. */
export function validateDesignBeforeEvaluation(design: EngineeringDesign): {
  valid: boolean;
  violations: string[];
} {
  const violations = validateDesignStructure(design);
  return { valid: violations.length === 0, violations };
}

/**
 * Stable content fingerprint for dirty tracking, cache keys, and report
 * validity. Runtime timestamps are excluded so equivalent configurations
 * produce the same fingerprint.
 */
export function designFingerprint(design: EngineeringDesign): string {
  const satellites = [...design.satellites]
    .map((satellite) => ({
      id: satellite.id,
      name: satellite.name,
      category: satellite.category,
      orbit: {
        semiMajorAxisMeters: satellite.orbit.semiMajorAxisMeters,
        eccentricity: satellite.orbit.eccentricity,
        inclinationRad: satellite.orbit.inclinationRad,
        raanRad: satellite.orbit.raanRad,
        argumentOfPeriapsisRad: satellite.orbit.argumentOfPeriapsisRad,
        meanAnomalyAtEpochRad: satellite.orbit.meanAnomalyAtEpochRad,
        epochUnixSeconds: satellite.orbit.epochUnixSeconds,
      },
      communicationRangeMeters: satellite.communicationRangeMeters,
      communicationCapacityMbps: satellite.communicationCapacityMbps,
      powerCapacityWh: satellite.powerCapacityWh,
      powerConsumptionRateWatts: satellite.powerConsumptionRateWatts,
      powerGenerationRateWatts: satellite.powerGenerationRateWatts,
      operationalPowerThresholdWh: satellite.operationalPowerThresholdWh,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
  const stations = [...design.groundStations]
    .map((station) => ({
      id: station.id,
      name: station.name,
      latitudeRad: station.latitudeRad,
      longitudeRad: station.longitudeRad,
      altitudeMeters: station.altitudeMeters,
      minimumElevationRad: station.minimumElevationRad,
      communicationRangeMeters: station.communicationRangeMeters,
      communicationCapacityMbps: station.communicationCapacityMbps,
      status: station.status,
      region: station.region ?? null,
      country: station.country ?? null,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
  const demand = Object.entries(design.demandByNodeKey)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => [key, value]);
  return JSON.stringify({
    id: design.id,
    name: design.name,
    description: design.description,
    baseScenarioId: design.baseScenarioId,
    challengeId: design.challengeId,
    epochUnixSeconds: design.epochUnixSeconds,
    satellites,
    groundStations: stations,
    interSatelliteLinksEnabled: design.interSatelliteLinksEnabled,
    networkUpdateIntervalSeconds: design.networkUpdateIntervalSeconds,
    demandByNodeKey: demand,
    failedLinkIds: [...design.failedLinkIds].sort(),
    budget: design.budget,
    constraints: design.constraints,
    objectives: design.objectives,
    targetRegions: [...design.objectives.targetRegions].sort(),
    disruptions: [...design.disruptions].sort(),
    evaluation: design.evaluation,
  });
}

/** Classification of current design components against a baseline design. */
export function classifyDesignComponents(
  design: EngineeringDesign,
  baseline: EngineeringDesign,
): DesignComponentPreview {
  const baseSatellites = new Map(baseline.satellites.map((satellite) => [satellite.id, satellite]));
  const baseStations = new Map(baseline.groundStations.map((station) => [station.id, station]));
  const satellites = design.satellites.map((definition) => {
    const base = baseSatellites.get(definition.id);
    let change: DesignComponentChangeStatus;
    if (base === undefined) {
      change = "added";
    } else if (JSON.stringify(base) !== JSON.stringify(definition)) {
      change = "modified";
    } else {
      change = "existing";
    }
    return { definition, change };
  });
  const groundStations = design.groundStations.map((station) => {
    const base = baseStations.get(station.id);
    let change: DesignComponentChangeStatus;
    if (base === undefined) {
      change = "added";
    } else {
      const fields = (entry: GroundStation): string =>
        JSON.stringify([
          entry.name,
          entry.latitudeRad,
          entry.longitudeRad,
          entry.altitudeMeters,
          entry.minimumElevationRad,
          entry.communicationRangeMeters,
          entry.communicationCapacityMbps,
          entry.status,
          entry.region ?? null,
          entry.country ?? null,
        ]);
      change = fields(base) !== fields(station) ? "modified" : "existing";
    }
    return { station, change };
  });
  return { satellites, groundStations };
}

/** Human-readable region label inferred from coarse coverage bounds (metadata only). */
export function regionLabelFromCoordinates(latitudeDeg: number, longitudeDeg: number): string | undefined {
  if (Math.abs(latitudeDeg) >= 66.5) return "Polar";
  const order: Exclude<CoverageRegionId, "global" | "polar">[] = [
    "north-america",
    "south-america",
    "europe",
    "africa",
    "asia",
    "oceania",
  ];
  const labels: Record<Exclude<CoverageRegionId, "global" | "polar">, string> = {
    "north-america": "North America",
    "south-america": "South America",
    europe: "Europe",
    africa: "Africa",
    asia: "Asia",
    oceania: "Oceania",
  };
  for (const region of order) {
    const bounds = COVERAGE_REGIONS[region].bounds;
    if (
      latitudeDeg >= bounds.minLatitudeDeg &&
      latitudeDeg <= bounds.maxLatitudeDeg &&
      longitudeDeg >= bounds.minLongitudeDeg &&
      longitudeDeg <= bounds.maxLongitudeDeg
    ) {
      return labels[region];
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Pure draft editing helpers
// ---------------------------------------------------------------------------

function nextSatelliteName(design: EngineeringDesign): string {
  const names = new Set(design.satellites.map((satellite) => satellite.name));
  let index = design.satellites.length + 1;
  let name = `Design Satellite ${index.toString().padStart(2, "0")}`;
  while (names.has(name)) {
    index += 1;
    name = `Design Satellite ${index.toString().padStart(2, "0")}`;
  }
  return name;
}

/** Add one validated satellite using the existing satellite builder. Defaults spread phase/RAAN deterministically. */
export function addDesignSatellite(
  design: EngineeringDesign,
  options: { category?: SatelliteCategory; presetId?: string; name?: string } = {},
): { design: EngineeringDesign; satellite: SatelliteDefinition } {
  const existingIds = design.satellites.map((satellite) => satellite.id);
  const id = createSatelliteId(existingIds, "sat");
  const index = design.satellites.length;
  const configuration = createDefaultSatelliteConfiguration(design.epochUnixSeconds, {
    category: options.category,
    presetId: options.presetId,
    raanDeg: (index * 40) % 360,
    meanAnomalyDeg: (index * (360 / Math.max(3, Math.min(12, index + 1)))) % 360,
  });
  const definition = createConfiguredSatellite(id, {
    ...configuration,
    name: options.name?.trim() || nextSatelliteName(design),
  });
  return {
    design: cloneDesign({ ...design, satellites: [...design.satellites, definition] }),
    satellite: cloneSatelliteDefinition(definition),
  };
}

export function duplicateDesignSatellite(
  design: EngineeringDesign,
  satelliteId: string,
): { design: EngineeringDesign; satellite: SatelliteDefinition } {
  const source = design.satellites.find((satellite) => satellite.id === satelliteId);
  if (source === undefined) {
    throw new RangeError(`Satellite "${satelliteId}" does not exist in this design.`);
  }
  const existingIds = design.satellites.map((satellite) => satellite.id);
  const id = createSatelliteId(existingIds, "sat");
  const names = new Set(design.satellites.map((satellite) => satellite.name));
  let name = `${source.name} copy`;
  let suffix = 2;
  while (names.has(name)) {
    name = `${source.name} copy ${suffix}`;
    suffix += 1;
  }
  const definition = createConfiguredSatellite(id, {
    name,
    category: source.category,
    orbit: { ...source.orbit },
    communicationRangeMeters: source.communicationRangeMeters,
    communicationCapacityMbps: source.communicationCapacityMbps,
    powerCapacityWh: source.powerCapacityWh,
    powerConsumptionRateWatts: source.powerConsumptionRateWatts,
    powerGenerationRateWatts: source.powerGenerationRateWatts,
    operationalPowerThresholdWh: source.operationalPowerThresholdWh,
  });
  return {
    design: cloneDesign({ ...design, satellites: [...design.satellites, definition] }),
    satellite: cloneSatelliteDefinition(definition),
  };
}

export interface DesignSatellitePatch {
  name?: string;
  category?: SatelliteCategory;
  orbit?: OrbitalElements;
  communicationRangeMeters?: number;
  communicationCapacityMbps?: number;
  powerCapacityWh?: number;
  powerConsumptionRateWatts?: number;
  powerGenerationRateWatts?: number;
  operationalPowerThresholdWh?: number;
}

/**
 * Apply validated edits to one satellite. Non-orbit fields go through the
 * shared satellite validator; an orbit patch is validated as circular orbital
 * elements. Invalid input throws RangeError and the design is unchanged.
 */
export function updateDesignSatellite(
  design: EngineeringDesign,
  satelliteId: string,
  patch: DesignSatellitePatch,
): EngineeringDesign {
  const index = design.satellites.findIndex((satellite) => satellite.id === satelliteId);
  const source = design.satellites[index];
  if (source === undefined) {
    throw new RangeError(`Satellite "${satelliteId}" does not exist in this design.`);
  }
  let nextOrbit = source.orbit;
  if (patch.orbit !== undefined) {
    assertValidOrbitalElements(patch.orbit);
    if (patch.orbit.eccentricity !== 0) {
      throw new RangeError("Elliptical orbit propagation is not supported; eccentricity must be 0.");
    }
    nextOrbit = { ...patch.orbit };
  }
  const applied = applySatelliteChanges(source, {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.communicationRangeMeters !== undefined
      ? { communicationRangeMeters: patch.communicationRangeMeters }
      : {}),
    ...(patch.communicationCapacityMbps !== undefined
      ? { communicationCapacityMbps: patch.communicationCapacityMbps }
      : {}),
    ...(patch.powerCapacityWh !== undefined ? { powerCapacityWh: patch.powerCapacityWh } : {}),
    ...(patch.powerConsumptionRateWatts !== undefined
      ? { powerConsumptionRateWatts: patch.powerConsumptionRateWatts }
      : {}),
    ...(patch.powerGenerationRateWatts !== undefined
      ? { powerGenerationRateWatts: patch.powerGenerationRateWatts }
      : {}),
    ...(patch.operationalPowerThresholdWh !== undefined
      ? { operationalPowerThresholdWh: patch.operationalPowerThresholdWh }
      : {}),
  });
  const definition = createConfiguredSatellite(source.id, {
    name: applied.name,
    category: applied.category,
    orbit: nextOrbit,
    communicationRangeMeters: applied.communicationRangeMeters,
    communicationCapacityMbps: applied.communicationCapacityMbps,
    powerCapacityWh: applied.powerCapacityWh,
    powerConsumptionRateWatts: applied.powerConsumptionRateWatts,
    powerGenerationRateWatts: applied.powerGenerationRateWatts,
    operationalPowerThresholdWh: applied.operationalPowerThresholdWh,
  });
  const satellites = design.satellites.map((satellite) =>
    satellite.id === satelliteId ? definition : satellite,
  );
  return cloneDesign({ ...design, satellites });
}

export function removeDesignSatellite(
  design: EngineeringDesign,
  satelliteId: string,
): EngineeringDesign {
  return cloneDesign({
    ...design,
    satellites: design.satellites.filter((satellite) => satellite.id !== satelliteId),
  });
}

/** Apply an orbit preset to an existing satellite. Presets also work as starting points; any value remains editable. */
export function applyOrbitPresetToSatellite(
  design: EngineeringDesign,
  satelliteId: string,
  presetId: string,
): EngineeringDesign {
  const source = design.satellites.find((satellite) => satellite.id === satelliteId);
  if (source === undefined) {
    throw new RangeError(`Satellite "${satelliteId}" does not exist in this design.`);
  }
  const preset = DESIGN_ORBIT_PRESETS.find((entry) => entry.id === presetId);
  if (preset === undefined) {
    throw new RangeError(`Unknown orbit preset "${presetId}".`);
  }
  const orbit = createConfiguredCircularOrbit(source.orbit, {
    altitudeMeters: kmToMeters(preset.altitudeKm),
    inclinationRad: degToRad(preset.inclinationDeg),
    raanRad: source.orbit.raanRad,
    meanAnomalyAtEpochRad: source.orbit.meanAnomalyAtEpochRad,
  });
  return updateDesignSatellite(design, satelliteId, { orbit });
}

export function createDesignSatelliteOrbitFromFields(
  reference: OrbitalElements,
  fields: {
    altitudeKm: number;
    inclinationDeg: number;
    raanDeg: number;
    meanAnomalyDeg: number;
  },
): OrbitalElements {
  return createConfiguredCircularOrbit(reference, {
    altitudeMeters: kmToMeters(fields.altitudeKm),
    inclinationRad: degToRad(fields.inclinationDeg),
    raanRad: degToRad(fields.raanDeg),
    meanAnomalyAtEpochRad: degToRad(fields.meanAnomalyDeg),
  });
}

export function orbitDisplayValues(orbit: OrbitalElements): {
  altitudeKm: number;
  semiMajorAxisKm: number;
  inclinationDeg: number;
  raanDeg: number;
  meanAnomalyDeg: number;
  eccentricity: number;
  argumentOfPeriapsisDeg: number;
} {
  return {
    altitudeKm: orbitalRadiusToAltitudeMeters(orbit.semiMajorAxisMeters) / 1_000,
    semiMajorAxisKm: orbit.semiMajorAxisMeters / 1_000,
    inclinationDeg: radToDeg(orbit.inclinationRad),
    raanDeg: radToDeg(normalizeAngleRad(orbit.raanRad)),
    meanAnomalyDeg: radToDeg(normalizeAngleRad(orbit.meanAnomalyAtEpochRad)),
    eccentricity: orbit.eccentricity,
    argumentOfPeriapsisDeg: radToDeg(orbit.argumentOfPeriapsisRad),
  };
}

function nextDesignStationId(existingIds: readonly string[]): string {
  const used = new Set(existingIds);
  let index = 1;
  for (;;) {
    const candidate = `gs-design-${index.toString().padStart(2, "0")}`;
    if (!used.has(candidate)) return candidate;
    index += 1;
  }
}

function nextStationName(design: EngineeringDesign): string {
  const names = new Set(design.groundStations.map((station) => station.name));
  let index = design.groundStations.length + 1;
  let name = `Design Station ${index.toString().padStart(2, "0")}`;
  while (names.has(name)) {
    index += 1;
    name = `Design Station ${index.toString().padStart(2, "0")}`;
  }
  return name;
}

export function addDesignGroundStation(
  design: EngineeringDesign,
  input: {
    latitudeDeg: number;
    longitudeDeg: number;
    name?: string;
    region?: string;
    capacityMbps?: number;
    minElevationDeg?: number;
  },
): { design: EngineeringDesign; station: GroundStation } {
  const existingIds = design.groundStations.map((station) => station.id);
  const id = nextDesignStationId(existingIds);
  const name = input.name?.trim() || nextStationName(design);
  const inferredRegion = input.region ?? regionLabelFromCoordinates(input.latitudeDeg, input.longitudeDeg);
  const station = createConfiguredGroundStation(id, {
    name,
    latitudeRad: degToRad(input.latitudeDeg),
    longitudeRad: degToRad(input.longitudeDeg),
    altitudeMeters: 0,
    minimumElevationRad: degToRad(input.minElevationDeg ?? 10),
    communicationRangeMeters: kmToMeters(2_600),
    communicationCapacityMbps: input.capacityMbps ?? 800,
    ...(inferredRegion !== undefined ? { region: inferredRegion } : {}),
  });
  return {
    design: cloneDesign({ ...design, groundStations: [...design.groundStations, station] }),
    station: cloneGroundStationDefinition(station),
  };
}

export function duplicateDesignGroundStation(
  design: EngineeringDesign,
  stationId: string,
): { design: EngineeringDesign; station: GroundStation } {
  const source = design.groundStations.find((station) => station.id === stationId);
  if (source === undefined) {
    throw new RangeError(`Ground station "${stationId}" does not exist in this design.`);
  }
  const existingIds = design.groundStations.map((station) => station.id);
  const id = nextDesignStationId(existingIds);
  const names = new Set(design.groundStations.map((station) => station.name));
  let name = `${source.name} copy`;
  let suffix = 2;
  while (names.has(name)) {
    name = `${source.name} copy ${suffix}`;
    suffix += 1;
  }
  const station = createConfiguredGroundStation(id, {
    name,
    latitudeRad: source.latitudeRad,
    longitudeRad: source.longitudeRad,
    altitudeMeters: source.altitudeMeters,
    minimumElevationRad: source.minimumElevationRad,
    communicationRangeMeters: source.communicationRangeMeters,
    communicationCapacityMbps: source.communicationCapacityMbps,
    ...(source.region !== undefined ? { region: source.region } : {}),
    ...(source.country !== undefined ? { country: source.country } : {}),
  });
  return {
    design: cloneDesign({ ...design, groundStations: [...design.groundStations, station] }),
    station: cloneGroundStationDefinition(station),
  };
}

export interface DesignStationPatch extends GroundStationChanges {
  status?: OperationalStatus;
}

/** Apply validated edits to one ground station. Status is configured separately from runtime link fields. */
export function updateDesignGroundStation(
  design: EngineeringDesign,
  stationId: string,
  patch: DesignStationPatch,
): EngineeringDesign {
  const source = design.groundStations.find((station) => station.id === stationId);
  if (source === undefined) {
    throw new RangeError(`Ground station "${stationId}" does not exist in this design.`);
  }
  const { status, ...changes } = patch;
  if (status !== undefined && status !== "operational" && status !== "degraded" && status !== "offline") {
    throw new RangeError("Ground station status must be operational, degraded, or offline.");
  }
  const updated = applyGroundStationChanges(source, changes);
  const nextStation: GroundStation = status !== undefined ? { ...updated, status } : updated;
  return cloneDesign({
    ...design,
    groundStations: design.groundStations.map((station) =>
      station.id === stationId ? cloneGroundStationDefinition(nextStation) : station,
    ),
  });
}

export function removeDesignGroundStation(
  design: EngineeringDesign,
  stationId: string,
): EngineeringDesign {
  return cloneDesign({
    ...design,
    groundStations: design.groundStations.filter((station) => station.id !== stationId),
  });
}

/** True when a design has unsaved edits relative to the saved fingerprint. */
export function isDesignDirty(design: EngineeringDesign, savedFingerprint: string | null): boolean {
  if (savedFingerprint === null) return true;
  return designFingerprint(design) !== savedFingerprint;
}

/** Duplicate a design as a new unsaved draft with a deterministic id. */
export function duplicateEngineeringDesign(
  design: EngineeringDesign,
  existingIds: readonly string[],
  timestampIso: string,
): EngineeringDesign {
  const copy = cloneDesign(design);
  copy.id = uniqueDesignId(existingIds);
  copy.name = `${design.name} copy`;
  copy.createdAtIso = timestampIso;
  copy.updatedAtIso = timestampIso;
  copy.challengeId = null;
  return copy;
}
