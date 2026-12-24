/**
 * Registry of hypothetical Digital Twin assumptions. Every value here is an
 * ASSUMED, illustrative parameter supplied for simulation. None is inferred
 * from public orbital data or presented as real satellite capability.
 */

import type { DigitalTwinAssumptions } from "@/types/realWorld";

export interface AssumptionDefinition {
  key: keyof DigitalTwinAssumptions;
  label: string;
  unit: string;
  description: string;
  labelKind: "ASSUMED";
  min: number;
  max: number;
  step: number;
  defaultValue: number | boolean | string;
}

export const DEFAULT_DIGITAL_TWIN_ASSUMPTIONS: Readonly<DigitalTwinAssumptions> = Object.freeze({
  communicationCapacityMbps: 500,
  communicationRangeKm: 3_000,
  powerCapacityWh: 400,
  powerConsumptionWatts: 120,
  powerGenerationWatts: 180,
  operationalPowerThresholdWh: 60,
  stationCapacityMbps: 800,
  stationRangeKm: 3_000,
  stationMinimumElevationDeg: 10,
  interSatelliteLinksEnabled: true,
  satelliteStatus: "operational",
});

export const DIGITAL_TWIN_ASSUMPTION_DEFINITIONS: readonly AssumptionDefinition[] = [
  {
    key: "communicationCapacityMbps",
    label: "Satellite communication capacity",
    unit: "Mbps per link",
    description: "Hypothetical maximum data rate for each simulated real-satellite node. Not sourced from satellite operators.",
    labelKind: "ASSUMED",
    min: 1,
    max: 100_000,
    step: 10,
    defaultValue: DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.communicationCapacityMbps,
  },
  {
    key: "communicationRangeKm",
    label: "Satellite communication range",
    unit: "km",
    description: "Hypothetical maximum line-of-sight link distance. Geometry also checks Earth obstruction and elevation.",
    labelKind: "ASSUMED",
    min: 100,
    max: 100_000,
    step: 100,
    defaultValue: DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.communicationRangeKm,
  },
  {
    key: "powerCapacityWh",
    label: "Satellite battery capacity",
    unit: "Wh",
    description: "Hypothetical battery energy capacity in the existing CONFLUX power model.",
    labelKind: "ASSUMED",
    min: 1,
    max: 100_000,
    step: 10,
    defaultValue: DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.powerCapacityWh,
  },
  {
    key: "powerConsumptionWatts",
    label: "Satellite power consumption",
    unit: "W",
    description: "Hypothetical continuous power draw for each simulated satellite.",
    labelKind: "ASSUMED",
    min: 1,
    max: 100_000,
    step: 5,
    defaultValue: DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.powerConsumptionWatts,
  },
  {
    key: "powerGenerationWatts",
    label: "Satellite power generation",
    unit: "W",
    description: "Hypothetical continuous power generation (for example solar input).",
    labelKind: "ASSUMED",
    min: 0,
    max: 200_000,
    step: 5,
    defaultValue: DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.powerGenerationWatts,
  },
  {
    key: "operationalPowerThresholdWh",
    label: "Operational power threshold",
    unit: "Wh",
    description: "Below this hypothetical battery level the satellite becomes unavailable in the simulation.",
    labelKind: "ASSUMED",
    min: 0,
    max: 100_000,
    step: 5,
    defaultValue: DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.operationalPowerThresholdWh,
  },
  {
    key: "stationCapacityMbps",
    label: "Ground station capacity",
    unit: "Mbps per link",
    description: "Hypothetical capacity for each hypothetical ground station.",
    labelKind: "ASSUMED",
    min: 1,
    max: 100_000,
    step: 10,
    defaultValue: DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.stationCapacityMbps,
  },
  {
    key: "stationRangeKm",
    label: "Ground station range",
    unit: "km",
    description: "Hypothetical maximum station-to-satellite link distance.",
    labelKind: "ASSUMED",
    min: 1,
    max: 100_000,
    step: 100,
    defaultValue: DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.stationRangeKm,
  },
  {
    key: "stationMinimumElevationDeg",
    label: "Station minimum elevation",
    unit: "degrees",
    description: "Hypothetical minimum satellite elevation for a station link.",
    labelKind: "ASSUMED",
    min: 0,
    max: 90,
    step: 1,
    defaultValue: DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.stationMinimumElevationDeg,
  },
];

export const DIGITAL_TWIN_ASSUMPTION_NOTE =
  "All communication, power, station and availability parameters are hypothetical ASSUMED values for simulation. They are not satellite specifications. The initial 'operational' status is a simulation assumption and says nothing about a real satellite's actual health.";

export function validateDigitalTwinAssumptions(assumptions: DigitalTwinAssumptions): string[] {
  const issues: string[] = [];
  for (const definition of DIGITAL_TWIN_ASSUMPTION_DEFINITIONS) {
    const value = assumptions[definition.key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      issues.push(`${definition.label} must be a finite number.`);
      continue;
    }
    if (value < definition.min || value > definition.max) {
      issues.push(`${definition.label} must be between ${definition.min} and ${definition.max} ${definition.unit}.`);
    }
  }
  if (assumptions.operationalPowerThresholdWh > assumptions.powerCapacityWh) {
    issues.push("Operational power threshold cannot exceed battery capacity.");
  }
  if (typeof assumptions.interSatelliteLinksEnabled !== "boolean") {
    issues.push("Inter-satellite links toggle must be boolean.");
  }
  if (assumptions.satelliteStatus !== "operational") {
    issues.push("Digital Twin satellites start in the assumed 'operational' simulation state only.");
  }
  return issues;
}

export function sanitizeDigitalTwinAssumptions(partial: Partial<DigitalTwinAssumptions>): DigitalTwinAssumptions {
  const merged: DigitalTwinAssumptions = { ...DEFAULT_DIGITAL_TWIN_ASSUMPTIONS, ...partial };
  return merged;
}

export function assumptionSourceLabel(): "ASSUMED" {
  return "ASSUMED";
}
