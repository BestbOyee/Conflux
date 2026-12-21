/**
 * Demonstration constellation — the Phase 2 orbital-motion scenario.
 *
 * This is a clearly labeled demonstration, not one of the three predefined
 * experiments (those arrive in Phase 5). It gives the orbital engine and the 3D
 * scene realistic multi-plane content with visible differences in orbital
 * behavior.
 *
 * Configuration:
 * - 12 satellites in 3 circular planes, 4 satellites per plane.
 * - Each plane has its own altitude, inclination, and satellite category:
 *   - Plane 1: 1,200 km, 53 deg inclination, RAAN 15 deg, communication.
 *   - Plane 2: 700 km, 98 deg inclination, RAAN 75 deg, earth observation.
 *   - Plane 3: 1,800 km, 28.5 deg inclination, RAAN 135 deg, weather.
 * - Satellites in the same plane share one orbital ring and differ in phase.
 *
 * Determinism: the same seed and epoch always produce identical definitions.
 * The seed controls each plane's phase offset and a small phase jitter per
 * satellite (the orbit geometry stays fixed).
 */

import {
  DEFAULT_SATELLITE_OPERATIONAL_POWER_THRESHOLD_WH,
  DEFAULT_SATELLITE_POWER_CONSUMPTION_WATTS,
  DEFAULT_SATELLITE_POWER_GENERATION_WATTS,
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
} from "@/lib/simulation/shared/constants";
import { createSeededRandom } from "@/lib/simulation/shared/random";
import { degToRad, kmToMeters, normalizeAngleRad } from "@/lib/simulation/shared/units";
import { altitudeToOrbitalRadiusMeters } from "@/lib/simulation/space/orbitalMechanics";
import type { ScenarioDefinition } from "@/types/scenarios";
import type { SatelliteCategory, SatelliteDefinition } from "@/types/space";

export const DEMONSTRATION_SCENARIO_ID = "demonstration-constellation";
export const DEMONSTRATION_SCENARIO_NAME = "Demonstration Constellation";
export const DEMONSTRATION_SEED = 20_260_101;

export const DEMONSTRATION_SATELLITES_PER_PLANE = 4;

/** RAAN of the first plane. Later planes follow at 60 deg steps. */
export const DEMONSTRATION_BASE_RAAN_RAD = degToRad(15);
export const DEMONSTRATION_RAAN_STEP_RAD = Math.PI / 3;

export interface DemonstrationPlane {
  /** Circular altitude above the spherical Earth. Meters. */
  altitudeMeters: number;
  /** Inclination to the equatorial plane. Radians. */
  inclinationRad: number;
  /** Right ascension of the ascending node. Radians. */
  raanRad: number;
  /** Satellite category shared by the satellites in this plane. */
  category: SatelliteCategory;
}

/**
 * The three demonstration orbital planes. They deliberately differ in
 * altitude, inclination, RAAN, and category so the scene shows distinct
 * periods, ground tracks, and orbital shells.
 */
export const DEMONSTRATION_PLANES: readonly DemonstrationPlane[] = [
  {
    altitudeMeters: kmToMeters(1_200),
    inclinationRad: degToRad(53),
    raanRad: normalizeAngleRad(DEMONSTRATION_BASE_RAAN_RAD),
    category: "communication",
  },
  {
    altitudeMeters: kmToMeters(700),
    inclinationRad: degToRad(98),
    raanRad: normalizeAngleRad(DEMONSTRATION_BASE_RAAN_RAD + DEMONSTRATION_RAAN_STEP_RAD),
    category: "earth-observation",
  },
  {
    altitudeMeters: kmToMeters(1_800),
    inclinationRad: degToRad(28.5),
    raanRad: normalizeAngleRad(DEMONSTRATION_BASE_RAAN_RAD + 2 * DEMONSTRATION_RAAN_STEP_RAD),
    category: "weather",
  },
];

export const DEMONSTRATION_PLANE_COUNT = DEMONSTRATION_PLANES.length;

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

  for (const plane of DEMONSTRATION_PLANES) {
    const planePhaseOffsetRad = random() * PHASE_SLOT_STEP_RAD;
    const semiMajorAxisMeters = altitudeToOrbitalRadiusMeters(plane.altitudeMeters);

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
        category: plane.category,
        orbit: {
          semiMajorAxisMeters,
          eccentricity: 0,
          inclinationRad: plane.inclinationRad,
          raanRad: plane.raanRad,
          argumentOfPeriapsisRad: 0,
          meanAnomalyAtEpochRad,
          epochUnixSeconds,
        },
        communicationRangeMeters: SAT_COMMUNICATION_RANGE_METERS,
        communicationCapacityMbps: SAT_COMMUNICATION_CAPACITY_MBPS,
        powerCapacityWh: SAT_POWER_CAPACITY_WH,
        powerConsumptionRateWatts: DEFAULT_SATELLITE_POWER_CONSUMPTION_WATTS,
        powerGenerationRateWatts: DEFAULT_SATELLITE_POWER_GENERATION_WATTS,
        operationalPowerThresholdWh: DEFAULT_SATELLITE_OPERATIONAL_POWER_THRESHOLD_WH,
      });
    }
  }

  return {
    id: DEMONSTRATION_SCENARIO_ID,
    name: DEMONSTRATION_SCENARIO_NAME,
    description:
      "A 12-satellite demonstration constellation in three circular orbital planes " +
      "(four satellites per plane) with different altitudes, inclinations, RAAN, and " +
      "categories. Used to exercise two-body propagation and 3D rendering; it is not " +
      "one of the predefined experiments.",
    seed,
    satellites,
    groundStations: [],
  };
}
