import { beforeEach, describe, expect, it } from "vitest";
import { createGlobalGroundNetworkScenario } from "@/lib/scenarios/globalGroundNetwork";
import { MemoryStorageAdapter } from "@/lib/storage/storageAdapter";
import {
  DESIGN_STORAGE_KEY,
  createDesignStorage,
} from "@/lib/storage/designStorage";
import {
  DEFAULT_LAB_BUDGET,
  addDesignGroundStation,
  addDesignSatellite,
  applyOrbitPresetToSatellite,
  calculateDesignCost,
  createBlankDesign,
  createDesignFromScenario,
  createDesignSatelliteOrbitFromFields,
  designFingerprint,
  duplicateDesignGroundStation,
  duplicateDesignSatellite,
  removeDesignGroundStation,
  removeDesignSatellite,
  totalConfiguredCapacityMbps,
  updateDesignGroundStation,
  updateDesignSatellite,
  validateDesignBeforeEvaluation,
  validateDesignStructure,
  validateObjectiveWeights,
  orbitDisplayValues,
} from "@/lib/simulation/design/designConfig";
import {
  normalizeObjectiveWeights,
  assessDesignObjectives,
  objectiveValuesFromPerformance,
} from "@/lib/simulation/design/designObjectives";
import { evaluateDesign } from "@/lib/simulation/design/designEvaluation";
import { compareDesignReports } from "@/lib/simulation/design/designComparison";
import {
  DESIGN_CHALLENGES,
  createChallengeInitialDesign,
  getDesignChallenge,
} from "@/lib/simulation/design/designChallenges";
import { optimizeDesign } from "@/lib/simulation/design/designOptimizer";
import { useSimulationStore } from "@/store/simulationStore";
import { useDesignStore } from "@/store/designStore";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import {
  computeCircularOrbitSpeedMetersPerSecond,
  computeOrbitalPeriodSeconds,
} from "@/lib/simulation/space/orbitalMechanics";
import type { EngineeringDesign } from "@/types/design";

function baselineDesign(name = "Test Design"): EngineeringDesign {
  return createDesignFromScenario(createGlobalGroundNetworkScenario(), {
    id: "design-test-baseline",
    name,
  });
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("Phase 9 Engineering Design Laboratory engine", () => {
  beforeEach(() => {
    localStorage.removeItem(DESIGN_STORAGE_KEY);
  });

  it("creates, duplicates, updates, and removes satellites without mutating the source design", () => {
    const design = createBlankDesign({ id: "sat-crud", name: "Satellite CRUD" });
    const original = clone(design);

    const added = addDesignSatellite(design, { category: "communication", name: "Alpha" });
    expect(added.design.satellites).toHaveLength(1);
    expect(added.satellite.name).toBe("Alpha");
    expect(added.satellite.category).toBe("communication");
    expect(added.satellite.orbit.eccentricity).toBe(0);
    expect(design.satellites).toHaveLength(0);

    const duplicated = duplicateDesignSatellite(added.design, added.satellite.id);
    expect(duplicated.design.satellites).toHaveLength(2);
    expect(duplicated.satellite.id).not.toBe(added.satellite.id);
    expect(duplicated.satellite.name).toContain("Alpha copy");

    const updated = updateDesignSatellite(duplicated.design, added.satellite.id, {
      name: "Alpha Renamed",
      category: "navigation",
      communicationCapacityMbps: 1200,
      powerCapacityWh: 900,
    });
    const satellite = updated.satellites.find((entry) => entry.id === added.satellite.id);
    expect(satellite?.name).toBe("Alpha Renamed");
    expect(satellite?.category).toBe("navigation");
    expect(satellite?.communicationCapacityMbps).toBe(1200);
    expect(satellite?.powerCapacityWh).toBe(900);
    expect(duplicated.design.satellites.find((entry) => entry.id === added.satellite.id)?.name).toBe("Alpha");

    const removed = removeDesignSatellite(updated, added.satellite.id);
    expect(removed.satellites).toHaveLength(1);
    expect(removed.satellites[0]?.id).toBe(duplicated.satellite.id);
    expect(JSON.stringify(design)).toBe(JSON.stringify(original));

    expect(() => updateDesignSatellite(design, "missing", { name: "Nope" })).toThrow(RangeError);
  });

  it("creates, duplicates, updates, and removes ground stations with geographic validation", () => {
    const design = createBlankDesign({ id: "gs-crud", name: "Station CRUD" });
    const added = addDesignGroundStation(design, {
      latitudeDeg: 6.5,
      longitudeDeg: 3.4,
      name: "Lagos Test",
      capacityMbps: 900,
      minElevationDeg: 12,
    });
    expect(added.design.groundStations).toHaveLength(1);
    expect(added.station.name).toBe("Lagos Test");
    expect(added.station.latitudeRad).toBeCloseTo((6.5 * Math.PI) / 180, 6);
    expect(added.station.longitudeRad).toBeCloseTo((3.4 * Math.PI) / 180, 6);
    expect(added.station.communicationCapacityMbps).toBe(900);
    expect(added.station.minimumElevationRad).toBeCloseTo((12 * Math.PI) / 180, 6);
    expect(added.station.status).toBe("operational");

    const duplicated = duplicateDesignGroundStation(added.design, added.station.id);
    expect(duplicated.design.groundStations).toHaveLength(2);
    expect(duplicated.station.id).not.toBe(added.station.id);
    expect(duplicated.station.name).toContain("Lagos Test copy");

    const updated = updateDesignGroundStation(duplicated.design, added.station.id, {
      name: "Lagos Updated",
      latitudeRad: (10 * Math.PI) / 180,
      longitudeRad: (5 * Math.PI) / 180,
      communicationCapacityMbps: 1000,
      status: "degraded",
    });
    const station = updated.groundStations.find((entry) => entry.id === added.station.id);
    expect(station?.name).toBe("Lagos Updated");
    expect(station?.latitudeRad).toBeCloseTo((10 * Math.PI) / 180, 6);
    expect(station?.communicationCapacityMbps).toBe(1000);
    expect(station?.status).toBe("degraded");

    const removed = removeDesignGroundStation(updated, added.station.id);
    expect(removed.groundStations).toHaveLength(1);
    expect(design.groundStations).toHaveLength(0);

    expect(() => addDesignGroundStation(design, { latitudeDeg: 95, longitudeDeg: 0 })).toThrow(RangeError);
    expect(() => addDesignGroundStation(design, { latitudeDeg: 0, longitudeDeg: Number.NaN })).toThrow(RangeError);
    expect(() =>
      updateDesignGroundStation(added.design, added.station.id, { minimumElevationRad: -0.2 }),
    ).toThrow(RangeError);
  });

  it("validates orbital parameters and uses the real circular orbit calculations", () => {
    const design = createBlankDesign({ id: "orbit-test", name: "Orbit Test" });
    const added = addDesignSatellite(design, { category: "earth-observation" });
    const satellite = added.satellite;

    const orbit = createDesignSatelliteOrbitFromFields(satellite.orbit, {
      altitudeKm: 550,
      inclinationDeg: 53,
      raanDeg: 120,
      meanAnomalyDeg: 30,
    });
    expect(orbit.eccentricity).toBe(0);
    expect(orbit.semiMajorAxisMeters).toBeCloseTo(EARTH_MEAN_RADIUS_METERS + 550_000, 3);
    expect(orbit.inclinationRad).toBeCloseTo((53 * Math.PI) / 180, 8);
    expect(orbit.raanRad).toBeCloseTo((120 * Math.PI) / 180, 8);
    const display = orbitDisplayValues(orbit);
    expect(display.altitudeKm).toBeCloseTo(550, 6);
    expect(display.inclinationDeg).toBeCloseTo(53, 5);
    expect(display.raanDeg).toBeCloseTo(120, 5);
    expect(display.meanAnomalyDeg).toBeCloseTo(30, 5);

    const period = computeOrbitalPeriodSeconds(orbit.semiMajorAxisMeters);
    const speed = computeCircularOrbitSpeedMetersPerSecond(orbit.semiMajorAxisMeters);
    expect(period).toBeGreaterThan(5600);
    expect(period).toBeLessThan(5800);
    expect(speed).toBeGreaterThan(7500);
    expect(speed).toBeLessThan(7700);

    const updated = updateDesignSatellite(added.design, satellite.id, { orbit });
    expect(orbitDisplayValues(updated.satellites[0]!.orbit).altitudeKm).toBeCloseTo(550, 6);

    expect(() =>
      createDesignSatelliteOrbitFromFields(satellite.orbit, {
        altitudeKm: 100,
        inclinationDeg: 53,
        raanDeg: 0,
        meanAnomalyDeg: 0,
      }),
    ).toThrow(RangeError);
    expect(() =>
      createDesignSatelliteOrbitFromFields(satellite.orbit, {
        altitudeKm: 550,
        inclinationDeg: 200,
        raanDeg: 0,
        meanAnomalyDeg: 0,
      }),
    ).toThrow(RangeError);
    expect(() =>
      updateDesignSatellite(added.design, satellite.id, {
        orbit: { ...satellite.orbit, eccentricity: 0.1 },
      }),
    ).toThrow(RangeError);
    expect(() => applyOrbitPresetToSatellite(added.design, satellite.id, "missing-preset")).toThrow(RangeError);

    const preset = applyOrbitPresetToSatellite(added.design, satellite.id, "sso-700-98");
    expect(orbitDisplayValues(preset.satellites[0]!.orbit).altitudeKm).toBeCloseTo(700, 3);
    expect(orbitDisplayValues(preset.satellites[0]!.orbit).inclinationDeg).toBeCloseTo(98, 3);
  });

  it("persists designs and saved reports in the versioned envelope and handles corrupt data", () => {
    const adapter = new MemoryStorageAdapter();
    const storage = createDesignStorage(adapter);
    const first = baselineDesign("Persisted Design");
    expect(storage.listDesigns()).toHaveLength(0);

    expect(storage.saveDesign(first)).toBe(true);
    expect(storage.getDesign(first.id)?.name).toBe("Persisted Design");
    expect(storage.listDesigns()).toHaveLength(1);

    const raw = adapter.getItem(DESIGN_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const envelope = JSON.parse(raw!) as { version: number; designs: unknown[]; reports: unknown[] };
    expect(envelope.version).toBe(1);
    expect(envelope.designs).toHaveLength(1);
    expect(envelope.reports).toHaveLength(0);

    const second = createBlankDesign({ id: "second-design", name: "Second" });
    expect(storage.saveDesign(second)).toBe(true);
    expect(storage.listDesigns().map((entry) => entry.id).sort()).toEqual(["design-test-baseline", "second-design"]);

    const report = evaluateDesign(first);
    const savedReport = {
      id: "report-01",
      designId: first.id,
      designName: first.name,
      createdAtIso: "2026-01-02T00:00:00.000Z",
      report,
    };
    expect(storage.saveReport(savedReport)).toBe(true);
    expect(storage.listReports()).toHaveLength(1);

    // Removing a design also removes its saved reports.
    expect(storage.removeDesign(first.id)).toBe(true);
    expect(storage.getDesign(first.id)).toBeNull();
    expect(storage.listReports()).toHaveLength(0);
    // Removal is idempotent, including for missing ids.
    expect(storage.removeReport("missing")).toBe(true);

    adapter.setItem(DESIGN_STORAGE_KEY, "{not valid json");
    expect(storage.listDesigns()).toHaveLength(0);
    expect(storage.listReports()).toHaveLength(0);

    adapter.setItem(DESIGN_STORAGE_KEY, JSON.stringify({ version: 99, designs: [first], reports: [savedReport] }));
    expect(storage.listDesigns()).toHaveLength(0);

    const failingAdapter = {
      getItem: () => null,
      setItem: () => false,
      removeItem: () => false,
    };
    const failingStorage = createDesignStorage(failingAdapter);
    expect(failingStorage.saveDesign(first)).toBe(false);
    expect(failingStorage.saveReport(savedReport)).toBe(false);
  });

  it("calculates transparent relative costs, budget, capacity, and constraint violations", () => {
    const design = baselineDesign("Cost Test");
    const cost = calculateDesignCost(design);
    expect(cost.satelliteCost).toBe(12 * 100);
    expect(cost.groundStationCost).toBe(6 * 60);
    expect(cost.totalCost).toBe(1560);
    expect(design.budget.totalBudget - cost.totalCost).toBe(DEFAULT_LAB_BUDGET.totalBudget - 1560);
    expect(totalConfiguredCapacityMbps(design).total).toBe(16_800);

    const added = addDesignSatellite(design, { category: "communication" });
    expect(calculateDesignCost(added.design).totalCost).toBe(1660);
    expect(totalConfiguredCapacityMbps(added.design).total).toBe(17_800);

    const upgraded = updateDesignSatellite(design, design.satellites[0]!.id, {
      communicationCapacityMbps: 1200,
    });
    const upgradeCost = calculateDesignCost(upgraded).totalCost - cost.totalCost;
    expect(upgradeCost).toBeGreaterThan(0);
    expect(upgradeCost).toBeCloseTo(20, 6);
    expect(totalConfiguredCapacityMbps(upgraded).total).toBe(17_000);

    const stationAdded = addDesignGroundStation(design, { latitudeDeg: 0, longitudeDeg: 0 });
    expect(calculateDesignCost(stationAdded.design).totalCost).toBe(1620);
    expect(totalConfiguredCapacityMbps(stationAdded.design).total).toBe(17_600);

    const overBudget = clone(design);
    overBudget.budget = { ...overBudget.budget, totalBudget: 1000 };
    const checks = validateDesignBeforeEvaluation(overBudget);
    expect(checks.valid).toBe(false);
    expect(checks.violations.some((message) => /budget/i.test(message))).toBe(true);

    const tooMany = clone(design);
    tooMany.budget = { ...tooMany.budget, maxSatellites: 5 };
    const countChecks = validateDesignStructure(tooMany);
    expect(countChecks.some((message) => /Satellite count 12 exceeds maximum 5/.test(message))).toBe(true);

    const lowCapacity = clone(design);
    lowCapacity.constraints = { ...lowCapacity.constraints, minTotalCapacityMbps: 20_000 };
    const capacityChecks = validateDesignStructure(lowCapacity);
    expect(capacityChecks.some((message) => /capacity/i.test(message))).toBe(true);

    // Validation must never mutate the user's configuration.
    expect(overBudget.satellites).toHaveLength(12);
    expect(design.budget.totalBudget).toBe(DEFAULT_LAB_BUDGET.totalBudget);
  });

  it("validates objective weights, normalizes importance, and exposes objective formulas and tradeoffs", () => {
    expect(validateObjectiveWeights({ coverage: 0, connectivity: 0, resilience: 0, capacity: 0, costEfficiency: 0 })).not.toHaveLength(0);
    expect(validateObjectiveWeights({ coverage: -1, connectivity: 1, resilience: 1, capacity: 1, costEfficiency: 1 })).not.toHaveLength(0);

    const normalized = normalizeObjectiveWeights({
      coverage: 3,
      connectivity: 2,
      resilience: 1,
      capacity: 2,
      costEfficiency: 1,
    });
    const sum = normalized.coverage + normalized.connectivity + normalized.resilience + normalized.capacity + normalized.costEfficiency;
    expect(sum).toBeCloseTo(1, 8);

    const design = baselineDesign("Objectives Test");
    const report = evaluateDesign(design);
    expect(report.performance).not.toBeNull();
    const values = objectiveValuesFromPerformance(design, report.performance!);
    expect(values.coverage).not.toBeNull();
    expect(values.connectivity).not.toBeNull();
    expect(values.resilience).not.toBeNull();
    expect(values.capacity).not.toBeNull();
    expect(values.costEfficiency).not.toBeNull();

    for (const primary of ["coverage", "connectivity", "resilience", "capacity", "cost-efficiency", "balanced"] as const) {
      const variant = clone(design);
      variant.objectives = { ...variant.objectives, primary };
      const assessment = assessDesignObjectives(variant, values);
      expect(assessment.primaryLabel.length).toBeGreaterThan(0);
      expect(assessment.formula.length).toBeGreaterThan(10);
      expect(assessment.tradeoffNotes.length).toBeGreaterThan(0);
    }

    const balanced = clone(design);
    balanced.objectives = {
      ...balanced.objectives,
      primary: "balanced",
      weights: { coverage: 1, connectivity: 1, resilience: 1, capacity: 1, costEfficiency: 1 },
    };
    const balancedAssessment = assessDesignObjectives(balanced, values);
    expect(balancedAssessment.score).not.toBeNull();
    expect(balancedAssessment.metrics).toHaveLength(5);
    expect(balancedAssessment.metrics.every((metric) => metric.usedInScore)).toBe(true);
    const weightedSum = balancedAssessment.metrics.reduce(
      (total, metric) => total + metric.weight * (metric.value ?? 0),
      0,
    );
    expect(weightedSum).toBeCloseTo(balancedAssessment.score ?? 0, 6);
    expect(balancedAssessment.normalizedWeights).toEqual(normalizeObjectiveWeights(balanced.objectives.weights));
  });

  it("evaluates a baseline design deterministically in isolation with real measured results", () => {
    const design = baselineDesign("Reproducible Design");
    const beforeDesign = clone(design);
    const beforeSimulation = JSON.stringify({
      simulationState: useSimulationStore.getState().simulationState,
      activeScenarioId: useSimulationStore.getState().activeScenarioId,
    });

    const stages: string[] = [];
    const reportA = evaluateDesign(design, (progress) => stages.push(`${progress.stage}:${progress.label}`));
    const reportB = evaluateDesign(design);

    expect(reportA.valid).toBe(true);
    expect(reportA.schemaVersion).toBe(1);
    expect(reportA.designId).toBe(design.id);
    expect(reportA.fingerprint).toBe(designFingerprint(design));
    expect(reportA.inventory.satelliteCount).toBe(12);
    expect(reportA.inventory.groundStationCount).toBe(6);
    expect(reportA.cost.totalCost).toBe(1560);
    expect(reportA.remainingBudget).toBe(design.budget.totalBudget - 1560);
    expect(reportA.samples).toHaveLength(2);
    expect(design.disruptions.length).toBeGreaterThan(0);
    expect(reportA.disruptions).toHaveLength(design.disruptions.length);
    expect(reportA.performance).not.toBeNull();
    expect(reportA.performance!.averageCoverage).not.toBeNull();
    expect(reportA.performance!.averageCoverage!).toBeGreaterThan(0.3);
    expect(reportA.performance!.averageCoverage!).toBeLessThan(0.65);
    expect(reportA.performance!.averageConnectivity).not.toBeNull();
    expect(reportA.performance!.averageConnectivity!).toBeGreaterThan(0);
    expect(reportA.performance!.averageServedDemandFraction).toBeGreaterThan(0.5);
    expect(reportA.inventory.totalConfiguredCapacityMbps).toBe(16_800);
    expect(reportA.intelligence).not.toBeNull();
    expect(reportA.objective).not.toBeNull();
    expect(reportA.summary.headline.length).toBeGreaterThan(10);
    expect(reportA.summary.reasons.length).toBeGreaterThan(0);
    expect(reportA.limitations.length).toBeGreaterThan(0);
    expect(Array.isArray(reportA.suggestedImprovements)).toBe(true);

    // Reproducibility for equivalent inputs: same design -> identical report content.
    expect(JSON.stringify(reportB)).toBe(JSON.stringify(reportA));
    expect(stages.some((entry) => entry.startsWith("validate:"))).toBe(true);
    expect(stages.some((entry) => entry.startsWith("disruptions:"))).toBe(true);
    expect(stages.some((entry) => entry.startsWith("report:"))).toBe(true);

    // Isolation: input design and active simulation are unchanged.
    expect(JSON.stringify(design)).toBe(JSON.stringify(beforeDesign));
    expect(
      JSON.stringify({
        simulationState: useSimulationStore.getState().simulationState,
        activeScenarioId: useSimulationStore.getState().activeScenarioId,
      }),
    ).toBe(beforeSimulation);
  });

  it("returns an invalid report without simulating when the design fails pre-evaluation validation", () => {
    const design = baselineDesign("Invalid Budget");
    design.budget = { ...design.budget, totalBudget: 500 };
    const before = clone(design);
    const report = evaluateDesign(design);
    expect(report.valid).toBe(false);
    expect(report.performance).toBeNull();
    expect(report.samples).toHaveLength(0);
    expect(report.disruptions).toHaveLength(0);
    expect(report.constraintViolations.length).toBeGreaterThan(0);
    expect(report.constraintViolations.some((message) => /budget/i.test(message))).toBe(true);
    expect(JSON.stringify(design)).toBe(JSON.stringify(before));
  });

  it("tests selected disruption scenarios using before/after measured results and includes all disruption options", () => {
    const design = baselineDesign("Disruption Test");
    design.disruptions = [
      "single-satellite-failure",
      "multiple-satellite-failures",
      "ground-station-outage",
      "communication-interference",
      "capacity-surge",
      "space-weather",
      "compound-failure",
    ];
    const report = evaluateDesign(design);
    expect(report.valid).toBe(true);
    expect(report.disruptions).toHaveLength(7);
    for (const disruption of report.disruptions) {
      expect(disruption.supported).toBe(true);
      expect(disruption.before.operationalSatellites).toBeGreaterThan(0);
      expect(disruption.after).not.toBeNull();
      expect(disruption.after!.operationalSatellites).toBeGreaterThanOrEqual(0);
      expect(disruption.restored).not.toBeNull();
      expect(disruption.deltas).not.toBeNull();
      expect(disruption.targetSummary.length).toBeGreaterThan(0);
      expect(disruption.recoveryNote).not.toBeNull();
    }
    const compound = report.disruptions.find((entry) => entry.id === "compound-failure")!;
    expect(compound.after!.operationalSatellites).toBe(11);
    expect(compound.after!.operationalGroundStations).toBe(5);
    expect(report.disruptions.every((entry) => "propagation" in entry)).toBe(true);

    const none = clone(design);
    none.disruptions = [];
    const noDisruptionReport = evaluateDesign(none);
    expect(noDisruptionReport.disruptions).toHaveLength(0);
  });

  it("compares saved reports across cost, performance, resilience, and disruption metrics under equivalent conditions", () => {
    const designA = baselineDesign("Design A");
    const designBResult = addDesignSatellite(designA, { category: "communication" });
    const reportA = evaluateDesign(designA);
    const reportB = evaluateDesign(designBResult.design);

    const comparison = compareDesignReports(reportA, reportB);
    expect(comparison.equivalentConditions.same).toBe(true);
    expect(comparison.equivalentConditions.notes).toHaveLength(0);
    expect(comparison.rows.length).toBeGreaterThan(10);
    expect(comparison.rows.some((row) => row.key === "totalCost")).toBe(true);
    expect(comparison.rows.some((row) => row.key === "averageCoverage")).toBe(true);
    expect(comparison.rows.some((row) => row.key === "averageResilienceScore")).toBe(true);
    expect(comparison.rows.some((row) => row.key === "averagePostDisruptionResilience")).toBe(true);
    expect(comparison.rows.some((row) => row.key === "satelliteCount")).toBe(true);
    expect(comparison.tradeoffs.some((note) => /universally optimal/i.test(note))).toBe(true);
    expect(comparison.advantages.a.length + comparison.advantages.b.length).toBeGreaterThan(0);
    expect(comparison.disruption.length).toBeGreaterThan(0);

    const differentConditions = clone(designBResult.design);
    differentConditions.evaluation = { ...differentConditions.evaluation, evaluationTimesSeconds: [0] };
    const reportDifferent = evaluateDesign(differentConditions);
    const unequal = compareDesignReports(reportA, reportDifferent);
    expect(unequal.equivalentConditions.same).toBe(false);
    expect(unequal.equivalentConditions.notes.length).toBeGreaterThan(0);
    expect(unequal.tradeoffs.some((note) => /identical evaluation conditions/i.test(note))).toBe(true);
  });

  it("runs the heuristic optimizer within limits, returns a best-found proposal, and never mutates the draft", () => {
    const design = baselineDesign("Optimizer Test");
    const before = clone(design);
    const result = optimizeDesign(design, { maxEvaluations: 6, maxIterations: 1 });
    expect(result.optimality).toBe("best-found-not-global-proof");
    expect(result.strategy.length).toBeGreaterThan(20);
    expect(result.evaluatedConfigurations).toBeLessThanOrEqual(6);
    expect(result.evaluatedConfigurations).toBeGreaterThanOrEqual(1);
    expect(result.iterations).toBeLessThanOrEqual(1);
    expect(result.objective).toBe(design.objectives.primary);
    expect(result.limitReason).not.toBeNull();
    expect(result.bestDesign).not.toBeNull();
    expect(result.bestDesign!.id).toBe(design.id);
    expect(result.baselineDesign.id).toBe(design.id);
    expect(result.explanation.some((line) => /best-found|global/i.test(line))).toBe(true);
    expect(result.explanation.some((line) => /never overwritten/i.test(line))).toBe(true);
    expect(result.actions.length).toBeGreaterThan(0);
    expect(JSON.stringify(design)).toBe(JSON.stringify(before));

    // The best design must satisfy the same constraints and budget checks.
    const bestChecks = validateDesignBeforeEvaluation(result.bestDesign!);
    expect(bestChecks.valid).toBe(true);
    expect(calculateDesignCost(result.bestDesign!).totalCost).toBeLessThanOrEqual(design.budget.totalBudget);

    // Deterministic repeated search returns the same proposal under the same limits.
    const repeated = optimizeDesign(design, { maxEvaluations: 6, maxIterations: 1 });
    expect(repeated.bestScore).toBe(result.bestScore);
    expect(JSON.stringify(repeated.bestDesign)).toBe(JSON.stringify(result.bestDesign));
    expect(repeated.evaluatedConfigurations).toBe(result.evaluatedConfigurations);

    // Hard caps keep excessive requests practical.
    const capped = optimizeDesign(design, { maxEvaluations: 999999, maxIterations: 999999 });
    expect(capped.evaluatedConfigurations).toBeLessThanOrEqual(500);
    expect(capped.iterations).toBeLessThanOrEqual(20);
  }, 120_000);

  it("saves, opens, duplicates, deletes, and reports through the design store without touching the active simulation", () => {
    localStorage.removeItem(DESIGN_STORAGE_KEY);
    useDesignStore.setState({
      designs: [],
      reports: [],
      currentDesign: null,
      savedFingerprint: null,
      evaluationReport: null,
      challengeEvaluations: {},
      proposedOptimization: null,
    });
    const beforeSimulation = JSON.stringify({
      simulationState: useSimulationStore.getState().simulationState,
      activeScenarioId: useSimulationStore.getState().activeScenarioId,
    });

    useDesignStore.getState().refresh();
    const started = useDesignStore.getState().startFromBaseline();
    useDesignStore.getState().saveCurrentDesign();
    expect(useDesignStore.getState().designs).toHaveLength(1);
    expect(useDesignStore.getState().savedFingerprint).toBe(designFingerprint(started));
    expect(useDesignStore.getState().savedFingerprint).not.toBeNull();

    useDesignStore.getState().setCurrentDesignMetadata({ name: "Renamed Draft" });
    useDesignStore.getState().updateCurrentDesign((design) =>
      addDesignSatellite(design, { category: "communication" }).design,
    );
    expect(useDesignStore.getState().currentDesign!.satellites).toHaveLength(13);
    expect(useDesignStore.getState().savedFingerprint).toBe(designFingerprint(started));
    useDesignStore.getState().saveCurrentDesign();
    const saved = useDesignStore.getState().currentDesign!;
    expect(useDesignStore.getState().designs.find((entry) => entry.id === saved.id)?.name).toBe("Renamed Draft");

    useDesignStore.getState().refresh();
    useDesignStore.getState().openDesign(saved.id);
    expect(useDesignStore.getState().currentDesign?.satellites).toHaveLength(13);
    expect(useDesignStore.getState().savedFingerprint).toBe(designFingerprint(saved));

    const copy = useDesignStore.getState().duplicateCurrentDesign()!;
    expect(copy.id).not.toBe(saved.id);
    expect(copy.name).toContain("copy");
    expect(copy.satellites).toHaveLength(13);
    expect(useDesignStore.getState().savedFingerprint).toBeNull();

    // Evaluate + save report; report remains tied to its fingerprint.
    const report = evaluateDesign(useDesignStore.getState().currentDesign!);
    useDesignStore.getState().setEvaluationReport(report);
    const savedReport = useDesignStore.getState().saveEvaluationReport();
    expect(savedReport).not.toBeNull();
    expect(useDesignStore.getState().reports).toHaveLength(1);
    expect(savedReport!.report.fingerprint).toBe(report.fingerprint);
    expect(useDesignStore.getState().removeSavedReport(savedReport!.id)).toBe(true);
    expect(useDesignStore.getState().reports).toHaveLength(0);

    // Optimizer proposal is explicit: apply only on accept and reject stale snapshots.
    const optSource = baselineDesign("Proposal Test");
    const opt = optimizeDesign(optSource, { maxEvaluations: 6, maxIterations: 1 });
    useDesignStore.setState({
      currentDesign: optSource,
      savedFingerprint: null,
      proposedOptimization: opt,
      evaluationReport: null,
    });
    const originalFingerprint = designFingerprint(optSource);
    expect(useDesignStore.getState().acceptOptimizationProposal()).toBe(true);
    const applied = useDesignStore.getState().currentDesign!;
    expect(designFingerprint(applied)).toBe(designFingerprint(opt.bestDesign!));
    expect(designFingerprint(applied)).not.toBe(originalFingerprint);
    expect(useDesignStore.getState().proposedOptimization).toBeNull();

    // A proposal whose baseline no longer matches the draft must be rejected.
    useDesignStore.setState({
      currentDesign: optSource,
      proposedOptimization: opt,
      evaluationReport: null,
    });
    useDesignStore.getState().updateCurrentDesign((design) => ({
      ...design,
      name: `${design.name} edited`,
    }));
    expect(useDesignStore.getState().proposedOptimization).toBeNull();
    useDesignStore.setState({ proposedOptimization: opt });
    expect(useDesignStore.getState().acceptOptimizationProposal()).toBe(false);

    // Deleting a saved design removes it (and its reports) from storage.
    useDesignStore.setState({ currentDesign: null, proposedOptimization: null });
    expect(useDesignStore.getState().deleteDesign(saved.id)).toBe(true);

    expect(
      JSON.stringify({
        simulationState: useSimulationStore.getState().simulationState,
        activeScenarioId: useSimulationStore.getState().activeScenarioId,
      }),
    ).toBe(beforeSimulation);
  }, 120_000);

  it("defines all four challenges with complete metadata and evaluates completion from real reports", () => {
    expect(DESIGN_CHALLENGES).toHaveLength(4);
    expect(DESIGN_CHALLENGES.map((challenge) => challenge.id)).toEqual([
      "global-communication-network",
      "resilient-constellation",
      "connect-remote-communities",
      "maximum-performance-minimum-cost",
    ]);
    for (const challenge of DESIGN_CHALLENGES) {
      expect(challenge.objective.length).toBeGreaterThan(30);
      expect(challenge.initialConditions.length).toBeGreaterThan(0);
      expect(challenge.constraints.length).toBeGreaterThan(0);
      expect(challenge.evaluationCriteria.length).toBeGreaterThan(0);
      expect(challenge.hints.length).toBeGreaterThan(0);
      expect(challenge.completionConditions.length).toBeGreaterThan(0);
      expect(challenge.postChallengeExplanation.length).toBeGreaterThan(60);
      const first = challenge.createInitialDesign();
      const second = challenge.createInitialDesign();
      expect(first).not.toBe(second);
      expect(first).toEqual(second);
      first.satellites.pop();
      expect(second.satellites.length).toBeGreaterThan(0);
      expect(first.challengeId).toBe(challenge.id);
      expect(second.challengeId).toBe(challenge.id);
      expect(second.satellites.length).toBeGreaterThan(0);
    }
  });

  it("allows every engineering challenge to be solved from its initial configuration through real evaluation", () => {
    for (const challenge of DESIGN_CHALLENGES) {
      const initial = createChallengeInitialDesign(challenge.id);
      expect(initial.challengeId).toBe(challenge.id);
      const initialReport = evaluateDesign(initial);
      expect(initialReport.valid).toBe(true);
      const initialEvaluation = challenge.evaluate(initialReport);
      expect(initialEvaluation.totalCount).toBeGreaterThan(0);
      expect(initialEvaluation.complete, `${challenge.id} baseline should be incomplete`).toBe(false);

      // Optimization searches the actual design under the challenge constraints.
      const optimized = optimizeDesign(initial);
      expect(optimized.bestDesign, `${challenge.id} should have a feasible proposal`).not.toBeNull();
      const optimizedDesign = optimized.bestDesign!;
      expect(validChallengeBudget(optimizedDesign)).toBe(true);
      const optimizedReport = evaluateDesign(optimizedDesign);
      expect(optimizedReport.valid).toBe(true);
      const finalEvaluation = getDesignChallenge(challenge.id).evaluate(optimizedReport);
      expect(
        finalEvaluation.complete,
        `${challenge.id} optimized design failed criteria: ${JSON.stringify(
          finalEvaluation.criteria.filter((criterion) => !criterion.met),
        )}`,
      ).toBe(true);
      expect(finalEvaluation.metCount).toBe(finalEvaluation.totalCount);
    }
  }, 240_000);
});

function validChallengeBudget(design: EngineeringDesign): boolean {
  const cost = calculateDesignCost(design).totalCost;
  if (cost > design.budget.totalBudget + 1e-6) return false;
  if (design.budget.maxSatellites !== undefined && design.satellites.length > design.budget.maxSatellites) return false;
  if (design.budget.maxGroundStations !== undefined && design.groundStations.length > design.budget.maxGroundStations) {
    return false;
  }
  return true;
}
