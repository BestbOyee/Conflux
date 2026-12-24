/**
 * Approximate geometric pass prediction using SGP4 positions.
 *
 * Method: propagate at a fixed sample cadence, find horizon crossings for the
 * observer's minimum elevation threshold, refine rise/set by bisection, then
 * find maximum elevation with a golden-section search. The pass is geometric
 * only (no terrain, refraction or sunlight/optical visibility) and does not
 * imply a working communication link.
 */

import type {
  ObserverLocation,
  PassPredictionOptions,
  PassPredictionResult,
  PassSample,
  RealSatelliteRecord,
  SatellitePass,
} from "@/types/realWorld";
import type { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";
import { SGP4PropagationError } from "@/lib/real-world/propagation/SGP4Propagator";
import { calculateLookAngles, validateObserver } from "./ObserverGeometry";

export const DEFAULT_PASS_SEARCH_HOURS = 24;
export const DEFAULT_PASS_MAX_PASSES = 5;
export const DEFAULT_PASS_SAMPLE_STEP_SECONDS = 30;
export const MAX_PASS_SEARCH_HOURS = 168;
const BISECTION_TOLERANCE_SECONDS = 0.25;
const GOLDEN_SECTION_TOLERANCE_SECONDS = 0.5;
const MAX_PASS_SAMPLES = 48;

interface LookSample {
  unixSeconds: number;
  elevationDeg: number;
  azimuthDeg: number;
  rangeMeters: number;
  visible: boolean;
}

function sampleAt(
  record: RealSatelliteRecord,
  observer: ObserverLocation,
  unixSeconds: number,
  minimumElevationDeg: number,
  propagator?: SGP4Propagator,
): LookSample {
  const result = calculateLookAngles(record, observer, unixSeconds, {
    propagator,
    minimumElevationDeg,
  });
  return {
    unixSeconds,
    elevationDeg: result.lookAngles.elevationDeg,
    azimuthDeg: result.lookAngles.azimuthDeg,
    rangeMeters: result.lookAngles.rangeMeters,
    visible: result.lookAngles.elevationDeg >= minimumElevationDeg,
  };
}

function bisectCrossing(
  record: RealSatelliteRecord,
  observer: ObserverLocation,
  lowTime: number,
  highTime: number,
  minimumElevationDeg: number,
  lowIsVisible: boolean,
  propagator?: SGP4Propagator,
): number {
  let low = lowTime;
  let high = highTime;
  for (let iteration = 0; iteration < 40; iteration += 1) {
    if (high - low <= BISECTION_TOLERANCE_SECONDS) break;
    const mid = (low + high) / 2;
    const midVisible = sampleAt(record, observer, mid, minimumElevationDeg, propagator).visible;
    if (midVisible === lowIsVisible) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return (low + high) / 2;
}

function goldenSectionMaxElevation(
  record: RealSatelliteRecord,
  observer: ObserverLocation,
  lowTime: number,
  highTime: number,
  minimumElevationDeg: number,
  propagator?: SGP4Propagator,
): { time: number; sample: LookSample } {
  const phi = (Math.sqrt(5) - 1) / 2;
  let left = lowTime;
  let right = highTime;
  let c = right - phi * (right - left);
  let d = left + phi * (right - left);
  let fc = sampleAt(record, observer, c, minimumElevationDeg, propagator).elevationDeg;
  let fd = sampleAt(record, observer, d, minimumElevationDeg, propagator).elevationDeg;
  for (let iteration = 0; iteration < 60; iteration += 1) {
    if (right - left <= GOLDEN_SECTION_TOLERANCE_SECONDS) break;
    if (fc > fd) {
      right = d;
      d = c;
      fd = fc;
      c = right - phi * (right - left);
      fc = sampleAt(record, observer, c, minimumElevationDeg, propagator).elevationDeg;
    } else {
      left = c;
      c = d;
      fc = fd;
      d = left + phi * (right - left);
      fd = sampleAt(record, observer, d, minimumElevationDeg, propagator).elevationDeg;
    }
  }
  const candidates = [left, right, (left + right) / 2, c, d];
  let bestTime = candidates[0]!;
  let bestSample = sampleAt(record, observer, bestTime, minimumElevationDeg, propagator);
  for (const candidate of candidates.slice(1)) {
    if (candidate < lowTime || candidate > highTime) continue;
    const sample = sampleAt(record, observer, candidate, minimumElevationDeg, propagator);
    if (sample.elevationDeg > bestSample.elevationDeg) {
      bestTime = candidate;
      bestSample = sample;
    }
  }
  return { time: bestTime, sample: bestSample };
}

function buildPassSamples(
  record: RealSatelliteRecord,
  observer: ObserverLocation,
  minimumElevationDeg: number,
  riseTime: number,
  maxTime: number,
  setTime: number,
  propagator?: SGP4Propagator,
): PassSample[] {
  const times = new Set<number>([riseTime, maxTime, setTime]);
  const duration = Math.max(1, setTime - riseTime);
  const extra = Math.min(MAX_PASS_SAMPLES - 3, Math.max(8, Math.floor(duration / 15)));
  for (let index = 1; index <= extra; index += 1) {
    const fraction = index / (extra + 1);
    times.add(riseTime + fraction * (setTime - riseTime));
  }
  return [...times]
    .sort((a, b) => a - b)
    .map((unixSeconds) => {
      const sample = sampleAt(record, observer, unixSeconds, minimumElevationDeg, propagator);
      return {
        unixSeconds,
        elevationDeg: sample.elevationDeg,
        azimuthDeg: sample.azimuthDeg,
        rangeMeters: sample.rangeMeters,
      };
    });
}

export function clampPassOptions(
  options: Partial<PassPredictionOptions>,
  observer: ObserverLocation,
): PassPredictionOptions {
  const startUnixSeconds = options.startUnixSeconds ?? Math.floor(Date.now() / 1_000);
  const searchHours = Math.min(MAX_PASS_SEARCH_HOURS, Math.max(1, options.searchHours ?? DEFAULT_PASS_SEARCH_HOURS));
  const maxPasses = Math.min(20, Math.max(1, Math.floor(options.maxPasses ?? DEFAULT_PASS_MAX_PASSES)));
  const sampleStepSeconds = Math.min(
    300,
    Math.max(10, Math.round(options.sampleStepSeconds ?? DEFAULT_PASS_SAMPLE_STEP_SECONDS)),
  );
  const minimumElevationDeg = Math.min(
    90,
    Math.max(0, options.minimumElevationDeg ?? observer.minimumElevationDeg),
  );
  return { startUnixSeconds, searchHours, maxPasses, sampleStepSeconds, minimumElevationDeg };
}

/**
 * Predict geometric passes of a satellite over an observer between start and
 * start + searchHours. A pass already in progress at the window start is not
 * returned (its rise time is before the window); a pass still in progress at
 * the window end is skipped because its set time is unknown within the window.
 */
export function predictPasses(
  record: RealSatelliteRecord,
  observer: ObserverLocation,
  options: Partial<PassPredictionOptions> = {},
  propagator?: SGP4Propagator,
): PassPredictionResult {
  validateObserver(observer);
  const resolved = clampPassOptions(options, observer);
  const minimumElevationDeg = resolved.minimumElevationDeg ?? observer.minimumElevationDeg;
  const start = resolved.startUnixSeconds;
  const end = start + resolved.searchHours * 3_600;
  const passes: SatellitePass[] = [];
  let note =
    "Geometric passes only: calculated from SGP4 positions above the observer's minimum elevation. Not optical (sunlight) visibility and not a guarantee of a communication link.";

  const evaluate = (time: number): LookSample =>
    sampleAt(record, observer, time, minimumElevationDeg, propagator);

  let previous: LookSample;
  try {
    previous = evaluate(start);
  } catch (error) {
    const message =
      error instanceof SGP4PropagationError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Propagation failed at the start of the pass search.";
    return {
      satelliteId: record.id,
      noradCatalogId: record.noradCatalogId,
      observer,
      startUnixSeconds: start,
      endUnixSeconds: end,
      passes: [],
      label: "CALCULATED",
      note: `Geometric passes only: calculated from SGP4 positions above the observer's minimum elevation. ${note} Pass search stopped early at ${new Date(start * 1_000).toISOString()}: ${message}`,
    };
  }
  let passInProgressAtStart = previous.visible;
  let lastError: string | null = null;
  let currentRiseTime: number | null = null;
  let currentRiseSample: LookSample | null = null;
  let currentEndTime: number | null = null;
  let scannedUntil = start;

  // Walk samples. If propagation becomes unavailable later (for example an
  // expired record near the 30-day limit), stop early and note the partial window.
  for (let time = start + resolved.sampleStepSeconds; time <= end + 1e-9; time += resolved.sampleStepSeconds) {
    let current: LookSample;
    try {
      current = evaluate(time);
    } catch (error) {
      lastError =
        error instanceof SGP4PropagationError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Propagation failed during pass prediction.";
      break;
    }
    scannedUntil = time;

    if (!previous.visible && current.visible) {
      // Rising crossing.
      const riseTime = bisectCrossing(
        record,
        observer,
        previous.unixSeconds,
        current.unixSeconds,
        minimumElevationDeg,
        false,
        propagator,
      );
      const riseSample = evaluate(riseTime);
      currentRiseTime = riseTime;
      currentRiseSample = riseSample;
      currentEndTime = null;
    } else if (previous.visible && !current.visible) {
      // Setting crossing.
      const setTime = bisectCrossing(
        record,
        observer,
        previous.unixSeconds,
        current.unixSeconds,
        minimumElevationDeg,
        true,
        propagator,
      );
      if (currentRiseTime !== null && currentRiseSample !== null) {
        const riseTimeForPass = currentRiseTime;
        const riseSampleForPass = currentRiseSample;
        currentEndTime = setTime;
        const maxResult = goldenSectionMaxElevation(
          record,
          observer,
          riseTimeForPass,
          setTime,
          minimumElevationDeg,
          propagator,
        );
        const setSample = evaluate(setTime);
        const samples = buildPassSamples(
          record,
          observer,
          minimumElevationDeg,
          riseTimeForPass,
          maxResult.time,
          setTime,
          propagator,
        );
        passes.push({
          satelliteId: record.id,
          noradCatalogId: record.noradCatalogId,
          satelliteName: record.name,
          observer,
          riseUnixSeconds: riseTimeForPass,
          maxUnixSeconds: maxResult.time,
          setUnixSeconds: setTime,
          durationSeconds: setTime - riseTimeForPass,
          maxElevationDeg: maxResult.sample.elevationDeg,
          riseAzimuthDeg: riseSampleForPass.azimuthDeg,
          maxAzimuthDeg: maxResult.sample.azimuthDeg,
          setAzimuthDeg: setSample.azimuthDeg,
          approximate: true,
          method: "sampling-plus-bisection-refinement",
          samples,
        });
        if (passes.length >= resolved.maxPasses) {
          currentRiseTime = null;
          currentRiseSample = null;
          previous = current;
          break;
        }
        currentRiseTime = null;
        currentRiseSample = null;
      }
    }

    // The first visible sample after the start belongs to a pass already in
    // progress; once it sets, subsequent passes start cleanly.
    if (previous.visible && !current.visible) {
      passInProgressAtStart = false;
      currentEndTime = null;
    }
    previous = current;
  }

  if (passInProgressAtStart && currentRiseTime === null) {
    note += " A pass was already above the minimum elevation when the search window started; it is not listed as a full pass.";
  }
  if (lastError !== null) {
    note += ` Pass search stopped early at ${new Date(scannedUntil * 1_000).toISOString()}: ${lastError}`;
  } else if (previous.visible && currentRiseTime !== null && currentEndTime === null) {
    note +=
      " A pass was still above the horizon when the search window ended; its set time is outside the window, so it is not listed.";
  }
  if (passes.length === 0 && lastError === null) {
    note += ` No passes above ${minimumElevationDeg.toFixed(1)}° were found in the next ${resolved.searchHours} hour(s). Try a longer search window, lower minimum elevation, or another observer.`;
  }

  return {
    satelliteId: record.id,
    noradCatalogId: record.noradCatalogId,
    observer,
    startUnixSeconds: start,
    endUnixSeconds: end,
    passes,
    label: "CALCULATED",
    note,
  };
}

/** Convenience helper returning the first predicted pass or null. */
export function predictNextPass(
  record: RealSatelliteRecord,
  observer: ObserverLocation,
  options: Partial<PassPredictionOptions> = {},
  propagator?: SGP4Propagator,
): SatellitePass | null {
  const result = predictPasses(
    record,
    observer,
    { ...options, maxPasses: 1, sampleStepSeconds: options.sampleStepSeconds ?? 20 },
    propagator,
  );
  return result.passes[0] ?? null;
}
