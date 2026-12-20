/**
 * Demonstration constellation — the Phase 2 orbital-motion scenario.
 *
 * This is a clearly labeled demonstration, not one of the three predefined
 * experiments (those arrive in Phase 5). It gives the orbital engine and the 3D
 * scene a realistic multi-plane constellation to exercise.
 *
 * Configuration:
 * - 12 satellites in 3 inclined planes, 4 satellites per plane.
 * - Circular orbits at 1,200 km altitude, 53 deg inclination.
 * - Planes are spaced 60 deg in RAAN.
 *
 * Determinism: the same seed and epoch always produce identical definitions.
 * The seed controls each plane's phase offset and a small phase jitter per
 * satellite (the RAAN spacing and orbit geometry stay fixed).
 */

import {
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  EARTH_MEAN_RADIUS_METERS,
} from "@/lib/simulation/shared/constants";
import { createSeededRandom } from "@/lib/simulation/shared/random";
import { degToRad, kmToMeters, normalizeAngleRad } from "@/lib/simulation/shared/units";
import type { ScenarioDefinition } from "@/types/scenarios";
import type { SatelliteDefinition } from "@/types/space";

export const DEMONSTRATION_SCENARIO_ID = "demonstration-constellation";
export const DEMONSTRATION_SCENARIO_NAME = "Demonstration Constellation";
export const DEMONSTRATION_SEED = 20_260_101;

export const DEMONSTRATION_PLANE_COUNT = 3;
export const DEMONSTRATION_SATELLITES_PER_PLANE = 4;
export const DEMONSTRATION_ALTITUDE_METERS = kmToMeters(1_200);
export const DEMONSTRATION_INCLINATION_RAD = degToRad(53);

/** RAAN of the first plane. Other planes follow at 60 deg steps. */
export const DEMONSTRATION_BASE_RAAN_RAD = degToRad(15);
export const DEMONSTRATION_RAAN_STEP_RAD = Math.PI / 3;

const PHASE_SLOT_STEP_RAD = (2 * Math.PI) / DEMONSTRATION_SATELLITES_PER_PLANE;

const SAT_COMMUNICATION_RANGE_METERS = kmToMeters(5_000);
const SAT_COMMUNICATION_CAPACITY_MBPS = 1_000;
const SAT_POWER_CAPACITY_WH = 5_000;

export interface DemonstrationScenarioOptions {
  epochUnixSeconds?: number;
  seed?: number;
}

/**
 * Build the demonstration constellation from an explicit seed and epoch.
 * Satellites are defined in orbital elements only; their runtime positions and
 * velocities are computed by the simulation engine.
 */
export function createDemonstrationScenario(
  options: DemonstrationScenarioOptions = {},
): ScenarioDefinition {
  const epochUnixSeconds = options.epochUnixSeconds ?? DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS;
  const seed = options.seed ?? DEMONSTRATION_SEED;
  const random = createSeededRandom(seed);

  const satellites: SatelliteDefinition[] = [];
  let satelliteNumber = 0;

  for (let planeIndex = 0; planeIndex < DEMONSTRATION_PLANE_COUNT; planeIndex += 1) {
    const raanRad = normalizeAngleRad(
      DEMONSTRATION_BASE_RAAN_RAD + planeIndex * DEMONSTRATION_RAAN_STEP_RAD,
    );
    const planePhaseOffsetRad = random() * PHASE_SLOT_STEP_RAD;

    for (let slot = 0; slot < DEMONSTRATION_SATELLITES_PER_PLANE; slot += 1) {
      satelliteNumber += 1;
      const phaseJitterRad = (random() - 0.5) * degToRad(6);
      const meanAnomalyAtEpochRad = normalizeAngleRad(
        planePhaseOffsetRad + slot * PHASE_SLOT_STEP_RAD + phaseJitterRad,
      );
      const label = satelliteNumber.toString().padStart(2, "0");

      satellites.push({
        id: `demo-sat-${label}`,
        name: `AURORA-${label}`,
        category: "communication",
        orbit: {
          semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS + DEMONSTRATION_ALTITUDE_METERS,
          eccentricity: 0,
          inclinationRad: DEMONSTRATION_INCLINATION_RAD,
          raanRad,
          argumentOfPeriapsisRad: 0,
          meanAnomalyAtEpochRad,
          epochUnixSeconds,
        },
        communicationRangeMeters: SAT_COMMUNICATION_RANGE_METERS,
        communicationCapacityMbps: SAT_COMMUNICATION_CAPACITY_MBPS,
        powerCapacityWh: SAT_POWER_CAPACITY_WH,
      });
    }
  }

  return {
    id: DEMONSTRATION_SCENARIO_ID,
    name: DEMONSTRATION_SCENARIO_NAME,
    description:
      "A 12-satellite demonstration constellation in three inclined circular orbital planes " +
      "(four satellites per plane at 1,200 km altitude). Used to exercise two-body propagation " +
      "and 3D rendering; it is not one of the predefined experiments.",
    seed,
    satellites,
    groundStations: [],
  };
}
