/**
 * Maneuver configuration defaults and presentation helpers.
 */

import type { ConjunctionRecord, ManeuverConfig, ManeuverType } from "@/types/sustainability";

export const MANEUVER_TYPE_OPTIONS: readonly {
  value: ManeuverType;
  label: string;
  description: string;
}[] = [
  {
    value: "along-track",
    label: "Along-track Δv",
    description: "Accelerate or slow the object in its direction of travel. Changes semi-major axis and orbital timing.",
  },
  {
    value: "radial",
    label: "Radial Δv",
    description: "Push outward or inward along the local radius. Rotates the orbit and changes eccentricity.",
  },
  {
    value: "cross-track",
    label: "Cross-track Δv",
    description: "Push normal to the orbit plane. Changes inclination and RAAN geometry.",
  },
  {
    value: "combined-rtn",
    label: "Combined RTN Δv",
    description: "Apply radial, along-track and cross-track components together.",
  },
  {
    value: "element-adjustment",
    label: "Element adjustment",
    description: "Apply small instantaneous changes to osculating semi-major axis, eccentricity and inclination.",
  },
];

export const DEFAULT_MANEUVER_ASSUMPTIONS = {
  assumedWetMassKg: 500,
  assumedSpecificImpulseSeconds: 300,
  operationalDeltaVBudgetMps: 50,
} as const;

/**
 * Create a conservative default along-track maneuver before the closest
 * approach. The values are educational starting points only and must be
 * evaluated before use.
 */
export function createDefaultManeuverConfig(
  conjunction: ConjunctionRecord,
  targetObjectId: string,
): ManeuverConfig {
  const caTime = conjunction.closestApproachUnixSeconds;
  const startTime = conjunction.screeningStartUnixSeconds;
  const leadSeconds = Math.max(60, (caTime - startTime) / 12);
  const maneuverTime = Math.max(startTime, caTime - leadSeconds);
  return {
    conjunctionId: conjunction.id,
    targetObjectId,
    maneuverTimeUnixSeconds: maneuverTime,
    maneuverType: "along-track",
    deltaVAlongTrackMps: 0.5,
    deltaVRadialMps: 0,
    deltaVCrossTrackMps: 0,
    deltaSemiMajorAxisKm: 0,
    deltaEccentricity: 0,
    deltaInclinationDeg: 0,
    assumedWetMassKg: DEFAULT_MANEUVER_ASSUMPTIONS.assumedWetMassKg,
    assumedSpecificImpulseSeconds: DEFAULT_MANEUVER_ASSUMPTIONS.assumedSpecificImpulseSeconds,
    operationalDeltaVBudgetMps: DEFAULT_MANEUVER_ASSUMPTIONS.operationalDeltaVBudgetMps,
  };
}

export function maneuverTypeLabel(type: ManeuverType): string {
  return MANEUVER_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type;
}

export function deterministicManeuverId(config: ManeuverConfig): string {
  const targetSafe = config.targetObjectId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return [
    "maneuver",
    config.conjunctionId.replace(/[^a-zA-Z0-9_-]/g, "_"),
    targetSafe,
    Math.round(config.maneuverTimeUnixSeconds),
    config.maneuverType,
  ].join("-");
}
