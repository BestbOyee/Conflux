/**
 * Ground-station definitions, validation, configuration edits, and positions.
 *
 * Geographic latitude, longitude, and elevation are the authoritative location
 * representation. Positions are derived with the shared transforms in
 * `coordinateTransforms.ts`:
 *
 * - ECEF: spherical geodetic → ECEF (`geodeticToEcef`).
 * - ECI: ECEF rotated by Greenwich Mean Sidereal Time at the simulated time
 *   (`geodeticToEci`). Earth rotation is therefore included whenever a station
 *   is compared with an inertial satellite position.
 *
 * The local outward unit vector on the spherical Earth is radial, so it equals
 * the normalized station ECI position. No separate coordinate convention is
 * introduced here.
 */

import {
  MAX_GROUND_STATION_ALTITUDE_METERS,
  MAX_GROUND_STATION_CAPACITY_MBPS,
  MAX_GROUND_STATION_RANGE_METERS,
  MIN_GROUND_STATION_ALTITUDE_METERS,
  MIN_GROUND_STATION_RANGE_METERS,
} from "@/lib/simulation/shared/constants";
import { wrapLongitudeRad } from "@/lib/simulation/shared/units";
import {
  assertFiniteNumber,
  assertFinitePositive,
  assertFiniteWithin,
} from "@/lib/simulation/shared/validation";
import { geodeticToEcef, geodeticToEci } from "./coordinateTransforms";
import type { GroundStation, GroundStationChanges, Vec3 } from "@/types/space";

/** Editable parameters of a ground station. Units are SI (rad, m, Mbps). */
export interface GroundStationConfiguration {
  name: string;
  latitudeRad: number;
  longitudeRad: number;
  altitudeMeters: number;
  minimumElevationRad: number;
  communicationRangeMeters: number;
  communicationCapacityMbps: number;
  region?: string;
  country?: string;
}

function normalizeOptionalLabel(value: string | undefined, label: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new RangeError(`${label} must be a string when provided.`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function validateConfiguration(configuration: GroundStationConfiguration): GroundStationConfiguration {
  if (typeof configuration.name !== "string" || configuration.name.trim().length === 0) {
    throw new RangeError("Ground station name must be a non-empty string.");
  }

  assertFiniteNumber(configuration.latitudeRad, "latitudeRad");
  if (configuration.latitudeRad < -Math.PI / 2 || configuration.latitudeRad > Math.PI / 2) {
    throw new RangeError("Latitude must be between -90 and 90 degrees.");
  }

  assertFiniteNumber(configuration.longitudeRad, "longitudeRad");

  assertFiniteWithin(
    configuration.altitudeMeters,
    MIN_GROUND_STATION_ALTITUDE_METERS,
    MAX_GROUND_STATION_ALTITUDE_METERS,
    "Ground station elevation",
  );

  assertFiniteNumber(configuration.minimumElevationRad, "minimumElevationRad");
  if (configuration.minimumElevationRad < 0 || configuration.minimumElevationRad > Math.PI / 2) {
    throw new RangeError("Minimum elevation must be between 0 and 90 degrees.");
  }

  assertFiniteWithin(
    configuration.communicationRangeMeters,
    MIN_GROUND_STATION_RANGE_METERS,
    MAX_GROUND_STATION_RANGE_METERS,
    "Ground station range",
  );
  assertFinitePositive(configuration.communicationCapacityMbps, "communicationCapacityMbps");
  if (configuration.communicationCapacityMbps > MAX_GROUND_STATION_CAPACITY_MBPS) {
    throw new RangeError(
      `Ground station capacity must be at most ${MAX_GROUND_STATION_CAPACITY_MBPS.toLocaleString("en-US")} Mbps.`,
    );
  }

  return {
    name: configuration.name.trim(),
    latitudeRad: configuration.latitudeRad,
    longitudeRad: wrapLongitudeRad(configuration.longitudeRad),
    altitudeMeters: configuration.altitudeMeters,
    minimumElevationRad: configuration.minimumElevationRad,
    communicationRangeMeters: configuration.communicationRangeMeters,
    communicationCapacityMbps: configuration.communicationCapacityMbps,
    region: normalizeOptionalLabel(configuration.region, "region"),
    country: normalizeOptionalLabel(configuration.country, "country"),
  };
}

/**
 * Build a validated operational ground station. Runtime fields start empty;
 * the network engine fills visible satellites and active links on each update.
 */
export function createConfiguredGroundStation(
  id: string,
  configuration: GroundStationConfiguration,
): GroundStation {
  if (typeof id !== "string" || id.trim().length === 0) {
    throw new RangeError("Ground station id must be a non-empty string.");
  }
  const validated = validateConfiguration(configuration);
  const station: GroundStation = {
    id: id.trim(),
    name: validated.name,
    latitudeRad: validated.latitudeRad,
    longitudeRad: validated.longitudeRad,
    altitudeMeters: validated.altitudeMeters,
    minimumElevationRad: validated.minimumElevationRad,
    communicationRangeMeters: validated.communicationRangeMeters,
    communicationCapacityMbps: validated.communicationCapacityMbps,
    status: "operational",
    visibleSatelliteIds: [],
    activeLinkIds: [],
  };
  if (validated.region !== undefined) {
    station.region = validated.region;
  }
  if (validated.country !== undefined) {
    station.country = validated.country;
  }
  return station;
}

/**
 * Apply editable parameter changes to an existing station. Id, operational
 * status, and runtime network fields are preserved. Invalid values throw
 * RangeError; nothing is clamped.
 */
export function applyGroundStationChanges(
  station: GroundStation,
  changes: GroundStationChanges,
): GroundStation {
  if (typeof changes !== "object" || changes === null || Array.isArray(changes)) {
    throw new RangeError("Ground station changes must be an object.");
  }
  const region = Object.prototype.hasOwnProperty.call(changes, "region")
    ? changes.region
    : station.region;
  const country = Object.prototype.hasOwnProperty.call(changes, "country")
    ? changes.country
    : station.country;
  const configured = createConfiguredGroundStation(station.id, {
    name: changes.name !== undefined ? changes.name : station.name,
    latitudeRad: changes.latitudeRad !== undefined ? changes.latitudeRad : station.latitudeRad,
    longitudeRad: changes.longitudeRad !== undefined ? changes.longitudeRad : station.longitudeRad,
    altitudeMeters: changes.altitudeMeters !== undefined ? changes.altitudeMeters : station.altitudeMeters,
    minimumElevationRad:
      changes.minimumElevationRad !== undefined
        ? changes.minimumElevationRad
        : station.minimumElevationRad,
    communicationRangeMeters:
      changes.communicationRangeMeters !== undefined
        ? changes.communicationRangeMeters
        : station.communicationRangeMeters,
    communicationCapacityMbps:
      changes.communicationCapacityMbps !== undefined
        ? changes.communicationCapacityMbps
        : station.communicationCapacityMbps,
    region,
    country,
  });
  return {
    ...configured,
    status: station.status,
    visibleSatelliteIds: [...station.visibleSatelliteIds],
    activeLinkIds: [...station.activeLinkIds],
  };
}

/** Station position in the Earth-fixed ECEF frame. Meters. */
export function groundStationEcefMeters(station: GroundStation): Vec3 {
  return geodeticToEcef({
    latitudeRad: station.latitudeRad,
    longitudeRad: station.longitudeRad,
    altitudeMeters: station.altitudeMeters,
  });
}

/**
 * Station position in the inertial ECI frame at an absolute Unix time. Earth
 * rotation is applied through the shared GMST transform.
 */
export function groundStationEciMeters(station: GroundStation, unixSeconds: number): Vec3 {
  return geodeticToEci(
    {
      latitudeRad: station.latitudeRad,
      longitudeRad: station.longitudeRad,
      altitudeMeters: station.altitudeMeters,
    },
    unixSeconds,
  );
}

/**
 * Local outward unit vector at the station in ECI at an absolute Unix time.
 * On the spherical Earth model the local vertical is radial.
 */
export function groundStationLocalUpEci(station: GroundStation, unixSeconds: number): Vec3 {
  const position = groundStationEciMeters(station, unixSeconds);
  const radius = Math.hypot(position.x, position.y, position.z);
  if (radius === 0) {
    throw new RangeError("Ground station position has zero length.");
  }
  return {
    x: position.x / radius,
    y: position.y / radius,
    z: position.z / radius,
  };
}

/** Deterministic id for a station added from the interface. */
export function createGroundStationId(existingIds: readonly string[]): string {
  const used = new Set(existingIds);
  let index = 1;
  for (;;) {
    const candidate = `gs-custom-${index.toString().padStart(2, "0")}`;
    if (!used.has(candidate)) {
      return candidate;
    }
    index += 1;
  }
}
