import { describe, expect, it } from "vitest";
import { parseTleLines } from "@/lib/real-world/ingestion/TLEParser";
import { parseOmmJsonRecord } from "@/lib/real-world/ingestion/GPParser";
import {
  SGP4PropagationError,
  SGP4Propagator,
  getDefaultPropagator,
} from "@/lib/real-world/propagation/SGP4Propagator";
import {
  FRAME_DOCUMENTATION,
  temeKmToMeters,
  temeToEcefMeters,
  temeToGeodeticDegrees,
  temeToScene,
} from "@/lib/real-world/propagation/CoordinateTransform";
import {
  propagateSatelliteRecord,
  propagateCatalogSafely,
} from "@/lib/real-world/propagation/PropagationService";
import { SatelliteTracker } from "@/lib/real-world/tracking/SatelliteTracker";
import { createRealSatelliteRecord } from "@/lib/real-world/catalog/SatelliteRecord";
import { createSourceProvenance, CELESTRAK_SOURCE } from "@/lib/real-world/provenance/DataProvenance";
import { EARTH_MEAN_RADIUS_METERS, SECONDS_PER_DAY } from "@/lib/simulation/shared/constants";
import type { GpElements, RealSatelliteRecord, RawOmmRecord } from "@/types/realWorld";

const TLE_00005_L1 = "1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753";
const TLE_00005_L2 = "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667";
const TLE_04632_L1 = "1 04632U 70093B   04031.91070959 -.00000084  00000-0  10000-3 0  9955";
const TLE_04632_L2 = "2 04632  11.4628 273.1101 1450506 207.6000 143.9350  1.20231981 44145";

function tleElements(line1: string, line2: string): GpElements {
  const parsed = parseTleLines(line1, line2);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.record.elements;
}

const ISS_OMM: RawOmmRecord = {
  OBJECT_NAME: "ISS (ZARYA)",
  OBJECT_ID: "1998-067A",
  EPOCH: "2026-12-23T23:04:57.873216",
  MEAN_MOTION: 15.49970573,
  ECCENTRICITY: 0.0006726,
  INCLINATION: 51.6328,
  RA_OF_ASC_NODE: 80.8067,
  ARG_OF_PERICENTER: 160.5949,
  MEAN_ANOMALY: 199.5297,
  EPHEMERIS_TYPE: 0,
  CLASSIFICATION_TYPE: "U",
  NORAD_CAT_ID: 25544,
  ELEMENT_SET_NO: 999,
  REV_AT_EPOCH: 60117,
  BSTAR: 9.3929e-5,
  MEAN_MOTION_DOT: 4.904e-5,
  MEAN_MOTION_DDOT: 0,
};

function testRecord(elements: GpElements): RealSatelliteRecord {
  const provenance = createSourceProvenance({
    source: { ...CELESTRAK_SOURCE },
    retrievedAtUnixSeconds: elements.epochUnixSeconds + 60,
    sourceEpochUnixSeconds: elements.epochUnixSeconds,
    sourceEpochIso: elements.epochIso,
    originalRecord: elements.sourceFormat === "tle"
      ? { tleLine1: elements.tleLine1!, tleLine2: elements.tleLine2! }
      : { ...ISS_OMM },
    transformations: ["test"],
    dataMode: "fresh",
  });
  return createRealSatelliteRecord({
    elements,
    category: elements.noradCatalogId === 25544 ? "space-station" : "scientific-research",
    provenance,
    builtAtUnixSeconds: elements.epochUnixSeconds + 60,
  });
}

function expectVectorClose(actual: { x: number; y: number; z: number }, expected: [number, number, number], tolerance: number): void {
  expect(Math.abs(actual.x - expected[0])).toBeLessThan(tolerance);
  expect(Math.abs(actual.y - expected[1])).toBeLessThan(tolerance);
  expect(Math.abs(actual.z - expected[2])).toBeLessThan(tolerance);
}

describe("SGP4 reference cases (Vallado verification TLEs)", () => {
  const propagator = new SGP4Propagator();

  it("matches reference TEME positions and velocities for satellite 00005 at the epoch and later times", () => {
    const elements = tleElements(TLE_00005_L1, TLE_00005_L2);
    const at0 = propagator.propagateAtMinutesSinceEpoch(elements, 0);
    expect(at0.frame).toBe("TEME");
    expect(at0.model).toBe("SGP4");
    expectVectorClose(at0.positionTemeKm, [7022.46529266, -1400.08296755, 0.03995155], 1e-4);
    expectVectorClose(at0.velocityTemeKmPerSecond, [1.893841015, 6.405893759, 4.534807250], 1e-4);

    const at360 = propagator.propagateAtMinutesSinceEpoch(elements, 360);
    expectVectorClose(at360.positionTemeKm, [-7154.03120202, -3783.17682504, -3536.19412294], 1e-4);
    expectVectorClose(at360.velocityTemeKmPerSecond, [4.741887409, -4.151817765, -2.093935425], 1e-4);

    const at720 = propagator.propagateAtMinutesSinceEpoch(elements, 720);
    expectVectorClose(at720.positionTemeKm, [-7134.59340119, 6531.68641334, 3260.27186483], 1e-4);
    expectVectorClose(at720.velocityTemeKmPerSecond, [-4.113793027, -2.911922039, -2.557327851], 1e-4);
  });

  it("matches reference values for satellite 04632 at epoch and earlier negative time", () => {
    const elements = tleElements(TLE_04632_L1, TLE_04632_L2);
    const at0 = propagator.propagateAtMinutesSinceEpoch(elements, 0);
    expectVectorClose(at0.positionTemeKm, [2334.11450085, -41920.44035349, -0.03867437], 1e-4);
    expectVectorClose(at0.velocityTemeKmPerSecond, [2.826321032, -0.065091664, 0.570936053], 1e-4);

    const earlier = propagator.propagateAtMinutesSinceEpoch(elements, -5184);
    expectVectorClose(earlier.positionTemeKm, [-29020.02587128, 13819.84419063, -5713.33679183], 1e-4);
    expectVectorClose(earlier.velocityTemeKmPerSecond, [-1.768068390, -3.235371192, -0.395206135], 1e-4);
  });

  it("propagates consistently through Unix seconds with correct epoch handling", () => {
    const elements = tleElements(TLE_00005_L1, TLE_00005_L2);
    const atEpoch = propagator.propagateAtUnixSeconds(elements, elements.epochUnixSeconds);
    expectVectorClose(atEpoch.positionTemeKm, [7022.46529266, -1400.08296755, 0.03995155], 1e-4);
    const at360 = propagator.propagateAtUnixSeconds(elements, elements.epochUnixSeconds + 360 * 60);
    expect(at360.minutesSinceEpoch).toBeCloseTo(360, 9);
    expectVectorClose(at360.positionTemeKm, [-7154.03120202, -3783.17682504, -3536.19412294], 1e-4);
    expect(propagator.cacheSize).toBeGreaterThan(0);
    propagator.clearCache();
    expect(propagator.cacheSize).toBe(0);
  });

  it("reports invalid, expired and unpropagatable records with explicit errors", () => {
    const elements = tleElements(TLE_00005_L1, TLE_00005_L2);
    expect(() => propagator.propagateAtUnixSeconds(elements, elements.epochUnixSeconds + 31 * 86_400)).toThrowError(SGP4PropagationError);
    try {
      propagator.propagateAtUnixSeconds(elements, elements.epochUnixSeconds + 31 * 86_400);
    } catch (error) {
      expect((error as SGP4PropagationError).code).toBe("expired-elements");
    }
    expect(() => propagator.propagateAtMinutesSinceEpoch(elements, Number.NaN)).toThrowError(SGP4PropagationError);
    expect(() => propagator.propagateAtUnixSeconds({ ...elements, meanMotionRevPerDay: 0 }, elements.epochUnixSeconds)).toThrowError(
      /mean motion/i,
    );
    expect(() => propagator.propagateAtUnixSeconds({ ...elements, ephemerisType: 1 }, elements.epochUnixSeconds)).toThrowError(
      /ephemeris type/i,
    );
    expect(() => propagator.propagateAtUnixSeconds({ ...elements, eccentricity: 1.2 }, elements.epochUnixSeconds)).toThrowError(
      /eccentricity/i,
    );
    // Eccentricity out of range is rejected by our validation; a valid but bad TLE
    // can still fail inside satellite.js and must be surfaced as an SGP4 error.
    const parsed = parseTleLines(TLE_00005_L1, TLE_00005_L2);
    expect(parsed.ok).toBe(true);
  });

  it("propagates OMM records and produces calculated state with geodetic and scene coordinates", () => {
    const parsed = parseOmmJsonRecord(ISS_OMM);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const record = testRecord(parsed.record.elements);
    const at = record.elements.epochUnixSeconds + 3_600;
    const state = propagateSatelliteRecord(record, at);
    expect(state.label).toBe("CALCULATED");
    expect(state.accuracyWarning).toBeNull();
    expect(Number.isFinite(state.geodetic.latitudeDeg)).toBe(true);
    expect(Number.isFinite(state.geodetic.longitudeDeg)).toBe(true);
    expect(state.geodetic.altitudeMeters).toBeGreaterThan(100_000);
    expect(state.geodetic.altitudeMeters).toBeLessThan(2_000_000);
    expect(state.positionEciMeters.x).toBeCloseTo(state.temePositionMeters.x, 6);
    expect(state.speedMetersPerSecond).toBeGreaterThan(6_000);
    expect(state.speedMetersPerSecond).toBeLessThan(9_000);

    // Source-oriented checks: TEME km to meters and ECEF rotate without changing range.
    const temeMeters = temeKmToMeters({ x: 7_000, y: 1_000, z: 2_000 });
    expect(temeMeters).toEqual({ x: 7_000_000, y: 1_000_000, z: 2_000_000 });
    const ecef = temeToEcefMeters(temeMeters, at);
    const radius = Math.hypot(temeMeters.x, temeMeters.y, temeMeters.z);
    expect(Math.hypot(ecef.x, ecef.y, ecef.z)).toBeCloseTo(radius, 4);
    const geodetic = temeToGeodeticDegrees(temeMeters, at);
    expect(geodetic.altitudeMeters).toBeCloseTo(radius - EARTH_MEAN_RADIUS_METERS, 2);
    const scene = temeToScene(temeMeters);
    expect(Math.hypot(scene.x, scene.y, scene.z)).toBeCloseTo(radius / EARTH_MEAN_RADIUS_METERS, 6);
    expect(scene.y).toBeCloseTo(temeMeters.z / EARTH_MEAN_RADIUS_METERS, 6);
    expect(scene.z).toBeCloseTo(-temeMeters.y / EARTH_MEAN_RADIUS_METERS, 6);
    expect(FRAME_DOCUMENTATION.ecef).toContain("GMST");
  });

  it("warns after 7 days from epoch and safely skips expired records in batch propagation", () => {
    const parsed = parseOmmJsonRecord(ISS_OMM);
    if (!parsed.ok) return;
    const record = testRecord(parsed.record.elements);
    const warned = propagateSatelliteRecord(record, record.elements.epochUnixSeconds + 8 * 86_400);
    expect(warned.accuracyWarning).toContain("degraded");
    expect(warned.accuracyWarning).toContain("8.0 days");
    const results = propagateCatalogSafely([record], record.elements.epochUnixSeconds + 40 * 86_400);
    expect(results[0]!.state).toBeNull();
    expect(results[0]!.errorCode).toBe("expired-elements");
    expect(results[0]!.error).toContain("propagation limit");

    const tracker = new SatelliteTracker();
    const frame = tracker.track(record, record.elements.epochUnixSeconds);
    expect(frame.state).not.toBeNull();
    expect(frame.error).toBeNull();
    const expiredFrame = tracker.track(record, record.elements.epochUnixSeconds + 40 * 86_400);
    expect(expiredFrame.state).toBeNull();
    expect(expiredFrame.error).toContain("Unavailable at this time");
  });

  it("moves over time and completes a trajectory sample", () => {
    const parsed = parseOmmJsonRecord(ISS_OMM);
    if (!parsed.ok) return;
    const record = testRecord(parsed.record.elements);
    const t0 = parsed.record.elements.epochUnixSeconds;
    const state0 = propagateSatelliteRecord(record, t0);
    const state60 = propagateSatelliteRecord(record, t0 + 60);
    const displacement = Math.hypot(
      state60.positionEciMeters.x - state0.positionEciMeters.x,
      state60.positionEciMeters.y - state0.positionEciMeters.y,
      state60.positionEciMeters.z - state0.positionEciMeters.z,
    );
    expect(displacement).toBeGreaterThan(300_000);
    expect(displacement).toBeLessThan(600_000);

    const tracker = new SatelliteTracker();
    const trajectory = tracker.trajectory(record, t0, { points: 48 });
    expect(trajectory.points.length).toBe(49);
    expect(trajectory.label).toBe("CALCULATED");
    expect(trajectory.periodSeconds).toBeCloseTo(SECONDS_PER_DAY / 15.49970573, 3);
    const first = trajectory.points[0]!;
    const last = trajectory.points[trajectory.points.length - 1]!;
    expect(Math.abs(last.unixSeconds - first.unixSeconds)).toBeCloseTo(trajectory.periodSeconds, 3);
    expect(getDefaultPropagator()).toBe(getDefaultPropagator());
  });
});
