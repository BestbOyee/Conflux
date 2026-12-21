/**
 * Space-infrastructure domain model.
 *
 * Unit convention: every physical quantity is in SI base units (meters, seconds,
 * radians) unless the field name carries an explicit unit suffix such as
 * `...Deg` or `...Mbps`. Angles are radians. No field is ever in kilometers
 * unless its name says so.
 */

/** Three-component vector. Units depend on the owning field (m, m/s, ...). */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type SatelliteCategory =
  | "communication"
  | "navigation"
  | "earth-observation"
  | "weather"
  | "scientific-research";

/**
 * Runtime health of a satellite or ground station.
 *
 * - `operational`: healthy and available to the network.
 * - `degraded`: still available, but with reduced capability.
 * - `offline`: failed, disabled, or without operational power. It takes no
 *   part in links. The event history records the cause.
 */
export type OperationalStatus = "operational" | "degraded" | "offline";

/**
 * Keplerian orbital elements.
 *
 * The elements describe an orbit valid at `epochUnixSeconds`. The engine
 * propagates from that epoch using the two-body model. Circular orbits use
 * `eccentricity = 0`. Elliptical orbits (`0 < eccentricity < 1`) are not
 * supported yet: propagation rejects them with a RangeError until a Kepler
 * solver is added.
 */
export interface OrbitalElements {
  /** Semi-major axis, measured from Earth's center. Meters. */
  semiMajorAxisMeters: number;
  /** Eccentricity, dimensionless. `0` is a circular orbit. */
  eccentricity: number;
  /** Inclination to the equatorial plane. Radians. */
  inclinationRad: number;
  /** Right ascension of the ascending node. Radians. */
  raanRad: number;
  /** Argument of periapsis. Radians. Undefined for circular orbits. */
  argumentOfPeriapsisRad: number;
  /** Mean anomaly at the orbital epoch. Radians. */
  meanAnomalyAtEpochRad: number;
  /** Unix time (seconds) at which these elements are defined. */
  epochUnixSeconds: number;
}

/**
 * Static definition of a satellite.
 *
 * Scenario files and the infrastructure editor store definitions. The engine
 * turns them into `Satellite` runtime state with derived position and velocity.
 */
export interface SatelliteDefinition {
  id: string;
  name: string;
  category: SatelliteCategory;
  orbit: OrbitalElements;
  /** Maximum line-of-sight link distance. Meters. */
  communicationRangeMeters: number;
  /** Maximum data rate the satellite can carry on one link. Megabits per second. */
  communicationCapacityMbps: number;
  /** Usable battery energy capacity. Watt-hours. Simplified energy budget. */
  powerCapacityWh: number;
  /** Continuous power draw while the satellite is available. Watts. */
  powerConsumptionRateWatts: number;
  /** Continuous power generation assumption (for example solar input). Watts. */
  powerGenerationRateWatts: number;
  /** Power level below which the satellite becomes unavailable. Watt-hours. */
  operationalPowerThresholdWh: number;
}

/**
 * Runtime satellite state. Kinematic fields are always derived by the
 * simulation engine from the orbit and simulation time; they are never set by
 * UI components.
 */
export interface Satellite extends SatelliteDefinition {
  status: OperationalStatus;
  /** Remaining battery energy. Watt-hours. Simplified energy budget. */
  currentPowerWh: number;
  /** Position in the Earth-centered inertial (ECI) frame. Meters. */
  positionEciMeters: Vec3;
  /** Velocity in the Earth-centered inertial (ECI) frame. Meters per second. */
  velocityEciMetersPerSecond: Vec3;
}

export interface GroundStation {
  id: string;
  name: string;
  /** Geodetic latitude, positive north. Radians, in [-pi/2, pi/2]. */
  latitudeRad: number;
  /** Longitude, positive east. Radians. Wrapped to [-pi, pi) by convention. */
  longitudeRad: number;
  /** Height above the spherical Earth surface. Meters. */
  altitudeMeters: number;
  /** Minimum elevation above the local horizon for a usable link. Radians. */
  minimumElevationRad: number;
  /** Maximum line-of-sight link distance. Meters. */
  communicationRangeMeters: number;
  /** Maximum data rate the station can carry on one link. Megabits per second. */
  communicationCapacityMbps: number;
  status: OperationalStatus;
  /** Optional geographic region metadata for display (for example "Europe"). */
  region?: string;
  /** Optional country metadata for display. */
  country?: string;
  /**
   * Satellite ids currently above the station's minimum elevation with a clear
   * line of sight and operational endpoints. Includes satellites within range
   * and geometrically visible satellites beyond range. Derived by the engine.
   */
  visibleSatelliteIds: string[];
  /** Ids of active communication links incident to this station. Derived by the engine. */
  activeLinkIds: string[];
}

/** Editable ground-station parameters. Runtime fields are derived by the engine. */
export type GroundStationChanges = Partial<
  Pick<
    GroundStation,
    | "name"
    | "latitudeRad"
    | "longitudeRad"
    | "altitudeMeters"
    | "minimumElevationRad"
    | "communicationRangeMeters"
    | "communicationCapacityMbps"
    | "region"
    | "country"
  >
>;
