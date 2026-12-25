/**
 * Maneuver evaluator: isolated hypothetical avoidance evaluation.
 *
 * The original catalog record is never changed. The evaluator propagates both
 * objects over the same post-maneuver comparison interval and reports the
 * original screening closest approach, the post-maneuver baseline closest
 * approach (same interval), and the modified closest approach.
 */

import type {
  ClosestApproachSummary,
  ConjunctionRecord,
  ManeuverConfig,
  ManeuverEvaluation,
  ManeuverMissionImpact,
  ManeuverResourceEstimate,
  OrbitalObject,
  OrbitalStateVector,
} from "@/types/sustainability";
import type { SGP4Propagator } from "@/lib/real-world/propagation/SGP4Propagator";
import { propagateOrbitalObject } from "@/lib/sustainability/propagation/ObjectPropagation";
import {
  evaluatorForObject,
  findClosestApproachInInterval,
} from "@/lib/sustainability/conjunction/ClosestApproach";
import {
  MANEUVER_LIMITATIONS,
  buildManeuverState,
  estimatePropellantMassKg,
  validateManeuverConfig,
  type ManeuverContext,
} from "./ManeuverModel";
import { deterministicManeuverId } from "./ManeuverPlanner";
import {
  geometricCoverageFractionForState,
  propagateModifiedOrbitState,
  sampleManeuverTrajectories,
} from "./TrajectoryComparison";

function closestApproachSummaryFromConjunction(conjunction: ConjunctionRecord): ClosestApproachSummary {
  return {
    unixSeconds: conjunction.closestApproachUnixSeconds,
    separationMeters: conjunction.minimumSeparationMeters,
    relativeVelocityMetersPerSecond: conjunction.relativeVelocityMetersPerSecond,
  };
}

function emptyMissionImpact(note: string): ManeuverMissionImpact {
  return {
    originalOrbitAtManeuver: null,
    modifiedOrbitAfterManeuver: null,
    semiMajorAxisChangeMeters: null,
    periodChangeSeconds: null,
    inclinationChangeDeg: null,
    eccentricityChange: null,
    geometricGroundCoverageBefore: null,
    geometricGroundCoverageAfter: null,
    coverageLabel: "CALCULATED geometric global coverage at one snapshot time (≥10° minimum elevation, 30° grid); not availability.",
    tradeoffs: [],
    note,
  };
}

function resourceEstimate(
  config: ManeuverConfig,
  deltaVMagnitudeMps: number,
): ManeuverResourceEstimate {
  const propellant =
    Number.isFinite(config.assumedWetMassKg) && Number.isFinite(config.assumedSpecificImpulseSeconds)
      ? estimatePropellantMassKg(deltaVMagnitudeMps, config.assumedWetMassKg, config.assumedSpecificImpulseSeconds)
      : null;
  const budget = config.operationalDeltaVBudgetMps;
  const remaining = budget !== null && Number.isFinite(budget) ? budget - deltaVMagnitudeMps : null;
  return {
    deltaVMagnitudeMps,
    assumedWetMassKg: config.assumedWetMassKg,
    assumedSpecificImpulseSeconds: config.assumedSpecificImpulseSeconds,
    estimatedPropellantMassKg: propellant,
    operationalDeltaVBudgetMps: budget,
    remainingOperationalDeltaVBudgetMps: remaining,
    withinOperationalBudget: remaining === null ? null : remaining >= 0,
    label: "ASSUMED",
    note:
      "Propellant estimate uses the rocket equation with the ASSUMED user-supplied wet mass and specific impulse. Real spacecraft mass and propulsion performance are not known. Operational Δv budget is an optional user constraint, not an operations command.",
  };
}

function baseEvaluation(
  args: {
    conjunction: ConjunctionRecord;
    config: ManeuverConfig;
    targetObject: OrbitalObject;
    otherObject: OrbitalObject;
  },
  validation: { valid: boolean; errors: string[] },
): ManeuverEvaluation {
  const { conjunction, config, targetObject, otherObject } = args;
  const conjunctionTargetIsFirst = conjunction.first.objectId === targetObject.id;
  const other = conjunctionTargetIsFirst ? conjunction.second : conjunction.first;
  const rawDeltaV = config.maneuverType === "element-adjustment" ? 0 : Math.hypot(
    Number.isFinite(config.deltaVAlongTrackMps) ? config.deltaVAlongTrackMps : 0,
    Number.isFinite(config.deltaVRadialMps) ? config.deltaVRadialMps : 0,
    Number.isFinite(config.deltaVCrossTrackMps) ? config.deltaVCrossTrackMps : 0,
  );
  const fallbackOther = otherObject.id === other.objectId ? otherObject : otherObject;
  return {
    id: deterministicManeuverId(config),
    label: "SIMULATED",
    status: validation.valid ? "evaluated" : "rejected",
    rejectionReason: validation.valid ? null : validation.errors.join(" "),
    validation,
    conjunctionId: conjunction.id,
    targetObjectId: targetObject.id,
    targetObjectName: targetObject.name,
    otherObjectId: fallbackOther.id,
    otherObjectName: fallbackOther.name,
    config,
    burnStateBefore: null,
    burnStateAfter: null,
    deltaVVectorEciMetersPerSecond: null,
    deltaVMagnitudeMps: rawDeltaV,
    originalClosestApproach: closestApproachSummaryFromConjunction(conjunction),
    comparisonStartUnixSeconds: config.maneuverTimeUnixSeconds,
    comparisonEndUnixSeconds: conjunction.screeningEndUnixSeconds,
    baselineClosestApproach: null,
    modifiedClosestApproach: null,
    missDistanceChangeMeters: null,
    relativeVelocityChangeMetersPerSecond: null,
    resource: resourceEstimate(config, rawDeltaV),
    missionImpact: emptyMissionImpact("No maneuver was evaluated."),
    originalTrajectorySamples: [],
    modifiedTrajectorySamples: [],
    warnings: [],
    limitations: [...MANEUVER_LIMITATIONS],
    catalogModified: false,
  };
}

export function evaluateManeuver(args: {
  conjunction: ConjunctionRecord;
  config: ManeuverConfig;
  targetObject: OrbitalObject;
  otherObject: OrbitalObject;
  propagator?: SGP4Propagator;
  sampleStepSeconds?: number;
  maxSamplePoints?: number;
}): ManeuverEvaluation {
  const context: ManeuverContext = {
    conjunction: args.conjunction,
    targetObject: args.targetObject,
    otherObject: args.otherObject,
  };
  const validation = validateManeuverConfig(args.config, context);
  const base = baseEvaluation(args, validation);
  if (!validation.valid) return base;

  const { conjunction, config, targetObject, otherObject, propagator } = args;
  const burnTime = config.maneuverTimeUnixSeconds;
  const endTime = conjunction.screeningEndUnixSeconds;
  if (!(endTime > burnTime)) {
    return {
      ...base,
      status: "rejected",
      rejectionReason: "No post-maneuver interval remains to evaluate the encounter. Choose an earlier maneuver time.",
      validation: {
        valid: false,
        errors: ["No post-maneuver interval remains to evaluate the encounter."],
      },
    };
  }

  const targetStateAtBurn = propagateOrbitalObject(targetObject, burnTime, propagator);
  if (targetStateAtBurn.state === null) {
    return {
      ...base,
      status: "rejected",
      rejectionReason: `Target object cannot be propagated at the maneuver time: ${targetStateAtBurn.error ?? "unknown error"}.`,
    };
  }
  let built: ReturnType<typeof buildManeuverState>;
  try {
    built = buildManeuverState(config, targetStateAtBurn.state);
  } catch (error) {
    return {
      ...base,
      status: "rejected",
      rejectionReason: error instanceof Error ? error.message : "Maneuver could not be constructed.",
    };
  }

  const warnings = [...built.warnings];
  const requestedStep =
    args.sampleStepSeconds !== undefined && Number.isFinite(args.sampleStepSeconds) && args.sampleStepSeconds > 0
      ? args.sampleStepSeconds
      : conjunction.sampleStepSeconds;
  const maxSamplePoints = Math.max(5, Math.floor(args.maxSamplePoints ?? 20_000));
  const intervalSeconds = endTime - burnTime;
  let sampleStepSeconds = requestedStep;
  const requiredStep = intervalSeconds / (maxSamplePoints - 2);
  if (sampleStepSeconds < requiredStep) {
    sampleStepSeconds = Math.ceil(requiredStep * 10) / 10;
    warnings.push(
      `Comparison sample step was increased to ${sampleStepSeconds} s to keep the maneuver recalculation within the sample limit.`,
    );
  }

  const originalTargetEvaluator = evaluatorForObject(targetObject, propagator);
  const otherEvaluator = evaluatorForObject(otherObject, propagator);
  const modifiedEvaluator = (unixSeconds: number) => {
    if (unixSeconds < burnTime) return originalTargetEvaluator(unixSeconds);
    const state = propagateModifiedOrbitState(built.modifiedOrbit, unixSeconds);
    return {
      state,
      error: state === null ? "Modified two-body trajectory could not be propagated or intersects Earth." : null,
    };
  };

  let baselineSearch: ReturnType<typeof findClosestApproachInInterval>;
  let modifiedSearch: ReturnType<typeof findClosestApproachInInterval>;
  try {
    baselineSearch = findClosestApproachInInterval(originalTargetEvaluator, otherEvaluator, {
      startUnixSeconds: burnTime,
      endUnixSeconds: endTime,
      sampleStepSeconds,
      thresholdMeters: Number.POSITIVE_INFINITY,
      maxSamplePoints,
    });
    modifiedSearch = findClosestApproachInInterval(modifiedEvaluator, otherEvaluator, {
      startUnixSeconds: burnTime,
      endUnixSeconds: endTime,
      sampleStepSeconds,
      thresholdMeters: Number.POSITIVE_INFINITY,
      maxSamplePoints,
    });
  } catch (error) {
    return {
      ...base,
      status: "rejected",
      rejectionReason: `Closest approach could not be recalculated: ${error instanceof Error ? error.message : "unknown error"}.`,
      burnStateBefore: built.burnStateBefore,
      burnStateAfter: built.burnStateAfter,
      deltaVVectorEciMetersPerSecond: built.deltaVVectorEciMetersPerSecond,
      deltaVMagnitudeMps: built.deltaVMagnitudeMps,
      resource: resourceEstimate(config, built.deltaVMagnitudeMps),
      warnings,
    };
  }
  if (baselineSearch.approach === null || modifiedSearch.approach === null) {
    const notes = [...baselineSearch.notes, ...modifiedSearch.notes];
    if (baselineSearch.firstErrors.length > 0) notes.push(...baselineSearch.firstErrors);
    if (baselineSearch.secondErrors.length > 0) notes.push(...baselineSearch.secondErrors);
    if (modifiedSearch.firstErrors.length > 0) notes.push(...modifiedSearch.firstErrors);
    if (modifiedSearch.secondErrors.length > 0) notes.push(...modifiedSearch.secondErrors);
    return {
      ...base,
      status: "rejected",
      rejectionReason: `Closest approach could not be recalculated for the modified trajectory. ${[...new Set(notes)].join(" ")}`,
      burnStateBefore: built.burnStateBefore,
      burnStateAfter: built.burnStateAfter,
      deltaVVectorEciMetersPerSecond: built.deltaVVectorEciMetersPerSecond,
      deltaVMagnitudeMps: built.deltaVMagnitudeMps,
      resource: resourceEstimate(config, built.deltaVMagnitudeMps),
      warnings,
    };
  }

  const baselineApproach = baselineSearch.approach;
  const modifiedApproach = modifiedSearch.approach;
  if (!baselineSearch.firstPropagationValid || !baselineSearch.secondPropagationValid) {
    warnings.push(
      "Some original-trajectory sample times failed propagation during the post-maneuver baseline recalculation. The baseline is based only on valid samples.",
    );
  }
  if (!modifiedSearch.firstPropagationValid || !modifiedSearch.secondPropagationValid) {
    warnings.push(
      "Some modified-trajectory sample times failed propagation. The modified result is based only on valid samples.",
    );
  }
  if (Math.abs(burnTime - conjunction.closestApproachUnixSeconds) < 0.5) {
    warnings.push("The maneuver time is at the original closest-approach time, so it cannot move the encounter.");
  }

  const evaluationState = propagateOrbitalObject(targetObject, conjunction.closestApproachUnixSeconds, propagator);
  const modifiedEvaluationState = propagateModifiedOrbitState(
    built.modifiedOrbit,
    conjunction.closestApproachUnixSeconds,
  );
  const coverageBefore = geometricCoverageFractionForState(
    evaluationState.state,
    conjunction.closestApproachUnixSeconds,
  );
  const coverageAfter = geometricCoverageFractionForState(
    modifiedEvaluationState,
    conjunction.closestApproachUnixSeconds,
  );
  const periodChangeSeconds =
    built.modifiedElementsAfterBurn.periodSeconds - built.originalElementsAtBurn.periodSeconds;
  const semiMajorAxisChangeMeters =
    built.modifiedElementsAfterBurn.semiMajorAxisMeters -
    built.originalElementsAtBurn.semiMajorAxisMeters;
  const inclinationChangeDeg =
    built.modifiedElementsAfterBurn.inclinationDeg - built.originalElementsAtBurn.inclinationDeg;
  const eccentricityChange =
    built.modifiedElementsAfterBurn.eccentricity - built.originalElementsAtBurn.eccentricity;
  const tradeoffs: string[] = [];
  if (Math.abs(periodChangeSeconds) > 0.001) {
    tradeoffs.push(
      `Orbital period changes by ${periodChangeSeconds.toFixed(1)} s (${(periodChangeSeconds / 60).toFixed(2)} min), shifting future orbital timing and ground-track phasing.`,
    );
  }
  if (Math.abs(semiMajorAxisChangeMeters) > 1) {
    tradeoffs.push(
      `Semi-major axis changes by ${(semiMajorAxisChangeMeters / 1_000).toFixed(2)} km; mean altitude becomes ${((built.modifiedElementsAfterBurn.semiMajorAxisMeters - 6_371_000) / 1_000).toFixed(1)} km.`,
    );
  }
  if (Math.abs(inclinationChangeDeg) > 1e-6) {
    tradeoffs.push(`Inclination changes by ${inclinationChangeDeg.toFixed(3)}°, changing the latitudes reached.`);
  }
  if (Math.abs(eccentricityChange) > 1e-9) {
    tradeoffs.push(
      `Eccentricity changes by ${eccentricityChange.toFixed(5)}; modified perigee is ${(built.modifiedElementsAfterBurn.perigeeAltitudeMeters / 1_000).toFixed(1)} km and apogee is ${(built.modifiedElementsAfterBurn.apogeeAltitudeMeters / 1_000).toFixed(1)} km.`,
    );
  }
  if (coverageBefore !== null && coverageAfter !== null) {
    tradeoffs.push(
      `Single-snapshot geometric global coverage changes from ${(coverageBefore * 100).toFixed(1)}% to ${(coverageAfter * 100).toFixed(1)}% at the original closest-approach time.`,
    );
  }
  if (built.deltaVMagnitudeMps > 0) {
    const propellant = estimatePropellantMassKg(
      built.deltaVMagnitudeMps,
      config.assumedWetMassKg,
      config.assumedSpecificImpulseSeconds,
    );
    if (propellant !== null) {
      tradeoffs.push(
        `Estimated propellant use is ${propellant.toFixed(2)} kg using ASSUMED ${config.assumedWetMassKg} kg wet mass and ${config.assumedSpecificImpulseSeconds} s specific impulse.`,
      );
    }
  }
  const resource = resourceEstimate(config, built.deltaVMagnitudeMps);
  if (resource.withinOperationalBudget === false) {
    warnings.push(
      `The maneuver (${built.deltaVMagnitudeMps.toFixed(2)} m/s) exceeds the configured operational Δv budget (${config.operationalDeltaVBudgetMps ?? 0} m/s).`,
    );
  }
  const missDistanceChangeMeters =
    modifiedApproach.minimumSeparationMeters - baselineApproach.minimumSeparationMeters;
  const relativeVelocityChangeMetersPerSecond =
    modifiedApproach.relativeVelocityMetersPerSecond - baselineApproach.relativeVelocityMetersPerSecond;
  if (missDistanceChangeMeters >= 0) {
    warnings.push(
      "The evaluated maneuver does not increase the minimum separation relative to the post-maneuver baseline.",
    );
  }

  const trajectories = sampleManeuverTrajectories({
    originalObject: targetObject,
    modifiedOrbit: built.modifiedOrbit,
    maneuverTimeUnixSeconds: burnTime,
    modifiedPeriodSeconds: built.modifiedElementsAfterBurn.periodSeconds,
    originalPeriodSeconds: built.originalElementsAtBurn.periodSeconds,
    points: 120,
    propagator,
  });
  if (trajectories.originalSamples.length === 0) {
    warnings.push("Original trajectory samples could not be generated over the post-maneuver span.");
  }
  if (trajectories.modifiedSamples.length === 0) {
    warnings.push("Modified trajectory samples could not be generated over the post-maneuver span.");
  }

  const missionImpact: ManeuverMissionImpact = {
    originalOrbitAtManeuver: built.originalElementsAtBurn,
    modifiedOrbitAfterManeuver: built.modifiedElementsAfterBurn,
    semiMajorAxisChangeMeters,
    periodChangeSeconds,
    inclinationChangeDeg,
    eccentricityChange,
    geometricGroundCoverageBefore: coverageBefore,
    geometricGroundCoverageAfter: coverageAfter,
    coverageLabel:
      "CALCULATED geometric global coverage at one snapshot time (≥10° minimum elevation, 30° grid); not availability.",
    tradeoffs,
    note:
      "Orbit changes are calculated from the two-body post-maneuver orbit. Coverage uses the existing CONFLUX geometric coverage grid at the original closest-approach time. No mission service, power or communications model is evaluated for the maneuver.",
  };

  return {
    ...base,
    status: "evaluated",
    rejectionReason: null,
    burnStateBefore: built.burnStateBefore,
    burnStateAfter: built.burnStateAfter,
    deltaVVectorEciMetersPerSecond: built.deltaVVectorEciMetersPerSecond,
    deltaVMagnitudeMps: built.deltaVMagnitudeMps,
    comparisonStartUnixSeconds: burnTime,
    comparisonEndUnixSeconds: endTime,
    baselineClosestApproach: {
      unixSeconds: baselineApproach.closestApproachUnixSeconds,
      separationMeters: baselineApproach.minimumSeparationMeters,
      relativeVelocityMetersPerSecond: baselineApproach.relativeVelocityMetersPerSecond,
    },
    modifiedClosestApproach: {
      unixSeconds: modifiedApproach.closestApproachUnixSeconds,
      separationMeters: modifiedApproach.minimumSeparationMeters,
      relativeVelocityMetersPerSecond: modifiedApproach.relativeVelocityMetersPerSecond,
    },
    missDistanceChangeMeters,
    relativeVelocityChangeMetersPerSecond,
    resource,
    missionImpact,
    originalTrajectorySamples: trajectories.originalSamples,
    modifiedTrajectorySamples: trajectories.modifiedSamples,
    warnings,
    limitations: [...MANEUVER_LIMITATIONS],
    catalogModified: false,
  };
}

/** Convenience helper to convert an original catalog target state for displays. */
export function stateLabel(state: OrbitalStateVector | null): string {
  if (state === null) return "Unavailable";
  return `${(Math.hypot(state.positionEciMeters.x, state.positionEciMeters.y, state.positionEciMeters.z) / 1_000).toFixed(1)} km from Earth center`;
}
