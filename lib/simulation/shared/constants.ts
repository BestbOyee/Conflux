/**
 * Physical constants and simulation defaults.
 *
 * All physical values are in SI units. Sources and accuracy notes are in
 * docs/SIMULATION_MODELS.md.
 */

// --- Earth and astronomy -----------------------------------------------------

/** Earth's standard gravitational parameter, mu. m^3 / s^2. */
export const EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2 = 3.986004418e14;

/**
 * Mean Earth radius used by the spherical Earth model. Meters.
 * One scene unit in the 3D view represents this distance.
 */
export const EARTH_MEAN_RADIUS_METERS = 6_371_000;

/** Seconds per mean solar day (UT1-style day used by the GMST formula). */
export const SECONDS_PER_DAY = 86_400;

/** Unix time of J2000.0 (2000-01-01T12:00:00 UTC). Seconds. */
export const J2000_UNIX_SECONDS = 946_728_000;

/** GMST at J2000.0 from the IAU 1982 linear formula. Degrees. */
export const GMST_DEGREES_AT_J2000 = 280.46061837;

/** GMST rate from the IAU 1982 linear formula. Degrees per 86,400 s day. */
export const GMST_DEGREES_PER_DAY = 360.98564736629;

/** Earth sidereal rotation rate derived from the GMST rate. rad / s. */
export const EARTH_ROTATION_RATE_RAD_PER_SECOND =
  ((GMST_DEGREES_PER_DAY * Math.PI) / 180) / SECONDS_PER_DAY;

/** Time for one full Earth rotation. Seconds (~86,164.09 s). */
export const EARTH_SIDEREAL_DAY_SECONDS = (2 * Math.PI) / EARTH_ROTATION_RATE_RAD_PER_SECOND;

// --- Scene -------------------------------------------------------------------

/** Radius of the Earth mesh in scene units (1 unit = one mean Earth radius). */
export const SCENE_EARTH_RADIUS = 1;

// --- Simulation clock and configuration --------------------------------------

/** Default Unix time for simulation time t = 0: 2026-01-01T00:00:00Z. */
export const DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS = 1_767_225_600;

/** Identifier of the first simulation environment. */
export const DEFAULT_ENVIRONMENT_ID = "space-infrastructure";

/** Default fixed simulation timestep. Seconds. */
export const DEFAULT_SIMULATION_FIXED_STEP_SECONDS = 1;

/** Default time acceleration. Simulated seconds per real second. */
export const DEFAULT_SIMULATION_SPEED_MULTIPLIER = 60;

/** Speed presets offered in the interface. Simulated seconds per real second. */
export const SIMULATION_SPEED_OPTIONS = [1, 10, 60, 300, 1800] as const;

export type SimulationSpeedOption = (typeof SIMULATION_SPEED_OPTIONS)[number];

/** Largest time acceleration accepted by the clock. One day per real second. */
export const MAX_SIMULATION_SPEED_MULTIPLIER = 86_400;

/** Smallest and largest fixed step accepted by the clock. Seconds. */
export const MIN_SIMULATION_FIXED_STEP_SECONDS = 0.01;
export const MAX_SIMULATION_FIXED_STEP_SECONDS = 3_600;

/** Default and maximum accepted real-time delta per update. Seconds. */
export const DEFAULT_MAX_REAL_DELTA_SECONDS = 0.25;
export const MAX_REAL_DELTA_SECONDS = 5;

/** Default and maximum fixed steps processed in one real-time update. */
export const DEFAULT_MAX_STEPS_PER_ADVANCE = 1_000;
export const MAX_STEPS_PER_ADVANCE_LIMIT = 100_000;

/** Minimum allowed ground-station altitude relative to the spherical surface. Meters. */
export const MIN_GROUND_STATION_ALTITUDE_METERS = -1_000;
