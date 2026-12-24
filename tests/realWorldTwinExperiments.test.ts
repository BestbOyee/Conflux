import { afterEach, describe, expect, it } from "vitest";
import { loadRealWorldCatalog } from "@/lib/real-world/ingestion/DataIngestionService";
import { BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX } from "@/lib/real-world/data-sources/bundledSnapshot";
import { OBSERVER_PRESETS } from "@/lib/real-world/tracking/ObserverGeometry";
import {
  ALTITUDE_BIN_SPECS,
  INCLINATION_BIN_SPECS,
  buildCatalogStats,
  computeOrbitalAnalytics,
  meanAltitudeMetersForRecord,
  orbitClassForCircularAltitude,
  satelliteIdsInAltitudeBin,
  satelliteIdsInCell,
  satelliteIdsInInclinationBin,
} from "@/lib/real-world/analytics/CatalogAnalytics";
import {
  buildCustomComparisonSide,
  buildRealWorldComparisonSide,
  buildSavedDesignComparisonSide,
  compareRealWorldWithCustom,
  compareRealWorldWithSavedDesign,
  customConfigurationToCircularOrbits,
} from "@/lib/real-world/comparison/RealWorldComparison";
import {
  DEFAULT_DIGITAL_TWIN_ASSUMPTIONS,
  validateDigitalTwinAssumptions,
} from "@/lib/real-world/digital-twin/AssumptionRegistry";
import {
  buildTwinOrbitalElements,
  planDigitalTwin,
} from "@/lib/real-world/digital-twin/DigitalTwinFactory";
import { DigitalTwinManager, DIGITAL_TWIN_ISOLATION_NOTE } from "@/lib/real-world/digital-twin/DigitalTwinManager";
import {
  createEmptyRealWorldActivity,
  evaluateAllRealWorldExperiments,
  evaluateRealWorldExperiment,
  getRealWorldExperimentDefinition,
  REAL_WORLD_EXPERIMENTS,
} from "@/lib/real-world/experiments/realWorldExperiments";
import { REAL_WORLD_INTRO_STEPS } from "@/lib/real-world/intro/realWorldIntro";
import { createConfiguredSatellite } from "@/lib/simulation/space/satellites";
import { createBlankDesign } from "@/lib/simulation/design/designConfig";
import { useDesignStore } from "@/store/designStore";
import { useSimulationStore } from "@/store/simulationStore";
import type {
  DigitalTwinConfig,
  RealSatelliteRecord,
  RealWorldActivity,
  SatelliteCatalog,
} from "@/types/realWorld";
import type { EngineeringDesign } from "@/types/design";

async function bundledCatalog(): Promise<SatelliteCatalog> {
  const result = await loadRealWorldCatalog({
    sourceId: "bundled-snapshot",
    nowUnixSeconds: BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX,
  });
  return result.catalog;
}

function byName(records: readonly RealSatelliteRecord[], fragment: string): RealSatelliteRecord {
  const record = records.find((item) => item.name.includes(fragment));
  if (record === undefined) throw new Error(`Missing test record ${fragment}`);
  return record;
}

function twinConfig(records: readonly RealSatelliteRecord[], overrides: Partial<DigitalTwinConfig> = {}): DigitalTwinConfig {
  const [london, singapore] = OBSERVER_PRESETS;
  return {
    name: "Test Twin",
    realSatelliteIds: records.map((record) => record.id),
    groundStations: [
      {
        id: "twin-gs-london",
        name: "London (hypothetical twin station)",
        latitudeDeg: london!.latitudeDeg,
        longitudeDeg: london!.longitudeDeg,
        altitudeMeters: london!.altitudeMeters,
      },
      {
        id: "twin-gs-singapore",
        name: "Singapore (hypothetical twin station)",
        latitudeDeg: singapore!.latitudeDeg,
        longitudeDeg: singapore!.longitudeDeg,
        altitudeMeters: singapore!.altitudeMeters,
      },
    ],
    assumptions: { ...DEFAULT_DIGITAL_TWIN_ASSUMPTIONS },
    epochUnixSeconds: Math.floor(BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX),
    fixedStepSeconds: 1,
    ...overrides,
  };
}

function testDesign(comparisonTime: number): EngineeringDesign {
  const orbits = customConfigurationToCircularOrbits({
    id: "design-test",
    name: "Test Design",
    satelliteCount: 6,
    altitudeKm: 1_200,
    inclinationDeg: 60,
    raanDeg: 0,
  });
  const satellites = orbits.map(({ id, orbit }, index) =>
    createConfiguredSatellite(id, {
      name: `Design satellite ${index + 1}`,
      category: "communication",
      orbit: { ...orbit, epochUnixSeconds: comparisonTime },
      communicationRangeMeters: 3_000_000,
      communicationCapacityMbps: 500,
      powerCapacityWh: 400,
      powerConsumptionRateWatts: 120,
      powerGenerationRateWatts: 180,
      operationalPowerThresholdWh: 60,
    }),
  );
  return createBlankDesign({
    id: "design-test",
    name: "Test Circular Design",
    satellites,
    groundStations: [],
    epochUnixSeconds: comparisonTime,
  });
}

describe("catalog analytics", () => {
  it("computes distributions and groups only from loaded records", async () => {
    const catalog = await bundledCatalog();
    const stats = buildCatalogStats(catalog);
    expect(stats.loadedCount).toBe(20);
    expect(stats.validCount).toBe(20);
    expect(stats.rejectedCount).toBe(0);
    expect(Object.values(stats.categoryCounts).reduce((sum, count) => sum + count, 0)).toBe(20);
    expect(stats.categoryCounts["space-station"]).toBe(4);
    expect(stats.categoryCounts.navigation).toBe(4);
    expect(stats.orbitClassCounts.LEO).toBeGreaterThan(0);
    expect(stats.orbitClassCounts.GEO).toBeGreaterThan(0);
    expect(stats.orbitClassCounts.HEO).toBeGreaterThan(0);

    const analytics = computeOrbitalAnalytics(catalog);
    expect(analytics.label).toBe("CALCULATED");
    expect(analytics.totalRecords).toBe(20);
    expect(analytics.altitudeBins).toHaveLength(ALTITUDE_BIN_SPECS.length);
    expect(analytics.inclinationBins).toHaveLength(INCLINATION_BIN_SPECS.length);
    expect(analytics.altitudeBins.reduce((sum, bin) => sum + bin.count, 0)).toBe(20);
    expect(analytics.inclinationBins.reduce((sum, bin) => sum + bin.count, 0)).toBe(20);
    expect(analytics.populationCells.reduce((sum, cell) => sum + cell.count, 0)).toBe(20);
    expect(analytics.categoryCounts.reduce((sum, item) => sum + item.count, 0)).toBe(20);
    expect(analytics.orbitClassCounts.reduce((sum, item) => sum + item.count, 0)).toBe(20);
    expect(analytics.categoryCounts.find((item) => item.category === "weather")?.count).toBe(3);
    expect(analytics.categoryCounts.find((item) => item.category === "communication")?.count).toBe(3);
    expect(analytics.categoryCounts.every((item) => item.satelliteIds.length === item.count)).toBe(true);

    const iss = byName(catalog.records, "ISS");
    const qzs = byName(catalog.records, "QZS-3");
    const altMeters = meanAltitudeMetersForRecord(iss);
    expect(altMeters).toBeGreaterThan(300_000);
    expect(altMeters).toBeLessThan(500_000);
    const altitudeBin = ALTITUDE_BIN_SPECS.findIndex(
      (spec) => altMeters >= spec.min && (spec.max === null || altMeters < spec.max),
    );
    expect(altitudeBin).toBeGreaterThanOrEqual(0);
    expect(analytics.altitudeBins[altitudeBin]!.count).toBeGreaterThan(0);
    expect(satelliteIdsInAltitudeBin(catalog.records, altitudeBin)).toContain(iss.id);
    const inclBin = INCLINATION_BIN_SPECS.findIndex(
      (spec) => qzs.elements.inclinationDeg >= spec.min && (spec.max === null || qzs.elements.inclinationDeg < spec.max),
    );
    expect(satelliteIdsInInclinationBin(catalog.records, inclBin)).toContain(qzs.id);
    const issInclBin = INCLINATION_BIN_SPECS.findIndex(
      (spec) => iss.elements.inclinationDeg >= spec.min && (spec.max === null || iss.elements.inclinationDeg < spec.max),
    );
    expect(satelliteIdsInCell(catalog.records, altitudeBin, issInclBin)).toContain(iss.id);

    expect(orbitClassForCircularAltitude(500_000)).toBe("LEO");
    expect(orbitClassForCircularAltitude(20_000_000)).toBe("MEO");
    expect(orbitClassForCircularAltitude(35_786_000)).toBe("GEO");
    expect(buildCatalogStats(null).loadedCount).toBe(0);
    expect(computeOrbitalAnalytics(null).totalRecords).toBe(0);
  });
});

describe("real-world infrastructure comparison", () => {
  it("compares real SGP4 positions with saved designs and custom configurations", async () => {
    const catalog = await bundledCatalog();
    const t = Math.floor(BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX);
    const group = {
      id: "test-group",
      name: "Test real group",
      records: [
        byName(catalog.records, "ISS"),
        byName(catalog.records, "NOAA 20"),
        byName(catalog.records, "QZS-3"),
      ],
    };
    const realSide = buildRealWorldComparisonSide(group, t);
    expect(realSide.errors).toEqual([]);
    expect(realSide.side.satellites).toBe(3);
    expect(realSide.side.orbitClassCounts.LEO).toBe(2);
    expect(realSide.side.orbitClassCounts.GEO).toBe(1);
    expect(realSide.side.coverageFractionGlobal).not.toBeNull();
    expect(realSide.side.coverageFractionGlobal!).toBeGreaterThanOrEqual(0);
    expect(realSide.side.coverageFractionGlobal!).toBeLessThanOrEqual(1);
    expect(realSide.side.coverageLabel).toContain("snapshot time");
    expect(realSide.side.provenanceNote).toContain("Operational capability, power, availability and actual network links are unavailable");

    const design = testDesign(t);
    const designSide = buildSavedDesignComparisonSide(design, t);
    expect(designSide.kind).toBe("saved-design");
    expect(designSide.satellites).toBe(6);
    expect(designSide.coverageFractionGlobal).not.toBeNull();
    expect(designSide.provenanceNote).toContain("SIMULATED");

    const custom = {
      id: "custom-test",
      name: "Custom test",
      satelliteCount: 8,
      altitudeKm: 20_000,
      inclinationDeg: 55,
      raanDeg: 10,
    };
    const customSide = buildCustomComparisonSide(custom, t);
    expect(customSide.kind).toBe("custom");
    expect(customSide.satellites).toBe(8);
    expect(customSide.orbitalPlaneCount).toBe(1);
    expect(customSide.provenanceNote).toContain("ASSUMED / SIMULATED");

    const vsDesign = compareRealWorldWithSavedDesign(group, design, t);
    expect(vsDesign.sides[0].kind).toBe("real-world");
    expect(vsDesign.sides[1].kind).toBe("saved-design");
    expect(vsDesign.deltas.satellites).toBe(3 - 6);
    expect(vsDesign.notes.some((note) => note.includes("left side minus right side"))).toBe(true);
    expect(vsDesign.limitations.some((note) => note.includes("do not reveal communication capacity"))).toBe(true);
    expect(vsDesign.notes.length + vsDesign.limitations.length).toBeGreaterThan(3);

    const vsCustom = compareRealWorldWithCustom(group, custom, t);
    expect(vsCustom.sides[1].satellites).toBe(8);
    expect(vsCustom.deltas.satellites).toBe(-5);
    expect(vsCustom.deltas.orbitalPlaneCount).toBeGreaterThanOrEqual(0);

    const emptyGroup = { id: "empty", name: "Empty", records: [] };
    const emptySide = buildRealWorldComparisonSide(emptyGroup, t);
    expect(emptySide.side.coverageFractionGlobal).toBeNull();
    expect(emptySide.side.satellites).toBe(0);
  });
});

describe("Digital Twin Mode isolation and persistence", () => {
  let manager: DigitalTwinManager | null = null;

  afterEach(() => {
    manager?.dispose();
    manager = null;
  });

  it("validates assumptions and selections with explicit errors", () => {
    expect(validateDigitalTwinAssumptions({ ...DEFAULT_DIGITAL_TWIN_ASSUMPTIONS })).toEqual([]);
    expect(
      validateDigitalTwinAssumptions({
        ...DEFAULT_DIGITAL_TWIN_ASSUMPTIONS,
        communicationCapacityMbps: -5,
        operationalPowerThresholdWh: 1_000,
      }).length,
    ).toBeGreaterThanOrEqual(2);
    const records = new Map<string, RealSatelliteRecord>();
    expect(() =>
      planDigitalTwin(twinConfig([], { realSatelliteIds: [] }), records),
    ).toThrow(/at least one real satellite/i);
    expect(() =>
      planDigitalTwin(twinConfig([], { realSatelliteIds: ["missing"] }), records),
    ).toThrow(/Unknown real satellite/i);
    expect(() =>
      planDigitalTwin(
        twinConfig([], { realSatelliteIds: ["x"], assumptions: { ...DEFAULT_DIGITAL_TWIN_ASSUMPTIONS, stationRangeKm: 0 } }),
        new Map(),
      ),
    ).toThrow(/Ground station range/i);
  });

  it("converts real elements to equivalent circular orbit at the twin epoch and labels approximations", async () => {
    const catalog = await bundledCatalog();
    const iss = byName(catalog.records, "ISS");
    const sourceEpoch = iss.elements.epochUnixSeconds;
    const sameEpoch = buildTwinOrbitalElements(iss, sourceEpoch);
    expect(sameEpoch.orbit.eccentricity).toBe(0);
    expect(sameEpoch.orbit.semiMajorAxisMeters).toBeCloseTo(iss.derived.semiMajorAxisMeters, 6);
    expect(sameEpoch.orbit.inclinationRad).toBeCloseTo((iss.elements.inclinationDeg * Math.PI) / 180, 9);
    expect(sameEpoch.orbit.raanRad).toBeCloseTo((iss.elements.raanDeg * Math.PI) / 180, 9);
    expect(sameEpoch.orbit.epochUnixSeconds).toBe(sourceEpoch);
    const expectedU = (((iss.elements.argumentOfPeriapsisDeg + iss.elements.meanAnomalyDeg) * Math.PI) / 180) % (2 * Math.PI);
    expect(sameEpoch.orbit.meanAnomalyAtEpochRad).toBeCloseTo(expectedU, 9);

    const oneHourLater = buildTwinOrbitalElements(iss, sourceEpoch + 3_600);
    const meanMotion = Math.sqrt(3.986004418e14 / sameEpoch.orbit.semiMajorAxisMeters ** 3);
    const advanced = (sameEpoch.orbit.meanAnomalyAtEpochRad + meanMotion * 3_600) % (2 * Math.PI);
    expect(oneHourLater.orbit.meanAnomalyAtEpochRad).toBeCloseTo(advanced, 8);

    manager = new DigitalTwinManager(catalog.records);
    const snapshot = manager.load(twinConfig([iss]));
    expect(snapshot.satellites).toHaveLength(1);
    expect(snapshot.satellites[0]!.assumptions).toEqual({
      communicationCapacityMbps: "ASSUMED",
      communicationRangeMeters: "ASSUMED",
      powerCapacityWh: "ASSUMED",
    });
    expect(snapshot.satellites[0]!.notes.join(" ")).toContain("Equivalent circular orbit");
    expect(snapshot.satellites[0]!.notes.join(" ")).toContain("not SGP4");
  });

  it("runs the existing engine in an isolated state and never mutates catalog, source fields, designs or default simulation", async () => {
    const catalog = await bundledCatalog();
    const records = [
      byName(catalog.records, "ISS"),
      byName(catalog.records, "CSS (TIANHE)"),
      byName(catalog.records, "NOAA 20"),
      byName(catalog.records, "GOES 18"),
    ];
    const catalogJsonBefore = JSON.stringify(catalog);
    const originalRecordBefore = JSON.stringify(records.map((record) => record.source.originalRecord));
    const designsBefore = JSON.stringify(useDesignStore.getState().designs);
    const globalTimeBefore = useSimulationStore.getState().clockState.timeSeconds;
    const globalRunningBefore = useSimulationStore.getState().clockState.running;

    manager = new DigitalTwinManager(catalog.records);
    const snapshot = manager.load(twinConfig(records));
    expect(snapshot.name).toBe("Test Twin");
    expect(snapshot.isolationNote).toBe(DIGITAL_TWIN_ISOLATION_NOTE);
    expect(snapshot.satellites).toHaveLength(4);
    expect(snapshot.state.satellites).toHaveLength(4);
    expect(snapshot.state.groundStations).toHaveLength(2);
    expect(snapshot.state.metrics).not.toBeNull();
    expect(snapshot.clockRunning).toBe(false);
    expect(snapshot.assumptions.communicationCapacityMbps).toBe(DEFAULT_DIGITAL_TWIN_ASSUMPTIONS.communicationCapacityMbps);
    expect(snapshot.state.satellites.every((satellite) => satellite.communicationCapacityMbps === 500)).toBe(true);
    expect(snapshot.state.satellites.every((satellite) => satellite.orbit.eccentricity === 0)).toBe(true);
    expect(snapshot.state.groundStations.every((station) => station.communicationRangeMeters === 3_000_000)).toBe(true);
    expect(snapshot.state.groundStations.every((station) => station.minimumElevationRad === (10 * Math.PI) / 180)).toBe(true);

    const firstSatelliteId = snapshot.state.satellites[0]!.id;
    const beforeStep = snapshot.simulationTimeSeconds;
    const stepped = manager.stepOnce();
    expect(stepped.stepsExecuted).toBe(1);
    expect(stepped.snapshot.simulationTimeSeconds).toBeGreaterThan(beforeStep);
    expect(stepped.snapshot.activity.stepsRun).toBe(1);

    const disabled = manager.disableSatellite(firstSatelliteId);
    expect(disabled.accepted).toBe(true);
    expect(disabled.snapshot.state.satellites.find((satellite) => satellite.id === firstSatelliteId)?.status).toBe("offline");
    expect(disabled.snapshot.activity.disableCount).toBe(1);
    expect(disabled.snapshot.state.eventHistory.some((event) => event.eventType === "SATELLITE_DISABLED")).toBe(true);

    const restored = manager.restoreSatellite(firstSatelliteId);
    expect(restored.accepted).toBe(true);
    expect(restored.snapshot.state.satellites.find((satellite) => satellite.id === firstSatelliteId)?.status).not.toBe("offline");
    expect(restored.snapshot.activity.restoreCount).toBe(1);

    const stationId = restored.snapshot.state.groundStations[0]!.id;
    const disabledStation = manager.disableGroundStation(stationId);
    expect(disabledStation.accepted).toBe(true);
    expect(disabledStation.snapshot.state.groundStations.find((station) => station.id === stationId)?.status).toBe("offline");
    expect(disabledStation.snapshot.activity.stationDisableCount).toBe(1);
    const enabledStation = manager.enableGroundStation(stationId);
    expect(enabledStation.accepted).toBe(true);
    expect(enabledStation.snapshot.state.groundStations.find((station) => station.id === stationId)?.status).not.toBe("offline");

    manager.setSpeed(10);
    manager.start();
    const run = manager.run(0.5);
    expect(run.stepsExecuted).toBeGreaterThan(0);
    expect(run.snapshot.clockRunning).toBe(true);
    expect(run.snapshot.simulationTimeSeconds).toBeGreaterThan(stepped.snapshot.simulationTimeSeconds);
    expect(manager.metricsSummary().label).toBe("SIMULATED");
    manager.pause();

    const reset = manager.reset();
    expect(reset.simulationTimeSeconds).toBe(0);
    expect(reset.clockRunning).toBe(false);
    expect(reset.activity.disableCount).toBe(0);
    expect(reset.activity.stepsRun).toBe(0);
    expect(reset.state.satellites.every((satellite) => satellite.status !== "offline")).toBe(true);
    expect(reset.state.groundStations.every((station) => station.status !== "offline")).toBe(true);

    // Isolation checks against all other state.
    expect(JSON.stringify(catalog)).toBe(catalogJsonBefore);
    expect(JSON.stringify(records.map((record) => record.source.originalRecord))).toBe(originalRecordBefore);
    expect(JSON.stringify(useDesignStore.getState().designs)).toBe(designsBefore);
    expect(useSimulationStore.getState().clockState.timeSeconds).toBe(globalTimeBefore);
    expect(useSimulationStore.getState().clockState.running).toBe(globalRunningBefore);

    manager.dispose();
    expect(manager.loaded).toBe(false);
  });

  it("defaults to fewer steps when paused and throws clear errors before load", async () => {
    const catalog = await bundledCatalog();
    const iss = byName(catalog.records, "ISS");
    manager = new DigitalTwinManager(catalog.records);
    expect(() => manager!.getSnapshot()).toThrow(/not been loaded/i);
    expect(() => manager!.disableSatellite("x")).toThrow(/not been loaded/i);
    const snapshot = manager.load(twinConfig([iss], { groundStations: [] }));
    expect(snapshot.groundStationIds).toEqual([]);
    expect(manager.run(1).stepsExecuted).toBe(0);
    expect(manager.getSnapshot().clockRunning).toBe(false);
  });
});

describe("guided experiments, progress and introduction", () => {
  it("defines four experiments with real-data instructions and evaluates progress from recorded activity", () => {
    expect(REAL_WORLD_EXPERIMENTS).toHaveLength(4);
    expect(REAL_WORLD_EXPERIMENTS.map((experiment) => experiment.id)).toEqual([
      "rw-explore-infrastructure",
      "rw-predict-pass",
      "rw-real-orbits-hypothetical-networks",
      "rw-build-better-constellation",
    ]);
    for (const experiment of REAL_WORLD_EXPERIMENTS) {
      expect(experiment.learningObjectives.length).toBeGreaterThanOrEqual(3);
      expect(experiment.instructions.length).toBeGreaterThanOrEqual(3);
      expect(experiment.completionCriteria.length).toBeGreaterThanOrEqual(3);
      expect(experiment.explanation.length).toBeGreaterThan(40);
      expect(getRealWorldExperimentDefinition(experiment.id)?.title).toBe(experiment.title);
    }
    expect(getRealWorldExperimentDefinition("nope" as never)).toBeNull();

    const empty = createEmptyRealWorldActivity();
    const allEmpty = evaluateAllRealWorldExperiments(empty);
    expect(Object.values(allEmpty).every((progress) => !progress.completed && progress.completedCount === 0)).toBe(true);
    expect(evaluateRealWorldExperiment("rw-explore-infrastructure", empty).totalCount).toBe(4);

    const normalized: RealWorldActivity = {
      ...empty,
      inspectedNoradIds: [25544, 43013, 37846],
      categoriesExplored: ["space-station", "weather", "navigation"],
      searched: true,
      comparedRealIds: ["real-25544", "real-43013"],
      passPredictedFor: [25544, 43013],
      comparedDesign: true,
      comparedCustom: true,
      twinLoaded: true,
      twinStepCount: 3,
      twinDisableCount: 1,
      twinRestoreCount: 1,
    };
    const progress = evaluateAllRealWorldExperiments(normalized);
    expect(progress["rw-explore-infrastructure"].completed).toBe(true);
    expect(progress["rw-predict-pass"].completed).toBe(true);
    expect(progress["rw-real-orbits-hypothetical-networks"].completed).toBe(true);
    expect(progress["rw-build-better-constellation"].completed).toBe(true);
    expect(evaluateRealWorldExperiment("rw-predict-pass", { ...normalized, passPredictedFor: [25544] }).completed).toBe(false);
    expect(evaluateRealWorldExperiment("rw-explore-infrastructure", { ...normalized, searched: false, filtered: false }).completed).toBe(false);
    expect(evaluateRealWorldExperiment("rw-explore-infrastructure", { ...normalized, searched: false, filtered: true }).completed).toBe(true);
  });

  it("provides a six-step first-time introduction covering the required concepts and all labels", () => {
    expect(REAL_WORLD_INTRO_STEPS).toHaveLength(6);
    const text = REAL_WORLD_INTRO_STEPS.map((step) => `${step.title} ${step.summary} ${step.detail}`).join(" ").toLowerCase();
    expect(text).toContain("epoch");
    expect(text).toContain("sgp4");
    expect(text).toContain("operational");
    expect(text).toContain("digital twin");
    expect(text).toContain("calculated");
    expect(new Set(REAL_WORLD_INTRO_STEPS.map((step) => step.id)).size).toBe(6);
    expect(new Set(REAL_WORLD_INTRO_STEPS.map((step) => step.label))).toEqual(
      new Set(["REAL DATA", "CALCULATED", "SIMULATED"]),
    );
  });
});
