/**
 * Simplified satellite power model (Phase 4).
 *
 * Each available satellite has a battery capacity, a continuous consumption
 * rate, a continuous generation rate, and an operational power threshold, all
 * in Wh or W. Energy changes with simulated time:
 *
 *   currentPowerWh += (generationWatts - consumptionWatts) * dtSeconds / 3600
 *
 * The result is clamped to [0, powerCapacityWh]. A satellite becomes
 * unavailable when its battery is below `operationalPowerThresholdWh`.
 * Offline satellites neither consume nor generate power in this simplified
 * model. Power values are deterministic model assumptions, not spacecraft
 * electrical engineering.
 */

import {
  assertFiniteNonNegative,
  assertFinitePositive,
  assertFiniteWithin,
} from "@/lib/simulation/shared/validation";
import type { Satellite } from "@/types/space";

/** Net battery change rate. Positive means charging, negative means draining. Watts. */
export function satelliteNetPowerRateWatts(satellite: Satellite): number {
  return satellite.powerGenerationRateWatts - satellite.powerConsumptionRateWatts;
}

/** True when stored energy is below the satellite's operational threshold. */
export function isBelowOperationalPowerThreshold(
  satellite: Satellite,
  powerWh: number = satellite.currentPowerWh,
): boolean {
  return powerWh < satellite.operationalPowerThresholdWh;
}

/** Clamp energy to the physical battery bounds. */
export function clampSatellitePowerWh(satellite: Satellite, powerWh: number): number {
  return Math.max(0, Math.min(satellite.powerCapacityWh, powerWh));
}

/**
 * Advance one satellite's power by `dtSeconds` of simulated time. Offline
 * satellites keep their current energy. Returns a new object; the input is
 * never mutated.
 */
export function advanceSatellitePower(satellite: Satellite, dtSeconds: number): Satellite {
  assertFinitePositive(dtSeconds, "dtSeconds");
  if (satellite.status === "offline") {
    return satellite;
  }
  const deltaWh = (satelliteNetPowerRateWatts(satellite) * dtSeconds) / 3600;
  const currentPowerWh = clampSatellitePowerWh(satellite, satellite.currentPowerWh + deltaWh);
  if (currentPowerWh === satellite.currentPowerWh) {
    return satellite;
  }
  return { ...satellite, currentPowerWh };
}

/**
 * Set a satellite's battery energy with validation. Values outside
 * [0, powerCapacityWh] throw RangeError; nothing is clamped silently here.
 */
export function withSatellitePowerWh(satellite: Satellite, powerWh: number): Satellite {
  assertFiniteNonNegative(powerWh, "powerWh");
  assertFiniteWithin(powerWh, 0, satellite.powerCapacityWh, "powerWh");
  return { ...satellite, currentPowerWh: powerWh };
}

/** Energy consumed in one second at the configured consumption rate. Wh. */
export function powerConsumptionPerSecondWh(satellite: Satellite): number {
  return satellite.powerConsumptionRateWatts / 3600;
}

/** Energy generated in one second at the configured generation rate. Wh. */
export function powerGenerationPerSecondWh(satellite: Satellite): number {
  return satellite.powerGenerationRateWatts / 3600;
}
