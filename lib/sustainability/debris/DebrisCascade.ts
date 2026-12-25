/**
 * Simplified cascade model for simulated debris.
 *
 * Additional fragments are generated ONLY when a modeled encounter between a
 * generated fragment and a provided base object actually reaches the configured
 * collision radius threshold during the screening window. No arbitrary chains
 * of explosions are created. The model is bounded by maximum generations,
 * maximum total fragments and the deterministic seed.
 *
 * Simplifications:
 * - The collision radius is an ASSUMED effective size threshold, not measured
 *   object dimensions.
 * - Only fragment-vs-base-object encounters are screened; fragment-fragment
 *   encounters are not modeled.
 * - Secondary fragments use the same two-body fragmentation model as primary
 *   fragments.
 */

import type {
  DebrisCascadeCollision,
  DebrisCascadeConfig,
  DebrisCascadeResult,
  DebrisGenerationEvent,
  OrbitalObject,
} from "@/types/sustainability";
import type { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";
import {
  pairPassesRadialFilter,
  pairKeyFor,
  orbitalRadialInterval,
} from "@/lib/sustainability/conjunction/CandidateFiltering";
import { evaluatorForObject, findCloseApproaches } from "@/lib/sustainability/conjunction/ClosestApproach";
import { fragmentToOrbitalObject } from "./DebrisPropagation";
import { generateFragmentData } from "./FragmentationModel";

export const DEFAULT_DEBRIS_CASCADE_CONFIG: DebrisCascadeConfig = Object.freeze({
  collisionRadiusMeters: 50,
  maxGenerations: 2,
  maxTotalFragments: 500,
  screeningWindowSeconds: 3_600,
  thresholdMeters: 5_000,
  sampleStepSeconds: 30,
  seed: 202613,
  fragmentCountPerCollision: 10,
  velocitySpreadMps: 5,
});

export const CASCADE_LIMITATIONS = [
  "The collision radius is an ASSUMED effective size threshold, not measured spacecraft or debris dimensions.",
  "Only fragment-versus-base-object encounters are screened; fragment-fragment collisions are not modeled.",
  "A modeled encounter at or below the collision radius triggers a simplified fragmentation event; it is not a physical collision simulation or a prediction.",
  "Cascades are bounded by maxGenerations, maxTotalFragments and the configured screening window.",
];

export function validateDebrisCascadeConfig(config: DebrisCascadeConfig): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(config.collisionRadiusMeters) || config.collisionRadiusMeters <= 0) {
    errors.push("Collision radius must be greater than zero meters.");
  }
  if (!Number.isInteger(config.maxGenerations) || config.maxGenerations < 1 || config.maxGenerations > 3) {
    errors.push("Maximum cascade generations must be an integer between 1 and 3.");
  }
  if (!Number.isInteger(config.maxTotalFragments) || config.maxTotalFragments < 1 || config.maxTotalFragments > 5_000) {
    errors.push("Maximum total fragments must be an integer between 1 and 5,000.");
  }
  if (!Number.isFinite(config.screeningWindowSeconds) || config.screeningWindowSeconds <= 0 || config.screeningWindowSeconds > 7 * 86_400) {
    errors.push("Cascade screening window must be between 0 and 7 days.");
  }
  if (!Number.isFinite(config.thresholdMeters) || config.thresholdMeters <= 0) {
    errors.push("Cascade search threshold must be greater than zero.");
  } else if (config.thresholdMeters < config.collisionRadiusMeters) {
    errors.push("Cascade search threshold must be at least the collision radius.");
  }
  if (!Number.isFinite(config.sampleStepSeconds) || config.sampleStepSeconds < 1 || config.sampleStepSeconds > 3_600) {
    errors.push("Cascade sample step must be between 1 and 3,600 seconds.");
  }
  if (!Number.isInteger(config.seed)) errors.push("Cascade seed must be an integer.");
  if (!Number.isInteger(config.fragmentCountPerCollision) || config.fragmentCountPerCollision < 1 || config.fragmentCountPerCollision > 200) {
    errors.push("Fragments per modeled collision must be an integer between 1 and 200.");
  }
  if (!Number.isFinite(config.velocitySpreadMps) || config.velocitySpreadMps < 0 || config.velocitySpreadMps > 5_000) {
    errors.push("Cascade velocity spread must be between 0 and 5,000 m/s.");
  }
  return errors;
}

export interface DebrisCascadeSimulation {
  result: DebrisCascadeResult;
  additionalEvents: DebrisGenerationEvent[];
  additionalFragmentsCount: number;
}

export function simulateDebrisCascade(args: {
  initialEvents: readonly DebrisGenerationEvent[];
  baseObjects: readonly OrbitalObject[];
  config?: Partial<DebrisCascadeConfig>;
  enabled?: boolean;
  maxPairs?: number;
  propagator?: SGP4Propagator;
}): DebrisCascadeSimulation {
  const config: DebrisCascadeConfig = { ...DEFAULT_DEBRIS_CASCADE_CONFIG, ...args.config };
  const errors = validateDebrisCascadeConfig(config);
  if (errors.length > 0) throw new RangeError(errors.join(" "));
  const initialFragmentCount = args.initialEvents.reduce((sum, event) => sum + event.fragments.length, 0);
  if (args.enabled === false) {
    return {
      result: {
        enabled: false,
        label: "SIMULATED",
        collisions: [],
        secondaryEventIds: [],
        totalSecondaryFragments: 0,
        totalFragmentsAfterCascade: initialFragmentCount,
        notes: ["Cascade modeling is off. Only primary generated fragments are present."],
        limitations: [...CASCADE_LIMITATIONS],
      },
      additionalEvents: [],
      additionalFragmentsCount: 0,
    };
  }
  if (args.initialEvents.length === 0) {
    return {
      result: {
        enabled: true,
        label: "SIMULATED",
        collisions: [],
        secondaryEventIds: [],
        totalSecondaryFragments: 0,
        totalFragmentsAfterCascade: 0,
        notes: ["No initial debris events are present, so no cascade collisions were modeled."],
        limitations: [...CASCADE_LIMITATIONS],
      },
      additionalEvents: [],
      additionalFragmentsCount: 0,
    };
  }

  const notes: string[] = [];
  const collisions: DebrisCascadeCollision[] = [];
  const additionalEvents: DebrisGenerationEvent[] = [];
  const seenCollisionKeys = new Set<string>();
  const baseById = new Map(args.baseObjects.map((object) => [object.id, object]));
  let totalFragments = initialFragmentCount;
  let secondaryEventCounter = 0;
  const maxPairs = Math.max(1, Math.floor(args.maxPairs ?? 400));
  let pairsEvaluated = 0;
  let pairBudgetExceeded = false;

  const eventsByGeneration = new Map<number, DebrisGenerationEvent[]>();
  for (const event of args.initialEvents) {
    const list = eventsByGeneration.get(event.generation) ?? [];
    list.push(event);
    eventsByGeneration.set(event.generation, list);
  }

  for (let generation = 1; generation <= config.maxGenerations; generation += 1) {
    const sourceEvents = eventsByGeneration.get(generation - 1) ?? [];
    if (sourceEvents.length === 0) break;
    const sourceFragments: Array<{ event: DebrisGenerationEvent; fragmentObject: OrbitalObject }> = [];
    for (const event of sourceEvents) {
      for (const fragment of event.fragments) {
        sourceFragments.push({
          event,
          fragmentObject: fragmentToOrbitalObject(event.parentObjectName, fragment),
        });
      }
    }
    sourceFragments.sort((left, right) => left.fragmentObject.id.localeCompare(right.fragmentObject.id));
    const targets = [...baseById.values()].sort((left, right) => left.id.localeCompare(right.id));
    for (const { event: sourceEvent, fragmentObject } of sourceFragments) {
      if (totalFragments >= config.maxTotalFragments) {
        notes.push("Maximum total fragment limit reached; remaining cascade encounters were not processed.");
        break;
      }
      const fragmentInterval = orbitalRadialInterval(fragmentObject);
      for (const target of targets) {
        if (target.id === sourceEvent.parentObjectId) continue;
        const collisionKeyBase = pairKeyFor(fragmentObject.id, target.id);
        if (pairBudgetExceeded) break;
        const targetInterval = orbitalRadialInterval(target);
        if (!pairPassesRadialFilter(fragmentInterval, targetInterval, config.thresholdMeters)) continue;
        if (pairsEvaluated >= maxPairs) {
          pairBudgetExceeded = true;
          notes.push("Cascade pair evaluation limit reached; the cascade result is incomplete.");
          break;
        }
        pairsEvaluated += 1;
        const startUnixSeconds = Math.max(
          fragmentObject.initialState?.epochUnixSeconds ?? sourceEvent.creationUnixSeconds,
          Number.isFinite(target.initialState?.epochUnixSeconds ?? Number.NaN)
            ? target.initialState!.epochUnixSeconds
            : sourceEvent.creationUnixSeconds,
        );
        const endUnixSeconds = startUnixSeconds + config.screeningWindowSeconds;
        try {
          const search = findCloseApproaches(
            evaluatorForObject(fragmentObject, args.propagator),
            evaluatorForObject(target, args.propagator),
            {
              startUnixSeconds,
              endUnixSeconds,
              sampleStepSeconds: config.sampleStepSeconds,
              thresholdMeters: Math.max(config.thresholdMeters, config.collisionRadiusMeters),
              maxSamplePoints: 20_000,
            },
          );
          for (const approach of search.approaches) {
            if (approach.minimumSeparationMeters > config.collisionRadiusMeters) continue;
            const roundedTime = Math.round(approach.closestApproachUnixSeconds * 10) / 10;
            const collisionKey = `${collisionKeyBase}@${roundedTime.toFixed(1)}`;
            if (seenCollisionKeys.has(collisionKey)) continue;
            seenCollisionKeys.add(collisionKey);
            const collisionNotes: string[] = [
              `Modeled encounter within the ${config.collisionRadiusMeters} m collision radius (separation ${approach.minimumSeparationMeters.toFixed(1)} m).`,
            ];
            let secondaryEventId: string | null = null;
            const remainingBudget = config.maxTotalFragments - totalFragments;
            if (remainingBudget <= 0) {
              collisionNotes.push("No secondary fragments were generated because the fragment limit was reached.");
            } else {
              const requestedFragments = Math.min(config.fragmentCountPerCollision, remainingBudget);
              secondaryEventCounter += 1;
              const eventId = `cascade-${generation}-${fragmentObject.id}-${Math.round(approach.closestApproachUnixSeconds)}-${secondaryEventCounter}`;
              try {
                  const generated = generateFragmentData({
                    eventId,
                    eventType: "collision-generated",
                    parentState: {
                      positionEciMeters: approach.firstState.positionEciMeters,
                      velocityEciMetersPerSecond: approach.firstState.velocityEciMetersPerSecond,
                    },
                    creationUnixSeconds: approach.closestApproachUnixSeconds,
                    seed: config.seed + generation * 7_919 + secondaryEventCounter * 104_729,
                    fragmentCount: requestedFragments,
                    velocitySpreadMps: config.velocitySpreadMps,
                    massPerFragmentKg: null,
                  });
                  if (generated.fragments.length > 0) {
                    const secondaryEvent: DebrisGenerationEvent = {
                      id: eventId,
                      eventType: "collision-generated",
                      parentObjectId: fragmentObject.id,
                      parentObjectName: fragmentObject.name,
                      parentOrigin: "hypothetical",
                      creationUnixSeconds: approach.closestApproachUnixSeconds,
                      seed: config.seed + generation * 7_919 + secondaryEventCounter * 104_729,
                      velocitySpreadMps: config.velocitySpreadMps,
                      fragmentCountRequested: requestedFragments,
                      fragmentCountGenerated: generated.fragments.length,
                      discardedReenteredCount: generated.discardedReenteredCount,
                      discardedInvalidCount: generated.discardedInvalidCount,
                      generation,
                      causedByCollisionId: collisionKey,
                      fragments: generated.fragments,
                      label: "SIMULATED",
                      provenanceNote:
                        "Secondary hypothetical fragments caused by a modeled collision-threshold encounter. Not a physical collision prediction.",
                      assumptions: [
                        `Triggered by modeled separation ${approach.minimumSeparationMeters.toFixed(1)} m at candidate collision radius ${config.collisionRadiusMeters} m (ASSUMED).`,
                        ...generated.notes,
                      ],
                      isHistoricalEvent: false,
                    };
                    additionalEvents.push(secondaryEvent);
                    const list = eventsByGeneration.get(generation) ?? [];
                    list.push(secondaryEvent);
                    eventsByGeneration.set(generation, list);
                    totalFragments += generated.fragments.length;
                    secondaryEventId = eventId;
                    collisionNotes.push(`Generated ${generated.fragments.length} secondary fragment(s).`);
                  } else {
                    collisionNotes.push("No secondary fragments formed valid orbits.");
                  }
              } catch (error) {
                collisionNotes.push(
                  `Secondary fragmentation failed safely (${error instanceof Error ? error.message : "unknown error"}).`,
                );
              }
            }
            collisions.push({
              generation,
              conjunctionId: `${collisionKeyBase}@${roundedTime.toFixed(1)}`,
              fragmentId: fragmentObject.id,
              otherObjectId: target.id,
              collisionUnixSeconds: approach.closestApproachUnixSeconds,
              separationMeters: approach.minimumSeparationMeters,
              secondaryEventId,
              notes: collisionNotes,
            });
          }
        } catch (error) {
          notes.push(
            `Encounter screening failed safely for ${fragmentObject.name} ↔ ${target.name} (${error instanceof Error ? error.message : "unknown error"}).`,
          );
        }
      }
    }
  }
  if (collisions.length === 0) {
    notes.push(
      "No fragment entered the configured collision radius of a base object within the screening window. No cascade collisions were modeled.",
    );
  }
  return {
    result: {
      enabled: true,
      label: "SIMULATED",
      collisions,
      secondaryEventIds: additionalEvents.map((event) => event.id),
      totalSecondaryFragments: additionalEvents.reduce((sum, event) => sum + event.fragments.length, 0),
      totalFragmentsAfterCascade: totalFragments,
      notes,
      limitations: [...CASCADE_LIMITATIONS],
    },
    additionalEvents,
    additionalFragmentsCount: additionalEvents.reduce((sum, event) => sum + event.fragments.length, 0),
  };
}
