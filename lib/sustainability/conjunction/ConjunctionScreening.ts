/**
 * Conjunction screening pipeline.
 *
 * Deterministic pipeline independent of React:
 * select objects → validate/pre-check propagation → broad-phase radial
 * filtering → propagate and sample pairs → detect local separation minima →
 * refine with golden-section search → calculate miss distance and relative
 * velocity → validate → rank → build records.
 *
 * This is geometric conjunction screening. No covariance is available in
 * public GP catalogs, so no collision probability is calculated.
 */

import type { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";
import type {
  ConjunctionRecord,
  ConjunctionScreeningProgress,
  ConjunctionScreeningRequest,
  ConjunctionScreeningResult,
  ConjunctionObjectDetails,
  OrbitalObject,
} from "@/types/sustainability";
import {
  freshnessForObjectAt,
  propagateOrbitalObject,
} from "@/lib/sustainability/propagation/ObjectPropagation";
import {
  CANDIDATE_FILTERING_ASSUMPTIONS,
  CONJUNCTION_LIMITATIONS,
  SCREENING_METHOD_NOTE,
  conjunctionObjectDetails,
  createConjunctionRecord,
} from "./ConjunctionRecord";
import {
  generateCandidatePairs,
  type ObjectPair,
} from "./CandidateFiltering";
import {
  evaluatorForObject,
  findCloseApproaches,
} from "./ClosestApproach";

export const DEFAULT_CONJUNCTION_SAMPLE_STEP_SECONDS = 60;
export const DEFAULT_CONJUNCTION_THRESHOLD_KM = 50;
export const MIN_CONJUNCTION_SAMPLE_STEP_SECONDS = 1;
export const MAX_CONJUNCTION_SAMPLE_STEP_SECONDS = 3_600;
export const MAX_SCREENING_INTERVAL_SECONDS = 7 * 86_400;
export const DEFAULT_MAX_CANDIDATE_PAIRS = 500;
export const MAX_CANDIDATE_PAIRS_LIMIT = 2_000;
export const DEFAULT_MAX_SAMPLE_POINTS_PER_PAIR = 20_000;
export const ASYNC_SCREENING_YIELD_EVERY_PAIRS = 4;

export interface ScreeningCallbacks {
  onProgress?: (progress: ConjunctionScreeningProgress) => void;
  isCancelled?: () => boolean;
}

interface ScreeningContext {
  request: {
    startUnixSeconds: number;
    endUnixSeconds: number;
    sampleStepSeconds: number;
    thresholdMeters: number;
    computedAtUnixSeconds: number;
  };
  selectedObjects: ConjunctionObjectDetails[];
  selectedObjectCount: number;
  viableObjects: OrbitalObject[];
  failedObjectIds: string[];
  candidatePairs: ObjectPair[];
  candidatePairCount: number;
  filteredPairCount: number;
  truncated: boolean;
  warnings: string[];
  propagator?: SGP4Propagator;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateScreeningRequest(request: ConjunctionScreeningRequest): ValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(request.objectIds) || request.objectIds.length < 2) {
    errors.push("Select at least two distinct orbital objects for screening.");
  } else {
    const unique = new Set(request.objectIds);
    if (unique.size !== request.objectIds.length) {
      errors.push("Screening selection contains duplicate object ids.");
    }
  }
  if (!Number.isFinite(request.startUnixSeconds) || !Number.isFinite(request.endUnixSeconds)) {
    errors.push("Screening interval times must be finite.");
  } else if (request.endUnixSeconds <= request.startUnixSeconds) {
    errors.push("Screening end time must be after the start time.");
  } else if (request.endUnixSeconds - request.startUnixSeconds > MAX_SCREENING_INTERVAL_SECONDS) {
    errors.push("Screening interval is limited to 7 days per run. Shorten the interval.");
  }
  if (!Number.isFinite(request.thresholdKm) || request.thresholdKm <= 0) {
    errors.push("Screening distance threshold must be greater than zero kilometers.");
  } else if (request.thresholdKm > 50_000) {
    errors.push("Screening distance threshold must be at most 50,000 km.");
  }
  const step = request.sampleStepSeconds ?? DEFAULT_CONJUNCTION_SAMPLE_STEP_SECONDS;
  if (
    !Number.isFinite(step) ||
    step < MIN_CONJUNCTION_SAMPLE_STEP_SECONDS ||
    step > MAX_CONJUNCTION_SAMPLE_STEP_SECONDS
  ) {
    errors.push(
      `Sample step must be between ${MIN_CONJUNCTION_SAMPLE_STEP_SECONDS} s and ${MAX_CONJUNCTION_SAMPLE_STEP_SECONDS} s.`,
    );
  }
  if (request.maxPairs !== undefined) {
    if (!Number.isInteger(request.maxPairs) || request.maxPairs < 1 || request.maxPairs > MAX_CANDIDATE_PAIRS_LIMIT) {
      errors.push(`Candidate pair limit must be an integer between 1 and ${MAX_CANDIDATE_PAIRS_LIMIT}.`);
    }
  }
  if (request.maxSamplePointsPerPair !== undefined) {
    if (
      !Number.isInteger(request.maxSamplePointsPerPair) ||
      request.maxSamplePointsPerPair < 3 ||
      request.maxSamplePointsPerPair > 200_000
    ) {
      errors.push("Maximum sample points per pair must be an integer between 3 and 200,000.");
    }
  }
  return { valid: errors.length === 0, errors };
}

function prepareScreening(
  request: ConjunctionScreeningRequest,
  objects: readonly OrbitalObject[],
  propagator?: SGP4Propagator,
): ScreeningContext {
  const validation = validateScreeningRequest(request);
  if (!validation.valid) {
    throw new RangeError(validation.errors.join(" "));
  }
  const objectById = new Map(objects.map((object) => [object.id, object]));
  const requested: OrbitalObject[] = [];
  for (const id of request.objectIds) {
    const object = objectById.get(id);
    if (object === undefined) {
      throw new RangeError(`Unknown orbital object id "${id}" in screening request.`);
    }
    requested.push(object);
  }
  // Deterministic canonical ordering by id.
  const ordered = [...requested].sort((left, right) => left.id.localeCompare(right.id));
  const step = request.sampleStepSeconds ?? DEFAULT_CONJUNCTION_SAMPLE_STEP_SECONDS;
  const startUnixSeconds = request.startUnixSeconds;
  const endUnixSeconds = request.endUnixSeconds;
  const thresholdMeters = request.thresholdKm * 1_000;
  const computedAtUnixSeconds = request.computedAtUnixSeconds ?? startUnixSeconds;
  const maxPairs = request.maxPairs ?? DEFAULT_MAX_CANDIDATE_PAIRS;
  const maxSamplePointsPerPair =
    request.maxSamplePointsPerPair ?? DEFAULT_MAX_SAMPLE_POINTS_PER_PAIR;

  const baseSampleCount = Math.floor((endUnixSeconds - startUnixSeconds) / step) + 2;
  if (baseSampleCount > maxSamplePointsPerPair) {
    throw new RangeError(
      `Screening interval with a ${step} s step needs about ${baseSampleCount} samples per pair, above the limit of ${maxSamplePointsPerPair}. Increase the step or shorten the interval.`,
    );
  }

  const warnings: string[] = [];
  const failedObjectIds: string[] = [];
  const viableObjects: OrbitalObject[] = [];
  for (const object of ordered) {
    const freshness = freshnessForObjectAt(object, startUnixSeconds);
    if (freshness.status === "stale") {
      warnings.push(
        `${object.name}: element/retrieval data is stale at the screening start (${freshness.note}). Position accuracy is degraded.`,
      );
    } else if (freshness.status === "unavailable") {
      warnings.push(`${object.name}: data freshness is unavailable (${freshness.note}).`);
    }
    if (freshness.isExpired) {
      warnings.push(
        `${object.name}: elements are older than the 30-day propagation limit at the screening start.`,
      );
    }
    if (object.validationStatus === "warning") {
      warnings.push(`${object.name}: source validation reported warnings. Inspect the object record for details.`);
    }
    if (object.propagationStatus !== "ready") {
      failedObjectIds.push(object.id);
      warnings.push(`${object.name}: propagation status is unavailable; the object was excluded from screening.`);
      continue;
    }
    const check = propagateOrbitalObject(object, startUnixSeconds, propagator);
    if (check.state === null) {
      failedObjectIds.push(object.id);
      warnings.push(
        `${object.name}: propagation failed at the screening start (${check.error ?? "unknown error"}); the object was excluded.`,
      );
      continue;
    }
    viableObjects.push(object);
  }

  const filtering = generateCandidatePairs(viableObjects, thresholdMeters);
  let candidatePairs = filtering.candidatePairs;
  let truncated = false;
  if (candidatePairs.length > maxPairs) {
    truncated = true;
    warnings.push(
      `Candidate pair count (${candidatePairs.length}) exceeds the configured limit (${maxPairs}). Only the first ${maxPairs} pairs in deterministic order were screened. Results are incomplete.`,
    );
    candidatePairs = candidatePairs.slice(0, maxPairs);
  }

  return {
    request: {
      startUnixSeconds,
      endUnixSeconds,
      sampleStepSeconds: step,
      thresholdMeters,
      computedAtUnixSeconds,
    },
    selectedObjects: ordered.map((object) => conjunctionObjectDetails(object, startUnixSeconds)),
    selectedObjectCount: ordered.length,
    viableObjects,
    failedObjectIds,
    candidatePairs,
    candidatePairCount: filtering.candidatePairs.length,
    filteredPairCount: filtering.filteredOutCount,
    truncated,
    warnings,
    propagator,
  };
}

interface PairScreeningOutcome {
  conjunctions: ConjunctionRecord[];
  pairWarnings: string[];
  samplesEvaluated: number;
}

function screenCandidatePair(pair: ObjectPair, context: ScreeningContext): PairScreeningOutcome {
  let first = pair.first;
  let second = pair.second;
  if (first.id.localeCompare(second.id) > 0) {
    const swap = first;
    first = second;
    second = swap;
  }
  const firstEvaluator = evaluatorForObject(first, context.propagator);
  const secondEvaluator = evaluatorForObject(second, context.propagator);
  try {
    const result = findCloseApproaches(firstEvaluator, secondEvaluator, {
      startUnixSeconds: context.request.startUnixSeconds,
      endUnixSeconds: context.request.endUnixSeconds,
      sampleStepSeconds: context.request.sampleStepSeconds,
      thresholdMeters: context.request.thresholdMeters,
      maxSamplePoints: DEFAULT_MAX_SAMPLE_POINTS_PER_PAIR,
    });
    const conjunctions = result.approaches.map((approach) =>
      createConjunctionRecord({
        first,
        second,
        firstState: approach.firstState,
        secondState: approach.secondState,
        closestApproachUnixSeconds: approach.closestApproachUnixSeconds,
        minimumSeparationMeters: approach.minimumSeparationMeters,
        relativeVelocityMetersPerSecond: approach.relativeVelocityMetersPerSecond,
        relativePositionEciMeters: approach.relativePositionEciMeters,
        relativeVelocityVectorMetersPerSecond: approach.relativeVelocityVectorMetersPerSecond,
        screeningStartUnixSeconds: context.request.startUnixSeconds,
        screeningEndUnixSeconds: context.request.endUnixSeconds,
        sampleStepSeconds: context.request.sampleStepSeconds,
        thresholdMeters: context.request.thresholdMeters,
        propagationValidity: {
          first: result.firstPropagationValid,
          second: result.secondPropagationValid,
          valid: result.firstPropagationValid && result.secondPropagationValid && result.valid,
          notes: result.notes,
        },
      }),
    );
    const pairWarnings: string[] = [];
    if (result.invalidPairSamples > 0) {
      pairWarnings.push(
        `${first.name} ↔ ${second.name}: ${result.invalidPairSamples} sample time(s) failed propagation and were skipped${
          result.firstErrors[0] !== undefined ? ` (${result.firstErrors[0]})` : ""
        }${result.secondErrors[0] !== undefined && result.secondErrors[0] !== result.firstErrors[0] ? ` (${result.secondErrors[0]})` : ""}.`,
      );
    }
    if (!result.valid) {
      pairWarnings.push(`${first.name} ↔ ${second.name}: no valid propagation samples; pair not screened.`);
    }
    return {
      conjunctions,
      pairWarnings,
      samplesEvaluated: result.validPairSamples + result.invalidPairSamples,
    };
  } catch (error) {
    return {
      conjunctions: [],
      pairWarnings: [
        `${first.name} ↔ ${second.name}: screening pair failed safely (${error instanceof Error ? error.message : "unknown error"}).`,
      ],
      samplesEvaluated: 0,
    };
  }
}

function buildResult(
  context: ScreeningContext,
  conjunctions: ConjunctionRecord[],
  extraWarnings: string[],
  screenedPairCount: number,
  cancelled: boolean,
): ConjunctionScreeningResult {
  const deduped = new Map<string, ConjunctionRecord>();
  for (const record of conjunctions) {
    const existing = deduped.get(record.id);
    if (existing === undefined || record.minimumSeparationMeters < existing.minimumSeparationMeters) {
      deduped.set(record.id, record);
    }
  }
  const sorted = [...deduped.values()].sort(
    (left, right) =>
      left.minimumSeparationMeters - right.minimumSeparationMeters ||
      left.closestApproachUnixSeconds - right.closestApproachUnixSeconds ||
      left.id.localeCompare(right.id),
  );
  const warnings = [...new Set([...context.warnings, ...extraWarnings])];
  if (cancelled) warnings.push("Screening was cancelled before every candidate pair was processed. Results are incomplete.");
  const fatalFailure = context.selectedObjectCount - context.failedObjectIds.length < 2;
  if (fatalFailure) {
    warnings.push("Fewer than two selected objects could be propagated over the screening start; no pairs were screened.");
  }
  const idSuffix = `${context.request.startUnixSeconds.toFixed(0)}-${context.request.endUnixSeconds.toFixed(0)}-${context.request.thresholdMeters.toFixed(0)}`;
  return {
    id: `screening-${idSuffix}`,
    screeningStartUnixSeconds: context.request.startUnixSeconds,
    screeningEndUnixSeconds: context.request.endUnixSeconds,
    thresholdMeters: context.request.thresholdMeters,
    sampleStepSeconds: context.request.sampleStepSeconds,
    computedAtUnixSeconds: context.request.computedAtUnixSeconds,
    selectedObjects: context.selectedObjects,
    selectedObjectCount: context.selectedObjectCount,
    candidatePairCount: context.candidatePairCount,
    filteredPairCount: context.filteredPairCount,
    screenedPairCount,
    truncated: context.truncated,
    cancelled,
    conjunctions: sorted,
    warnings,
    failedObjectIds: context.failedObjectIds,
    method: SCREENING_METHOD_NOTE,
    candidateFiltering: CANDIDATE_FILTERING_ASSUMPTIONS.join(" "),
    limitations: [...CONJUNCTION_LIMITATIONS],
    label: "CALCULATED",
    operationalAssessment: false,
    uncertaintyAvailable: false,
  };
}

/** Run a screening synchronously. Intended for tests and small deterministic jobs. */
export function screenConjunctionsSync(
  request: ConjunctionScreeningRequest,
  objects: readonly OrbitalObject[],
  options: { propagator?: SGP4Propagator; onProgress?: (progress: ConjunctionScreeningProgress) => void } = {},
): ConjunctionScreeningResult {
  const context = prepareScreening(request, objects, options.propagator);
  const conjunctions: ConjunctionRecord[] = [];
  const extraWarnings: string[] = [];
  let samples = 0;
  let pairsProcessed = 0;
  options.onProgress?.({
    phase: "propagating",
    objectsTotal: context.selectedObjectCount,
    candidatePairs: context.candidatePairs.length,
    pairsProcessed: 0,
    conjunctionsFound: 0,
    currentPair: null,
    basicSamplesEvaluated: 0,
    batchIndex: 0,
  });
  for (const pair of context.candidatePairs) {
    const outcome = screenCandidatePair(pair, context);
    conjunctions.push(...outcome.conjunctions);
    extraWarnings.push(...outcome.pairWarnings);
    samples += outcome.samplesEvaluated;
    pairsProcessed += 1;
  }
  options.onProgress?.({
    phase: "done",
    objectsTotal: context.selectedObjectCount,
    candidatePairs: context.candidatePairs.length,
    pairsProcessed,
    conjunctionsFound: conjunctions.length,
    currentPair: null,
    basicSamplesEvaluated: samples,
    batchIndex: 0,
  });
  return buildResult(context, conjunctions, extraWarnings, pairsProcessed, false);
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Run screening in batches and yield to the event loop between batches so the
 * interface stays responsive. Supports progress reporting and cancellation.
 */
export async function screenConjunctions(
  request: ConjunctionScreeningRequest,
  objects: readonly OrbitalObject[],
  callbacks: ScreeningCallbacks & { propagator?: SGP4Propagator } = {},
): Promise<ConjunctionScreeningResult> {
  const context = prepareScreening(request, objects, callbacks.propagator);
  const conjunctions: ConjunctionRecord[] = [];
  const extraWarnings: string[] = [];
  let samples = 0;
  let pairsProcessed = 0;
  let batchIndex = 0;
  let cancelled = false;
  callbacks.onProgress?.({
    phase: "propagating",
    objectsTotal: context.selectedObjectCount,
    candidatePairs: context.candidatePairs.length,
    pairsProcessed: 0,
    conjunctionsFound: 0,
    currentPair: null,
    basicSamplesEvaluated: 0,
    batchIndex,
  });
  for (const pair of context.candidatePairs) {
    if (callbacks.isCancelled?.() === true) {
      cancelled = true;
      break;
    }
    const outcome = screenCandidatePair(pair, context);
    conjunctions.push(...outcome.conjunctions);
    extraWarnings.push(...outcome.pairWarnings);
    samples += outcome.samplesEvaluated;
    pairsProcessed += 1;
    batchIndex += 1;
    callbacks.onProgress?.({
      phase: "refining",
      objectsTotal: context.selectedObjectCount,
      candidatePairs: context.candidatePairs.length,
      pairsProcessed,
      conjunctionsFound: conjunctions.length,
      currentPair: `${pair.first.name} ↔ ${pair.second.name}`,
      basicSamplesEvaluated: samples,
      batchIndex,
    });
    if (batchIndex >= ASYNC_SCREENING_YIELD_EVERY_PAIRS) {
      batchIndex = 0;
      await yieldToEventLoop();
    }
  }
  callbacks.onProgress?.({
    phase: cancelled ? "cancelled" : "done",
    objectsTotal: context.selectedObjectCount,
    candidatePairs: context.candidatePairs.length,
    pairsProcessed,
    conjunctionsFound: conjunctions.length,
    currentPair: null,
    basicSamplesEvaluated: samples,
    batchIndex,
  });
  return buildResult(context, conjunctions, extraWarnings, pairsProcessed, cancelled);
}
