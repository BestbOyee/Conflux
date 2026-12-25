/**
 * Debris event generation from a parent orbital object at a simulated time.
 * Hypothetical events are labeled SIMULATED and never modify the parent or any
 * real catalog record.
 */

import type {
  DebrisEventType,
  DebrisGenerationConfig,
  DebrisGenerationEvent,
  OrbitalObject,
} from "@/types/sustainability";
import type { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";
import { propagateOrbitalObject } from "@/lib/sustainability/propagation/ObjectPropagation";
import {
  FRAGMENTATION_MODEL_NOTE,
  deterministicDebrisEventId,
  generateFragmentData,
} from "./FragmentationModel";

const EVENT_TYPES: readonly DebrisEventType[] = [
  "satellite-breakup",
  "rocket-body-fragmentation",
  "collision-generated",
  "deliberate-release",
];

export function validateDebrisGenerationConfig(config: DebrisGenerationConfig): string[] {
  const errors: string[] = [];
  if (!EVENT_TYPES.includes(config.eventType)) errors.push("Unknown debris event type.");
  if (config.parentObjectId.trim().length === 0) errors.push("A parent orbital object is required.");
  if (!Number.isFinite(config.creationUnixSeconds)) errors.push("Event creation time must be finite.");
  if (!Number.isInteger(config.fragmentCount) || config.fragmentCount < 1 || config.fragmentCount > 1_000) {
    errors.push("Fragment count must be an integer between 1 and 1,000.");
  }
  if (
    !Number.isFinite(config.velocitySpreadMps) ||
    config.velocitySpreadMps < 0 ||
    config.velocitySpreadMps > 5_000
  ) {
    errors.push("Velocity spread must be between 0 and 5,000 m/s.");
  }
  if (!Number.isFinite(config.seed) || !Number.isInteger(config.seed)) {
    errors.push("Seed must be a finite integer.");
  }
  if (config.massPerFragmentKg !== null && (!Number.isFinite(config.massPerFragmentKg) || config.massPerFragmentKg <= 0)) {
    errors.push("Assumed fragment mass must be greater than zero when provided.");
  }
  return errors;
}

/**
 * Generate a deterministic hypothetical debris event at the parent's state at
 * `creationUnixSeconds`. Throws RangeError for invalid input or when the
 * parent cannot be propagated at that time.
 */
export function generateDebrisEvent(
  parent: OrbitalObject,
  config: DebrisGenerationConfig,
  propagator?: SGP4Propagator,
): DebrisGenerationEvent {
  const errors = validateDebrisGenerationConfig(config);
  if (config.parentObjectId !== parent.id) {
    errors.push("Debris event parent does not match the supplied parent object.");
  }
  if (errors.length > 0) throw new RangeError(errors.join(" "));
  const parentState = propagateOrbitalObject(parent, config.creationUnixSeconds, propagator);
  if (parentState.state === null) {
    throw new RangeError(
      `Parent object cannot be propagated at the debris event time: ${parentState.error ?? "unknown error"}.`,
    );
  }
  const eventId =
    config.eventId && config.eventId.trim().length > 0
      ? config.eventId.trim()
      : deterministicDebrisEventId({
          eventType: config.eventType,
          parentObjectId: parent.id,
          creationUnixSeconds: config.creationUnixSeconds,
          seed: config.seed,
        });
  const generated = generateFragmentData({
    eventId,
    eventType: config.eventType,
    parentState: parentState.state,
    creationUnixSeconds: config.creationUnixSeconds,
    seed: config.seed,
    fragmentCount: config.fragmentCount,
    velocitySpreadMps: config.velocitySpreadMps,
    massPerFragmentKg: config.massPerFragmentKg,
  });
  if (generated.fragments.length === 0) {
    throw new RangeError("No generated fragments formed a valid bound orbit; adjust the velocity spread or seed.");
  }
  return {
    id: eventId,
    eventType: config.eventType,
    parentObjectId: parent.id,
    parentObjectName: parent.name,
    parentOrigin: parent.origin,
    creationUnixSeconds: config.creationUnixSeconds,
    seed: config.seed,
    velocitySpreadMps: config.velocitySpreadMps,
    fragmentCountRequested: config.fragmentCount,
    fragmentCountGenerated: generated.fragments.length,
    discardedReenteredCount: generated.discardedReenteredCount,
    discardedInvalidCount: generated.discardedInvalidCount,
    generation: 0,
    causedByCollisionId: null,
    fragments: generated.fragments,
    label: "SIMULATED",
    provenanceNote:
      "Hypothetical debris event generated inside CONFLUX. It is not a historical event, not real catalog debris data, and the parent object is unchanged.",
    assumptions: [
      FRAGMENTATION_MODEL_NOTE,
      ...generated.notes,
      "Fragment size classes and any mass values are scenario assumptions, not measurements.",
    ],
    isHistoricalEvent: false,
  };
}
