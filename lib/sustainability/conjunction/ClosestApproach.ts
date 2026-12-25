/**
 * Coarse sampling + local-minimum refinement for closest approach calculation.
 *
 * Algorithm (deterministic):
 * 1. Evaluate both objects at all sample times start + i·step (and end).
 * 2. Mark propagation failures; only valid samples participate in minima.
 * 3. Find local minima of separation within each run of valid samples
 *    (including run endpoints, because a minimum can sit next to a failure or
 *    at the interval boundary).
 * 4. Refine each local minimum with a golden-section search over its
 *    neighbouring sample bracket, evaluating the same propagators at each
 *    trial time.
 * 5. Reject candidates whose refined separation exceeds the threshold.
 *
 * Separation is the Euclidean norm of relative position in the common ECI
 * frame. Relative velocity is the norm of relative velocity in the same frame.
 * No probability of collision is computed.
 */

import type { OrbitalObject, OrbitalStateVector } from "@/types/sustainability";
import type { Vec3 } from "@/types/space";
import type { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";
import { propagateOrbitalObject } from "@/lib/sustainability/propagation/ObjectPropagation";
import {
  relativePositionMeters,
  relativeSpeedMps,
  relativeVelocityMps,
  separationMeters,
  vec3Magnitude,
} from "./RelativeMotion";

export interface EvaluatedObjectState {
  state: OrbitalStateVector | null;
  error: string | null;
}

export type ObjectStateEvaluator = (unixSeconds: number) => EvaluatedObjectState;

export function evaluatorForObject(
  object: OrbitalObject,
  propagator?: SGP4Propagator,
): ObjectStateEvaluator {
  return (unixSeconds: number): EvaluatedObjectState => {
    const result = propagateOrbitalObject(object, unixSeconds, propagator);
    return {
      state: result.state,
      error: result.error,
    };
  };
}

export interface ApproachCandidate {
  closestApproachUnixSeconds: number;
  minimumSeparationMeters: number;
  relativeVelocityMetersPerSecond: number;
  firstState: OrbitalStateVector;
  secondState: OrbitalStateVector;
  relativePositionEciMeters: Vec3;
  relativeVelocityVectorMetersPerSecond: Vec3;
}

export interface ApproachSearchResult {
  approaches: ApproachCandidate[];
  validPairSamples: number;
  invalidPairSamples: number;
  firstPropagationValid: boolean;
  secondPropagationValid: boolean;
  valid: boolean;
  notes: string[];
  firstErrors: string[];
  secondErrors: string[];
}

function evaluatePair(
  first: ObjectStateEvaluator,
  second: ObjectStateEvaluator,
  unixSeconds: number,
): {
  ok: boolean;
  firstState: OrbitalStateVector | null;
  secondState: OrbitalStateVector | null;
  separation: number;
  firstError: string | null;
  secondError: string | null;
} {
  const a = first(unixSeconds);
  const b = second(unixSeconds);
  if (a.state === null || b.state === null) {
    return {
      ok: false,
      firstState: a.state,
      secondState: b.state,
      separation: Number.POSITIVE_INFINITY,
      firstError: a.error,
      secondError: b.error,
    };
  }
  return {
    ok: true,
    firstState: a.state,
    secondState: b.state,
    separation: separationMeters(a.state.positionEciMeters, b.state.positionEciMeters),
    firstError: null,
    secondError: null,
  };
}

interface RefinedPoint {
  unixSeconds: number;
  separation: number;
  firstState: OrbitalStateVector;
  secondState: OrbitalStateVector;
}

function goldenSectionMinimise(
  first: ObjectStateEvaluator,
  second: ObjectStateEvaluator,
  lowSeconds: number,
  highSeconds: number,
  maxIterations = 64,
  toleranceSeconds = 1e-3,
): RefinedPoint | null {
  if (!(highSeconds > lowSeconds)) return null;
  const invPhi = (Math.sqrt(5) - 1) / 2;
  let low = lowSeconds;
  let high = highSeconds;
  let c = high - invPhi * (high - low);
  let d = low + invPhi * (high - low);
  let fc = evaluatePair(first, second, c);
  let fd = evaluatePair(first, second, d);
  if (!fc.ok || !fd.ok) {
    // Try endpoint values as a safe fallback before giving up.
    const atLow = evaluatePair(first, second, low);
    const atHigh = evaluatePair(first, second, high);
    const candidates = [atLow, atHigh].filter((entry) => entry.ok);
    if (candidates.length === 0) return null;
    const best = candidates.reduce((left, right) => (right.separation < left.separation ? right : left));
    if (best.firstState === null || best.secondState === null) return null;
    const time = best === atLow ? low : high;
    return {
      unixSeconds: time,
      separation: best.separation,
      firstState: best.firstState,
      secondState: best.secondState,
    };
  }
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    if (high - low <= toleranceSeconds) break;
    if (fc.separation <= fd.separation) {
      high = d;
      d = c;
      fd = fc;
      c = high - invPhi * (high - low);
      fc = evaluatePair(first, second, c);
      if (!fc.ok) break;
    } else {
      low = c;
      c = d;
      fc = fd;
      d = low + invPhi * (high - low);
      fd = evaluatePair(first, second, d);
      if (!fd.ok) break;
    }
  }
  const mid = (low + high) / 2;
  const atMid = evaluatePair(first, second, mid);
  const atLow = evaluatePair(first, second, low);
  const atHigh = evaluatePair(first, second, high);
  const options: Array<{ t: number; entry: ReturnType<typeof evaluatePair> }> = [
    { t: mid, entry: atMid },
    { t: low, entry: atLow },
    { t: high, entry: atHigh },
    { t: c, entry: fc },
    { t: d, entry: fd },
  ];
  const validOptions = options.filter(
    (option) => option.entry.ok && option.entry.firstState !== null && option.entry.secondState !== null,
  );
  if (validOptions.length === 0) return null;
  const best = validOptions.reduce((left, right) =>
    right.entry.separation < left.entry.separation ? right : left,
  );
  if (best.entry.firstState === null || best.entry.secondState === null) return null;
  return {
    unixSeconds: best.t,
    separation: best.entry.separation,
    firstState: best.entry.firstState,
    secondState: best.entry.secondState,
  };
}

function buildCandidate(point: RefinedPoint): ApproachCandidate {
  const relativePosition = relativePositionMeters(
    point.firstState.positionEciMeters,
    point.secondState.positionEciMeters,
  );
  const relativeVelocity = relativeVelocityMps(
    point.firstState.velocityEciMetersPerSecond,
    point.secondState.velocityEciMetersPerSecond,
  );
  return {
    closestApproachUnixSeconds: point.unixSeconds,
    minimumSeparationMeters: point.separation,
    relativeVelocityMetersPerSecond: vec3Magnitude(relativeVelocity),
    firstState: point.firstState,
    secondState: point.secondState,
    relativePositionEciMeters: relativePosition,
    relativeVelocityVectorMetersPerSecond: relativeVelocity,
  };
}

export interface ApproachSearchOptions {
  startUnixSeconds: number;
  endUnixSeconds: number;
  sampleStepSeconds: number;
  thresholdMeters: number;
  maxSamplePoints?: number;
}

export function findCloseApproaches(
  first: ObjectStateEvaluator,
  second: ObjectStateEvaluator,
  options: ApproachSearchOptions,
): ApproachSearchResult {
  const {
    startUnixSeconds,
    endUnixSeconds,
    sampleStepSeconds,
    thresholdMeters,
  } = options;
  if (!Number.isFinite(startUnixSeconds) || !Number.isFinite(endUnixSeconds)) {
    throw new RangeError("Screening interval times must be finite.");
  }
  if (!(endUnixSeconds > startUnixSeconds)) {
    throw new RangeError("Screening end time must be greater than start time.");
  }
  if (!Number.isFinite(sampleStepSeconds) || sampleStepSeconds <= 0) {
    throw new RangeError("Sample step must be a positive finite number of seconds.");
  }
  if (typeof thresholdMeters !== "number" || Number.isNaN(thresholdMeters) || thresholdMeters <= 0) {
    throw new RangeError("Screening threshold must be a positive number of meters.");
  }
  const maxSamplePoints = Math.max(3, Math.floor(options.maxSamplePoints ?? 20_000));
  const baseSampleCount = Math.floor((endUnixSeconds - startUnixSeconds) / sampleStepSeconds) + 1;
  if (baseSampleCount > maxSamplePoints) {
    throw new RangeError(
      `Screening interval needs ${baseSampleCount} samples per pair, above the limit of ${maxSamplePoints}. Increase the sample step or shorten the interval.`,
    );
  }
  const times: number[] = [];
  for (let index = 0; index < baseSampleCount; index += 1) {
    const t = startUnixSeconds + index * sampleStepSeconds;
    if (t < endUnixSeconds) times.push(t);
  }
  const lastTime = times[times.length - 1] ?? startUnixSeconds;
  if (endUnixSeconds > lastTime + 1e-9) times.push(endUnixSeconds);

  const separations: number[] = [];
  const valid: boolean[] = [];
  const firstErrors = new Set<string>();
  const secondErrors = new Set<string>();
  let validPairSamples = 0;
  let invalidPairSamples = 0;

  for (const t of times) {
    const evaluated = evaluatePair(first, second, t);
    if (evaluated.ok) {
      validPairSamples += 1;
      valid.push(true);
      separations.push(evaluated.separation);
    } else {
      invalidPairSamples += 1;
      valid.push(false);
      separations.push(Number.POSITIVE_INFINITY);
      if (evaluated.firstError !== null) firstErrors.add(evaluated.firstError);
      if (evaluated.secondError !== null) secondErrors.add(evaluated.secondError);
    }
  }

  const firstPropagationValid = firstErrors.size === 0;
  const secondPropagationValid = secondErrors.size === 0;
  const notes: string[] = [];
  if (invalidPairSamples > 0) {
    notes.push(
      `${invalidPairSamples} sample time(s) could not be propagated for both objects and were excluded from this pair's minima search.`,
    );
  }
  if (validPairSamples === 0) {
    notes.push("No valid propagation sample exists for this pair; no conjunction can be reported.");
    return {
      approaches: [],
      validPairSamples,
      invalidPairSamples,
      firstPropagationValid,
      secondPropagationValid,
      valid: false,
      notes,
      firstErrors: [...firstErrors],
      secondErrors: [...secondErrors],
    };
  }

  const rawApproaches: RefinedPoint[] = [];
  let index = 0;
  while (index < times.length) {
    if (!valid[index]) {
      index += 1;
      continue;
    }
    const runStart = index;
    let runEnd = index;
    while (runEnd + 1 < times.length && valid[runEnd + 1]) runEnd += 1;
    for (let i = runStart; i <= runEnd; i += 1) {
      const d = separations[i]!;
      const leftOk = i === runStart || d <= (separations[i - 1] ?? Number.POSITIVE_INFINITY);
      const rightOk = i === runEnd || d <= (separations[i + 1] ?? Number.POSITIVE_INFINITY);
      if (!leftOk || !rightOk) continue;
      // Avoid refining the same plateau twice.
      if (i > runStart && d === (separations[i - 1] ?? Number.NaN)) continue;
      const lowTime = times[i === runStart ? i : i - 1]!;
      const highTime = times[i === runEnd ? i : i + 1]!;
      if (highTime > lowTime) {
        const refined = goldenSectionMinimise(first, second, lowTime, highTime);
        if (refined !== null) {
          rawApproaches.push(refined);
          continue;
        }
      }
      const sample = evaluatePair(first, second, times[i]!);
      if (sample.ok && sample.firstState !== null && sample.secondState !== null) {
        rawApproaches.push({
          unixSeconds: times[i]!,
          separation: sample.separation,
          firstState: sample.firstState,
          secondState: sample.secondState,
        });
      }
    }
    index = runEnd + 1;
  }

  // Deduplicate refined approaches for this pair by time proximity.
  const dedupeTolerance = Math.max(0.001, Math.min(1, sampleStepSeconds * 0.01));
  const sorted = [...rawApproaches].sort((left, right) => left.unixSeconds - right.unixSeconds);
  const deduped: RefinedPoint[] = [];
  for (const point of sorted) {
    const previous = deduped[deduped.length - 1];
    if (previous !== undefined && Math.abs(point.unixSeconds - previous.unixSeconds) <= dedupeTolerance) {
      if (point.separation < previous.separation) {
        deduped[deduped.length - 1] = point;
      }
      continue;
    }
    deduped.push(point);
  }

  const approaches = deduped
    .filter((point) => point.separation <= thresholdMeters)
    .map((point) => buildCandidate(point))
    .sort(
      (left, right) =>
        left.minimumSeparationMeters - right.minimumSeparationMeters ||
        left.closestApproachUnixSeconds - right.closestApproachUnixSeconds,
    );

  return {
    approaches,
    validPairSamples,
    invalidPairSamples,
    firstPropagationValid,
    secondPropagationValid,
    valid: true,
    notes,
    firstErrors: [...firstErrors],
    secondErrors: [...secondErrors],
  };
}

export interface ClosestApproachSearchResult {
  approach: ApproachCandidate | null;
  valid: boolean;
  notes: string[];
  firstPropagationValid: boolean;
  secondPropagationValid: boolean;
  firstErrors: string[];
  secondErrors: string[];
}

/**
 * Single global closest approach over an interval. Used by maneuver evaluation
 * and separation-time inspection. Uses the same detector/refinement as
 * screening with an unbounded distance threshold, then returns the smallest
 * refined separation.
 */
export function findClosestApproachInInterval(
  first: ObjectStateEvaluator,
  second: ObjectStateEvaluator,
  options: ApproachSearchOptions,
): ClosestApproachSearchResult {
  const result = findCloseApproaches(first, second, {
    ...options,
    thresholdMeters: Number.POSITIVE_INFINITY,
  });
  const approaches = [...result.approaches].sort(
    (left, right) =>
      left.minimumSeparationMeters - right.minimumSeparationMeters ||
      left.closestApproachUnixSeconds - right.closestApproachUnixSeconds,
  );
  return {
    approach: approaches[0] ?? null,
    valid: result.valid,
    notes: result.notes,
    firstPropagationValid: result.firstPropagationValid,
    secondPropagationValid: result.secondPropagationValid,
    firstErrors: result.firstErrors,
    secondErrors: result.secondErrors,
  };
}

export function relativeSpeedAtStates(first: OrbitalStateVector, second: OrbitalStateVector): number {
  return relativeSpeedMps(first.velocityEciMetersPerSecond, second.velocityEciMetersPerSecond);
}
