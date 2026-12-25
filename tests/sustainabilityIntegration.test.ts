import { describe, expect, it } from "vitest";
import { loadRealWorldCatalog } from "@/lib/real-world/ingestion/DataIngestionService";
import { celesTrakGroupUrl } from "@/lib/real-world/data-sources/CelesTrakAdapter";
import { MemoryCatalogCache } from "@/lib/real-world/ingestion/CatalogCache";
import { EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2 } from "@/lib/simulation/shared/constants";
import { createEmptySustainabilityActivity } from "@/lib/sustainability/experiments/sustainabilityExperiments";
import { useSustainabilityStore, DEFAULT_SUSTAINABILITY_LAYERS } from "@/store/sustainabilityStore";
import type { RawOmmRecord } from "@/types/realWorld";
import type { OrbitalObjectFilter } from "@/types/sustainability";

const EMPTY_OBJECT_FILTER: OrbitalObjectFilter = {
  searchQuery: "",
  categories: [],
  region: "all",
  origin: "all",
  minAltitudeKm: null,
  maxAltitudeKm: null,
  minInclinationDeg: null,
  maxInclinationDeg: null,
  maxEccentricity: null,
  minPeriodMinutes: null,
  maxPeriodMinutes: null,
};

const RETRIEVED_AT = Date.parse("2026-12-24T12:00:00Z") / 1_000;
const EPOCH = 1_800_000_000;

function ommRecord(norad: number, name: string): RawOmmRecord {
  return {
    OBJECT_NAME: name,
    OBJECT_ID: `2020-001${String(norad).slice(-1)}A`,
    EPOCH: "2026-12-24T11:30:00",
    MEAN_MOTION: 15.1,
    ECCENTRICITY: 0.001,
    INCLINATION: 53.2,
    RA_OF_ASC_NODE: 120.5,
    ARG_OF_PERICENTER: 45.2,
    MEAN_ANOMALY: 200.1,
    EPHEMERIS_TYPE: 0,
    CLASSIFICATION_TYPE: "U",
    NORAD_CAT_ID: norad,
    ELEMENT_SET_NO: 999,
    REV_AT_EPOCH: 100,
    BSTAR: 1e-4,
    MEAN_MOTION_DOT: 1e-5,
    MEAN_MOTION_DDOT: 0,
  };
}

describe("Phase 13 catalog group ingestion and store workflow", () => {
  it("preserves real catalog immutability during real catalog group retrieval and caps sampled group records", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      return new Response(
        JSON.stringify([ommRecord(90001, "DEBRIS TEST A"), ommRecord(90002, "DEBRIS TEST B"), ommRecord(90003, "DEBRIS TEST C")]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };
    const cache = new MemoryCatalogCache();
    const result = await loadRealWorldCatalog({
      sourceId: "celestrak",
      group: "debris",
      fetchImpl,
      cache,
      maxRecords: 2,
      nowUnixSeconds: RETRIEVED_AT,
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.url).toBe(celesTrakGroupUrl("debris"));
    expect(requests[0]!.url).toContain("GROUP=debris");
    expect(result.delivery).toBe("network");
    expect(result.degraded).toBe(false);
    expect(result.catalog.catalogId).toBe("celestrak-group-debris");
    expect(result.catalog.records).toHaveLength(2);
    expect(result.catalog.warnings.join(" ")).toMatch(/sampled dataset/i);
    for (const record of result.catalog.records) {
      expect(record.category).toBe("cataloged-debris");
      expect(record.objectCategory).toBe("cataloged-debris");
      expect(record.operationalStatus).toBe("not-applicable");
      expect(record.categorySource).toBe("source-group-classification");
      expect(record.classificationSource).toContain("CelesTrak GP group 'debris'");
      expect(record.source.source.id).toBe("celestrak");
    }
    // Group classification is source-provided; the service never infers status from orbital elements.
    const before = JSON.stringify(result.catalog.records);
    const s = await loadRealWorldCatalog({ sourceId: "celestrak", group: "debris", fetchImpl, cache, maxRecords: 2, nowUnixSeconds: RETRIEVED_AT });
    expect(s.delivery).toBe("cache");
    expect(requests).toHaveLength(1); // cached group response does not trigger a second network request
    expect(s.catalog.records.map((record) => record.id)).toEqual(result.catalog.records.map((record) => record.id));
    expect(s.catalog.records.every((record) => record.source.dataMode === "cached")).toBe(true);
    expect(s.catalog.records.every((record) => record.category === "cataloged-debris" && record.operationalStatus === "not-applicable")).toBe(true);
    // Returning cached data did not mutate the original in-memory catalog records.
    expect(JSON.stringify(result.catalog.records)).toBe(before);
  });

  it("screens, inspects, maneuvers, models and evaluates entirely within store state", async () => {
    const store = useSustainabilityStore;
    store.setState({
      hypotheticalObjects: [],
      hypotheticalPopulationLoaded: false,
      hypotheticalError: null,
      debrisEvents: [],
      debrisFragmentObjects: [],
      cascadeResult: null,
      cascadeStatus: "idle",
      cascadeError: null,
      debrisImpactReports: {},
      debrisImpactStatus: "idle",
      debrisImpactError: null,
      debrisError: null,
      filter: { ...EMPTY_OBJECT_FILTER },
      layers: { ...DEFAULT_SUSTAINABILITY_LAYERS },
      selectedObjectId: null,
      compareObjectId: null,
      screeningSelectedIds: [],
      screeningStatus: "idle",
      screeningProgress: null,
      screeningResult: null,
      screeningError: null,
      screeningSelectionWarning: null,
      selectedConjunctionId: null,
      separationSeries: null,
      separationError: null,
      screeningReport: null,
      reportError: null,
      maneuverConfig: null,
      maneuverEvaluation: null,
      maneuverStatus: "idle",
      maneuverError: null,
      savedManeuverProposals: [],
      selectedSavedProposalId: null,
      scenarioRun: null,
      policyComparison: null,
      comparisonError: null,
      scenarioErrors: [],
      cleanupEvaluation: null,
      cleanupError: null,
      cleanupErrors: [],
      activity: createEmptySustainabilityActivity(),
      activeTab: "environment",
    });
    const radius = 7_000_000;
    const delta = 0.02;
    const n = Math.sqrt(EARTH_GRAVITATIONAL_PARAMETER_M3_PER_S2 / radius ** 3);
    const tMin = 1_800;
    const deg = (rad: number) => (rad * 180) / Math.PI;
    store.getState().setUnixSeconds(EPOCH);
    const addedA = store.getState().addHypotheticalObject({
      id: "store-a",
      name: "Store hypothetical A",
      epochUnixSeconds: EPOCH,
      semiMajorAxisMeters: radius,
      eccentricity: 0,
      inclinationDeg: 0,
      raanDeg: 0,
      argumentOfPeriapsisDeg: 0,
      meanAnomalyDeg: deg(delta / 2 - n * tMin),
    });
    const addedB = store.getState().addHypotheticalObject({
      id: "store-b",
      name: "Store hypothetical B",
      epochUnixSeconds: EPOCH,
      semiMajorAxisMeters: radius,
      eccentricity: 0,
      inclinationDeg: 90,
      raanDeg: 0,
      argumentOfPeriapsisDeg: 0,
      meanAnomalyDeg: deg(-delta / 2 - n * tMin),
    });
    expect(addedA).toBe(true);
    expect(addedB).toBe(true);
    expect(store.getState().realObjects).toHaveLength(0);

    // Object inspection and filters record actual activity without mutating real catalog state.
    store.getState().selectObject("store-a");
    store.getState().setCompareObjectId("store-b");
    expect(store.getState().selectedObjectId).toBe("store-a");
    expect(store.getState().compareObjectId).toBe("store-b");
    expect(store.getState().activity.inspectedObjectIds).toContain("store-a");
    expect(store.getState().activity.categoriesExplored).toContain("hypothetical-satellite");
    expect(store.getState().activity.regionsExplored).toContain("leo");
    store.getState().setFilter({ region: "leo" });
    expect(store.getState().activity.filtersUsed).toBe(true);
    const densityLayerBefore = store.getState().layers.densityIndicators;
    store.getState().toggleLayer("densityIndicators");
    expect(store.getState().layers.densityIndicators).toBe(!densityLayerBefore);
    store.getState().markDensityAnalysisViewed();
    expect(store.getState().activity.densityAnalysisViewed).toBe(true);
    store.getState().resetFilters();

    // Asynchronous conjunction screening through the store.
    store.getState().setScreeningSelection(["store-a", "store-b"]);
    store.getState().setScreeningIntervalHours(1);
    store.getState().setScreeningThresholdKm(150);
    store.getState().setScreeningSampleStepSeconds(60);
    await store.getState().runConjunctionScreening();
    let state = store.getState();
    expect(state.screeningStatus).toBe("done");
    expect(state.screeningError).toBeNull();
    expect(state.screeningResult).not.toBeNull();
    expect(state.screeningResult!.operationalAssessment).toBe(false);
    expect(state.screeningResult!.conjunctions.length).toBeGreaterThanOrEqual(1);
    expect(state.activity.screeningRuns).toBe(1);
    const conjunction = state.screeningResult!.conjunctions[0]!;
    store.getState().selectConjunction(conjunction.id);
    store.getState().computeSeparationSeriesForSelected(600, 81);
    state = store.getState();
    expect(state.selectedConjunctionId).toBe(conjunction.id);
    expect(state.separationSeries).not.toBeNull();
    expect(state.separationSeries!.samples.length).toBeGreaterThanOrEqual(81);
    expect(state.activity.conjunctionInspectedIds).toContain(conjunction.id);
    expect(state.activity.separationChartViewed).toBe(true);
    const report = store.getState().generateScreeningReport();
    expect(report).not.toBeNull();
    expect(store.getState().screeningReport).toBe(report);
    expect(store.getState().screeningReport!.operationalAssessment).toBe(false);

    // Isolated maneuver evaluation, save, discard and delete.
    store.getState().prepareManeuverForConjunction(conjunction.id, "store-a");
    expect(store.getState().maneuverConfig?.targetObjectId).toBe("store-a");
    const evaluationConfig = store.getState().maneuverConfig!;
    store.getState().updateManeuverConfig({
      maneuverTimeUnixSeconds: Math.max(conjunction.screeningStartUnixSeconds, conjunction.closestApproachUnixSeconds - 600),
      deltaVAlongTrackMps: 1,
      operationalDeltaVBudgetMps: 50,
    });
    expect(evaluationConfig.maneuverTimeUnixSeconds).toBeLessThanOrEqual(conjunction.closestApproachUnixSeconds);
    await store.getState().evaluateManeuverForSelected();
    state = store.getState();
    expect(state.maneuverStatus).toBe("evaluated");
    expect(state.maneuverEvaluation).not.toBeNull();
    expect(state.maneuverEvaluation!.catalogModified).toBe(false);
    expect(state.maneuverEvaluation!.status).toBe("evaluated");
    // The target object in hypothetical store state was not modified by the maneuver evaluation.
    expect(JSON.stringify(state.hypotheticalObjects)).not.toContain("burnStateAfter");
    const objectBefore = JSON.stringify(state.hypotheticalObjects.find((object) => object.id === "store-a"));
    store.getState().saveManeuverProposal();
    state = store.getState();
    expect(state.savedManeuverProposals).toHaveLength(1);
    expect(state.activity.maneuverSaved).toBe(true);
    expect(state.activity.maneuverImproved).toBe((state.maneuverEvaluation?.missDistanceChangeMeters ?? 0) > 0);
    const savedId = state.savedManeuverProposals[0]!.id;
    store.getState().discardManeuverProposal();
    expect(store.getState().maneuverConfig).toBeNull();
    expect(store.getState().maneuverEvaluation).toBeNull();
    expect(store.getState().savedManeuverProposals).toHaveLength(1);
    store.getState().deleteSavedProposal(savedId);
    expect(store.getState().savedManeuverProposals).toHaveLength(0);
    expect(JSON.stringify(store.getState().hypotheticalObjects.find((object) => object.id === "store-a"))).toBe(objectBefore);

    // Long-term scenario, four-policy comparison and cleanup challenge through the store.
    store.getState().applyHypotheticalBaseline();
    store.getState().updateScenarioField("deploymentPerYear", 140);
    store.getState().updateScenarioField("durationYears", 10);
    expect(store.getState().activity.scenarioAssumptionEdited).toBe(true);
    store.getState().runScenario();
    state = store.getState();
    expect(state.scenarioRun).not.toBeNull();
    expect(state.scenarioRun!.years).toHaveLength(11);
    expect(state.activity.sustainabilityRuns).toBe(1);
    store.getState().runPolicyComparison();
    state = store.getState();
    expect(state.policyComparison).not.toBeNull();
    expect(state.policyComparison!.runs).toHaveLength(4);
    expect(state.activity.policiesCompared).toBe(true);
    store.getState().selectCleanupStrategy("active-removal");
    store.getState().runCleanupChallenge();
    state = store.getState();
    expect(state.cleanupEvaluation).not.toBeNull();
    expect(state.cleanupEvaluation!.criteria).toHaveLength(4);
    expect(state.activity.cleanupEvaluated).toBe(true);
    // Experiments evaluate from actual store activity; Experiment D should now be complete.
    expect(store.getState().experimentProgress("sus-future-orbit").completed).toBe(true);

    // Hypothetical debris generation isolated from real catalog data.
    const generated = store.getState().generateDebrisEventForParent("store-a", {
      eventType: "satellite-breakup",
      creationUnixSeconds: EPOCH + 60,
      fragmentCount: 4,
      velocitySpreadMps: 10,
      seed: 13013,
      massPerFragmentKg: null,
    });
    expect(generated).toBe(true);
    state = store.getState();
    expect(state.debrisEvents).toHaveLength(1);
    expect(state.debrisFragmentObjects.length).toBeGreaterThan(0);
    expect(state.debrisFragmentObjects.every((object) => object.origin === "hypothetical" && object.realRecord === null)).toBe(true);
    expect(state.debrisFragmentObjects.every((object) => object.parentEventId === state.debrisEvents[0]!.id)).toBe(true);
    expect(state.realObjects).toHaveLength(0);
    expect(state.activity.debrisEventsGenerated).toBe(1);
    const eventId = state.debrisEvents[0]!.id;
    await store.getState().analyzeDebrisImpact(eventId);
    state = store.getState();
    expect(state.debrisImpactReports[eventId]).toBeDefined();
    expect(state.debrisImpactReports[eventId]!.label).toBe("CALCULATED");
    expect(state.debrisImpactReports[eventId]!.populationIncreaseInRegion).toBe(state.debrisFragmentObjects.length);
    expect(state.debrisImpactStatus).toBe("done");
  });
});
