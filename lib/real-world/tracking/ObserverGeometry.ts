/**
 * Observer-relative geometry for real satellites.
 *
 * Look angles are calculated from SGP4 TEME positions converted to ECEF with
 * the platform GMST rotation, then projected into the observer's local East-
 * North-Up frame on the spherical Earth model.
 *
 * azimuth: degrees clockwise from true north in [0, 360)
 * elevation: degrees above the local horizon, in [-90, 90]
 * visible: elevation >= observer.minimumElevationDeg
 *
 * Visibility is geometric only. It does not model terrain, buildings,
 * atmospheric refraction, sunlight (optical passes) or communication links.
 */

import type { Vec3 } from "@/types/space";
import type {
  LookAngles,
  ObserverLocation,
  PropagatedSatelliteState,
  RealSatelliteRecord,
} from "@/types/realWorld";
import { geodeticDegToEcefMeters } from "@/lib/real-world/propagation/CoordinateTransform";
import { propagateSatelliteRecord } from "@/lib/real-world/propagation/PropagationService";
import type { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

/** Approximate observer presets for exploration. Coordinates are ASSUMED illustrative city locations. */
export const OBSERVER_PRESETS: readonly ObserverLocation[] = [
  {
    id: "observer-london",
    name: "London (illustrative)",
    latitudeDeg: 51.5074,
    longitudeDeg: -0.1278,
    altitudeMeters: 20,
    minimumElevationDeg: 10,
    label: "ASSUMED",
  },
  {
    id: "observer-new-york",
    name: "New York (illustrative)",
    latitudeDeg: 40.7128,
    longitudeDeg: -74.006,
    altitudeMeters: 10,
    minimumElevationDeg: 10,
    label: "ASSUMED",
  },
  {
    id: "observer-singapore",
    name: "Singapore (illustrative)",
    latitudeDeg: 1.3521,
    longitudeDeg: 103.8198,
    altitudeMeters: 15,
    minimumElevationDeg: 10,
    label: "ASSUMED",
  },
  {
    id: "observer-sydney",
    name: "Sydney (illustrative)",
    latitudeDeg: -33.8688,
    longitudeDeg: 151.2093,
    altitudeMeters: 20,
    minimumElevationDeg: 10,
    label: "ASSUMED",
  },
  {
    id: "observer-nairobi",
    name: "Nairobi (illustrative)",
    latitudeDeg: -1.2921,
    longitudeDeg: 36.8219,
    altitudeMeters: 1795,
    minimumElevationDeg: 10,
    label: "ASSUMED",
  },
  {
    id: "observer-sao-paulo",
    name: "São Paulo (illustrative)",
    latitudeDeg: -23.5505,
    longitudeDeg: -46.6333,
    altitudeMeters: 760,
    minimumElevationDeg: 10,
    label: "ASSUMED",
  },
  {
    id: "observer-tokyo",
    name: "Tokyo (illustrative)",
    latitudeDeg: 35.6762,
    longitudeDeg: 139.6503,
    altitudeMeters: 40,
    minimumElevationDeg: 10,
    label: "ASSUMED",
  },
  {
    id: "observer-chennai",
    name: "Chennai (illustrative)",
    latitudeDeg: 13.0827,
    longitudeDeg: 80.2707,
    altitudeMeters: 10,
    minimumElevationDeg: 10,
    label: "ASSUMED",
  },
];

export function normalizeLongitudeDeg(longitudeDeg: number): number {
  const wrapped = ((longitudeDeg + 180) % 360 + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

export function normalizeAzimuthDeg(azimuthDeg: number): number {
  return ((azimuthDeg % 360) + 360) % 360;
}

export function validateObserver(observer: ObserverLocation): void {
  if (!Number.isFinite(observer.latitudeDeg) || observer.latitudeDeg < -90 || observer.latitudeDeg > 90) {
    throw new RangeError("Observer latitude must be in [-90, 90] degrees.");
  }
  if (!Number.isFinite(observer.longitudeDeg) || observer.longitudeDeg < -360 || observer.longitudeDeg > 360) {
    throw new RangeError("Observer longitude must be a finite value in [-360, 360] degrees.");
  }
  if (!Number.isFinite(observer.altitudeMeters) || observer.altitudeMeters < -500 || observer.altitudeMeters > 100_000) {
    throw new RangeError("Observer altitude must be in [-500, 100000] meters.");
  }
  if (
    !Number.isFinite(observer.minimumElevationDeg) ||
    observer.minimumElevationDeg < 0 ||
    observer.minimumElevationDeg > 90
  ) {
    throw new RangeError("Observer minimum elevation must be in [0, 90] degrees.");
  }
}

export function observerEcefMeters(observer: ObserverLocation): Vec3 {
  return geodeticDegToEcefMeters(observer.latitudeDeg, observer.longitudeDeg, observer.altitudeMeters);
}

/** Local East, North and Up unit vectors (ECEF components) at the observer. */
export function observerEnuBasis(latitudeDeg: number, longitudeDeg: number): {
  east: Vec3;
  north: Vec3;
  up: Vec3;
} {
  const latitude = latitudeDeg * DEG_TO_RAD;
  const longitude = longitudeDeg * DEG_TO_RAD;
  const sinLat = Math.sin(latitude);
  const cosLat = Math.cos(latitude);
  const sinLon = Math.sin(longitude);
  const cosLon = Math.cos(longitude);
  return {
    east: { x: -sinLon, y: cosLon, z: 0 },
    north: { x: -sinLat * cosLon, y: -sinLat * sinLon, z: cosLat },
    up: { x: cosLat * cosLon, y: cosLat * sinLon, z: sinLat },
  };
}

/**
 * Convert a satellite ECEF position (meters) and observer into look angles.
 */
export function lookAnglesFromEcef(
  satelliteEcefMeters: Vec3,
  observer: ObserverLocation,
  minimumElevationDeg: number = observer.minimumElevationDeg,
): LookAngles {
  validateObserver(observer);
  const observerEcef = observerEcefMeters(observer);
  const delta = {
    x: satelliteEcefMeters.x - observerEcef.x,
    y: satelliteEcefMeters.y - observerEcef.y,
    z: satelliteEcefMeters.z - observerEcef.z,
  };
  const { east, north, up } = observerEnuBasis(observer.latitudeDeg, observer.longitudeDeg);
  const eastComponent = delta.x * east.x + delta.y * east.y + delta.z * east.z;
  const northComponent = delta.x * north.x + delta.y * north.y + delta.z * north.z;
  const upComponent = delta.x * up.x + delta.y * up.y + delta.z * up.z;
  const horizontal = Math.hypot(eastComponent, northComponent);
  const rangeMeters = Math.hypot(horizontal, upComponent);
  const elevationRad = Math.atan2(upComponent, horizontal);
  const azimuthRad = Math.atan2(eastComponent, northComponent);
  const elevationDeg = elevationRad * RAD_TO_DEG;
  const azimuthDeg = normalizeAzimuthDeg(azimuthRad * RAD_TO_DEG);
  return {
    elevationDeg,
    azimuthDeg,
    rangeMeters,
    visible: elevationDeg >= minimumElevationDeg,
    minimumElevationDeg,
  };
}

export interface ObserverLookResult {
  state: PropagatedSatelliteState;
  lookAngles: LookAngles;
  label: "CALCULATED";
}

/** Calculate look angles for a real satellite record at a Unix time. */
export function calculateLookAngles(
  record: RealSatelliteRecord,
  observer: ObserverLocation,
  unixSeconds: number,
  options: { propagator?: SGP4Propagator; minimumElevationDeg?: number } = {},
): ObserverLookResult {
  const state = propagateSatelliteRecord(record, unixSeconds, { propagator: options.propagator });
  // Called from propagate -> ECEF via explicit transform from TEME.
  const ecef = satelliteEcefFromTeme(state.temePositionMeters, unixSeconds);
  const minimumElevationDeg = options.minimumElevationDeg ?? observer.minimumElevationDeg;
  return {
    state,
    lookAngles: lookAnglesFromEcef(ecef, observer, minimumElevationDeg),
    label: "CALCULATED",
  };
}

import { temeToEcefMeters } from "@/lib/real-world/propagation/CoordinateTransform";

function satelliteEcefFromTeme(temeMeters: Vec3, unixSeconds: number): Vec3 {
  return temeToEcefMeters(temeMeters, unixSeconds);
}

/** Ground-station visibility helper with an explicit minimum elevation threshold. */
export function lookAnglesForPropagatedState(
  state: PropagatedSatelliteState,
  observer: ObserverLocation,
): LookAngles {
  return lookAnglesFromEcef(temeToEcefMeters(state.temePositionMeters, state.unixSeconds), observer);
}

export function angularSeparationDeg(azimuthA: number, azimuthB: number): number {
  const difference = Math.abs(normalizeAzimuthDeg(azimuthA) - normalizeAzimuthDeg(azimuthB));
  return difference > 180 ? 360 - difference : difference;
}
