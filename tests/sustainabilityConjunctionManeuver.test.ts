import { describe, expect, it } from "vitest";
import { EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2, EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { createHypotheticalObject } from "@/lib/sustainability/catalog/OrbitalObjectRegistry";
import {
  DEFAULT_MAX_CANDIDATE_PAIRS,
  screenConjunctions,
  screenConjunctionsSync,
  validateScreeningRequest,
} from "@/lib/sustainability/conjunction/ConjunctionScreening";
import { generateCandidatePairs, orbitalRadialInterval, pairPassesRadialFilter } from "@/lib/sustainability/conjunction/CandidateFiltering";
import { computeSeparationSeries } from "@/lib/sustainability/conjunction/SeparationSeries";
import { relativePositionMeters, relativeSpeedMps, separationMeters } from "@/lib/sustainability/conjunction/RelativeMotion";
import { createDefaultManeuverConfig } from "@/lib/sustainability/avoidance/ManeuverPlanner";
import { evaluateManeuver } from "@/lib/sustainability/avoidance/ManeuverEvaluator";
import { validateManeuverConfig } from "@/lib/sustainability/avoidance/ManeuverModel";
import { summarizeConjunctionScreening, buildScreeningReportFromResult } from "@/lib/sustainability/analytics/ConjunctionAnalytics";
import { propagateOrbitalObject } from "@/lib/sustainability/propagation/ObjectPropagation";
import type { OrbitalObject } from "@/types/sustainability";

const EPOCH = 1_800_000_000;
const RADIUS_M = 7_000_000;
const DELTA_RAD = 0.02;
const N_RAD_PER_SEC = Math.sqrt(EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2 / RADIUS_M ** 3);

function deg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function crossingPair(epoch = EPOCH): { first: OrbitalObject; second: OrbitalObject } {
  // Analytical reference: two circular orbits of radius R, equatorially inclined
  // 0° vs 90° with the same node line. With a small phase offset δ, the minimum
  // separation is R·√2·sin(δ/2) and occurs when the equatorial object is at δ/2
  // past the node. Choosing mean anomalies places that minimum at EPOCH + 1800 s.
  const tMin = 1_800;
  const meanFirst = DELTA_RAD / 2 - N_RAD_PER_SEC * tMin;
  const meanSecond = -DELTA_RAD / 2 - N_RAD_PER_SEC * tMin;
  const first = createHypotheticalObject({
    id: "hyp-a",
    name: "Hypothetical equatorial A",
    epochUnixSeconds: epoch,
    semiMajorAxisMeters: RADIUS_M,
    eccentricity: 0,
    inclinationDeg: 0,
    raanDeg: 0,
    argumentOfPeriapsisDeg: 0,
    meanAnomalyDeg: deg(meanFirst),
  });
  const second = createHypotheticalObject({
    id: "hyp-b",
    name: "Hypothetical polar B",
    epochUnixSeconds: epoch,
    semiMajorAxisMeters: RADIUS_M,
    eccentricity: 0,
    inclinationDeg: 90,
    raanDeg: 0,
    argumentOfPeriapsisDeg: 0,
    meanAnomalyDeg: deg(meanSecond),
  });
  return { first, second };
}

const expectedMinSeparationM = RADIUS_M * Math.SQRT2 * Math.sin(DELTA_RAD / 2);
const expectedRelativeSpeedMps = Math.SQRT2 * Math.sqrt(EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2 / RADIUS_M);

describe("Phase 13 conjunction screening and relative motion", () => {
  it("matches an analytical close-approach reference case with propagated positions and velocities", () => {
    const { first, second } = crossingPair();
    const result = screenConjunctionsSync(
      {
        objectIds: ["hyp-a", "hyp-b"],
        startUnixSeconds: EPOCH,
        endUnixSeconds: EPOCH + 3_600,
        thresholdKm: 150,
        sampleStepSeconds: 60,
      },
      [first, second],
    );
    expect(result.label).toBe("CALCULATED");
    expect(result.operationalAssessment).toBe(false);
    expect(result.uncertaintyAvailable).toBe(false);
    expect(result.selectedObjectCount).toBe(2);
    expect(result.screenedPairCount).toBe(1);
    expect(result.conjunctions.length).toBeGreaterThanOrEqual(1);
    const record = result.conjunctions[0]!;
    // Closest approach must be at EPOCH + 1800 s (analytic).
    expect(Math.abs(record.closestApproachUnixSeconds - (EPOCH + 1_800))).toBeLessThanOrEqual(2);
    // Miss distance and relative velocity must match the analytical geometry.
    expect(record.minimumSeparationMeters).toBeCloseTo(expectedMinSeparationM, -1);
    expect(Math.abs(record.minimumSeparationMeters - expectedMinSeparationM) / expectedMinSeparationM).toBeLessThan(5e-3);
    expect(Math.abs(record.relativeVelocityMetersPerSecond - expectedRelativeSpeedMps) / expectedRelativeSpeedMps).toBeLessThan(5e-3);
    expect(record.relativeVelocityMetersPerSecond).toBeGreaterThan(10_000);
    expect(record.screeningStartUnixSeconds).toBe(EPOCH);
    expect(record.screeningEndUnixSeconds).toBe(EPOCH + 3_600);
    expect(record.thresholdMeters).toBe(150_000);
    expect(record.propagationValidity.valid).toBe(true);
    expect(record.first.objectId.localeCompare(record.second.objectId)).toBeLessThanOrEqual(0);
    expect(Math.hypot(record.firstPositionEciMeters.x, record.firstPositionEciMeters.y, record.firstPositionEciMeters.z)).toBeCloseTo(RADIUS_M, -1);
    // No invented collision probability or operational label.
    expect(record.limitations.join(" ")).toMatch(/geometric|probability|covariance/i);
    expect(JSON.stringify(result)).not.toMatch(/"collisionProbability":\s*[0-9]/);
    expect(JSON.stringify(result)).not.toMatch(/"operationalAssessment":\s*true/);

    // Relative motion helpers agree with the recorded states at closest approach.
    const firstState = { positionEciMeters: record.firstPositionEciMeters, velocityEciMetersPerSecond: record.firstVelocityEciMetersPerSecond };
    const secondState = { positionEciMeters: record.secondPositionEciMeters, velocityEciMetersPerSecond: record.secondVelocityEciMetersPerSecond };
    expect(separationMeters(firstState.positionEciMeters, secondState.positionEciMeters)).toBeCloseTo(record.minimumSeparationMeters, 6);
    expect(relativeSpeedMps(firstState.velocityEciMetersPerSecond, secondState.velocityEciMetersPerSecond)).toBeCloseTo(record.relativeVelocityMetersPerSecond, 6);
    expect(relativePositionMeters(firstState.positionEciMeters, secondState.positionEciMeters)).toEqual(record.relativePositionEciMeters);
  });

  it("screens deterministically with independent calculation times and no effect from object input order", () => {
    const { first, second } = crossingPair();
    const third = createHypotheticalObject({
      id: "hyp-c",
      name: "Distant MEO object",
      epochUnixSeconds: EPOCH,
      semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS + 20_200_000,
      eccentricity: 0,
      inclinationDeg: 55,
      raanDeg: 40,
      argumentOfPeriapsisDeg: 0,
      meanAnomalyDeg: 10,
    });
    const request = {
      objectIds: ["hyp-b", "hyp-c", "hyp-a"],
      startUnixSeconds: EPOCH,
      endUnixSeconds: EPOCH + 3_600,
      thresholdKm: 150,
      sampleStepSeconds: 60,
      computedAtUnixSeconds: EPOCH + 3_600,
    };
    const runA = screenConjunctionsSync(request, [first, second, third]);
    const runB = screenConjunctionsSync({ ...request, objectIds: ["hyp-a", "hyp-b", "hyp-c"] }, [third, second, first]);
    expect(runA.conjunctions.map((entry) => entry.id)).toEqual(runB.conjunctions.map((entry) => entry.id));
    expect(runA.conjunctions.map((entry) => entry.minimumSeparationMeters)).toEqual(runB.conjunctions.map((entry) => entry.minimumSeparationMeters));
    expect(runA.computedAtUnixSeconds).toBe(EPOCH + 3_600);
    expect(runB.computedAtUnixSeconds).toBe(EPOCH + 3_600);
    expect(runA.id).toBe(runB.id);
    // The two 7,000 km circular objects pass close; the MEO object is far away.
    expect(runA.conjunctions.every((entry) => [entry.first.objectId, entry.second.objectId].sort().join(",") === "hyp-a,hyp-b")).toBe(true);
    expect(runA.filteredPairCount).toBeGreaterThanOrEqual(1);
  });

  it("is cancellable, reports progress, and yields the same result as synchronous screening", async () => {
    const { first, second } = crossingPair();
    const request = {
      objectIds: ["hyp-a", "hyp-b"],
      startUnixSeconds: EPOCH,
      endUnixSeconds: EPOCH + 1_800,
      thresholdKm: 200,
      sampleStepSeconds: 60,
    };
    const sync = screenConjunctionsSync(request, [first, second]);
    const phases: string[] = [];
    const asyncResult = await screenConjunctions(request, [first, second], {
      onProgress: (progress) => phases.push(progress.phase),
    });
    expect(phases[0]).toBe("propagating");
    expect(phases[phases.length - 1]).toBe("done");
    expect(asyncResult.conjunctions).toEqual(sync.conjunctions);
    expect(asyncResult.candidatePairCount).toBe(sync.candidatePairCount);

    const cancelled = await screenConjunctions(request, [first, second], { isCancelled: () => true });
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.conjunctions).toHaveLength(0);
  });

  it("validates screening requests and rejects invalid or duplicate selections safely", () => {
    expect(validateScreeningRequest({ objectIds: ["a", "a"], startUnixSeconds: 0, endUnixSeconds: 100, thresholdKm: 50 }).valid).toBe(false);
    expect(validateScreeningRequest({ objectIds: ["a"], startUnixSeconds: 0, endUnixSeconds: 100, thresholdKm: 50 }).valid).toBe(false);
    expect(validateScreeningRequest({ objectIds: ["a", "b"], startUnixSeconds: 10, endUnixSeconds: 10, thresholdKm: 50 }).valid).toBe(false);
    expect(validateScreeningRequest({ objectIds: ["a", "b"], startUnixSeconds: 0, endUnixSeconds: 8 * 86_400, thresholdKm: 50 }).valid).toBe(false);
    expect(validateScreeningRequest({ objectIds: ["a", "b"], startUnixSeconds: 0, endUnixSeconds: 100, thresholdKm: 0 }).valid).toBe(false);
    expect(validateScreeningRequest({ objectIds: ["a", "b"], startUnixSeconds: 0, endUnixSeconds: 100, thresholdKm: 50, sampleStepSeconds: 0 }).valid).toBe(false);
    expect(validateScreeningRequest({ objectIds: ["a", "b"], startUnixSeconds: 0, endUnixSeconds: 100, thresholdKm: 50, maxPairs: 0 }).valid).toBe(false);

    const { first, second } = crossingPair();
    expect(() =>
      screenConjunctionsSync({ objectIds: ["missing", "hyp-b"], startUnixSeconds: EPOCH, endUnixSeconds: EPOCH + 600, thresholdKm: 100 }, [first, second]),
    ).toThrow(/Unknown orbital object/);
    expect(() =>
      screenConjunctionsSync({ objectIds: ["hyp-a", "hyp-a"], startUnixSeconds: EPOCH, endUnixSeconds: EPOCH + 600, thresholdKm: 100 }, [first, second]),
    ).toThrow(/duplicate/);

    // An object with unavailable propagation is excluded with a warning, not silently accepted.
    const unavailable: OrbitalObject = { ...second, id: "hyp-bad", name: "Unavailable object", propagationStatus: "unavailable" };
    const result = screenConjunctionsSync(
      { objectIds: ["hyp-a", "hyp-bad"], startUnixSeconds: EPOCH, endUnixSeconds: EPOCH + 600, thresholdKm: 100 },
      [first, unavailable],
    );
    expect(result.conjunctions).toHaveLength(0);
    expect(result.warnings.join(" ")).toMatch(/excluded from screening/i);
    expect(result.selectedObjectCount).toBe(2);
  });

  it("filters candidate pairs by radial interval and deterministic canonical order", () => {
    const { first, second } = crossingPair();
    const far = createHypotheticalObject({
      id: "hyp-far",
      name: "GEO far",
      epochUnixSeconds: EPOCH,
      semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS + 35_786_000,
      eccentricity: 0.0001,
      inclinationDeg: 0,
      raanDeg: 0,
      argumentOfPeriapsisDeg: 0,
      meanAnomalyDeg: 0,
    });
    const intervalA = orbitalRadialInterval(first);
    const intervalB = orbitalRadialInterval(far);
    expect(intervalA).not.toBeNull();
    expect(intervalB).not.toBeNull();
    expect(pairPassesRadialFilter(intervalA!, intervalB!, 50_000)).toBe(false);
    const pair = generateCandidatePairs([second, first, far], 150_000);
    expect(pair.candidatePairs).toHaveLength(1);
    expect(pair.candidatePairs[0]!.key).toBe("hyp-a|hyp-b");
    expect([pair.candidatePairs[0]!.first.id, pair.candidatePairs[0]!.second.id].sort()).toEqual(["hyp-a", "hyp-b"]);
    expect(pair.filteredOutCount).toBeGreaterThanOrEqual(2);
    expect(pair.totalPossiblePairs).toBe(3);
    expect(DEFAULT_MAX_CANDIDATE_PAIRS).toBe(500);
  });

  it("calculates the separation-over-time series from propagated positions and passes through the closest approach", () => {
    const { first, second } = crossingPair();
    const result = screenConjunctionsSync(
      { objectIds: ["hyp-a", "hyp-b"], startUnixSeconds: EPOCH, endUnixSeconds: EPOCH + 3_600, thresholdKm: 150, sampleStepSeconds: 60 },
      [first, second],
    );
    const record = result.conjunctions[0]!;
    const objects = new Map([
      ["hyp-a", first],
      ["hyp-b", second],
    ]);
    const series = computeSeparationSeries({ conjunction: record, objectsById: objects, windowSeconds: 600, points: 101 });
    expect(series.label).toBe("CALCULATED");
    expect(series.samples.length).toBeGreaterThanOrEqual(101);
    const samples = series.samples.map((sample) => ({ unixSeconds: sample.unixSeconds, separationMeters: sample.separationMeters! }));
    expect(samples.every((sample) => Number.isFinite(sample.separationMeters))).toBe(true);
    const atCa = samples.reduce((best, point) => (Math.abs(point.unixSeconds - record.closestApproachUnixSeconds) < Math.abs(best.unixSeconds - record.closestApproachUnixSeconds) ? point : best), samples[0]!);
    expect(atCa.separationMeters).toBeCloseTo(record.minimumSeparationMeters, -1);
    const minPoint = samples.reduce((min, point) => (point.separationMeters < min.separationMeters ? point : min), samples[0]!);
    expect(minPoint.separationMeters).toBeLessThanOrEqual(record.minimumSeparationMeters + 1);
    expect(Math.abs(minPoint.unixSeconds - record.closestApproachUnixSeconds)).toBeLessThanOrEqual(12);
    // First point value matches direct propagation distance at its timestamp.
    const probe = propagateOrbitalObject(first, samples[0]!.unixSeconds);
    const probe2 = propagateOrbitalObject(second, samples[0]!.unixSeconds);
    expect(probe.state).not.toBeNull();
    expect(probe2.state).not.toBeNull();
    const direct = separationMeters(probe.state!.positionEciMeters, probe2.state!.positionEciMeters);
    expect(samples[0]!.separationMeters).toBeCloseTo(direct, 3);

    const summary = summarizeConjunctionScreening(result);
    expect(summary.conjunctionCount).toBe(result.conjunctions.length);
    const report = buildScreeningReportFromResult(result, EPOCH + 60);
    expect(report.reportType).toBe("CONFLUX geometric conjunction screening");
    expect(report.operationalAssessment).toBe(false);
    expect(report.uncertaintyAvailable).toBe(false);
    expect(report.conjunctions).toHaveLength(result.conjunctions.length);
    expect(report.generatedAtIso.length).toBeGreaterThan(10);
  });
});

describe("Phase 13 maneuver modeling and evaluation", () => {
  it("applies an impulsive along-track maneuver to the propagated state and recalculates closest approach without mutating objects", () => {
    const { first, second } = crossingPair();
    const result = screenConjunctionsSync(
      { objectIds: ["hyp-a", "hyp-b"], startUnixSeconds: EPOCH, endUnixSeconds: EPOCH + 3_600, thresholdKm: 150, sampleStepSeconds: 60 },
      [first, second],
    );
    const conjunction = result.conjunctions[0]!;
    const beforeFirst = JSON.stringify(first);
    const beforeSecond = JSON.stringify(second);
    const config = createDefaultManeuverConfig(conjunction, "hyp-a");
    config.maneuverTimeUnixSeconds = conjunction.closestApproachUnixSeconds - 600;
    config.deltaVAlongTrackMps = 1;
    const evaluation = evaluateManeuver({
      conjunction,
      config,
      targetObject: first,
      otherObject: second,
      sampleStepSeconds: 30,
    });
    expect(evaluation.label).toBe("SIMULATED");
    expect(evaluation.status).toBe("evaluated");
    expect(evaluation.catalogModified).toBe(false);
    expect(evaluation.validation.valid).toBe(true);
    expect(evaluation.burnStateBefore).not.toBeNull();
    expect(evaluation.burnStateAfter).not.toBeNull();
    expect(evaluation.deltaVMagnitudeMps).toBeCloseTo(1, 9);
    expect(evaluation.deltaVVectorEciMetersPerSecond).not.toBeNull();
    expect(evaluation.baselineClosestApproach).not.toBeNull();
    expect(evaluation.modifiedClosestApproach).not.toBeNull();
    expect(evaluation.missDistanceChangeMeters).not.toBeNull();
    expect(Math.abs(evaluation.missDistanceChangeMeters!)).toBeGreaterThan(100);
    expect(evaluation.modifiedClosestApproach!.separationMeters).toBeGreaterThanOrEqual(0);
    expect(evaluation.originalTrajectorySamples.length).toBeGreaterThan(1);
    expect(evaluation.modifiedTrajectorySamples.length).toBeGreaterThan(1);
    // A real velocity change was applied at the burn time in RTN terms.
    const dvBefore = Math.hypot(evaluation.burnStateBefore!.velocityEciMetersPerSecond.x, evaluation.burnStateBefore!.velocityEciMetersPerSecond.y, evaluation.burnStateBefore!.velocityEciMetersPerSecond.z);
    const dvAfter = Math.hypot(evaluation.burnStateAfter!.velocityEciMetersPerSecond.x, evaluation.burnStateAfter!.velocityEciMetersPerSecond.y, evaluation.burnStateAfter!.velocityEciMetersPerSecond.z);
    expect(Math.abs(dvAfter - dvBefore)).toBeGreaterThan(0.5);
    expect(evaluation.missionImpact.semiMajorAxisChangeMeters).not.toBeNull();
    expect(evaluation.missionImpact.periodChangeSeconds).not.toBeNull();
    expect(evaluation.resource.label).toBe("ASSUMED");
    expect(evaluation.resource.estimatedPropellantMassKg).not.toBeNull();
    expect(evaluation.resource.estimatedPropellantMassKg!).toBeGreaterThan(0);
    expect(evaluation.resource.withinOperationalBudget).toBe(true);
    expect(evaluation.limitations.join(" ")).toMatch(/two-body|covariance/i);
    // Original object data was never modified.
    expect(JSON.stringify(first)).toBe(beforeFirst);
    expect(JSON.stringify(second)).toBe(beforeSecond);
    // Repeat evaluation is deterministic.
    const again = evaluateManeuver({ conjunction, config, targetObject: first, otherObject: second, sampleStepSeconds: 30 });
    expect(again.id).toBe(evaluation.id);
    expect(again.modifiedClosestApproach).toEqual(evaluation.modifiedClosestApproach);
    expect(again.missDistanceChangeMeters).toBe(evaluation.missDistanceChangeMeters);
  });

  it("supports element-adjustment maneuvers and rejects unsupported or inconsistent configurations", () => {
    const { first, second } = crossingPair();
    const result = screenConjunctionsSync(
      { objectIds: ["hyp-a", "hyp-b"], startUnixSeconds: EPOCH, endUnixSeconds: EPOCH + 3_600, thresholdKm: 150, sampleStepSeconds: 60 },
      [first, second],
    );
    const conjunction = result.conjunctions[0]!;
    const elementConfig = {
      ...createDefaultManeuverConfig(conjunction, "hyp-a"),
      maneuverTimeUnixSeconds: conjunction.closestApproachUnixSeconds - 600,
      maneuverType: "element-adjustment" as const,
      deltaVAlongTrackMps: 0,
      deltaVRadialMps: 0,
      deltaVCrossTrackMps: 0,
      deltaSemiMajorAxisKm: 1,
      deltaEccentricity: 0.0001,
      deltaInclinationDeg: 0.01,
    };
    const context = { conjunction, targetObject: first, otherObject: second };
    expect(validateManeuverConfig(elementConfig, context).valid).toBe(true);
    const elementEvaluation = evaluateManeuver({ conjunction, config: elementConfig, targetObject: first, otherObject: second });
    expect(elementEvaluation.status).toBe("evaluated");
    expect(elementEvaluation.missionImpact.modifiedOrbitAfterManeuver).not.toBeNull();
    expect(elementEvaluation.missionImpact.modifiedOrbitAfterManeuver!.semiMajorAxisMeters).toBeGreaterThan(elementEvaluation.missionImpact.originalOrbitAtManeuver!.semiMajorAxisMeters);

    // Unsupported maneuver type fails validation and returns a rejected evaluation safely.
    const badType = { ...createDefaultManeuverConfig(conjunction, "hyp-a"), maneuverType: "warp-drive" as never };
    const validation = validateManeuverConfig(badType, context);
    expect(validation.valid).toBe(false);
    expect(validation.errors.join(" ")).toMatch(/Unsupported maneuver type/);
    const rejected = evaluateManeuver({ conjunction, config: badType, targetObject: first, otherObject: second });
    expect(rejected.status).toBe("rejected");
    expect(rejected.catalogModified).toBe(false);
    expect(rejected.validation.valid).toBe(false);

    // Too large Δv is rejected.
    const tooLarge = { ...createDefaultManeuverConfig(conjunction, "hyp-a"), deltaVAlongTrackMps: 5_000 };
    expect(validateManeuverConfig(tooLarge, context).valid).toBe(false);

    // Maneuver after closest approach is rejected.
    const late = { ...createDefaultManeuverConfig(conjunction, "hyp-a"), maneuverTimeUnixSeconds: conjunction.closestApproachUnixSeconds + 10 };
    expect(validateManeuverConfig(late, context).errors.join(" ")).toMatch(/at or before/);

    // RTN maneuver with nonzero element fields is rejected.
    const mixed = { ...createDefaultManeuverConfig(conjunction, "hyp-a"), deltaSemiMajorAxisKm: 2 };
    expect(validateManeuverConfig(mixed, context).errors.join(" ")).toMatch(/zero element-change/);

    // Wrong conjunction/target is rejected.
    const wrongTarget = { ...createDefaultManeuverConfig(conjunction, "hyp-a"), targetObjectId: "hyp-c" };
    expect(validateManeuverConfig(wrongTarget, context).errors.length).toBeGreaterThan(0);
    const wrongConjunction = { ...createDefaultManeuverConfig(conjunction, "hyp-a"), conjunctionId: "other" };
    expect(validateManeuverConfig(wrongConjunction, context).errors.length).toBeGreaterThan(0);
  });
});
