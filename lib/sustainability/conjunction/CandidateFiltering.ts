/**
 * Broad-phase candidate filtering for conjunction screening.
 *
 * This is a conservative radial-shell filter, not a propagation model. Each
 * object's osculating orbit bounds its geocentric radius to roughly
 * [perigee, apogee]. If two radial intervals plus the screening threshold plus
 * a 100 km guard margin do not overlap, the objects cannot approach within the
 * threshold in a two-body sense and the pair is skipped. The guard margin
 * covers SGP4 osculating-element differences and numerical effects. Pairs
 * without usable derived geometry are always kept.
 */

import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import type { OrbitalObject } from "@/types/sustainability";

export const RADIAL_GUARD_MARGIN_METERS = 100_000;

export interface RadialInterval {
  perigeeRadiusMeters: number;
  apogeeRadiusMeters: number;
}

export function orbitalRadialInterval(object: OrbitalObject): RadialInterval | null {
  const derived = object.derived;
  if (derived === null) return null;
  const perigee = EARTH_MEAN_RADIUS_METERS + derived.perigeeAltitudeMeters;
  const apogee = EARTH_MEAN_RADIUS_METERS + derived.apogeeAltitudeMeters;
  if (
    !Number.isFinite(perigee) ||
    !Number.isFinite(apogee) ||
    perigee <= 0 ||
    apogee <= 0 ||
    apogee < perigee
  ) {
    return null;
  }
  return { perigeeRadiusMeters: perigee, apogeeRadiusMeters: apogee };
}

export function pairPassesRadialFilter(
  firstInterval: RadialInterval | null,
  secondInterval: RadialInterval | null,
  thresholdMeters: number,
): boolean {
  if (firstInterval === null || secondInterval === null) return true;
  const allowance = thresholdMeters + RADIAL_GUARD_MARGIN_METERS;
  const intervalsOverlap =
    firstInterval.perigeeRadiusMeters <= secondInterval.apogeeRadiusMeters + allowance &&
    secondInterval.perigeeRadiusMeters <= firstInterval.apogeeRadiusMeters + allowance;
  return intervalsOverlap;
}

export interface ObjectPair {
  first: OrbitalObject;
  second: OrbitalObject;
  key: string;
}

export function pairKeyFor(firstId: string, secondId: string): string {
  return firstId.localeCompare(secondId) <= 0 ? `${firstId}|${secondId}` : `${secondId}|${firstId}`;
}

export interface CandidatePairFilteringResult {
  candidatePairs: ObjectPair[];
  filteredOutCount: number;
  totalPossiblePairs: number;
  radialFilteredPairs: ObjectPair[];
}

/**
 * Build candidate pairs in deterministic order (object order, then pair
 * index). `objects` order defines the deterministic screening order.
 */
export function generateCandidatePairs(
  objects: readonly OrbitalObject[],
  thresholdMeters: number,
): CandidatePairFilteringResult {
  const intervals = objects.map((object) => orbitalRadialInterval(object));
  const candidatePairs: ObjectPair[] = [];
  const radialFilteredPairs: ObjectPair[] = [];
  let totalPossiblePairs = 0;
  for (let i = 0; i < objects.length; i += 1) {
    const first = objects[i]!;
    for (let j = i + 1; j < objects.length; j += 1) {
      const second = objects[j]!;
      totalPossiblePairs += 1;
      const pair: ObjectPair = {
        first,
        second,
        key: pairKeyFor(first.id, second.id),
      };
      if (pairPassesRadialFilter(intervals[i] ?? null, intervals[j] ?? null, thresholdMeters)) {
        candidatePairs.push(pair);
      } else {
        radialFilteredPairs.push(pair);
      }
    }
  }
  candidatePairs.sort((left, right) => left.key.localeCompare(right.key));
  return {
    candidatePairs,
    filteredOutCount: radialFilteredPairs.length,
    totalPossiblePairs,
    radialFilteredPairs,
  };
}
