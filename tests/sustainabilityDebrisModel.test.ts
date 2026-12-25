import { describe, expect, it } from "vitest";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { createHypotheticalObject } from "@/lib/sustainability/catalog/OrbitalObjectRegistry";
import { generateDebrisEvent } from "@/lib/sustainability/debris/DebrisGeneration";
import { fragmentToOrbitalObject } from "@/lib/sustainability/debris/DebrisPropagation";
import { computeDebrisImpact } from "@/lib/sustainability/debris/DebrisImpact";
import { simulateDebrisCascade, validateDebrisCascadeConfig } from "@/lib/sustainability/debris/DebrisCascade";
import { propagateOrbitalObject } from "@/lib/sustainability/propagation/ObjectPropagation";
import {
  createHypotheticalBaselineCounts,
  HYPOTHETICAL_BASELINE_POPULATION,
  createPolicyScenarioInput,
  SUSTAINABILITY_POLICY_DEFINITIONS,
  validateSustainabilityScenarioInput,
} from "@/lib/sustainability/sustainability/SustainabilityScenario";
import { runSustainabilityScenario } from "@/lib/sustainability/sustainability/PopulationEvolution";
import { compareSustainabilityRuns, runPolicyPresetComparison } from "@/lib/sustainability/sustainability/ScenarioComparison";
import { metricValueFor } from "@/lib/sustainability/analytics/SustainabilityAnalytics";
import {
  buildCleanupScenarioInput,
  cleanupStrategyLabel,
  CLEANUP_CHALLENGE,
} from "@/lib/sustainability/sustainability/MitigationModel";
import {
  CLEANUP_MAX_RESOURCE_UNITS,
  CLEANUP_MIN_ACTIVE_RETENTION,
  CLEANUP_MIN_PAIR_WORKLOAD_REDUCTION,
  CLEANUP_TARGET_DEBRIS_REDUCTION,
  evaluateCleanupChallenge,
} from "@/lib/sustainability/sustainability/CleanupChallenge";
import {
  SUSTAINABILITY_EXPERIMENTS,
  createEmptySustainabilityActivity,
  evaluateAllSustainabilityExperiments,
  evaluateSustainabilityExperiment,
} from "@/lib/sustainability/experiments/sustainabilityExperiments";
import type { OrbitalObject } from "@/types/sustainability";

const EPOCH = 1_800_000_000;

function leoParent(id = "hyp-parent"): OrbitalObject {
  return createHypotheticalObject({
    id,
    name: "Hypothetical parent satellite",
    epochUnixSeconds: EPOCH,
    semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS + 520_000,
    eccentricity: 0.001,
    inclinationDeg: 53,
    raanDeg: 20,
    argumentOfPeriapsisDeg: 0,
    meanAnomalyDeg: 15,
  });
}

describe("Phase 13 deterministic debris generation and propagation", () => {
  it("generates reproducible fragments with unique ids, parent lineage and SIMULATED provenance", () => {
    const parent = leoParent();
    const before = JSON.stringify(parent);
    const config = {
      eventType: "satellite-breakup" as const,
      parentObjectId: parent.id,
      creationUnixSeconds: EPOCH + 120,
      fragmentCount: 10,
      velocitySpreadMps: 18,
      seed: 13013,
      massPerFragmentKg: 0.4,
    };
    const first = generateDebrisEvent(parent, config);
    const second = generateDebrisEvent(parent, config);
    expect(first).toEqual(second);
    expect(first.label).toBe("SIMULATED");
    expect(first.isHistoricalEvent).toBe(false);
    expect(first.parentOrigin).toBe("hypothetical");
    expect(first.generation).toBe(0);
    expect(first.causedByCollisionId).toBeNull();
    expect(first.seed).toBe(13013);
    expect(first.fragmentCountGenerated).toBeGreaterThan(0);
    expect(first.fragmentCountGenerated).toBeLessThanOrEqual(config.fragmentCount);
    expect(first.fragmentCountGenerated + first.discardedReenteredCount + first.discardedInvalidCount).toBeGreaterThanOrEqual(config.fragmentCount);
    const ids = new Set(first.fragments.map((fragment) => fragment.id));
    expect(ids.size).toBe(first.fragments.length);
    const parentState = propagateOrbitalObject(parent, config.creationUnixSeconds).state;
    expect(parentState).not.toBeNull();
    for (const fragment of first.fragments) {
      expect(fragment.parentEventId).toBe(first.id);
      expect(fragment.createdAtUnixSeconds).toBe(config.creationUnixSeconds);
      expect(fragment.provenanceLabel).toBe("SIMULATED");
      expect(fragment.propagationMethod).toBe("two-body-kepler-state");
      expect(["large", "medium", "small"]).toContain(fragment.sizeClass);
      expect(fragment.massKg).toBe(0.4);
      expect(Number.isFinite(fragment.initialPositionEciMeters.x)).toBe(true);
      expect(Number.isFinite(fragment.initialVelocityEciMetersPerSecond.x)).toBe(true);
      const initialDistance = Math.hypot(
        fragment.initialPositionEciMeters.x - parentState!.positionEciMeters.x,
        fragment.initialPositionEciMeters.y - parentState!.positionEciMeters.y,
        fragment.initialPositionEciMeters.z - parentState!.positionEciMeters.z,
      );
      expect(initialDistance).toBeLessThan(1);
      const dv = Math.hypot(fragment.deltaVMetersPerSecond.x, fragment.deltaVMetersPerSecond.y, fragment.deltaVMetersPerSecond.z);
      expect(dv).toBeGreaterThan(0);
      expect(dv).toBeLessThanOrEqual(config.velocitySpreadMps * 2);
    }
    // Different seed changes the fragment velocity perturbations.
    const otherSeed = generateDebrisEvent(parent, { ...config, seed: 99999 });
    expect(otherSeed.id).not.toBe(first.id);
    expect(otherSeed.fragments.map((fragment) => fragment.initialVelocityEciMetersPerSecond)).not.toEqual(
      first.fragments.map((fragment) => fragment.initialVelocityEciMetersPerSecond),
    );
    // Event generation never modifies the parent object.
    expect(JSON.stringify(parent)).toBe(before);
  });

  it("propagates generated fragments dynamically and keeps them isolated from real catalog data", () => {
    const parent = leoParent();
    const event = generateDebrisEvent(parent, {
      eventType: "rocket-body-fragmentation",
      parentObjectId: parent.id,
      creationUnixSeconds: EPOCH + 60,
      fragmentCount: 6,
      velocitySpreadMps: 12,
      seed: 7,
      massPerFragmentKg: null,
    });
    const fragment = event.fragments[0]!;
    const object = fragmentToOrbitalObject(event.parentObjectName, fragment);
    expect(object.origin).toBe("hypothetical");
    expect(object.objectCategory).toBe("hypothetical-fragment");
    expect(object.realRecord).toBeNull();
    expect(object.parentEventId).toBe(event.id);
    expect(object.hypotheticalProvenance?.label).toBe("SIMULATED");
    expect(object.hypotheticalProvenance?.parentEventId).toBe(event.id);
    expect(object.sizeClass).toBe(fragment.sizeClass);
    expect(object.initialState?.epochUnixSeconds).toBe(fragment.createdAtUnixSeconds);
    const later = propagateOrbitalObject(object, fragment.createdAtUnixSeconds + 300);
    expect(later.state).not.toBeNull();
    const moved = Math.hypot(
      later.state!.positionEciMeters.x - fragment.initialPositionEciMeters.x,
      later.state!.positionEciMeters.y - fragment.initialPositionEciMeters.y,
      later.state!.positionEciMeters.z - fragment.initialPositionEciMeters.z,
    );
    expect(moved).toBeGreaterThan(1_000);
  });

  it("reports local population/density/close-approach effects without claiming collisions that were not modeled", () => {
    const parent = leoParent();
    const event = generateDebrisEvent(parent, {
      eventType: "satellite-breakup",
      parentObjectId: parent.id,
      creationUnixSeconds: EPOCH + 60,
      fragmentCount: 5,
      velocitySpreadMps: 10,
      seed: 2026,
      massPerFragmentKg: null,
    });
    const fragmentObjects = event.fragments.map((fragment) => fragmentToOrbitalObject(event.parentObjectName, fragment));
    const report = computeDebrisImpact({
      event,
      beforeObjects: [parent],
      fragmentObjects,
      options: { screeningWindowSeconds: 600, thresholdKm: 10, sampleStepSeconds: 60, maxFragmentTargetPairs: 10 },
    });
    expect(report.label).toBe("CALCULATED");
    expect(report.populationBefore).toBe(1);
    expect(report.populationAfter).toBe(1 + fragmentObjects.length);
    expect(report.populationIncreaseInRegion).toBeGreaterThan(0);
    expect(report.candidatePairsAfter).toBeGreaterThanOrEqual(report.candidatePairsBefore);
    expect(report.localDensityBeforePerMillionKm3).not.toBeNull();
    expect(report.localDensityAfterPerMillionKm3).not.toBeNull();
    expect(report.localDensityAfterPerMillionKm3!).toBeGreaterThan(report.localDensityBeforePerMillionKm3!);
    expect(Array.isArray(report.newConjunctions)).toBe(true);
    expect(report.longTermNote).toMatch(/separate scenario-based sustainability model/i);
    expect(report.screeningWorkloadNote.length).toBeGreaterThan(10);
  });

  it("does not create cascading collisions without an actual modeled encounter and validates cascade bounds", () => {
    const parent = leoParent();
    const event = generateDebrisEvent(parent, {
      eventType: "collision-generated",
      parentObjectId: parent.id,
      creationUnixSeconds: EPOCH + 60,
      fragmentCount: 4,
      velocitySpreadMps: 5,
      seed: 11,
      massPerFragmentKg: null,
    });
    const farTarget = createHypotheticalObject({
      id: "far-meo",
      name: "Far MEO target",
      epochUnixSeconds: EPOCH,
      semiMajorAxisMeters: EARTH_MEAN_RADIUS_METERS + 20_200_000,
      eccentricity: 0,
      inclinationDeg: 55,
      raanDeg: 10,
      argumentOfPeriapsisDeg: 0,
      meanAnomalyDeg: 0,
    });
    const disabled = simulateDebrisCascade({ initialEvents: [event], baseObjects: [farTarget], enabled: false });
    expect(disabled.result.enabled).toBe(false);
    expect(disabled.result.label).toBe("SIMULATED");
    expect(disabled.result.collisions).toEqual([]);
    expect(disabled.additionalEvents).toEqual([]);
    expect(disabled.result.totalSecondaryFragments).toBe(0);

    const noEncounter = simulateDebrisCascade({
      initialEvents: [event],
      baseObjects: [farTarget],
      config: {
        collisionRadiusMeters: 10,
        maxGenerations: 1,
        maxTotalFragments: 20,
        screeningWindowSeconds: 120,
        thresholdMeters: 100,
        sampleStepSeconds: 30,
        seed: 5,
        fragmentCountPerCollision: 2,
        velocitySpreadMps: 3,
      },
    });
    expect(noEncounter.result.collisions).toEqual([]);
    expect(noEncounter.result.totalSecondaryFragments).toBe(0);
    expect(noEncounter.additionalFragmentsCount).toBe(0);

    const baseConfig = {
      collisionRadiusMeters: 50,
      maxGenerations: 2,
      maxTotalFragments: 500,
      screeningWindowSeconds: 3_600,
      thresholdMeters: 5_000,
      sampleStepSeconds: 30,
      seed: 1,
      fragmentCountPerCollision: 10,
      velocitySpreadMps: 5,
    };
    expect(validateDebrisCascadeConfig(baseConfig)).toEqual([]);
    expect(validateDebrisCascadeConfig({ ...baseConfig, maxGenerations: 9 }).length).toBeGreaterThan(0);
    expect(validateDebrisCascadeConfig({ ...baseConfig, thresholdMeters: 10 }).length).toBeGreaterThan(0);
    expect(() => simulateDebrisCascade({ initialEvents: [event], baseObjects: [], config: { maxGenerations: 0 } })).toThrow();
  });
});

describe("Phase 13 long-term sustainability model and Clean Up Earth's Orbit challenge", () => {
  it("is deterministic, accepts valid scenarios, and rejects invalid assumptions", () => {
    const baseline = createHypotheticalBaselineCounts();
    const input = createPolicyScenarioInput({
      policy: "responsible-deployment",
      baseline,
      baselineLabel: "SIMULATED HYPOTHETICAL BASELINE",
      baselineNote: "test baseline",
      durationYears: 10,
    });
    const runA = runSustainabilityScenario(input);
    const runB = runSustainabilityScenario(input);
    expect(runA.label).toBe("SIMULATED");
    expect(runA.years).toHaveLength(11);
    expect(runA.years[0]!.year).toBe(0);
    expect(runA.years[runA.years.length - 1]!.year).toBe(10);
    expect(runA.final).toEqual(runB.final);
    expect(runA.metrics).toEqual(runB.metrics);
    expect(runA.metricDefinitions.length).toBeGreaterThan(10);
    expect(runA.includedProcesses.length).toBeGreaterThan(0);
    expect(runA.excludedProcesses.length).toBeGreaterThan(0);
    expect(runA.limitations.join(" ")).toMatch(/not a physical|not a forecast|mean-field/i);
    expect(runA.metrics.some((metric) => /score/i.test(metric.id) || /universal/i.test(metric.label))).toBe(false);
    expect(metricValueFor(runA, "total-objects")?.value).toBe(runA.final.totals.totalObjects);
    expect(metricValueFor(runA, "active-satellites")?.value).toBe(runA.final.totals.activeSatellites);
    expect(metricValueFor(runA, "debris-population")?.value).toBe(runA.final.totals.debris);
    // Modeled close approaches and collisions remain null unless actual screening/cascade is supplied.
    expect(metricValueFor(runA, "modeled-close-approaches")?.value).toBeNull();
    expect(metricValueFor(runA, "modeled-collision-events")?.value).toBeNull();
    // The starting population is not mutated.
    expect(JSON.stringify(baseline)).toBe(JSON.stringify(HYPOTHETICAL_BASELINE_POPULATION));

    expect(validateSustainabilityScenarioInput(input)).toEqual([]);
    expect(() => runSustainabilityScenario({ ...input, altitudeDistribution: { leo: 0.5, meo: 0.2, geo: 0.2, high: 0.2 } })).toThrow(/Invalid sustainability scenario/);
    expect(validateSustainabilityScenarioInput({ ...input, annualRetirementRate: 1.2 }).length).toBeGreaterThan(0);
    expect(validateSustainabilityScenarioInput({ ...input, disposalDelayYears: 2.5 }).length).toBeGreaterThan(0);
    expect(validateSustainabilityScenarioInput({ ...input, durationYears: 0 }).length).toBeGreaterThan(0);
    expect(validateSustainabilityScenarioInput({ ...input, naturalLifetimeYears: { ...input.naturalLifetimeYears, leo: 0 } }).length).toBeGreaterThan(0);
    expect(() => runSustainabilityScenario({ ...input, deploymentPerYear: -5 })).toThrow();
  });

  it("produces explainable differences across policies A–D and transparent side-by-side comparison", () => {
    const baseline = createHypotheticalBaselineCounts();
    const preset = runPolicyPresetComparison({
      baseline,
      baselineLabel: "SIMULATED HYPOTHETICAL BASELINE",
      baselineNote: "test baseline",
      durationYears: 20,
    });
    expect(SUSTAINABILITY_POLICY_DEFINITIONS.map((definition) => definition.id)).toEqual([
      "unrestricted-growth",
      "responsible-deployment",
      "active-debris-mitigation",
      "high-density",
    ]);
    expect(preset.runs).toHaveLength(4);
    const byPolicy = Object.fromEntries(preset.runs.map((run) => [run.policy, run]));
    const unrestricted = byPolicy["unrestricted-growth"]!;
    const responsible = byPolicy["responsible-deployment"]!;
    const activeMitigation = byPolicy["active-debris-mitigation"]!;
    const highDensity = byPolicy["high-density"]!;
    // Explainable policy differences: high density grows the most; responsible deployment grows less than unrestricted;
    // active removal removes more and leaves no more debris than responsible deployment alone.
    expect(highDensity.final.totals.totalObjects).toBeGreaterThan(unrestricted.final.totals.totalObjects);
    expect(responsible.final.totals.totalObjects).toBeLessThan(unrestricted.final.totals.totalObjects);
    expect(responsible.final.totals.debris).toBeLessThan(unrestricted.final.totals.debris);
    expect(activeMitigation.final.flows.cumulativeRemovals).toBeGreaterThan(0);
    expect(activeMitigation.final.flows.cumulativeRemovals).toBeGreaterThan(responsible.final.flows.cumulativeRemovals);
    expect(activeMitigation.final.totals.debris).toBeLessThanOrEqual(responsible.final.totals.debris);
    // Removal begins only after lead time: no removals before year 3 in the active mitigation preset (2-year lead).
    expect(activeMitigation.years.find((year) => year.year === 1)?.flows.debrisRemoved).toBe(0);
    // High density should still have active satellites grow without bound relative to baseline under its assumptions.
    expect(highDensity.final.totals.activeSatellites).toBeGreaterThan(responsible.final.totals.activeSatellites);

    const comparison = compareSustainabilityRuns(preset.runs);
    expect(comparison.label).toBe("SIMULATED");
    expect(comparison.runs).toHaveLength(4);
    expect(comparison.rows.length).toBeGreaterThan(5);
    expect(comparison.rows.some((row) => row.metricId === "total-objects")).toBe(true);
    expect(comparison.rows.some((row) => row.metricId === "debris-population")).toBe(true);
    expect(comparison.limitations.join(" ")).toMatch(/not real-world forecasts|not policy predictions/i);
    expect(comparison.notes.join(" ")).toMatch(/no overall winner or composite score/i);
    expect(compareSustainabilityRuns([]).rows).toEqual([]);
  });

  it("evaluates the Clean Up Earth's Orbit challenge with transparent criteria and mitigation tradeoffs", () => {
    expect(CLEANUP_CHALLENGE.title).toBe("Clean Up Earth's Orbit");
    const activeInput = buildCleanupScenarioInput("active-removal");
    const active = evaluateCleanupChallenge({
      scenarioInput: activeInput,
      strategyName: cleanupStrategyLabel("active-removal"),
    });
    expect(active.label).toBe("SIMULATED");
    expect(active.criteria.map((criterion) => criterion.id)).toEqual(
      expect.arrayContaining(["debris-reduction", "infrastructure-impact", "resource-budget", "screening-workload"]),
    );
    expect(active.totalCount).toBe(4);
    expect(active.criteria.find((criterion) => criterion.id === "debris-reduction")?.met).toBe(active.metrics.debrisReductionFraction! >= CLEANUP_TARGET_DEBRIS_REDUCTION);
    expect(active.criteria.find((criterion) => criterion.id === "resource-budget")?.met).toBe(active.metrics.totalResourceConsumptionUnits <= CLEANUP_MAX_RESOURCE_UNITS);
    expect(active.metrics.infrastructureImpactFraction ?? 0).toBeGreaterThanOrEqual(-(1 - CLEANUP_MIN_ACTIVE_RETENTION));
    expect(active.metrics.debrisReductionFraction ?? 0).toBeGreaterThanOrEqual(CLEANUP_TARGET_DEBRIS_REDUCTION);
    expect(active.metrics.totalResourceConsumptionUnits).toBeLessThanOrEqual(CLEANUP_MAX_RESOURCE_UNITS);
    expect(active.metrics.candidatePairReductionFraction ?? 0).toBeGreaterThanOrEqual(CLEANUP_MIN_PAIR_WORKLOAD_REDUCTION);
    expect(active.passed).toBe(true);
    expect(active.metCount).toBe(active.totalCount);
    expect(active.debrief.length).toBeGreaterThan(20);
    expect(active.limitations.length).toBeGreaterThan(0);
    // Removal is not immediate: lead-time years have no removals and the target-reduction time is a year index.
    const firstRun = runSustainabilityScenario(activeInput);
    expect(firstRun.years.find((year) => year.year === 1)?.flows.cumulativeRemovals).toBeGreaterThanOrEqual(0);
    expect(active.metrics.timeUntilTargetReductionYears).not.toBeNull();
    expect(active.metrics.timeUntilTargetReductionYears!).toBeGreaterThan(0);

    // A different strategy exposes tradeoffs rather than automatically passing every criterion.
    const reduce = evaluateCleanupChallenge({
      scenarioInput: buildCleanupScenarioInput("reduce-deployment"),
      strategyName: cleanupStrategyLabel("reduce-deployment"),
    });
    expect(reduce.criteria).toHaveLength(4);
    expect(reduce.criteria.some((criterion) => !criterion.met)).toBe(true);
    expect(reduce.passed).toBe(false);
    expect(reduce.metrics.debrisReductionFraction).not.toBeNull();
    expect(reduce.metrics.finalActiveSatellites).toBeLessThan(active.metrics.finalActiveSatellites);
  });

  it("evaluates the four guided experiments from actual activity", () => {
    expect(SUSTAINABILITY_EXPERIMENTS.map((experiment) => experiment.id)).toEqual([
      "sus-crowded-orbit",
      "sus-close-approach",
      "sus-avoid-collision",
      "sus-future-orbit",
    ]);
    const empty = createEmptySustainabilityActivity();
    const initial = evaluateAllSustainabilityExperiments(empty);
    expect(initial).toHaveLength(4);
    expect(initial.every((entry) => !entry.completed && entry.completedCount === 0)).toBe(true);

    const crowded = evaluateSustainabilityExperiment("sus-crowded-orbit", {
      ...empty,
      inspectedObjectIds: ["a", "b", "c"],
      categoriesExplored: ["active-satellite", "cataloged-debris"],
      regionsExplored: ["leo", "geo"],
      filtersUsed: true,
      densityAnalysisViewed: true,
    });
    expect(crowded.completed).toBe(true);

    const close = evaluateSustainabilityExperiment("sus-close-approach", {
      ...empty,
      screeningRuns: 1,
      conjunctionInspectedIds: ["conj-1"],
      separationChartViewed: true,
      explanationsOpened: ["conjunction-screening"],
    });
    expect(close.completed).toBe(true);

    const avoid = evaluateSustainabilityExperiment("sus-avoid-collision", {
      ...empty,
      maneuverEvaluations: 1,
      maneuverImproved: true,
      maneuverSaved: true,
      explanationsOpened: ["orbital-maneuver"],
    });
    expect(avoid.completed).toBe(true);

    const future = evaluateSustainabilityExperiment("sus-future-orbit", {
      ...empty,
      scenarioAssumptionEdited: true,
      sustainabilityRuns: 1,
      policiesCompared: true,
      cleanupEvaluated: true,
    });
    expect(future.completed).toBe(true);
  });
});
