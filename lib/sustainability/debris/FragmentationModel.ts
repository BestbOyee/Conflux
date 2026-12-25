/**
 * Simplified, seeded fragmentation model.
 *
 * This is an educational scenario generator, NOT a calibrated explosion or
 * collision breakup model. Assumptions (documented in docs/SPACE_SUSTAINABILITY.md):
 * - All fragments start at the parent's position at the event time.
 * - Each fragment receives a controlled impulsive velocity perturbation in the
 *   parent's local radial / along-track / cross-track (RTN) frame.
 * - Along-track perturbation is uniform in [-spread, +spread]; radial and
 *   cross-track are uniform in [-0.4·spread, +0.4·spread] for breakups and
 *   collisions, and [-0.1·spread, +0.1·spread] for deliberate release.
 * - A deterministic mulberry32 generator seeded by the scenario seed makes
 *   identical inputs produce identical fragments.
 * - Fragments whose two-body orbit is not elliptic or whose perigee is below
 *   100 km (modeled atmospheric reentry threshold) are discarded and counted.
 * - Size class is assigned from a deterministic illustrative distribution
 *   (15% large, 35% medium, 50% small); it is not a measurement.
 * - Mass is only assigned when the caller provides an explicit scenario mass;
 *   otherwise mass is null. Real catalog records never supply mass.
 */

import {
  createSeededRandom,
} from "@/lib/simulation/shared/random";
import {
  stateVectorToKeplerian,
  radialTransverseNormalUnitVectors,
} from "@/lib/simulation/space/twoBodyKepler";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import type { OrbitalStateVector } from "@/types/sustainability";
import type { DebrisFragmentData, FragmentSizeClass } from "@/types/sustainability";
import type { DebrisEventType } from "@/types/sustainability";
import type { Vec3 } from "@/types/space";

export const FRAGMENTATION_MODEL_NOTE =
  "Seeded educational fragmentation model: parent position at event time plus impulsive RTN velocity perturbations, propagated with the two-body Kepler model. Not a calibrated explosion or collision breakup model.";

export const REENTRY_PERIGEE_THRESHOLD_METERS = 100_000;
export const MAX_FRAGMENT_COUNT = 1_000;
export const MAX_VELOCITY_SPREAD_MPS = 5_000;

export interface FragmentGenerationResult {
  fragments: DebrisFragmentData[];
  discardedReenteredCount: number;
  discardedInvalidCount: number;
  notes: string[];
}

function sizeClassForDraw(draw: number): FragmentSizeClass {
  if (draw < 0.15) return "large";
  if (draw < 0.5) return "medium";
  return "small";
}

export function generateFragmentData(args: {
  eventId: string;
  eventType: DebrisEventType;
  parentState: OrbitalStateVector;
  creationUnixSeconds: number;
  seed: number;
  fragmentCount: number;
  velocitySpreadMps: number;
  massPerFragmentKg: number | null;
}): FragmentGenerationResult {
  const { eventId, eventType, parentState, creationUnixSeconds, seed, fragmentCount, velocitySpreadMps, massPerFragmentKg } =
    args;
  if (eventId.trim().length === 0) throw new RangeError("Fragment event id is required.");
  if (!Number.isFinite(creationUnixSeconds)) throw new RangeError("Fragment creation time must be finite.");
  if (!Number.isInteger(fragmentCount) || fragmentCount < 1 || fragmentCount > MAX_FRAGMENT_COUNT) {
    throw new RangeError(`Fragment count must be an integer between 1 and ${MAX_FRAGMENT_COUNT}.`);
  }
  if (!Number.isFinite(velocitySpreadMps) || velocitySpreadMps < 0 || velocitySpreadMps > MAX_VELOCITY_SPREAD_MPS) {
    throw new RangeError(
      `Velocity spread must be between 0 and ${MAX_VELOCITY_SPREAD_MPS} m/s.`,
    );
  }
  if (!Number.isFinite(seed) || !Number.isInteger(seed)) throw new RangeError("Seed must be a finite integer.");
  if (massPerFragmentKg !== null && (!Number.isFinite(massPerFragmentKg) || massPerFragmentKg <= 0)) {
    throw new RangeError("Assumed fragment mass must be positive when provided.");
  }
  const frame = radialTransverseNormalUnitVectors(parentState);
  const rng = createSeededRandom(seed >>> 0);
  const radialFraction = eventType === "deliberate-release" ? 0.1 : 0.4;
  const crossFraction = eventType === "deliberate-release" ? 0.1 : 0.4;
  const fragments: DebrisFragmentData[] = [];
  let discardedReenteredCount = 0;
  let discardedInvalidCount = 0;
  const notes: string[] = [];

  for (let index = 0; index < fragmentCount; index += 1) {
    const alongDraw = rng();
    const radialDraw = rng();
    const crossDraw = rng();
    const sizeDraw = rng();
    const deltaAlong = (alongDraw * 2 - 1) * velocitySpreadMps;
    const deltaRadial = (radialDraw * 2 - 1) * velocitySpreadMps * radialFraction;
    const deltaCross = (crossDraw * 2 - 1) * velocitySpreadMps * crossFraction;
    const deltaV: Vec3 = {
      x:
        frame.radial.x * deltaRadial +
        frame.alongTrack.x * deltaAlong +
        frame.crossTrack.x * deltaCross,
      y:
        frame.radial.y * deltaRadial +
        frame.alongTrack.y * deltaAlong +
        frame.crossTrack.y * deltaCross,
      z:
        frame.radial.z * deltaRadial +
        frame.alongTrack.z * deltaAlong +
        frame.crossTrack.z * deltaCross,
    };
    const velocity: Vec3 = {
      x: parentState.velocityEciMetersPerSecond.x + deltaV.x,
      y: parentState.velocityEciMetersPerSecond.y + deltaV.y,
      z: parentState.velocityEciMetersPerSecond.z + deltaV.z,
    };
    const state: OrbitalStateVector = {
      positionEciMeters: parentState.positionEciMeters,
      velocityEciMetersPerSecond: velocity,
    };
    let valid = true;
    let perigeeAltitudeMeters = Number.POSITIVE_INFINITY;
    try {
      const orbit = stateVectorToKeplerian(state, creationUnixSeconds);
      perigeeAltitudeMeters =
        orbit.semiMajorAxisMeters * (1 - orbit.eccentricity) - EARTH_MEAN_RADIUS_METERS;
    } catch {
      valid = false;
    }
    if (valid && perigeeAltitudeMeters < REENTRY_PERIGEE_THRESHOLD_METERS) {
      discardedReenteredCount += 1;
      continue;
    }
    if (!valid) {
      discardedInvalidCount += 1;
      continue;
    }
    const id = `frag-${eventId}-${index + 1}`;
    fragments.push({
      id,
      parentEventId: eventId,
      index,
      createdAtUnixSeconds: creationUnixSeconds,
      initialPositionEciMeters: { ...parentState.positionEciMeters },
      initialVelocityEciMetersPerSecond: velocity,
      sizeClass: sizeClassForDraw(sizeDraw),
      massKg: massPerFragmentKg,
      propagationMethod: "two-body-kepler-state",
      provenanceLabel: "SIMULATED",
      deltaVMetersPerSecond: deltaV,
    });
  }

  if (discardedReenteredCount > 0) {
    notes.push(
      `${discardedReenteredCount} generated fragment(s) had a modeled perigee below 100 km and were discarded as reentered.`,
    );
  }
  if (discardedInvalidCount > 0) {
    notes.push(
      `${discardedInvalidCount} generated fragment(s) did not form a bound elliptic orbit and were discarded.`,
    );
  }
  return { fragments, discardedReenteredCount, discardedInvalidCount, notes };
}

export function deterministicDebrisEventId(input: {
  eventType: DebrisEventType;
  parentObjectId: string;
  creationUnixSeconds: number;
  seed: number;
}): string {
  const parentSafe = input.parentObjectId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `debris-${input.eventType}-${parentSafe}-${Math.round(input.creationUnixSeconds)}-${input.seed >>> 0}`;
}
