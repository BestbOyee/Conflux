/**
 * Satellite definition construction, validation, and edits.
 *
 * UI forms and engine events share these helpers so satellite management is
 * validated in one place. Runtime fields (status, battery, ECI position and
 * velocity) are never accepted from user edits; the engine owns them.
 */

import { assertValidSatelliteDefinition } from "@/lib/simulation/shared/validation";
import type { OrbitalElements, SatelliteCategory, SatelliteDefinition } from "@/types/space";

/** Editable, non-orbit satellite parameters. Orbit edits use ORBIT_MODIFIED. */
export interface SatelliteChanges {
  name?: string;
  category?: SatelliteCategory;
  communicationRangeMeters?: number;
  communicationCapacityMbps?: number;
  powerCapacityWh?: number;
  powerConsumptionRateWatts?: number;
  powerGenerationRateWatts?: number;
  operationalPowerThresholdWh?: number;
}

/** Validated configuration for a new satellite. */
export interface SatelliteConfiguration {
  name: string;
  category: SatelliteCategory;
  orbit: OrbitalElements;
  communicationRangeMeters: number;
  communicationCapacityMbps: number;
  powerCapacityWh: number;
  powerConsumptionRateWatts: number;
  powerGenerationRateWatts: number;
  operationalPowerThresholdWh: number;
}

const SATELLITE_CATEGORIES: readonly SatelliteCategory[] = [
  "communication",
  "navigation",
  "earth-observation",
  "weather",
  "scientific-research",
];

function requireNonEmpty(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError(`${label} must be a non-empty string.`);
  }
  return value.trim();
}

function requireFinitePositive(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive finite number.`);
  }
  return value;
}

function requireFiniteNonNegative(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a finite non-negative number.`);
  }
  return value;
}

function validateConfiguration(configuration: SatelliteConfiguration): SatelliteConfiguration {
  if (typeof configuration !== "object" || configuration === null) {
    throw new RangeError("Satellite configuration must be an object.");
  }
  if (!SATELLITE_CATEGORIES.includes(configuration.category)) {
    throw new RangeError("Satellite category is not supported.");
  }
  const orbit = configuration.orbit;
  if (typeof orbit !== "object" || orbit === null) {
    throw new RangeError("Satellite orbit must be an object.");
  }
  return {
    name: requireNonEmpty(configuration.name, "Satellite name"),
    category: configuration.category,
    orbit: { ...orbit },
    communicationRangeMeters: requireFinitePositive(
      configuration.communicationRangeMeters,
      "Communication range",
    ),
    communicationCapacityMbps: requireFinitePositive(
      configuration.communicationCapacityMbps,
      "Communication capacity",
    ),
    powerCapacityWh: requireFinitePositive(configuration.powerCapacityWh, "Battery capacity"),
    powerConsumptionRateWatts: requireFinitePositive(
      configuration.powerConsumptionRateWatts,
      "Power consumption",
    ),
    powerGenerationRateWatts: requireFiniteNonNegative(
      configuration.powerGenerationRateWatts,
      "Power generation",
    ),
    operationalPowerThresholdWh: requireFiniteNonNegative(
      configuration.operationalPowerThresholdWh,
      "Operational power threshold",
    ),
  };
}

/** Build a validated satellite definition. Runtime state starts in the engine. */
export function createConfiguredSatellite(
  id: string,
  configuration: SatelliteConfiguration,
): SatelliteDefinition {
  const normalizedId = requireNonEmpty(id, "Satellite id");
  const validated = validateConfiguration(configuration);
  const satellite: SatelliteDefinition = {
    id: normalizedId,
    name: validated.name,
    category: validated.category,
    orbit: validated.orbit,
    communicationRangeMeters: validated.communicationRangeMeters,
    communicationCapacityMbps: validated.communicationCapacityMbps,
    powerCapacityWh: validated.powerCapacityWh,
    powerConsumptionRateWatts: validated.powerConsumptionRateWatts,
    powerGenerationRateWatts: validated.powerGenerationRateWatts,
    operationalPowerThresholdWh: validated.operationalPowerThresholdWh,
  };
  assertValidSatelliteDefinition(satellite);
  return satellite;
}

/** Generate the next unused `sat-NN` id for a constellation. */
export function createSatelliteId(
  existingIds: readonly string[],
  prefix = "sat",
): string {
  const existing = new Set(existingIds);
  let index = 1;
  let candidate = `${prefix}-${index.toString().padStart(2, "0")}`;
  while (existing.has(candidate)) {
    index += 1;
    candidate = `${prefix}-${index.toString().padStart(2, "0")}`;
  }
  return candidate;
}

/**
 * Apply editable parameter changes to an existing satellite definition or
 * runtime satellite. Id, orbit, runtime status, battery, and kinematics are
 * preserved. Invalid values throw RangeError; nothing is clamped.
 */
export function applySatelliteChanges<T extends SatelliteDefinition>(
  satellite: T,
  changes: SatelliteChanges,
): T {
  if (typeof changes !== "object" || changes === null || Array.isArray(changes)) {
    throw new RangeError("Satellite changes must be an object.");
  }
  const merged = createConfiguredSatellite(satellite.id, {
    name: changes.name !== undefined ? changes.name : satellite.name,
    category: changes.category !== undefined ? changes.category : satellite.category,
    orbit: satellite.orbit,
    communicationRangeMeters:
      changes.communicationRangeMeters !== undefined
        ? changes.communicationRangeMeters
        : satellite.communicationRangeMeters,
    communicationCapacityMbps:
      changes.communicationCapacityMbps !== undefined
        ? changes.communicationCapacityMbps
        : satellite.communicationCapacityMbps,
    powerCapacityWh:
      changes.powerCapacityWh !== undefined ? changes.powerCapacityWh : satellite.powerCapacityWh,
    powerConsumptionRateWatts:
      changes.powerConsumptionRateWatts !== undefined
        ? changes.powerConsumptionRateWatts
        : satellite.powerConsumptionRateWatts,
    powerGenerationRateWatts:
      changes.powerGenerationRateWatts !== undefined
        ? changes.powerGenerationRateWatts
        : satellite.powerGenerationRateWatts,
    operationalPowerThresholdWh:
      changes.operationalPowerThresholdWh !== undefined
        ? changes.operationalPowerThresholdWh
        : satellite.operationalPowerThresholdWh,
  });
  return { ...satellite, ...merged, orbit: { ...satellite.orbit } };
}

/** True when a value looks like a satellite definition payload. */
export function isValidSatelliteDefinitionPayload(value: unknown): value is SatelliteDefinition {
  try {
    assertValidSatelliteDefinition(value as SatelliteDefinition);
    return true;
  } catch {
    return false;
  }
}
