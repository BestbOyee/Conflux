import { describe, expect, it } from "vitest";
import { loadRealWorldCatalog } from "@/lib/real-world/ingestion/DataIngestionService";
import { BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX } from "@/lib/real-world/data-sources/bundledSnapshot";
import {
  OBSERVER_PRESETS,
  angularSeparationDeg,
  calculateLookAngles,
  lookAnglesFromEcef,
  observerEcefMeters,
  validateObserver,
} from "@/lib/real-world/tracking/ObserverGeometry";
import {
  DEFAULT_PASS_MAX_PASSES,
  predictNextPass,
  predictPasses,
} from "@/lib/real-world/tracking/PassPredictor";
import { PlaybackClock, PLAYBACK_SPEED_PRESETS } from "@/lib/real-world/tracking/PlaybackClock";
import { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";
import { propagateSatelliteRecord } from "@/lib/real-world/propagation/PropagationService";
import { temeToEcefMeters } from "@/lib/real-world/propagation/CoordinateTransform";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import type { ObserverLocation, RealSatelliteRecord } from "@/types/realWorld";

async function bundledCatalog() {
  const result = await loadRealWorldCatalog({
    sourceId: "bundled-snapshot",
    nowUnixSeconds: BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX,
  });
  return result.catalog;
}

function recordByName(records: readonly RealSatelliteRecord[], fragment: string): RealSatelliteRecord {
  const record = records.find((item) => item.name.includes(fragment));
  if (record === undefined) throw new Error(`Test record ${fragment} not found`);
  return record;
}

const EQUATOR_OBSERVER: ObserverLocation = {
  id: "test-equator",
  name: "Equator test observer",
  latitudeDeg: 0,
  longitudeDeg: 0,
  altitudeMeters: 0,
  minimumElevationDeg: 10,
  label: "ASSUMED",
};

const NORTH_POLE_OBSERVER: ObserverLocation = {
  id: "test-pole",
  name: "North Pole test observer",
  latitudeDeg: 90,
  longitudeDeg: 0,
  altitudeMeters: 0,
  minimumElevationDeg: 10,
  label: "ASSUMED",
};

describe("observer geometry", () => {
  it("calculates elevation, azimuth and range in the local ENU frame", () => {
    const observer = EQUATOR_OBSERVER;
    const observerEcef = observerEcefMeters(observer);
    expect(observerEcef.x).toBeCloseTo(EARTH_MEAN_RADIUS_METERS, 3);

    const above = lookAnglesFromEcef({ x: 7_000_000, y: 0, z: 0 }, observer);
    expect(above.elevationDeg).toBeCloseTo(90, 4);
    expect(above.azimuthDeg).toBeCloseTo(0, 4);
    expect(above.rangeMeters).toBeCloseTo(7_000_000 - EARTH_MEAN_RADIUS_METERS, 3);
    expect(above.visible).toBe(true);
    expect(above.minimumElevationDeg).toBe(10);

    const dueEastLow = lookAnglesFromEcef(
      { x: EARTH_MEAN_RADIUS_METERS + 200_000, y: 800_000, z: 0 },
      observer,
    );
    expect(dueEastLow.azimuthDeg).toBeCloseTo(90, 0);

    const dueWest = lookAnglesFromEcef(
      { x: EARTH_MEAN_RADIUS_METERS + 200_000, y: -800_000, z: 0 },
      observer,
    );
    expect(dueWest.azimuthDeg).toBeCloseTo(270, 0);

    const belowHorizon = lookAnglesFromEcef(
      { x: EARTH_MEAN_RADIUS_METERS - 100_000, y: 0, z: 0 },
      observer,
    );
    expect(belowHorizon.elevationDeg).toBeLessThan(0);
    expect(belowHorizon.visible).toBe(false);
  });

  it("applies minimum elevation thresholds and validates observer input", () => {
    const observer = { ...EQUATOR_OBSERVER, minimumElevationDeg: 30 };
    const target = { x: EARTH_MEAN_RADIUS_METERS + 300_000, y: 600_000, z: 0 };
    const lowThreshold = lookAnglesFromEcef(target, observer, 5);
    const highThreshold = lookAnglesFromEcef(target, observer, 60);
    expect(lowThreshold.elevationDeg).toBe(highThreshold.elevationDeg);
    expect(lowThreshold.visible).toBe(true);
    expect(highThreshold.visible).toBe(false);
    expect(() => validateObserver({ ...observer, latitudeDeg: 95 })).toThrow(/latitude/i);
    expect(() => validateObserver({ ...observer, minimumElevationDeg: -1 })).toThrow(/minimum elevation/i);
    expect(angularSeparationDeg(10, 350)).toBeCloseTo(20, 6);
    expect(angularSeparationDeg(0, 181)).toBeCloseTo(179, 6);
    expect(OBSERVER_PRESETS.every((preset) => preset.label === "ASSUMED")).toBe(true);
  });

  it("calculates satellite look angles from SGP4 states consistently", async () => {
    const catalog = await bundledCatalog();
    const iss = recordByName(catalog.records, "ISS");
    const t = iss.elements.epochUnixSeconds + 1_200;
    const propagator = new SGP4Propagator();
    const state = propagateSatelliteRecord(iss, t, { propagator });
    const expectedEcef = temeToEcefMeters(state.temePositionMeters, t);
    const look = lookAnglesFromEcef(expectedEcef, EQUATOR_OBSERVER);
    const viaCalculator = calculateLookAngles(iss, EQUATOR_OBSERVER, t, { propagator });
    expect(viaCalculator.label).toBe("CALCULATED");
    expect(viaCalculator.lookAngles.elevationDeg).toBeCloseTo(look.elevationDeg, 9);
    expect(viaCalculator.lookAngles.azimuthDeg).toBeCloseTo(look.azimuthDeg, 9);
    expect(viaCalculator.lookAngles.rangeMeters).toBeCloseTo(look.rangeMeters, 4);
    expect(viaCalculator.lookAngles.visible).toBe(look.visible);
  });
});

describe("pass prediction", () => {
  it("finds passes, refines horizon crossings and maximum elevation", async () => {
    const catalog = await bundledCatalog();
    const iss = recordByName(catalog.records, "ISS");
    const observer = OBSERVER_PRESETS[0]!;
    const start = Math.floor(iss.elements.epochUnixSeconds / 1_800) * 1_800;
    const result = predictPasses(iss, observer, {
      startUnixSeconds: start,
      searchHours: 24,
      maxPasses: DEFAULT_PASS_MAX_PASSES,
      sampleStepSeconds: 30,
      minimumElevationDeg: 10,
    });
    expect(result.label).toBe("CALCULATED");
    expect(result.passes.length).toBeGreaterThan(0);
    expect(result.passes.length).toBeLessThanOrEqual(DEFAULT_PASS_MAX_PASSES);
    expect(result.note).toContain("Geometric passes only");
    const minimumElevation = 10;

    let previousSet = start;
    for (const pass of result.passes) {
      expect(pass.approximate).toBe(true);
      expect(pass.method).toBe("sampling-plus-bisection-refinement");
      expect(pass.riseUnixSeconds).toBeGreaterThanOrEqual(previousSet);
      expect(pass.maxUnixSeconds).toBeGreaterThan(pass.riseUnixSeconds);
      expect(pass.maxUnixSeconds).toBeLessThan(pass.setUnixSeconds);
      expect(pass.setUnixSeconds).toBeLessThanOrEqual(result.endUnixSeconds + 1e-6);
      expect(pass.setUnixSeconds - pass.riseUnixSeconds).toBeCloseTo(pass.durationSeconds, 6);
      expect(pass.riseAzimuthDeg).toBeGreaterThanOrEqual(0);
      expect(pass.riseAzimuthDeg).toBeLessThan(360);
      expect(pass.maxAzimuthDeg).toBeGreaterThanOrEqual(0);
      expect(pass.maxAzimuthDeg).toBeLessThan(360);
      expect(pass.setAzimuthDeg).toBeGreaterThanOrEqual(0);
      expect(pass.setAzimuthDeg).toBeLessThan(360);
      expect(pass.maxElevationDeg).toBeGreaterThanOrEqual(minimumElevation);
      expect(pass.samples.length).toBeGreaterThanOrEqual(3);
      expect(pass.samples.length).toBeLessThanOrEqual(48);

      // Refined rise and set are at the horizon threshold.
      const riseLook = calculateLookAngles(iss, observer, pass.riseUnixSeconds, { minimumElevationDeg: minimumElevation });
      const setLook = calculateLookAngles(iss, observer, pass.setUnixSeconds, { minimumElevationDeg: minimumElevation });
      expect(Math.abs(riseLook.lookAngles.elevationDeg - minimumElevation)).toBeLessThan(0.3);
      expect(Math.abs(setLook.lookAngles.elevationDeg - minimumElevation)).toBeLessThan(0.3);
      // Between rise and set the satellite is above the threshold (sample a few points).
      for (let i = 1; i <= 4; i += 1) {
        const sampleTime = pass.riseUnixSeconds + ((pass.setUnixSeconds - pass.riseUnixSeconds) * i) / 5;
        const look = calculateLookAngles(iss, observer, sampleTime, { minimumElevationDeg: minimumElevation });
        expect(look.lookAngles.elevationDeg).toBeGreaterThanOrEqual(minimumElevation - 0.1);
      }
      // Maximum elevation is at least the highest chart sample.
      const highestSample = Math.max(...pass.samples.map((sample) => sample.elevationDeg));
      expect(pass.maxElevationDeg).toBeGreaterThanOrEqual(highestSample - 1e-6);
      expect(pass.samples[0]!.unixSeconds).toBeCloseTo(pass.riseUnixSeconds, 6);
      expect(pass.samples[pass.samples.length - 1]!.unixSeconds).toBeCloseTo(pass.setUnixSeconds, 6);
      previousSet = pass.setUnixSeconds;
    }
  });

  it("is stable across sample cadences (approximate, refined result)", async () => {
    const catalog = await bundledCatalog();
    const iss = recordByName(catalog.records, "ISS");
    const observer = OBSERVER_PRESETS[0]!;
    const start = Math.floor(iss.elements.epochUnixSeconds / 1_800) * 1_800;
    const coarse = predictNextPass(iss, observer, {
      startUnixSeconds: start,
      searchHours: 24,
      sampleStepSeconds: 60,
      minimumElevationDeg: 10,
    });
    const fine = predictNextPass(iss, observer, {
      startUnixSeconds: start,
      searchHours: 24,
      sampleStepSeconds: 15,
      minimumElevationDeg: 10,
    });
    expect(coarse).not.toBeNull();
    expect(fine).not.toBeNull();
    if (coarse === null || fine === null) return;
    expect(Math.abs(coarse.riseUnixSeconds - fine.riseUnixSeconds)).toBeLessThan(60);
    expect(Math.abs(coarse.setUnixSeconds - fine.setUnixSeconds)).toBeLessThan(60);
    expect(Math.abs(coarse.maxElevationDeg - fine.maxElevationDeg)).toBeLessThan(1);
  });

  it("respects observer latitude geometry and returns an informative empty result", async () => {
    const catalog = await bundledCatalog();
    const hst = recordByName(catalog.records, "HST");
    const start = Math.floor(hst.elements.epochUnixSeconds / 1_800) * 1_800;
    // HST's 28.5° inclination never rises above 10° from the North Pole.
    const result = predictPasses(hst, NORTH_POLE_OBSERVER, {
      startUnixSeconds: start,
      searchHours: 24,
      sampleStepSeconds: 60,
      minimumElevationDeg: 10,
    });
    expect(result.passes).toHaveLength(0);
    expect(result.label).toBe("CALCULATED");
    expect(result.note).toContain("No passes above 10.0°");
    expect(result.note).toContain("Try a longer search window");
  });

  it("clamps invalid search options safely and handles expired elements with a note", async () => {
    const catalog = await bundledCatalog();
    const iss = recordByName(catalog.records, "ISS");
    const start = Math.floor(iss.elements.epochUnixSeconds / 1_800) * 1_800;
    const clamped = predictPasses(iss, OBSERVER_PRESETS[0]!, {
      startUnixSeconds: start,
      searchHours: 9_999,
      maxPasses: 999,
      sampleStepSeconds: 1,
      minimumElevationDeg: 250,
    });
    expect(clamped.endUnixSeconds - clamped.startUnixSeconds).toBe(168 * 3_600);
    expect(clamped.passes.length).toBeLessThanOrEqual(20);

    const expiredResult = predictPasses(
      iss,
      OBSERVER_PRESETS[0]!,
      { startUnixSeconds: iss.elements.epochUnixSeconds + 40 * 86_400, searchHours: 2, maxPasses: 2, sampleStepSeconds: 30 },
    );
    expect(expiredResult.passes).toHaveLength(0);
    expect(expiredResult.note).toContain("Pass search stopped early");
    expect(expiredResult.note).toContain("30-day propagation limit");
  });
});

describe("playback clock", () => {
  it("runs independently, advances with elapsed real time and respects pause/speed", () => {
    const clock = new PlaybackClock(1_800_000_000, 1);
    expect(clock.snapshot()).toEqual({ unixSeconds: 1_800_000_000, speedMultiplier: 1, running: false });
    expect(clock.advance(1)).toBe(0);
    clock.play();
    expect(clock.advance(1)).toBe(1);
    expect(clock.unixSeconds).toBe(1_800_000_001);
    clock.setSpeed(60);
    expect(clock.advance(2)).toBe(120);
    expect(clock.unixSeconds).toBe(1_800_000_121);
    clock.pause();
    expect(clock.advance(5)).toBe(0);
    clock.stepBy(3_600);
    expect(clock.unixSeconds).toBe(1_800_003_721);
    clock.setUnixSeconds(123);
    expect(clock.unixSeconds).toBe(123);
    expect(() => clock.setSpeed(0)).toThrow();
    expect(() => clock.setUnixSeconds(Number.NaN)).toThrow();
    expect(PLAYBACK_SPEED_PRESETS).toContain(60);
    expect(clock.advance(100)).toBe(0);
  });
});
