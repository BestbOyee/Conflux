/**
 * Two-body Kepler state propagation (extension of the Phase 2 two-body model).
 *
 * The Phase 2 orbital model propagates circular orbits analytically. Phase 13
 * needs to move simulated debris fragments and post-maneuver spacecraft states
 * that are defined by an impulsive velocity change, so this module adds the
 * standard elliptic two-body state <-> Keplerian element conversion and Kepler
 * equation solution. It is a documented simplified model used ONLY for
 * hypothetical/simulated objects and maneuver evaluation; real catalog objects
 * always use the existing SGP4 propagator in `lib/real-world/propagation`.
 *
 * Model assumptions:
 * - Point-mass Earth gravity with μ = 3.986004418e14 m³/s².
 * - No drag, J2, third-body effects, solar radiation pressure or relativity.
 * - Positions/velocities are in the CONFLUX ECI frame (meters, meters/second);
 *   time is Unix seconds (UTC).
 * - Elliptic orbits only (0 <= e < 1). Parabolic, hyperbolic, decaying and
 *   degenerate states are rejected with a RangeError.
 */

import {
  EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2,
  EARTH_MEAN_RADIUS_METERS,
  SECONDS_PER_DAY,
} from "@/lib/simulation/shared/constants";
import { classifyOrbit } from "@/lib/real-world/catalog/SatelliteRecord";
import type { DerivedOrbitalElements } from "@/types/realWorld";
import type { Vec3 } from "@/types/space";
import type { OrbitalElementsSummary, OrbitalStateVector } from "@/types/sustainability";

const MU = EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2;
const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;
const TWO_PI = 2 * Math.PI;
const EPSILON = 1e-12;

export interface KeplerianState {
  semiMajorAxisMeters: number;
  eccentricity: number;
  inclinationRad: number;
  raanRad: number;
  argumentOfPeriapsisRad: number;
  meanAnomalyAtEpochRad: number;
  epochUnixSeconds: number;
}

function assertVector(value: Vec3, label: string): void {
  if (
    !Number.isFinite(value.x) ||
    !Number.isFinite(value.y) ||
    !Number.isFinite(value.z)
  ) {
    throw new RangeError(`${label} must contain finite components.`);
  }
}

function normalizeAngle(angle: number): number {
  const wrapped = angle % TWO_PI;
  return wrapped < 0 ? wrapped + TWO_PI : wrapped;
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function norm(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function validateKeplerian(orbit: KeplerianState): void {
  const fields: Array<[string, number]> = [
    ["semiMajorAxisMeters", orbit.semiMajorAxisMeters],
    ["eccentricity", orbit.eccentricity],
    ["inclinationRad", orbit.inclinationRad],
    ["raanRad", orbit.raanRad],
    ["argumentOfPeriapsisRad", orbit.argumentOfPeriapsisRad],
    ["meanAnomalyAtEpochRad", orbit.meanAnomalyAtEpochRad],
    ["epochUnixSeconds", orbit.epochUnixSeconds],
  ];
  for (const [label, value] of fields) {
    if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite.`);
  }
  if (orbit.semiMajorAxisMeters <= 0) {
    throw new RangeError("semiMajorAxisMeters must be greater than zero.");
  }
  if (orbit.eccentricity < 0 || orbit.eccentricity >= 1) {
    throw new RangeError("eccentricity must be in [0, 1) for elliptic two-body propagation.");
  }
  if (orbit.inclinationRad < 0 || orbit.inclinationRad > Math.PI) {
    throw new RangeError("inclinationRad must be in [0, pi].");
  }
  if (orbit.semiMajorAxisMeters * (1 - orbit.eccentricity) <= 0) {
    throw new RangeError("Orbit perigee radius must be positive.");
  }
}

/** Convert an ECI state vector at a Unix time to osculating Keplerian elements. */
export function stateVectorToKeplerian(
  state: OrbitalStateVector,
  epochUnixSeconds: number,
): KeplerianState {
  assertVector(state.positionEciMeters, "positionEciMeters");
  assertVector(state.velocityEciMetersPerSecond, "velocityEciMetersPerSecond");
  if (!Number.isFinite(epochUnixSeconds)) {
    throw new RangeError("epochUnixSeconds must be finite.");
  }
  const r = state.positionEciMeters;
  const v = state.velocityEciMetersPerSecond;
  const rMag = norm(r);
  if (rMag === 0) throw new RangeError("Position vector cannot be zero.");
  const v2 = dot(v, v);
  const h = cross(r, v);
  const hMag = norm(h);
  if (hMag <= EPSILON) {
    throw new RangeError("State is rectilinear and has no well-defined orbital plane.");
  }
  const energy = v2 / 2 - MU / rMag;
  if (!Number.isFinite(energy) || energy >= 0) {
    throw new RangeError("State is not on a bound elliptic orbit (energy >= 0).");
  }
  const semiMajorAxisMeters = -MU / (2 * energy);
  if (!Number.isFinite(semiMajorAxisMeters) || semiMajorAxisMeters <= 0) {
    throw new RangeError("Could not determine a positive semi-major axis.");
  }

  const rUnit = { x: r.x / rMag, y: r.y / rMag, z: r.z / rMag };
  const vCrossH = cross(v, h);
  const eVec: Vec3 = {
    x: vCrossH.x / MU - rUnit.x,
    y: vCrossH.y / MU - rUnit.y,
    z: vCrossH.z / MU - rUnit.z,
  };
  const eccentricity = norm(eVec);
  if (!Number.isFinite(eccentricity) || eccentricity >= 1 - 1e-12) {
    throw new RangeError("Orbit is not elliptic (eccentricity >= 1).");
  }

  const inclinationRad = Math.acos(clampUnit(h.z / hMag));
  const nVec: Vec3 = { x: -h.y, y: h.x, z: 0 };
  const nMag = norm(nVec);
  const eVecMag = eccentricity;
  const equatorial = nMag <= EPSILON;
  const circular = eVecMag <= EPSILON;

  let raanRad = 0;
  let argumentOfPeriapsisRad = 0;
  if (!equatorial) {
    const nUnit = { x: nVec.x / nMag, y: nVec.y / nMag, z: 0 };
    raanRad = normalizeAngle(Math.atan2(nUnit.y, nUnit.x));
    if (!circular) {
      const eUnit = { x: eVec.x / eVecMag, y: eVec.y / eVecMag, z: eVec.z / eVecMag };
      const cosArg = clampUnit(dot(nUnit, eUnit));
      const crossNE = cross(nUnit, eUnit);
      const sinArg = dot(crossNE, { x: h.x / hMag, y: h.y / hMag, z: h.z / hMag });
      argumentOfPeriapsisRad = normalizeAngle(Math.atan2(sinArg, cosArg));
    }
  } else if (!circular) {
    // Equatorial: longitude of periapsis measured from +X.
    argumentOfPeriapsisRad = normalizeAngle(Math.atan2(eVec.y, eVec.x));
  }

  let trueAnomaly: number;
  if (!circular) {
    const eUnit = { x: eVec.x / eVecMag, y: eVec.y / eVecMag, z: eVec.z / eVecMag };
    const cosNu = clampUnit(dot(eUnit, rUnit));
    const hUnit = { x: h.x / hMag, y: h.y / hMag, z: h.z / hMag };
    const sinNu = dot(cross(eUnit, rUnit), hUnit);
    trueAnomaly = Math.atan2(sinNu, cosNu);
  } else if (!equatorial) {
    const nMagSafe = nMag;
    const cosU = clampUnit(dot(nVec, r) / (nMagSafe * rMag));
    const sinU = dot(cross(nVec, r), h) / (nMagSafe * rMag * hMag);
    trueAnomaly = Math.atan2(sinU, cosU);
    // With e -> 0, argument of periapsis is chosen as 0 and the true anomaly
    // equals the argument of latitude.
    argumentOfPeriapsisRad = 0;
  } else {
    // Circular equatorial orbit: choose RAAN = 0, argument of periapsis = 0
    // and use the true longitude as the anomaly.
    trueAnomaly = Math.atan2(r.y, r.x);
    raanRad = 0;
    argumentOfPeriapsisRad = 0;
  }

  const eccentricAnomaly = 2 * Math.atan2(
    Math.sqrt(1 - eccentricity) * Math.sin(trueAnomaly / 2),
    Math.sqrt(1 + eccentricity) * Math.cos(trueAnomaly / 2),
  );
  const meanAnomalyAtEpochRad = normalizeAngle(eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly));

  const orbit: KeplerianState = {
    semiMajorAxisMeters,
    eccentricity,
    inclinationRad,
    raanRad,
    argumentOfPeriapsisRad,
    meanAnomalyAtEpochRad,
    epochUnixSeconds,
  };
  validateKeplerian(orbit);
  return orbit;
}

/** Solve Kepler's equation M = E - e sin E for the eccentric anomaly. */
export function solveKeplerEquation(meanAnomalyRad: number, eccentricity: number): number {
  if (!Number.isFinite(meanAnomalyRad)) throw new RangeError("meanAnomalyRad must be finite.");
  if (!Number.isFinite(eccentricity) || eccentricity < 0 || eccentricity >= 1) {
    throw new RangeError("eccentricity must be in [0, 1).");
  }
  const normalized = normalizeAngle(meanAnomalyRad);
  // Reduce to [-pi, pi] for numerical symmetry, then restore.
  const m = normalized > Math.PI ? normalized - TWO_PI : normalized;
  let eccentricAnomaly = eccentricity < 0.8 ? m + eccentricity * Math.sin(m) : Math.PI * Math.sign(m);
  if (eccentricity < 0.8) {
    for (let iteration = 0; iteration < 50; iteration += 1) {
      const f = eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - m;
      const derivative = 1 - eccentricity * Math.cos(eccentricAnomaly);
      if (Math.abs(f) < 1e-14) break;
      const step = f / derivative;
      eccentricAnomaly -= step;
      if (Math.abs(step) < 1e-14) break;
    }
  } else {
    let low = -Math.PI;
    let high = Math.PI;
    for (let iteration = 0; iteration < 100; iteration += 1) {
      const f = eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - m;
      if (Math.abs(f) < 1e-14) break;
      if (f > 0) high = eccentricAnomaly;
      else low = eccentricAnomaly;
      eccentricAnomaly = (low + high) / 2;
    }
  }
  // Final check with Newton polish.
  for (let iteration = 0; iteration < 10; iteration += 1) {
    const f = eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - m;
    if (Math.abs(f) < 1e-14) break;
    eccentricAnomaly -= f / (1 - eccentricity * Math.cos(eccentricAnomaly));
  }
  if (!Number.isFinite(eccentricAnomaly)) {
    throw new RangeError("Kepler equation did not converge.");
  }
  void m;
  return eccentricAnomaly;
}

/** Convert Keplerian elements to an ECI state at a Unix time. */
export function keplerianToStateVector(
  orbit: KeplerianState,
  unixSeconds: number,
): OrbitalStateVector {
  validateKeplerian(orbit);
  if (!Number.isFinite(unixSeconds)) throw new RangeError("unixSeconds must be finite.");
  const a = orbit.semiMajorAxisMeters;
  const e = orbit.eccentricity;
  const meanMotion = Math.sqrt(MU / (a * a * a));
  const elapsed = unixSeconds - orbit.epochUnixSeconds;
  const meanAnomaly = orbit.meanAnomalyAtEpochRad + meanMotion * elapsed;
  const eccentricAnomaly = solveKeplerEquation(meanAnomaly, e);
  const cosE = Math.cos(eccentricAnomaly);
  const sinE = Math.sin(eccentricAnomaly);
  const oneMinusECosE = 1 - e * cosE;
  const sqrtOneMinusE2 = Math.sqrt(1 - e * e);
  const trueAnomaly = Math.atan2(sqrtOneMinusE2 * sinE, cosE - e);
  const radius = a * oneMinusECosE;
  const cosNu = Math.cos(trueAnomaly);
  const sinNu = Math.sin(trueAnomaly);

  const xPerifocal = radius * cosNu;
  const yPerifocal = radius * sinNu;
  const velocityScale = Math.sqrt(MU * a) / radius;
  const vxPerifocal = -velocityScale * sinNu;
  const vyPerifocal = velocityScale * (e + cosNu);

  const cosRaan = Math.cos(orbit.raanRad);
  const sinRaan = Math.sin(orbit.raanRad);
  const cosArg = Math.cos(orbit.argumentOfPeriapsisRad);
  const sinArg = Math.sin(orbit.argumentOfPeriapsisRad);
  const cosInc = Math.cos(orbit.inclinationRad);
  const sinInc = Math.sin(orbit.inclinationRad);

  const r11 = cosRaan * cosArg - sinRaan * sinArg * cosInc;
  const r12 = -cosRaan * sinArg - sinRaan * cosArg * cosInc;
  const r21 = sinRaan * cosArg + cosRaan * sinArg * cosInc;
  const r22 = -sinRaan * sinArg + cosRaan * cosArg * cosInc;
  const r31 = sinArg * sinInc;
  const r32 = cosArg * sinInc;

  const positionEciMeters: Vec3 = {
    x: r11 * xPerifocal + r12 * yPerifocal,
    y: r21 * xPerifocal + r22 * yPerifocal,
    z: r31 * xPerifocal + r32 * yPerifocal,
  };
  const velocityEciMetersPerSecond: Vec3 = {
    x: r11 * vxPerifocal + r12 * vyPerifocal,
    y: r21 * vxPerifocal + r22 * vyPerifocal,
    z: r31 * vxPerifocal + r32 * vyPerifocal,
  };
  assertVector(positionEciMeters, "positionEciMeters");
  assertVector(velocityEciMetersPerSecond, "velocityEciMetersPerSecond");
  return { positionEciMeters, velocityEciMetersPerSecond };
}

/** Build a two-body orbit from an initial Cartesian state. */
export function createTwoBodyOrbit(
  state: OrbitalStateVector,
  epochUnixSeconds: number,
): KeplerianState {
  return stateVectorToKeplerian(state, epochUnixSeconds);
}

export function propagateTwoBodyOrbit(
  orbit: KeplerianState,
  unixSeconds: number,
): OrbitalStateVector {
  return keplerianToStateVector(orbit, unixSeconds);
}

export function periodSecondsForSemiMajorAxis(semiMajorAxisMeters: number): number {
  if (!Number.isFinite(semiMajorAxisMeters) || semiMajorAxisMeters <= 0) {
    throw new RangeError("semiMajorAxisMeters must be a positive finite number.");
  }
  return TWO_PI * Math.sqrt((semiMajorAxisMeters ** 3) / MU);
}

export function orbitalElementsSummaryFromKeplerian(orbit: KeplerianState): OrbitalElementsSummary {
  validateKeplerian(orbit);
  const apogeeMeters = orbit.semiMajorAxisMeters * (1 + orbit.eccentricity);
  const perigeeMeters = orbit.semiMajorAxisMeters * (1 - orbit.eccentricity);
  return {
    semiMajorAxisMeters: orbit.semiMajorAxisMeters,
    eccentricity: orbit.eccentricity,
    inclinationDeg: orbit.inclinationRad * RAD_TO_DEG,
    raanDeg: orbit.raanRad * RAD_TO_DEG,
    argumentOfPeriapsisDeg: orbit.argumentOfPeriapsisRad * RAD_TO_DEG,
    periodSeconds: periodSecondsForSemiMajorAxis(orbit.semiMajorAxisMeters),
    perigeeAltitudeMeters: perigeeMeters - EARTH_MEAN_RADIUS_METERS,
    apogeeAltitudeMeters: apogeeMeters - EARTH_MEAN_RADIUS_METERS,
  };
}

/** Derived orbital fields for hypothetical objects, using the shared orbit classifier. */
export function derivedOrbitalElementsFromKeplerian(orbit: KeplerianState): DerivedOrbitalElements {
  const summary = orbitalElementsSummaryFromKeplerian(orbit);
  const meanMotionRevPerDay = SECONDS_PER_DAY / summary.periodSeconds;
  return {
    semiMajorAxisMeters: summary.semiMajorAxisMeters,
    apogeeAltitudeMeters: summary.apogeeAltitudeMeters,
    perigeeAltitudeMeters: summary.perigeeAltitudeMeters,
    orbitalPeriodSeconds: summary.periodSeconds,
    orbitClassification: classifyOrbit({
      periodSeconds: summary.periodSeconds,
      apogeeAltitudeMeters: summary.apogeeAltitudeMeters,
      perigeeAltitudeMeters: summary.perigeeAltitudeMeters,
      eccentricity: summary.eccentricity,
    }),
    formulaNote: `CALCULATED from an osculating two-body state at epoch with μ = ${MU} m³/s², period = 2π√a³ ÷ √μ = ${meanMotionRevPerDay.toFixed(5)} rev/day, spherical Earth radius 6,371 km.`,
    label: "CALCULATED",
  };
}

/** Local radial / along-track / cross-track unit vectors at a state. */
export function radialTransverseNormalUnitVectors(
  state: OrbitalStateVector,
): { radial: Vec3; alongTrack: Vec3; crossTrack: Vec3 } {
  assertVector(state.positionEciMeters, "positionEciMeters");
  assertVector(state.velocityEciMetersPerSecond, "velocityEciMetersPerSecond");
  const rMag = norm(state.positionEciMeters);
  if (rMag === 0) throw new RangeError("Position vector cannot be zero.");
  const radial: Vec3 = {
    x: state.positionEciMeters.x / rMag,
    y: state.positionEciMeters.y / rMag,
    z: state.positionEciMeters.z / rMag,
  };
  const h = cross(radial, state.velocityEciMetersPerSecond);
  const hMag = norm(h);
  if (hMag <= EPSILON) throw new RangeError("Orbit plane is undefined (radial velocity only).");
  const crossTrack: Vec3 = { x: h.x / hMag, y: h.y / hMag, z: h.z / hMag };
  const alongTrack = cross(crossTrack, radial);
  const alongMag = norm(alongTrack);
  if (alongMag <= EPSILON) throw new RangeError("Could not determine along-track direction.");
  return {
    radial,
    alongTrack: {
      x: alongTrack.x / alongMag,
      y: alongTrack.y / alongMag,
      z: alongTrack.z / alongMag,
    },
    crossTrack,
  };
}

export function orbitalElementsFromEciState(
  state: OrbitalStateVector,
  epochUnixSeconds: number,
): OrbitalElementsSummary {
  return orbitalElementsSummaryFromKeplerian(stateVectorToKeplerian(state, epochUnixSeconds));
}

export function degreesToRadians(degrees: number): number {
  return degrees * DEG_TO_RAD;
}

export function clampKeplerianEccentricity(eccentricity: number): number {
  return Math.max(0, Math.min(0.95, eccentricity));
}
