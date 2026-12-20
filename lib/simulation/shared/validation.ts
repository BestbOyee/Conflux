import type { GroundStation, OrbitalElements, SatelliteCategory, SatelliteDefinition, Vec3 } from "@/types/space";
import { EARTH_MEAN_RADIUS_METERS, MIN_GROUND_STATION_ALTITUDE_METERS } from "./constants";

const SATELLITE_CATEGORIES: readonly SatelliteCategory[] = [
  "communication",
  "navigation",
  "earth-observation",
  "weather",
  "scientific-research",
];

export function assertFiniteNumber(value: unknown, label: string): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(`${label} must be a finite number.`);
  }
}

export function assertFinitePositive(value: unknown, label: string): asserts value is number {
  assertFiniteNumber(value, label);
  if (value <= 0) {
    throw new RangeError(`${label} must be greater than zero.`);
  }
}

export function assertFiniteNonNegative(value: unknown, label: string): asserts value is number {
  assertFiniteNumber(value, label);
  if (value < 0) {
    throw new RangeError(`${label} must be zero or greater.`);
  }
}

export function assertFiniteWithin(
  value: unknown,
  minimum: number,
  maximum: number,
  label: string,
): asserts value is number {
  assertFiniteNumber(value, label);
  if (value < minimum || value > maximum) {
    throw new RangeError(`${label} must be between ${minimum} and ${maximum}.`);
  }
}

export function assertIntegerInRange(
  value: unknown,
  minimum: number,
  maximum: number,
  label: string,
): asserts value is number {
  assertFiniteNumber(value, label);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${label} must be an integer between ${minimum} and ${maximum}.`);
  }
}

export function assertValidVec3(vector: Vec3, label: string): void {
  assertFiniteNumber(vector.x, `${label}.x`);
  assertFiniteNumber(vector.y, `${label}.y`);
  assertFiniteNumber(vector.z, `${label}.z`);
}

/**
 * Semi-major axis must clear Earth's surface, eccentricity must describe a
 * bound orbit, and all angular and time fields must be finite.
 */
export function isValidOrbitalElements(elements: OrbitalElements): boolean {
  return (
    Number.isFinite(elements.semiMajorAxisMeters) &&
    elements.semiMajorAxisMeters > EARTH_MEAN_RADIUS_METERS &&
    Number.isFinite(elements.eccentricity) &&
    elements.eccentricity >= 0 &&
    elements.eccentricity < 1 &&
    Number.isFinite(elements.inclinationRad) &&
    Number.isFinite(elements.raanRad) &&
    Number.isFinite(elements.argumentOfPeriapsisRad) &&
    Number.isFinite(elements.meanAnomalyAtEpochRad) &&
    Number.isFinite(elements.epochUnixSeconds)
  );
}

export function assertValidOrbitalElements(elements: OrbitalElements): void {
  if (!isValidOrbitalElements(elements)) {
    throw new RangeError(
      "Orbital elements are invalid. Require finite values, semiMajorAxisMeters above the Earth radius, and eccentricity in [0, 1).",
    );
  }
}

export function isValidSatelliteDefinition(definition: SatelliteDefinition): boolean {
  return (
    typeof definition.id === "string" &&
    definition.id.trim().length > 0 &&
    typeof definition.name === "string" &&
    definition.name.trim().length > 0 &&
    SATELLITE_CATEGORIES.includes(definition.category) &&
    isValidOrbitalElements(definition.orbit) &&
    Number.isFinite(definition.communicationRangeMeters) &&
    definition.communicationRangeMeters > 0 &&
    Number.isFinite(definition.communicationCapacityMbps) &&
    definition.communicationCapacityMbps > 0 &&
    Number.isFinite(definition.powerCapacityWh) &&
    definition.powerCapacityWh > 0
  );
}

export function assertValidSatelliteDefinition(definition: SatelliteDefinition): void {
  if (!isValidSatelliteDefinition(definition)) {
    throw new RangeError(
      `Satellite "${String(definition.id)}" is invalid. Require a non-empty id and name, a known category, valid orbital elements, and positive range, capacity, and power values.`,
    );
  }
}

export function isValidGroundStation(station: GroundStation): boolean {
  return (
    typeof station.id === "string" &&
    station.id.trim().length > 0 &&
    typeof station.name === "string" &&
    station.name.trim().length > 0 &&
    Number.isFinite(station.latitudeRad) &&
    station.latitudeRad >= -Math.PI / 2 &&
    station.latitudeRad <= Math.PI / 2 &&
    Number.isFinite(station.longitudeRad) &&
    Number.isFinite(station.altitudeMeters) &&
    station.altitudeMeters >= MIN_GROUND_STATION_ALTITUDE_METERS &&
    Number.isFinite(station.minimumElevationRad) &&
    station.minimumElevationRad >= 0 &&
    station.minimumElevationRad <= Math.PI / 2 &&
    Number.isFinite(station.communicationRangeMeters) &&
    station.communicationRangeMeters > 0 &&
    Number.isFinite(station.communicationCapacityMbps) &&
    station.communicationCapacityMbps > 0 &&
    (station.status === "operational" || station.status === "degraded" || station.status === "offline")
  );
}

export function assertValidGroundStation(station: GroundStation): void {
  if (!isValidGroundStation(station)) {
    throw new RangeError(
      `Ground station "${String(station.id)}" is invalid. Require a non-empty id and name, latitude in [-pi/2, pi/2], altitude at or above -1,000 m, minimum elevation in [0, pi/2], and positive range and capacity.`,
    );
  }
}
