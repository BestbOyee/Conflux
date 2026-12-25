/**
 * Separation-distance-over-time series around a conjunction. Every sample is
 * computed from propagated positions at the requested time; nothing is
 * illustrative.
 */

import type {
  ConjunctionRecord,
  OrbitalObject,
  SeparationSample,
  SeparationSeries,
} from "@/types/sustainability";
import { propagateOrbitalObject } from "@/lib/sustainability/propagation/ObjectPropagation";
import { relativePositionMeters, separationMeters, vec3Magnitude } from "./RelativeMotion";

export const DEFAULT_SEPARATION_SERIES_POINTS = 121;

export function computeSeparationSeries(args: {
  conjunction: ConjunctionRecord;
  objectsById: ReadonlyMap<string, OrbitalObject>;
  windowSeconds?: number;
  points?: number;
}): SeparationSeries {
  const { conjunction, objectsById } = args;
  const first = objectsById.get(conjunction.first.objectId);
  const second = objectsById.get(conjunction.second.objectId);
  if (first === undefined || second === undefined) {
    throw new RangeError("Conjunction references an object that is not available for separation analysis.");
  }
  const halfSpan =
    args.windowSeconds !== undefined && Number.isFinite(args.windowSeconds) && args.windowSeconds > 0
      ? args.windowSeconds
      : Math.max(
          300,
          Math.min(1_800, (conjunction.screeningEndUnixSeconds - conjunction.screeningStartUnixSeconds) / 8),
        );
  const start = Math.max(
    conjunction.screeningStartUnixSeconds,
    conjunction.closestApproachUnixSeconds - halfSpan,
  );
  const end = Math.min(
    conjunction.screeningEndUnixSeconds,
    conjunction.closestApproachUnixSeconds + halfSpan,
  );
  const pointCount = Math.max(5, Math.min(501, Math.floor(args.points ?? DEFAULT_SEPARATION_SERIES_POINTS)));
  const times = new Set<number>();
  for (let index = 0; index < pointCount; index += 1) {
    const fraction = pointCount === 1 ? 0.5 : index / (pointCount - 1);
    times.add(start + (end - start) * fraction);
  }
  times.add(conjunction.closestApproachUnixSeconds);
  const sortedTimes = [...times].sort((left, right) => left - right);

  const samples: SeparationSample[] = sortedTimes.map((unixSeconds) => {
    const firstResult = propagateOrbitalObject(first, unixSeconds);
    const secondResult = propagateOrbitalObject(second, unixSeconds);
    const firstValid = firstResult.state !== null;
    const secondValid = secondResult.state !== null;
    if (!firstValid || !secondValid) {
      return {
        unixSeconds,
        separationMeters: null,
        relativeVelocityMetersPerSecond: null,
        firstValid,
        secondValid,
      };
    }
    const firstState = firstResult.state!;
    const secondState = secondResult.state!;
    const separation = separationMeters(firstState.positionEciMeters, secondState.positionEciMeters);
    const relativeVelocity = relativePositionMeters(
      firstState.velocityEciMetersPerSecond,
      secondState.velocityEciMetersPerSecond,
    );
    return {
      unixSeconds,
      separationMeters: separation,
      relativeVelocityMetersPerSecond: vec3Magnitude(relativeVelocity),
      firstValid: true,
      secondValid: true,
    };
  });

  const validSamples = samples.filter((sample) => sample.separationMeters !== null).length;
  const note =
    validSamples === samples.length
      ? "Every sample was calculated from propagated positions of both objects at the requested time."
      : `${samples.length - validSamples} sample(s) could not be propagated and are shown as gaps; the remaining samples are calculated from propagated positions.`;
  return {
    conjunctionId: conjunction.id,
    samples,
    method:
      "Both objects are propagated independently to each sample time; separation is the Euclidean norm of relative position in CONFLUX ECI. A sample at the closest-approach time is included.",
    label: "CALCULATED",
    note,
  };
}
