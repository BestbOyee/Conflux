/**
 * Immediate environmental impact of a simulated debris event.
 * Population counts, region density, broad-phase screening workload and new
 * close approaches are calculated from the actual objects and propagated
 * states. Long-term consequences are NOT predicted here; they are evaluated by
 * the documented sustainability population model.
 */

import type {
  ConjunctionRecord,
  DebrisGenerationEvent,
  DebrisImpactReport,
  OrbitalObject,
  OrbitalRegionId,
} from "@/types/sustainability";
import type { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";
import { regionForObject } from "@/lib/sustainability/environment/OrbitalEnvironment";
import { regionMeanAltitudeRangeKm } from "@/lib/sustainability/environment/OrbitalRegions";
import {
  generateCandidatePairs,
  orbitalRadialInterval,
  pairPassesRadialFilter,
} from "@/lib/sustainability/conjunction/CandidateFiltering";
import {
  evaluatorForObject,
  findCloseApproaches,
} from "@/lib/sustainability/conjunction/ClosestApproach";
import { createConjunctionRecord } from "@/lib/sustainability/conjunction/ConjunctionRecord";

export const DEFAULT_DEBRIS_IMPACT_OPTIONS = Object.freeze({
  screeningWindowSeconds: 6 * 3_600,
  thresholdKm: 50,
  sampleStepSeconds: 60,
  maxFragmentTargetPairs: 300,
});

export interface DebrisImpactOptions {
  screeningStartUnixSeconds?: number;
  screeningWindowSeconds?: number;
  thresholdKm?: number;
  sampleStepSeconds?: number;
  maxFragmentTargetPairs?: number;
}

function regionVolumeMillionKm3(regionId: OrbitalRegionId): number | null {
  if (regionId === "unclassified") return null;
  const range = regionMeanAltitudeRangeKm(regionId);
  const earthRadiusKm = 6_371;
  const inner = earthRadiusKm + range.minKm;
  const outer = earthRadiusKm + range.maxKm;
  const volumeKm3 = (4 / 3) * Math.PI * (outer ** 3 - inner ** 3);
  return volumeKm3 / 1_000_000;
}

export function computeDebrisImpact(args: {
  event: DebrisGenerationEvent;
  beforeObjects: readonly OrbitalObject[];
  fragmentObjects: readonly OrbitalObject[];
  screeningTargets?: readonly OrbitalObject[];
  options?: DebrisImpactOptions;
  propagator?: SGP4Propagator;
}): DebrisImpactReport {
  const { event, beforeObjects, fragmentObjects } = args;
  const options = { ...DEFAULT_DEBRIS_IMPACT_OPTIONS, ...(args.options ?? {}) };
  const thresholdMeters = options.thresholdKm * 1_000;
  const populationBefore = beforeObjects.length;
  const populationAfter = populationBefore + fragmentObjects.length;
  const regionCounts = new Map<OrbitalRegionId, number>();
  for (const object of fragmentObjects) {
    const region = regionForObject(object);
    regionCounts.set(region, (regionCounts.get(region) ?? 0) + 1);
  }
  let regionId: OrbitalRegionId = "unclassified";
  let maxCount = -1;
  for (const [region, count] of regionCounts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      regionId = region;
    }
  }
  const fragmentsInRegion = regionCounts.get(regionId) ?? 0;
  const beforeInRegion = beforeObjects.filter((object) => regionForObject(object) === regionId).length;
  const afterInRegion = beforeInRegion + fragmentsInRegion;
  const volumeMillionKm3 = regionVolumeMillionKm3(regionId);
  const localDensityBeforePerMillionKm3 =
    volumeMillionKm3 === null ? null : beforeInRegion / volumeMillionKm3;
  const localDensityAfterPerMillionKm3 =
    volumeMillionKm3 === null ? null : afterInRegion / volumeMillionKm3;

  const beforePairs = generateCandidatePairs(beforeObjects, thresholdMeters);
  const afterPairs = generateCandidatePairs([...beforeObjects, ...fragmentObjects], thresholdMeters);
  const totalPossibleBefore = (beforeObjects.length * (beforeObjects.length - 1)) / 2;
  const afterObjects = [...beforeObjects, ...fragmentObjects];
  const totalPossibleAfter = (afterObjects.length * (afterObjects.length - 1)) / 2;

  const targets = (args.screeningTargets ?? beforeObjects)
    .filter((target) => target.id !== event.parentObjectId)
    .sort((left, right) => left.id.localeCompare(right.id));
  const startUnixSeconds = options.screeningStartUnixSeconds ?? event.creationUnixSeconds;
  const endUnixSeconds = startUnixSeconds + options.screeningWindowSeconds;
  const sortedFragments = [...fragmentObjects].sort((left, right) => left.id.localeCompare(right.id));
  const newConjunctionMap = new Map<string, ConjunctionRecord>();
  const warnings: string[] = [];
  let fragmentTargetPairsEvaluated = 0;
  let pairBudgetExceeded = false;
  for (const fragment of sortedFragments) {
    if (pairBudgetExceeded) break;
    const fragmentInterval = orbitalRadialInterval(fragment);
    for (const target of targets) {
      if (pairBudgetExceeded) break;
      if (
        !pairPassesRadialFilter(
          fragmentInterval,
          orbitalRadialInterval(target),
          thresholdMeters,
        )
      ) {
        continue;
      }
      if (fragmentTargetPairsEvaluated >= options.maxFragmentTargetPairs) {
        pairBudgetExceeded = true;
        warnings.push(
          `Fragment-target screening stopped at the configured limit of ${options.maxFragmentTargetPairs} pairs. New-conjunction counts are incomplete.`,
        );
        break;
      }
      fragmentTargetPairsEvaluated += 1;
      try {
        const result = findCloseApproaches(
          evaluatorForObject(fragment, args.propagator),
          evaluatorForObject(target, args.propagator),
          {
            startUnixSeconds,
            endUnixSeconds,
            sampleStepSeconds: options.sampleStepSeconds,
            thresholdMeters,
            maxSamplePoints: 20_000,
          },
        );
        for (const approach of result.approaches) {
          const first = fragment.id.localeCompare(target.id) <= 0 ? fragment : target;
          const second = first === fragment ? target : fragment;
          const record = createConjunctionRecord({
            first,
            second,
            firstState:
              first === fragment ? approach.firstState : approach.secondState,
            secondState:
              first === fragment ? approach.secondState : approach.firstState,
            closestApproachUnixSeconds: approach.closestApproachUnixSeconds,
            minimumSeparationMeters: approach.minimumSeparationMeters,
            relativeVelocityMetersPerSecond: approach.relativeVelocityMetersPerSecond,
            relativePositionEciMeters:
              first === fragment
                ? approach.relativePositionEciMeters
                : {
                    x: -approach.relativePositionEciMeters.x,
                    y: -approach.relativePositionEciMeters.y,
                    z: -approach.relativePositionEciMeters.z,
                  },
            relativeVelocityVectorMetersPerSecond:
              first === fragment
                ? approach.relativeVelocityVectorMetersPerSecond
                : {
                    x: -approach.relativeVelocityVectorMetersPerSecond.x,
                    y: -approach.relativeVelocityVectorMetersPerSecond.y,
                    z: -approach.relativeVelocityVectorMetersPerSecond.z,
                  },
            screeningStartUnixSeconds: startUnixSeconds,
            screeningEndUnixSeconds: endUnixSeconds,
            sampleStepSeconds: options.sampleStepSeconds,
            thresholdMeters,
            propagationValidity: {
              first: result.firstPropagationValid,
              second: result.secondPropagationValid,
              valid: result.firstPropagationValid && result.secondPropagationValid && result.valid,
              notes: result.notes,
            },
          });
          const existing = newConjunctionMap.get(record.id);
          if (existing === undefined || record.minimumSeparationMeters < existing.minimumSeparationMeters) {
            newConjunctionMap.set(record.id, record);
          }
        }
      } catch (error) {
        warnings.push(
          `${fragment.name} ↔ ${target.name}: encounter screening failed safely (${error instanceof Error ? error.message : "unknown error"}).`,
        );
      }
    }
  }
  const newConjunctions = [...newConjunctionMap.values()].sort(
    (left, right) =>
      left.minimumSeparationMeters - right.minimumSeparationMeters ||
      left.closestApproachUnixSeconds - right.closestApproachUnixSeconds,
  );
  const notes: string[] = [
    `Fragments were screened against ${targets.length} target object(s) over ${(options.screeningWindowSeconds / 3_600).toFixed(1)} h with a ${options.thresholdKm} km threshold and ${options.sampleStepSeconds} s step.`,
    `${fragmentTargetPairsEvaluated} fragment-target pair(s) were evaluated after broad-phase filtering.`,
    "Screening workload before/after is reported as total possible pairs and broad-phase candidate pairs for the supplied object set.",
  ];
  if (args.screeningTargets === undefined) {
    notes.push("No explicit screening targets were supplied; the pre-event object set was used as targets.");
  }
  return {
    eventId: event.id,
    label: "CALCULATED",
    regionId,
    populationBefore,
    populationAfter,
    populationIncreaseInRegion: fragmentsInRegion,
    localDensityBeforePerMillionKm3,
    localDensityAfterPerMillionKm3,
    densityIncreasePerMillionKm3:
      localDensityBeforePerMillionKm3 === null || localDensityAfterPerMillionKm3 === null
        ? null
        : localDensityAfterPerMillionKm3 - localDensityBeforePerMillionKm3,
    candidatePairsBefore: totalPossibleBefore,
    candidatePairsAfter: totalPossibleAfter,
    candidatePairIncrease: totalPossibleAfter - totalPossibleBefore,
    newConjunctionCount: newConjunctions.length,
    newConjunctions,
    screenedPairCountBefore: beforePairs.candidatePairs.length,
    screenedPairCountAfter: afterPairs.candidatePairs.length,
    screeningWorkloadNote:
      beforePairs.candidatePairs.length === 0
        ? "No broad-phase candidate pairs existed before the event."
        : `Broad-phase candidate pairs changed from ${beforePairs.candidatePairs.length} to ${afterPairs.candidatePairs.length} (${(
            ((afterPairs.candidatePairs.length - beforePairs.candidatePairs.length) / beforePairs.candidatePairs.length) *
            100
          ).toFixed(1)}%).`,
    longTermNote:
      "This report covers the immediate population, region density, screening workload and close approaches in a bounded window. Long-term consequences require the separate scenario-based sustainability model and depend on deployment, retirement, mitigation and disposal assumptions.",
    notes: [...notes, ...warnings],
  };
}
