/**
 * Space Sustainability workspace store.
 *
 * Isolated from the default simulation and design stores. Real catalog records
 * are referenced read-only. Hypothetical objects, generated fragments and
 * maneuver evaluations live in separate isolated state and never overwrite
 * real-world records or saved designs.
 */

import { create } from "zustand";
import { useRealWorldStore } from "@/store/realWorldStore";
import { loadCatalogFromTleImport } from "@/lib/real-world/ingestion/DataIngestionService";
import type {
  CatalogDelivery,
  CatalogGroupId,
  CatalogLoadResult,
  RealSatelliteCategory,
  SatelliteCatalog,
} from "@/types/realWorld";
import type {
  CleanupChallengeEvaluation,
  ConjunctionRecord,
  ConjunctionScreeningProgress,
  ConjunctionScreeningResult,
  DebrisCascadeConfig,
  DebrisCascadeResult,
  DebrisEventType,
  DebrisGenerationEvent,
  DebrisImpactReport,
  ManeuverConfig,
  ManeuverEvaluation,
  OrbitalObject,
  OrbitalObjectFilter,
  OrbitalRegionId,
  SavedManeuverProposal,
  SeparationSeries,
  SustainabilityActivity,
  SustainabilityComparisonResult,
  SustainabilityExperimentId,
  SustainabilityExperimentProgress,
  SustainabilityIntervention,
  SustainabilityPolicyId,
  SustainabilityRegionId,
  SustainabilityRunResult,
  SustainabilityScenarioInput,
  SustainabilityObjectCategory,
} from "@/types/sustainability";
import type { ScreeningReport } from "@/lib/sustainability/conjunction/ConjunctionRecord";
import {
  buildHypotheticalPopulation,
  buildOrbitalObjectsFromCatalog,
  createHypotheticalObject,
  filterOrbitalObjects,
  objectRegion,
  type CreateHypotheticalObjectInput,
} from "@/lib/sustainability/catalog/OrbitalObjectRegistry";
import { regionShortLabel } from "@/lib/sustainability/environment/OrbitalRegions";
import { buildPopulationCountsFromObjects } from "@/lib/sustainability/environment/OrbitalEnvironment";
import {
  DEFAULT_CONJUNCTION_SAMPLE_STEP_SECONDS,
  DEFAULT_CONJUNCTION_THRESHOLD_KM,
  DEFAULT_MAX_CANDIDATE_PAIRS,
  screenConjunctions,
  validateScreeningRequest,
} from "@/lib/sustainability/conjunction/ConjunctionScreening";
import { DEFAULT_SEPARATION_SERIES_POINTS, computeSeparationSeries } from "@/lib/sustainability/conjunction/SeparationSeries";
import { buildScreeningReportFromResult } from "@/lib/sustainability/analytics/ConjunctionAnalytics";
import { DebrisRegistry } from "@/lib/sustainability/debris/DebrisRegistry";
import { generateDebrisEvent, validateDebrisGenerationConfig } from "@/lib/sustainability/debris/DebrisGeneration";
import { simulateDebrisCascade } from "@/lib/sustainability/debris/DebrisCascade";
import { computeDebrisImpact } from "@/lib/sustainability/debris/DebrisImpact";
import { evaluateManeuver } from "@/lib/sustainability/avoidance/ManeuverEvaluator";
import { createDefaultManeuverConfig } from "@/lib/sustainability/avoidance/ManeuverPlanner";
import {
  HYPOTHETICAL_BASELINE_NOTE,
  clonePopulationCounts,
  cloneScenarioInput,
  createHypotheticalBaselineCounts,
  createPolicyScenarioInput,
  validateSustainabilityScenarioInput,
} from "@/lib/sustainability/sustainability/SustainabilityScenario";
import { runSustainabilityScenario } from "@/lib/sustainability/sustainability/PopulationEvolution";
import { runPolicyPresetComparison } from "@/lib/sustainability/sustainability/ScenarioComparison";
import {
  CLEANUP_CHALLENGE,
  buildCleanupScenarioInput,
  cleanupBaseline,
  cleanupStrategyLabel,
  type CleanupStrategyId,
} from "@/lib/sustainability/sustainability/MitigationModel";
import { evaluateCleanupChallenge } from "@/lib/sustainability/sustainability/CleanupChallenge";
import {
  createEmptySustainabilityActivity,
  evaluateSustainabilityExperiment,
} from "@/lib/sustainability/experiments/sustainabilityExperiments";
import { BUNDLED_INITIAL_UNIX_SECONDS } from "@/lib/real-world/data-sources/bundledSnapshot";

export type SustainabilityTab =
  | "environment"
  | "conjunctions"
  | "avoidance"
  | "sustainability"
  | "experiments";

export interface SustainabilityLayers {
  activeSatellites: boolean;
  inactiveSatellites: boolean;
  catalogedDebris: boolean;
  rocketBodies: boolean;
  otherObjects: boolean;
  hypotheticalObjects: boolean;
  trajectories: boolean;
  altitudeBands: boolean;
  selectedConjunctions: boolean;
  densityIndicators: boolean;
}

export const DEFAULT_SUSTAINABILITY_LAYERS: SustainabilityLayers = Object.freeze({
  activeSatellites: true,
  inactiveSatellites: true,
  catalogedDebris: true,
  rocketBodies: true,
  otherObjects: true,
  hypotheticalObjects: true,
  trajectories: true,
  altitudeBands: false,
  selectedConjunctions: true,
  densityIndicators: false,
});

function defaultFilter(): OrbitalObjectFilter {
  return {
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
}

function defaultScenario(): SustainabilityScenarioInput {
  return createPolicyScenarioInput({
    policy: "unrestricted-growth",
    baseline: createHypotheticalBaselineCounts(),
    baselineLabel: "SIMULATED HYPOTHETICAL BASELINE",
    baselineNote: HYPOTHETICAL_BASELINE_NOTE,
    durationYears: 20,
    overrides: {
      id: "sustainability-scenario-draft",
      name: "Custom sustainability scenario",
    },
  });
}

function defaultCleanupInput(): SustainabilityScenarioInput {
  return buildCleanupScenarioInput("balanced", {
    baseline: cleanupBaseline(),
    durationYears: CLEANUP_CHALLENGE.durationYears,
  });
}

function nowUnixSeconds(): number {
  return Math.floor(Date.now() / 1_000);
}

function baseObjectsOf(state: Pick<SustainabilityStoreState, "realObjects" | "hypotheticalObjects">): OrbitalObject[] {
  return [...state.realObjects, ...state.hypotheticalObjects];
}

function allObjectsOf(
  state: Pick<SustainabilityStoreState, "realObjects" | "hypotheticalObjects" | "debrisFragmentObjects">,
): OrbitalObject[] {
  return [...state.realObjects, ...state.hypotheticalObjects, ...state.debrisFragmentObjects];
}

function withActivity(
  activity: SustainabilityActivity,
  updater: (current: SustainabilityActivity) => SustainabilityActivity,
): SustainabilityActivity {
  const next = updater(activity);
  return {
    inspectedObjectIds: [...new Set(next.inspectedObjectIds)],
    categoriesExplored: [...new Set(next.categoriesExplored)],
    regionsExplored: [...new Set(next.regionsExplored)],
    filtersUsed: next.filtersUsed,
    densityAnalysisViewed: next.densityAnalysisViewed,
    screeningRuns: next.screeningRuns,
    conjunctionInspectedIds: [...new Set(next.conjunctionInspectedIds)],
    separationChartViewed: next.separationChartViewed,
    maneuverEvaluations: next.maneuverEvaluations,
    maneuverImproved: next.maneuverImproved,
    maneuverSaved: next.maneuverSaved,
    sustainabilityRuns: next.sustainabilityRuns,
    scenarioAssumptionEdited: next.scenarioAssumptionEdited,
    policiesCompared: next.policiesCompared,
    debrisEventsGenerated: next.debrisEventsGenerated,
    cleanupEvaluated: next.cleanupEvaluated,
    explanationsOpened: [...new Set(next.explanationsOpened)],
  };
}

function defaultLayers(): SustainabilityLayers {
  return { ...DEFAULT_SUSTAINABILITY_LAYERS };
}

function defaultFilterState(): OrbitalObjectFilter {
  return defaultFilter();
}

function sanitizeSelections(
  state: {
    selectedObjectId: string | null;
    compareObjectId: string | null;
    screeningSelectedIds: string[];
    selectedConjunctionId: string | null;
  },
  objects: readonly OrbitalObject[],
): Partial<SustainabilityStoreState> {
  const ids = new Set(objects.map((object) => object.id));
  const patch: Partial<SustainabilityStoreState> = {};
  if (state.selectedObjectId !== null && !ids.has(state.selectedObjectId)) patch.selectedObjectId = null;
  if (state.compareObjectId !== null && !ids.has(state.compareObjectId)) patch.compareObjectId = null;
  const kept = state.screeningSelectedIds.filter((id) => ids.has(id));
  if (kept.length !== state.screeningSelectedIds.length) patch.screeningSelectedIds = kept;
  return patch;
}

async function fetchCatalogFromApi(
  sourceId: "celestrak" | "bundled-snapshot" | "spacetrack",
  group: CatalogGroupId | null,
  forceRefresh: boolean,
): Promise<CatalogLoadResult> {
  const params = new URLSearchParams({ source: sourceId });
  if (group !== null) params.set("group", group);
  if (forceRefresh) params.set("refresh", "1");
  const response = await fetch(`/api/real-world/catalog?${params.toString()}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string; detail?: string };
      detail = body.error ?? detail;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(`Catalog request failed (${detail}).`);
  }
  const payload = (await response.json()) as Partial<CatalogLoadResult>;
  if (
    payload.catalog === undefined ||
    payload.catalog === null ||
    !Array.isArray(payload.catalog.records) ||
    typeof payload.delivery !== "string"
  ) {
    throw new Error("Catalog response had an unexpected format.");
  }
  return payload as CatalogLoadResult;
}

let screeningJobToken = 0;

export interface SustainabilityStoreState {
  activeTab: SustainabilityTab;
  unixSeconds: number;
  playbackRunning: boolean;
  playbackSpeed: number;

  // Real catalog (references only; never mutated).
  realCatalog: SatelliteCatalog | null;
  catalogStatus: "idle" | "loading" | "ready" | "error";
  catalogDelivery: CatalogDelivery | null;
  catalogDegraded: boolean;
  catalogMessage: string;
  catalogErrors: string[];
  catalogGroup: CatalogGroupId | null;
  catalogSourceId: "celestrak" | "bundled-snapshot" | "spacetrack";
  realObjects: OrbitalObject[];

  // Isolated hypothetical objects and generated debris fragments.
  hypotheticalObjects: OrbitalObject[];
  hypotheticalPopulationLoaded: boolean;
  hypotheticalError: string | null;
  debrisEvents: DebrisGenerationEvent[];
  debrisFragmentObjects: OrbitalObject[];
  cascadeResult: DebrisCascadeResult | null;
  cascadeStatus: "idle" | "running" | "done" | "error";
  cascadeError: string | null;
  lastDebrisEventId: string | null;
  debrisError: string | null;
  debrisImpactReports: Record<string, DebrisImpactReport>;
  debrisImpactStatus: "idle" | "running" | "done" | "error";
  debrisImpactError: string | null;

  // Exploration state.
  filter: OrbitalObjectFilter;
  layers: SustainabilityLayers;
  selectedObjectId: string | null;
  compareObjectId: string | null;

  // Conjunction screening.
  screeningSelectedIds: string[];
  screeningIntervalHours: number;
  screeningThresholdKm: number;
  screeningSampleStepSeconds: number;
  screeningMaxPairs: number;
  screeningStatus: "idle" | "running" | "done" | "cancelled" | "error";
  screeningProgress: ConjunctionScreeningProgress | null;
  screeningResult: ConjunctionScreeningResult | null;
  screeningError: string | null;
  screeningSelectionWarning: string | null;
  selectedConjunctionId: string | null;
  separationSeries: SeparationSeries | null;
  separationError: string | null;
  screeningReport: ScreeningReport | null;
  reportError: string | null;

  // Avoidance laboratory.
  maneuverConfig: ManeuverConfig | null;
  maneuverEvaluation: ManeuverEvaluation | null;
  maneuverStatus: "idle" | "evaluating" | "evaluated" | "rejected" | "error";
  maneuverError: string | null;
  savedManeuverProposals: SavedManeuverProposal[];
  selectedSavedProposalId: string | null;

  // Long-term sustainability modeling.
  scenarioInput: SustainabilityScenarioInput;
  scenarioErrors: string[];
  scenarioRun: SustainabilityRunResult | null;
  policyComparison: SustainabilityComparisonResult | null;
  comparisonError: string | null;

  // Clean Up Earth's Orbit challenge.
  cleanupStrategyId: CleanupStrategyId;
  cleanupInput: SustainabilityScenarioInput;
  cleanupErrors: string[];
  cleanupEvaluation: CleanupChallengeEvaluation | null;
  cleanupError: string | null;

  activity: SustainabilityActivity;

  // Actions: workspace / time.
  setActiveTab(tab: SustainabilityTab): void;
  setUnixSeconds(unixSeconds: number): void;
  stepUnixSeconds(deltaSeconds: number): void;
  resetTimeToNow(): void;
  togglePlayback(): void;
  setPlaybackSpeed(speed: number): void;
  tickPlayback(realDeltaSeconds: number): void;

  // Actions: catalog.
  loadRealCatalog(options?: {
    group?: CatalogGroupId | null;
    sourceId?: "celestrak" | "bundled-snapshot" | "spacetrack";
    forceRefresh?: boolean;
  }): Promise<void>;
  importRealTle(text: string, defaultCategory: RealSatelliteCategory): void;

  // Actions: hypotheticals / debris.
  loadHypotheticalPopulation(): void;
  addHypotheticalObject(input: CreateHypotheticalObjectInput): boolean;
  clearHypotheticalObjects(): void;
  generateDebrisEventForParent(
    parentId: string,
    options: {
      eventType: DebrisEventType;
      creationUnixSeconds: number;
      fragmentCount: number;
      velocitySpreadMps: number;
      seed: number;
      massPerFragmentKg: number | null;
    },
  ): boolean;
  runDebrisCascade(config?: Partial<DebrisCascadeConfig>): Promise<void>;
  analyzeDebrisImpact(eventId?: string): Promise<void>;
  clearDebrisEvents(): void;

  // Actions: filters, layers, selection.
  setFilter(patch: Partial<OrbitalObjectFilter>): void;
  toggleCategoryFilter(category: SustainabilityObjectCategory): void;
  resetFilters(): void;
  toggleLayer(layer: keyof SustainabilityLayers): void;
  selectObject(id: string | null): void;
  setCompareObjectId(id: string | null): void;
  markDensityAnalysisViewed(): void;
  markExplanationOpened(explanationId: string): void;

  // Actions: conjunction screening.
  toggleScreeningObject(id: string): void;
  setScreeningSelection(ids: string[]): void;
  selectVisibleForScreening(maxObjects?: number): void;
  clearScreeningSelection(): void;
  setScreeningIntervalHours(hours: number): void;
  setScreeningThresholdKm(km: number): void;
  setScreeningSampleStepSeconds(seconds: number): void;
  setScreeningMaxPairs(pairs: number): void;
  runConjunctionScreening(): Promise<void>;
  cancelConjunctionScreening(): void;
  selectConjunction(id: string | null): void;
  computeSeparationSeriesForSelected(windowSeconds?: number, points?: number): void;
  generateScreeningReport(): ScreeningReport | null;

  // Actions: avoidance lab.
  prepareManeuverForConjunction(conjunctionId: string, targetObjectId?: string): void;
  setManeuverTarget(targetObjectId: string): void;
  updateManeuverConfig(patch: Partial<ManeuverConfig>): void;
  evaluateManeuverForSelected(): Promise<void>;
  saveManeuverProposal(): void;
  discardManeuverProposal(): void;
  selectSavedProposal(proposalId: string | null): void;
  deleteSavedProposal(proposalId: string): void;

  // Actions: sustainability model.
  updateScenarioField(
    field:
      | "deploymentPerYear"
      | "annualRetirementRate"
      | "disposalCompliance"
      | "disposalDelayYears"
      | "debrisGenerationPerYear"
      | "debrisEventsPerYear"
      | "durationYears"
      | "name",
    value: number | string,
  ): void;
  updateScenarioDistribution(region: SustainabilityRegionId, weight: number): void;
  updateScenarioLifetime(region: SustainabilityRegionId, lifetimeYears: number): void;
  updateScenarioRemoval(patch: Partial<SustainabilityIntervention>): void;
  applyPolicyPreset(policy: Exclude<SustainabilityPolicyId, "custom">): void;
  applyLoadedCatalogBaseline(): void;
  applyHypotheticalBaseline(): void;
  runScenario(): void;
  runPolicyComparison(): void;

  // Actions: cleanup challenge.
  selectCleanupStrategy(strategyId: CleanupStrategyId): void;
  updateCleanupField(
    field:
      | "deploymentPerYear"
      | "annualRetirementRate"
      | "disposalCompliance"
      | "disposalDelayYears"
      | "debrisGenerationPerYear"
      | "debrisEventsPerYear"
      | "durationYears",
    value: number,
  ): void;
  updateCleanupDistribution(region: SustainabilityRegionId, weight: number): void;
  updateCleanupRemoval(patch: Partial<SustainabilityIntervention>): void;
  runCleanupChallenge(): void;

  // Actions: activity / experiments.
  resetActivity(): void;
  experimentProgress(experimentId: SustainabilityExperimentId): SustainabilityExperimentProgress;
}

export const useSustainabilityStore = create<SustainabilityStoreState>()((set, get) => {

  const applyCleanupUpdate = (
    updater: (current: SustainabilityScenarioInput) => SustainabilityScenarioInput,
  ) => {
    set((state) => ({
      cleanupInput: updater(state.cleanupInput),
      cleanupEvaluation: null,
      cleanupErrors: [],
      cleanupError: null,
    }));
  };

  return {
    activeTab: "environment",
    unixSeconds: BUNDLED_INITIAL_UNIX_SECONDS,
    playbackRunning: false,
    playbackSpeed: 1,

    realCatalog: null,
    catalogStatus: "idle",
    catalogDelivery: null,
    catalogDegraded: false,
    catalogMessage: "",
    catalogErrors: [],
    catalogGroup: null,
    catalogSourceId: "celestrak",
    realObjects: [],

    hypotheticalObjects: [],
    hypotheticalPopulationLoaded: false,
    hypotheticalError: null,
    debrisEvents: [],
    debrisFragmentObjects: [],
    cascadeResult: null,
    cascadeStatus: "idle",
    cascadeError: null,
    lastDebrisEventId: null,
    debrisError: null,
    debrisImpactReports: {},
    debrisImpactStatus: "idle",
    debrisImpactError: null,

    filter: defaultFilterState(),
    layers: defaultLayers(),
    selectedObjectId: null,
    compareObjectId: null,

    screeningSelectedIds: [],
    screeningIntervalHours: 6,
    screeningThresholdKm: DEFAULT_CONJUNCTION_THRESHOLD_KM,
    screeningSampleStepSeconds: DEFAULT_CONJUNCTION_SAMPLE_STEP_SECONDS,
    screeningMaxPairs: DEFAULT_MAX_CANDIDATE_PAIRS,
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

    scenarioInput: defaultScenario(),
    scenarioErrors: [],
    scenarioRun: null,
    policyComparison: null,
    comparisonError: null,

    cleanupStrategyId: "balanced",
    cleanupInput: defaultCleanupInput(),
    cleanupErrors: [],
    cleanupEvaluation: null,
    cleanupError: null,

    activity: createEmptySustainabilityActivity(),

    setActiveTab(tab) {
      set({ activeTab: tab });
    },

    setUnixSeconds(unixSeconds) {
      if (!Number.isFinite(unixSeconds)) return;
      set({ unixSeconds });
    },

    stepUnixSeconds(deltaSeconds) {
      if (!Number.isFinite(deltaSeconds)) return;
      set((state) => ({ unixSeconds: state.unixSeconds + deltaSeconds }));
    },

    resetTimeToNow() {
      set({ unixSeconds: nowUnixSeconds() });
    },

    togglePlayback() {
      set((state) => ({ playbackRunning: !state.playbackRunning }));
    },

    setPlaybackSpeed(speed) {
      if (!Number.isFinite(speed) || speed <= 0 || speed > 1_000_000) return;
      set({ playbackSpeed: speed });
    },

    tickPlayback(realDeltaSeconds) {
      if (!Number.isFinite(realDeltaSeconds) || realDeltaSeconds <= 0) return;
      const state = get();
      if (!state.playbackRunning) return;
      const capped = Math.min(realDeltaSeconds, 0.5);
      set({ unixSeconds: state.unixSeconds + capped * state.playbackSpeed });
    },

    async loadRealCatalog(options = {}) {
      const state = get();
      if (state.catalogStatus === "loading") return;
      const group = options.group === undefined ? state.catalogGroup : options.group;
      const forceRefresh = options.forceRefresh ?? false;
      const sourceId = group !== null ? "celestrak" : (options.sourceId ?? state.catalogSourceId);
      const now = nowUnixSeconds();

      // Reuse a catalog already loaded in Real-World Space when no group query
      // is requested. The adopted catalog keeps its delivery/provenance labels.
      if (group === null && !forceRefresh) {
        const realWorld = useRealWorldStore.getState();
        if (realWorld.catalog !== null && realWorld.catalogStatus === "ready") {
          const catalog = realWorld.catalog;
          const realObjects = buildOrbitalObjectsFromCatalog(catalog, now);
          set((current) => ({
            realCatalog: catalog,
            realObjects,
            catalogStatus: "ready",
            catalogDelivery: realWorld.catalogDelivery ?? "cache",
            catalogDegraded: realWorld.catalogDegraded,
            catalogMessage: `Reused catalog loaded in Real-World Space. ${realWorld.catalogMessage}`,
            catalogErrors: [...realWorld.catalogErrors],
            catalogGroup: null,
            catalogSourceId: sourceId,
            screeningResult: null,
            screeningStatus: "idle",
            screeningProgress: null,
            screeningError: null,
            selectedConjunctionId: null,
            separationSeries: null,
            separationError: null,
            maneuverConfig: null,
            maneuverEvaluation: null,
            maneuverStatus: "idle",
            maneuverError: null,
            ...sanitizeSelections(current, [...realObjects, ...current.hypotheticalObjects, ...current.debrisFragmentObjects]),
          }));
          return;
        }
      }

      set({
        catalogStatus: "loading",
        catalogMessage: "Loading real-world catalog…",
        catalogErrors: [],
      });
      try {
        const result = await fetchCatalogFromApi(sourceId, group, forceRefresh);
        const catalog = result.catalog;
        const delivery: CatalogDelivery = result.delivery;
        let degraded = result.degraded;
        let message = result.message;
        const errors = result.errors;
        // A failed group query falls back to the labeled bundled offline snapshot.
        if (group !== null && result.delivery === "bundled-fallback") {
          degraded = true;
          message = `Group query '${group}' could not be retrieved. ${result.message}`;
        }
        const realObjects = buildOrbitalObjectsFromCatalog(catalog, now);
        set((current) => ({
          realCatalog: catalog,
          realObjects,
          catalogStatus: "ready",
          catalogDelivery: delivery,
          catalogDegraded: degraded,
          catalogMessage: message,
          catalogErrors: errors,
          catalogGroup: group,
          catalogSourceId: sourceId,
          screeningResult: null,
          screeningStatus: "idle",
          screeningProgress: null,
          screeningError: null,
          selectedConjunctionId: null,
          separationSeries: null,
          separationError: null,
          maneuverConfig: null,
          maneuverEvaluation: null,
          maneuverStatus: "idle",
          maneuverError: null,
          ...sanitizeSelections(current, [...realObjects, ...current.hypotheticalObjects, ...current.debrisFragmentObjects]),
        }));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown catalog request error.";
        try {
          const fallbackResult = await fetchCatalogFromApi("bundled-snapshot", null, false);
          const fallbackCatalog = fallbackResult.catalog;
          const realObjects = buildOrbitalObjectsFromCatalog(fallbackCatalog, now);
          set((current) => ({
            realCatalog: fallbackCatalog,
            realObjects,
            catalogStatus: "ready",
            catalogDelivery: "bundled-fallback",
            catalogDegraded: true,
            catalogMessage: `Catalog API unavailable (${message}). ${fallbackResult.message} The bundled offline snapshot is not a fresh catalog and contains no group-specific debris records.`,
            catalogErrors: [message, ...fallbackResult.errors],
            catalogGroup: null,
            catalogSourceId: "bundled-snapshot",
            screeningResult: null,
            screeningStatus: "idle",
            screeningProgress: null,
            screeningError: null,
            selectedConjunctionId: null,
            separationSeries: null,
            separationError: null,
            maneuverConfig: null,
            maneuverEvaluation: null,
            maneuverStatus: "idle",
            maneuverError: null,
            ...sanitizeSelections(current, [...realObjects, ...current.hypotheticalObjects, ...current.debrisFragmentObjects]),
          }));
        } catch (fallbackError) {
          set({
            catalogStatus: "error",
            catalogMessage: `Catalog could not be loaded: ${message}`,
            catalogErrors: [
              message,
              fallbackError instanceof Error ? fallbackError.message : "Bundled fallback failed.",
            ],
          });
        }
      }
    },

    importRealTle(text, defaultCategory) {
      const now = nowUnixSeconds();
      const result = loadCatalogFromTleImport({
        text,
        defaultCategory,
        nowUnixSeconds: now,
      });
      if (result.catalog.records.length === 0) {
        set({
          catalogErrors: result.errors.length > 0 ? result.errors : [result.message],
          catalogMessage: "No valid TLE records were imported. Check TLE lines, checksums and catalog numbers.",
        });
        return;
      }
      const realObjects = buildOrbitalObjectsFromCatalog(result.catalog, now);
      set((current) => ({
        realCatalog: result.catalog,
        realObjects,
        catalogStatus: "ready",
        catalogDelivery: "import",
        catalogDegraded: false,
        catalogMessage: result.message,
        catalogErrors: result.errors,
        catalogGroup: null,
        catalogSourceId: "celestrak",
        screeningResult: null,
        screeningStatus: "idle",
        screeningProgress: null,
        screeningError: null,
        selectedConjunctionId: null,
        separationSeries: null,
        separationError: null,
        maneuverConfig: null,
        maneuverEvaluation: null,
        maneuverStatus: "idle",
        maneuverError: null,
        ...sanitizeSelections(current, [...realObjects, ...current.hypotheticalObjects, ...current.debrisFragmentObjects]),
      }));
    },

    loadHypotheticalPopulation() {
      const epoch = nowUnixSeconds();
      const objects = buildHypotheticalPopulation(epoch, { seed: 13013, count: 36 });
      set((current) => {
        const all = [...current.realObjects, ...objects, ...current.debrisFragmentObjects];
        return {
          hypotheticalObjects: objects,
          hypotheticalPopulationLoaded: true,
          ...sanitizeSelections(current, all),
        };
      });
    },

    addHypotheticalObject(input) {
      try {
        const count = get().hypotheticalObjects.filter((object) =>
          object.id.startsWith("hypo-user-"),
        ).length;
        const object = createHypotheticalObject({
          ...input,
          id: input.id.trim().length > 0 ? input.id : `hypo-user-${count + 1}`,
        });
        if (allObjectsOf(get()).some((existing) => existing.id === object.id)) {
          set({ hypotheticalError: "A hypothetical or debris object with that identifier already exists." });
          return false;
        }
        set((current) => ({
          hypotheticalObjects: [...current.hypotheticalObjects, object],
          hypotheticalError: null,
        }));
        return true;
      } catch (error) {
        set({
          hypotheticalError:
            error instanceof Error ? error.message : "Hypothetical object could not be created.",
        });
        return false;
      }
    },

    clearHypotheticalObjects() {
      set((current) => {
        const all = [...current.realObjects, ...current.debrisFragmentObjects];
        const patch = sanitizeSelections(current, all);
        return {
          hypotheticalObjects: [],
          hypotheticalPopulationLoaded: false,
          ...patch,
          ...(patch.screeningSelectedIds !== undefined
            ? {
                screeningResult: null,
                screeningStatus: "idle" as const,
                screeningProgress: null,
                screeningError: null,
                selectedConjunctionId: null,
                separationSeries: null,
                separationError: null,
                maneuverConfig: null,
                maneuverEvaluation: null,
                maneuverStatus: "idle" as const,
                maneuverError: null,
              }
            : {}),
        };
      });
    },

    generateDebrisEventForParent(parentId, options) {
      const state = get();
      const parent = baseObjectsOf(state).find((object) => object.id === parentId);
      if (parent === undefined) {
        set({ debrisError: `Select an existing orbital object as the debris-event parent.` });
        return false;
      }
      if (parent.objectCategory === "hypothetical-fragment" || parent.objectCategory === "cataloged-debris") {
        // Fragments of fragments or cataloged debris are allowed only through
        // explicit cascade modeling or as a parent if physically a breakup;
        // keep allowed with a clear note in provenance.
      }
      const config = {
        ...options,
        parentObjectId: parentId,
      };
      const errors = validateDebrisGenerationConfig(config);
      if (errors.length > 0) {
        set({ debrisError: errors.join(" ") });
        return false;
      }
      try {
        const event = generateDebrisEvent(parent, config);
        const existingEvents = state.debrisEvents.filter((entry) => entry.generation === 0);
        // A new primary event invalidates previous cascade results; keep primary
        // events only and rebuild the registry from the new set.
        const registry = DebrisRegistry.fromEvents([...existingEvents, event]);
        set({
          debrisEvents: [...registry.events()],
          debrisFragmentObjects: registry.fragmentObjects(),
          cascadeResult: null,
          cascadeStatus: "idle",
          cascadeError: null,
          lastDebrisEventId: event.id,
          debrisError: null,
          debrisImpactReports: {},
          debrisImpactStatus: "idle",
          debrisImpactError: null,
          activity: withActivity(state.activity, (activity) => ({
            ...activity,
            debrisEventsGenerated: activity.debrisEventsGenerated + 1,
          })),
        });
        return true;
      } catch (error) {
        set({
          debrisError: error instanceof Error ? error.message : "Debris event generation failed.",
        });
        return false;
      }
    },

    async runDebrisCascade(config = {}) {
      const state = get();
      if (state.cascadeStatus === "running") return;
      const primaryEvents = state.debrisEvents.filter((event) => event.generation === 0);
      set({ cascadeStatus: "running", cascadeError: null });
      try {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const simulation = simulateDebrisCascade({
          initialEvents: primaryEvents,
          baseObjects: baseObjectsOf(state),
          config,
          enabled: true,
        });
        const registry = DebrisRegistry.fromEvents([
          ...primaryEvents,
          ...simulation.additionalEvents,
        ]);
        set((current) => ({
          debrisEvents: [...registry.events()],
          debrisFragmentObjects: registry.fragmentObjects(),
          cascadeResult: simulation.result,
          cascadeStatus: "done",
          cascadeError: null,
          debrisImpactReports: {},
          debrisImpactStatus: "idle",
          debrisImpactError: null,
          lastDebrisEventId:
            simulation.additionalEvents[simulation.additionalEvents.length - 1]?.id ??
            current.lastDebrisEventId,
          ...sanitizeSelections(current, [
            ...current.realObjects,
            ...current.hypotheticalObjects,
            ...registry.fragmentObjects(),
          ]),
        }));
      } catch (error) {
        set({
          cascadeStatus: "error",
          cascadeError: error instanceof Error ? error.message : "Debris cascade simulation failed.",
        });
      }
    },

    async analyzeDebrisImpact(eventId) {
      const state = get();
      if (state.debrisImpactStatus === "running") return;
      const targetEventId = eventId ?? state.lastDebrisEventId;
      const event =
        targetEventId === null
          ? undefined
          : state.debrisEvents.find((entry) => entry.id === targetEventId);
      if (event === undefined) {
        set({
          debrisImpactStatus: "error",
          debrisImpactError: "Generate a debris event before analyzing its immediate impact.",
        });
        return;
      }
      set({ debrisImpactStatus: "running", debrisImpactError: null });
      try {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const current = get();
        const registry = DebrisRegistry.fromEvents(current.debrisEvents);
        const fragmentObjects = registry.objectsForEvent(event.id);
        if (fragmentObjects.length === 0) {
          set({
            debrisImpactStatus: "error",
            debrisImpactError: "The selected event has no fragments to analyze.",
          });
          return;
        }
        const baseObjects = baseObjectsOf(current);
        const report = computeDebrisImpact({
          event,
          beforeObjects: baseObjects,
          fragmentObjects,
          screeningTargets: baseObjects,
          options: {
            screeningStartUnixSeconds: event.creationUnixSeconds,
            screeningWindowSeconds: 6 * 3_600,
            thresholdKm: 50,
            sampleStepSeconds: 120,
            maxFragmentTargetPairs: 120,
          },
        });
        set((latest) => ({
          debrisImpactReports: {
            ...latest.debrisImpactReports,
            [event.id]: report,
          },
          debrisImpactStatus: "done",
          debrisImpactError: null,
        }));
      } catch (error) {
        set({
          debrisImpactStatus: "error",
          debrisImpactError:
            error instanceof Error ? error.message : "Immediate debris impact analysis failed.",
        });
      }
    },

    clearDebrisEvents() {
      set((current) => {
        const all = [...current.realObjects, ...current.hypotheticalObjects];
        const patch = sanitizeSelections(current, all);
        return {
          debrisEvents: [],
          debrisFragmentObjects: [],
          cascadeResult: null,
          cascadeStatus: "idle",
          cascadeError: null,
          lastDebrisEventId: null,
          debrisError: null,
          debrisImpactReports: {},
          debrisImpactStatus: "idle",
          debrisImpactError: null,
          ...patch,
          ...(patch.screeningSelectedIds !== undefined
            ? {
                screeningResult: null,
                screeningStatus: "idle" as const,
                screeningProgress: null,
                screeningError: null,
                selectedConjunctionId: null,
                separationSeries: null,
                separationError: null,
                maneuverConfig: null,
                maneuverEvaluation: null,
                maneuverStatus: "idle" as const,
                maneuverError: null,
              }
            : {}),
        };
      });
    },

    setFilter(patch) {
      set((state) => {
        const filter = { ...state.filter, ...patch };
        const nonDefault =
          filter.searchQuery.trim().length > 0 ||
          filter.categories.length > 0 ||
          filter.region !== "all" ||
          filter.origin !== "all" ||
          filter.minAltitudeKm !== null ||
          filter.maxAltitudeKm !== null ||
          filter.minInclinationDeg !== null ||
          filter.maxInclinationDeg !== null ||
          filter.maxEccentricity !== null ||
          filter.minPeriodMinutes !== null ||
          filter.maxPeriodMinutes !== null;
        return {
          filter,
          activity: withActivity(state.activity, (activity) => ({
            ...activity,
            filtersUsed: activity.filtersUsed || nonDefault,
            regionsExplored:
              filter.region !== "all"
                ? [...activity.regionsExplored, filter.region]
                : activity.regionsExplored,
          })),
        };
      });
    },

    toggleCategoryFilter(category) {
      set((state) => {
        const exists = state.filter.categories.includes(category);
        const categories = exists
          ? state.filter.categories.filter((entry) => entry !== category)
          : [...state.filter.categories, category];
        return {
          filter: { ...state.filter, categories },
          activity: withActivity(state.activity, (activity) => ({
            ...activity,
            filtersUsed: activity.filtersUsed || categories.length > 0,
            categoriesExplored: exists
              ? activity.categoriesExplored
              : [...activity.categoriesExplored, category],
          })),
        };
      });
    },

    resetFilters() {
      set({ filter: defaultFilterState() });
    },

    toggleLayer(layer) {
      set((state) => ({
        layers: { ...state.layers, [layer]: !state.layers[layer] },
      }));
    },

    selectObject(id) {
      const state = get();
      if (id === null) {
        set({ selectedObjectId: null });
        return;
      }
      const object = allObjectsOf(state).find((entry) => entry.id === id);
      if (object === undefined) {
        set({ selectedObjectId: null });
        return;
      }
      const region = objectRegion(object);
      set((current) => ({
        selectedObjectId: id,
        activity: withActivity(current.activity, (activity) => ({
          ...activity,
          inspectedObjectIds: [...activity.inspectedObjectIds, object.id],
          categoriesExplored: [...activity.categoriesExplored, object.objectCategory],
          regionsExplored:
            region === "unclassified"
              ? activity.regionsExplored
              : [...activity.regionsExplored, region],
        })),
      }));
    },

    setCompareObjectId(id) {
      const state = get();
      if (id === null) {
        set({ compareObjectId: null });
        return;
      }
      if (!allObjectsOf(state).some((entry) => entry.id === id)) {
        set({ compareObjectId: null });
        return;
      }
      set({ compareObjectId: id });
    },

    markDensityAnalysisViewed() {
      set((state) => ({
        activity: withActivity(state.activity, (activity) => ({
          ...activity,
          densityAnalysisViewed: true,
        })),
      }));
    },

    markExplanationOpened(explanationId) {
      set((state) => ({
        activity: withActivity(state.activity, (activity) => ({
          ...activity,
          explanationsOpened: [...activity.explanationsOpened, explanationId],
        })),
      }));
    },

    toggleScreeningObject(id) {
      const state = get();
      if (!allObjectsOf(state).some((object) => object.id === id)) return;
      set((current) => ({
        screeningSelectedIds: current.screeningSelectedIds.includes(id)
          ? current.screeningSelectedIds.filter((entry) => entry !== id)
          : [...current.screeningSelectedIds, id],
        screeningError: null,
        screeningSelectionWarning: null,
      }));
    },

    setScreeningSelection(ids) {
      const state = get();
      const valid = new Set(allObjectsOf(state).map((object) => object.id));
      set({
        screeningSelectedIds: [...new Set(ids)].filter((id) => valid.has(id)),
        screeningError: null,
        screeningSelectionWarning: null,
      });
    },

    selectVisibleForScreening(maxObjects = 40) {
      const state = get();
      const visible = filterOrbitalObjects(allObjectsOf(state), state.filter);
      const limit = Math.max(2, Math.min(200, Math.floor(maxObjects)));
      const selected = visible.slice(0, limit).map((object) => object.id);
      set({
        screeningSelectedIds: selected,
        screeningError: null,
        screeningSelectionWarning:
          visible.length > limit
            ? `Selected the first ${selected.length} of ${visible.length} visible objects (deterministic list order). Narrow the filter to target a different group.`
            : null,
      });
    },

    clearScreeningSelection() {
      set({
        screeningSelectedIds: [],
        screeningSelectionWarning: null,
        screeningError: null,
      });
    },

    setScreeningIntervalHours(hours) {
      if (!Number.isFinite(hours)) return;
      set({ screeningIntervalHours: hours, screeningError: null });
    },

    setScreeningThresholdKm(km) {
      if (!Number.isFinite(km)) return;
      set({ screeningThresholdKm: km, screeningError: null });
    },

    setScreeningSampleStepSeconds(seconds) {
      if (!Number.isFinite(seconds)) return;
      set({ screeningSampleStepSeconds: seconds, screeningError: null });
    },

    setScreeningMaxPairs(pairs) {
      if (!Number.isFinite(pairs)) return;
      set({ screeningMaxPairs: pairs, screeningError: null });
    },

    async runConjunctionScreening() {
      const state = get();
      if (state.screeningStatus === "running") return;
      const objects = allObjectsOf(state);
      const startUnixSeconds = Math.floor(state.unixSeconds);
      const endUnixSeconds = startUnixSeconds + Math.round(state.screeningIntervalHours * 3_600);
      const request = {
        objectIds: state.screeningSelectedIds,
        startUnixSeconds,
        endUnixSeconds,
        thresholdKm: state.screeningThresholdKm,
        sampleStepSeconds: state.screeningSampleStepSeconds,
        maxPairs: state.screeningMaxPairs,
        computedAtUnixSeconds: nowUnixSeconds(),
      };
      const validation = validateScreeningRequest(request);
      if (!validation.valid) {
        set({ screeningError: validation.errors.join(" "), screeningStatus: "error" });
        return;
      }
      const token = ++screeningJobToken;
      set({
        screeningStatus: "running",
        screeningError: null,
        screeningResult: null,
        selectedConjunctionId: null,
        separationSeries: null,
        separationError: null,
        screeningReport: null,
        reportError: null,
        screeningProgress: {
          phase: "preparing",
          objectsTotal: request.objectIds.length,
          candidatePairs: 0,
          pairsProcessed: 0,
          conjunctionsFound: 0,
          currentPair: null,
          basicSamplesEvaluated: 0,
          batchIndex: 0,
        },
      });
      try {
        const result = await screenConjunctions(request, objects, {
          onProgress: (progress) => {
            if (token !== screeningJobToken) return;
            set({ screeningProgress: progress });
          },
          isCancelled: () => token !== screeningJobToken,
        });
        if (token !== screeningJobToken) return;
        const firstId = result.conjunctions[0]?.id ?? null;
        set((current) => ({
          screeningStatus: result.cancelled ? "cancelled" : "done",
          screeningResult: result,
          screeningProgress: {
            phase: result.cancelled ? "cancelled" : "done",
            objectsTotal: result.selectedObjectCount,
            candidatePairs: result.candidatePairCount,
            pairsProcessed: result.screenedPairCount,
            conjunctionsFound: result.conjunctions.length,
            currentPair: null,
            basicSamplesEvaluated: current.screeningProgress?.basicSamplesEvaluated ?? 0,
            batchIndex: 0,
          },
          selectedConjunctionId: firstId,
          separationSeries: null,
          separationError: null,
          maneuverConfig: null,
          maneuverEvaluation: null,
          maneuverStatus: "idle",
          maneuverError: null,
          activity: result.cancelled
            ? current.activity
            : withActivity(current.activity, (activity) => ({
                ...activity,
                screeningRuns: activity.screeningRuns + 1,
                conjunctionInspectedIds: firstId !== null
                  ? [...activity.conjunctionInspectedIds, firstId]
                  : activity.conjunctionInspectedIds,
              })),
        }));
      } catch (error) {
        if (token !== screeningJobToken) return;
        set({
          screeningStatus: "error",
          screeningError: error instanceof Error ? error.message : "Conjunction screening failed.",
          screeningResult: null,
        });
      }
    },

    cancelConjunctionScreening() {
      if (get().screeningStatus !== "running") return;
      screeningJobToken += 1;
      set((state) => ({
        screeningStatus: "cancelled",
        screeningProgress:
          state.screeningProgress === null
            ? null
            : { ...state.screeningProgress, phase: "cancelled", currentPair: null },
      }));
    },

    selectConjunction(id) {
      const state = get();
      if (id === null) {
        set({ selectedConjunctionId: null, separationSeries: null, separationError: null });
        return;
      }
      const record = state.screeningResult?.conjunctions.find((entry) => entry.id === id) ?? null;
      if (record === null) {
        set({ selectedConjunctionId: null, separationSeries: null, separationError: null });
        return;
      }
      set((current) => ({
        selectedConjunctionId: id,
        separationSeries: null,
        separationError: null,
        maneuverConfig:
          current.maneuverConfig?.conjunctionId === id ? current.maneuverConfig : null,
        maneuverEvaluation:
          current.maneuverConfig?.conjunctionId === id ? current.maneuverEvaluation : null,
        maneuverStatus:
          current.maneuverConfig?.conjunctionId === id ? current.maneuverStatus : "idle",
        maneuverError: current.maneuverConfig?.conjunctionId === id ? current.maneuverError : null,
        activity: withActivity(current.activity, (activity) => ({
          ...activity,
          conjunctionInspectedIds: [...activity.conjunctionInspectedIds, id],
        })),
      }));
    },

    computeSeparationSeriesForSelected(windowSeconds, points) {
      const state = get();
      const conjunction =
        state.selectedConjunctionId === null
          ? null
          : state.screeningResult?.conjunctions.find(
              (entry) => entry.id === state.selectedConjunctionId,
            ) ?? null;
      if (conjunction === null) {
        set({ separationError: "Select a reported conjunction before computing a separation series." });
        return;
      }
      const map = new Map(allObjectsOf(state).map((object) => [object.id, object]));
      try {
        const series = computeSeparationSeries({
          conjunction,
          objectsById: map,
          windowSeconds,
          points: points ?? DEFAULT_SEPARATION_SERIES_POINTS,
        });
        set((current) => ({
          separationSeries: series,
          separationError: null,
          activity: withActivity(current.activity, (activity) => ({
            ...activity,
            separationChartViewed: true,
          })),
        }));
      } catch (error) {
        set({
          separationSeries: null,
          separationError:
            error instanceof Error ? error.message : "Separation series calculation failed.",
        });
      }
    },

    generateScreeningReport() {
      const state = get();
      const result = state.screeningResult;
      if (result === null) {
        set({ reportError: "Run a conjunction screening before exporting a report." });
        return null;
      }
      try {
        const report = buildScreeningReportFromResult(result, nowUnixSeconds());
        set({ screeningReport: report, reportError: null });
        return report;
      } catch (error) {
        set({
          reportError: error instanceof Error ? error.message : "Screening report could not be built.",
        });
        return null;
      }
    },

    prepareManeuverForConjunction(conjunctionId, targetObjectId) {
      const state = get();
      const conjunction = state.screeningResult?.conjunctions.find((entry) => entry.id === conjunctionId);
      if (conjunction === undefined) {
        set({ maneuverError: "Select a reported conjunction before configuring a maneuver." });
        return;
      }
      const fallbackTarget = conjunction.first.objectId;
      const target = targetObjectId ?? fallbackTarget;
      if (target !== conjunction.first.objectId && target !== conjunction.second.objectId) {
        set({ maneuverError: "The maneuver target must be one of the two objects in the conjunction." });
        return;
      }
      const config = createDefaultManeuverConfig(conjunction, target);
      set({
        maneuverConfig: config,
        maneuverEvaluation: null,
        maneuverStatus: "idle",
        maneuverError: null,
      });
    },

    setManeuverTarget(targetObjectId) {
      const state = get();
      const conjunction = state.screeningResult?.conjunctions.find(
        (entry) => entry.id === state.selectedConjunctionId,
      );
      if (conjunction === undefined || state.maneuverConfig === null) {
        set({ maneuverError: "Prepare a maneuver from a conjunction first." });
        return;
      }
      if (targetObjectId !== conjunction.first.objectId && targetObjectId !== conjunction.second.objectId) {
        set({ maneuverError: "The maneuver target must be one of the two objects in the conjunction." });
        return;
      }
      set({
        maneuverConfig: { ...state.maneuverConfig, targetObjectId },
        maneuverEvaluation: null,
        maneuverStatus: "idle",
        maneuverError: null,
      });
    },

    updateManeuverConfig(patch) {
      const state = get();
      if (state.maneuverConfig === null) {
        set({ maneuverError: "Prepare a maneuver from a conjunction first." });
        return;
      }
      set({
        maneuverConfig: { ...state.maneuverConfig, ...patch },
        maneuverEvaluation: null,
        maneuverStatus: "idle",
        maneuverError: null,
      });
    },

    async evaluateManeuverForSelected() {
      const state = get();
      if (state.maneuverStatus === "evaluating") return;
      const conjunction = state.screeningResult?.conjunctions.find(
        (entry) => entry.id === state.selectedConjunctionId,
      );
      const config = state.maneuverConfig;
      if (conjunction === undefined || config === null) {
        set({ maneuverError: "Select a conjunction and prepare a maneuver configuration first." });
        return;
      }
      const objects = allObjectsOf(state);
      const target = objects.find((object) => object.id === config.targetObjectId);
      const otherId =
        conjunction.first.objectId === config.targetObjectId
          ? conjunction.second.objectId
          : conjunction.first.objectId;
      const other = objects.find((object) => object.id === otherId);
      if (target === undefined || other === undefined) {
        set({
          maneuverError: "The conjunction objects are no longer available in the workspace. Re-run screening.",
          maneuverStatus: "error",
        });
        return;
      }
      set({ maneuverStatus: "evaluating", maneuverError: null });
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      try {
        const evaluation = evaluateManeuver({
          conjunction,
          config,
          targetObject: target,
          otherObject: other,
          sampleStepSeconds: conjunction.sampleStepSeconds,
        });
        set((current) => ({
          maneuverEvaluation: evaluation,
          maneuverStatus: evaluation.status === "evaluated" ? "evaluated" : "rejected",
          maneuverError: evaluation.status === "evaluated" ? null : evaluation.rejectionReason,
          activity:
            evaluation.status === "evaluated"
              ? withActivity(current.activity, (activity) => ({
                  ...activity,
                  maneuverEvaluations: activity.maneuverEvaluations + 1,
                  maneuverImproved:
                    activity.maneuverImproved ||
                    (evaluation.missDistanceChangeMeters !== null &&
                      evaluation.missDistanceChangeMeters > 0),
                }))
              : current.activity,
        }));
      } catch (error) {
        set({
          maneuverStatus: "error",
          maneuverError: error instanceof Error ? error.message : "Maneuver evaluation failed.",
          maneuverEvaluation: null,
        });
      }
    },

    saveManeuverProposal() {
      const state = get();
      const evaluation = state.maneuverEvaluation;
      if (evaluation === null || evaluation.status !== "evaluated") {
        set({ maneuverError: "Only an evaluated maneuver can be saved as a proposal." });
        return;
      }
      const existingIndex = state.savedManeuverProposals.findIndex(
        (proposal) =>
          proposal.evaluation.id === evaluation.id &&
          proposal.evaluation.config.targetObjectId === evaluation.config.targetObjectId &&
          proposal.evaluation.config.maneuverTimeUnixSeconds === evaluation.config.maneuverTimeUnixSeconds &&
          proposal.evaluation.config.deltaVAlongTrackMps === evaluation.config.deltaVAlongTrackMps &&
          proposal.evaluation.config.deltaVRadialMps === evaluation.config.deltaVRadialMps &&
          proposal.evaluation.config.deltaVCrossTrackMps === evaluation.config.deltaVCrossTrackMps &&
          proposal.evaluation.config.deltaSemiMajorAxisKm === evaluation.config.deltaSemiMajorAxisKm &&
          proposal.evaluation.config.deltaEccentricity === evaluation.config.deltaEccentricity &&
          proposal.evaluation.config.deltaInclinationDeg === evaluation.config.deltaInclinationDeg,
      );
      const proposal: SavedManeuverProposal = {
        id: existingIndex >= 0 ? state.savedManeuverProposals[existingIndex]!.id : `saved-${evaluation.id}-${state.savedManeuverProposals.length + 1}`,
        savedAtUnixSeconds: nowUnixSeconds(),
        evaluation,
      };
      set((current) => ({
        savedManeuverProposals:
          existingIndex >= 0
            ? current.savedManeuverProposals.map((entry, index) =>
                index === existingIndex ? { ...entry, evaluation } : entry,
              )
            : [...current.savedManeuverProposals, proposal],
        selectedSavedProposalId: proposal.id,
        maneuverError: null,
        activity: withActivity(current.activity, (activity) => ({
          ...activity,
          maneuverSaved: true,
        })),
      }));
    },

    discardManeuverProposal() {
      set({
        maneuverConfig: null,
        maneuverEvaluation: null,
        maneuverStatus: "idle",
        maneuverError: null,
      });
    },

    selectSavedProposal(proposalId) {
      const state = get();
      if (proposalId === null) {
        set({ selectedSavedProposalId: null });
        return;
      }
      const proposal = state.savedManeuverProposals.find((entry) => entry.id === proposalId);
      if (proposal === undefined) {
        set({ selectedSavedProposalId: null });
        return;
      }
      set({
        selectedSavedProposalId: proposalId,
        maneuverConfig: { ...proposal.evaluation.config },
        maneuverEvaluation: proposal.evaluation,
        maneuverStatus: proposal.evaluation.status === "evaluated" ? "evaluated" : "rejected",
        maneuverError: proposal.evaluation.rejectionReason,
      });
    },

    deleteSavedProposal(proposalId) {
      set((state) => ({
        savedManeuverProposals: state.savedManeuverProposals.filter((entry) => entry.id !== proposalId),
        selectedSavedProposalId:
          state.selectedSavedProposalId === proposalId ? null : state.selectedSavedProposalId,
      }));
    },

    updateScenarioField(field, value) {
      set((state) => {
        const next = cloneScenarioInput(state.scenarioInput);
        if (field === "name") {
          next.name = typeof value === "string" ? value : next.name;
        } else if (typeof value === "number") {
          (next[field] as number) = value;
        }
        return {
          scenarioInput: next,
          scenarioRun: null,
          policyComparison: null,
          comparisonError: null,
          scenarioErrors: [],
          activity: withActivity(state.activity, (activity) => ({
            ...activity,
            scenarioAssumptionEdited: true,
          })),
        };
      });
    },

    updateScenarioDistribution(region, weight) {
      set((state) => {
        const next = cloneScenarioInput(state.scenarioInput);
        next.altitudeDistribution[region] = weight;
        return {
          scenarioInput: next,
          scenarioRun: null,
          policyComparison: null,
          comparisonError: null,
          scenarioErrors: [],
          activity: withActivity(state.activity, (activity) => ({
            ...activity,
            scenarioAssumptionEdited: true,
          })),
        };
      });
    },

    updateScenarioLifetime(region, lifetimeYears) {
      set((state) => {
        const next = cloneScenarioInput(state.scenarioInput);
        next.naturalLifetimeYears[region] = lifetimeYears;
        return {
          scenarioInput: next,
          scenarioRun: null,
          policyComparison: null,
          comparisonError: null,
          scenarioErrors: [],
          activity: withActivity(state.activity, (activity) => ({
            ...activity,
            scenarioAssumptionEdited: true,
          })),
        };
      });
    },

    updateScenarioRemoval(patch) {
      set((state) => {
        const next = cloneScenarioInput(state.scenarioInput);
        next.removal = { ...next.removal, ...patch };
        return {
          scenarioInput: next,
          scenarioRun: null,
          policyComparison: null,
          comparisonError: null,
          scenarioErrors: [],
          activity: withActivity(state.activity, (activity) => ({
            ...activity,
            scenarioAssumptionEdited: true,
          })),
        };
      });
    },

    applyPolicyPreset(policy) {
      set((state) => {
        const current = state.scenarioInput;
        const next = createPolicyScenarioInput({
          policy,
          baseline: current.baseline,
          baselineLabel: current.baselineLabel,
          baselineNote: current.baselineNote,
          durationYears: current.durationYears,
          naturalLifetimeYears: current.naturalLifetimeYears,
        });
        // Keep user baseline and duration; apply preset policy assumptions.
        return {
          scenarioInput: next,
          scenarioRun: null,
          scenarioErrors: [],
        };
      });
    },

    applyLoadedCatalogBaseline() {
      set((state) => {
        const built = buildPopulationCountsFromObjects(allObjectsOf(state));
        const next = cloneScenarioInput(state.scenarioInput);
        next.baseline = clonePopulationCounts(built.counts);
        next.baselineLabel = "REAL CATALOG COUNTS";
        next.baselineNote = `Counts computed from ${built.includedObjectCount} loaded object(s) (${state.realObjects.length} real catalog object(s), ${state.hypotheticalObjects.length + state.debrisFragmentObjects.length} hypothetical/fragment object(s)) at the time this baseline was set. ${
          built.notes.join(" ")
        } These are object counts in the loaded dataset, not a complete census of Earth orbit.`;
        return {
          scenarioInput: next,
          scenarioRun: null,
          policyComparison: null,
          comparisonError: null,
          scenarioErrors: [],
          activity: withActivity(state.activity, (activity) => ({
            ...activity,
            scenarioAssumptionEdited: true,
          })),
        };
      });
    },

    applyHypotheticalBaseline() {
      set((state) => {
        const next = cloneScenarioInput(state.scenarioInput);
        next.baseline = createHypotheticalBaselineCounts();
        next.baselineLabel = "SIMULATED HYPOTHETICAL BASELINE";
        next.baselineNote = HYPOTHETICAL_BASELINE_NOTE;
        return {
          scenarioInput: next,
          scenarioRun: null,
          policyComparison: null,
          comparisonError: null,
          scenarioErrors: [],
          activity: withActivity(state.activity, (activity) => ({
            ...activity,
            scenarioAssumptionEdited: true,
          })),
        };
      });
    },

    runScenario() {
      const state = get();
      const errors = validateSustainabilityScenarioInput(state.scenarioInput);
      if (errors.length > 0) {
        set({ scenarioErrors: errors, scenarioRun: null });
        return;
      }
      try {
        const run = runSustainabilityScenario(state.scenarioInput);
        set((current) => ({
          scenarioRun: run,
          scenarioErrors: [],
          activity: withActivity(current.activity, (activity) => ({
            ...activity,
            sustainabilityRuns: activity.sustainabilityRuns + 1,
          })),
        }));
      } catch (error) {
        set({
          scenarioErrors: [error instanceof Error ? error.message : "Sustainability scenario failed."],
          scenarioRun: null,
        });
      }
    },

    runPolicyComparison() {
      const state = get();
      const errors = validateSustainabilityScenarioInput(state.scenarioInput);
      if (errors.length > 0) {
        set({ comparisonError: errors.join(" "), policyComparison: null });
        return;
      }
      try {
        const { comparison } = runPolicyPresetComparison({
          baseline: state.scenarioInput.baseline,
          baselineLabel: state.scenarioInput.baselineLabel,
          baselineNote: state.scenarioInput.baselineNote,
          durationYears: state.scenarioInput.durationYears,
          naturalLifetimeYears: state.scenarioInput.naturalLifetimeYears,
        });
        set((current) => ({
          policyComparison: comparison,
          comparisonError: null,
          activity: withActivity(current.activity, (activity) => ({
            ...activity,
            policiesCompared: true,
          })),
        }));
      } catch (error) {
        set({
          comparisonError:
            error instanceof Error ? error.message : "Policy comparison could not be run.",
          policyComparison: null,
        });
      }
    },

    selectCleanupStrategy(strategyId) {
      set({
        cleanupStrategyId: strategyId,
        cleanupInput: buildCleanupScenarioInput(strategyId, {
          baseline: cleanupBaseline(),
          durationYears: CLEANUP_CHALLENGE.durationYears,
        }),
        cleanupErrors: [],
        cleanupEvaluation: null,
        cleanupError: null,
      });
    },

    updateCleanupField(field, value) {
      applyCleanupUpdate((current) => {
        const next = cloneScenarioInput(current);
        (next[field] as number) = value;
        return next;
      });
      set({ cleanupStrategyId: "custom" });
    },

    updateCleanupDistribution(region, weight) {
      applyCleanupUpdate((current) => {
        const next = cloneScenarioInput(current);
        next.altitudeDistribution[region] = weight;
        return next;
      });
      set({ cleanupStrategyId: "custom" });
    },

    updateCleanupRemoval(patch) {
      applyCleanupUpdate((current) => {
        const next = cloneScenarioInput(current);
        next.removal = { ...next.removal, ...patch };
        return next;
      });
      set({ cleanupStrategyId: "custom" });
    },

    runCleanupChallenge() {
      const state = get();
      const errors = validateSustainabilityScenarioInput(state.cleanupInput);
      if (errors.length > 0) {
        set({ cleanupErrors: errors, cleanupEvaluation: null, cleanupError: null });
        return;
      }
      try {
        const evaluation = evaluateCleanupChallenge({
          scenarioInput: state.cleanupInput,
          strategyName: cleanupStrategyLabel(state.cleanupStrategyId),
        });
        set((current) => ({
          cleanupEvaluation: evaluation,
          cleanupErrors: [],
          cleanupError: null,
          activity: withActivity(current.activity, (activity) => ({
            ...activity,
            cleanupEvaluated: true,
            sustainabilityRuns: activity.sustainabilityRuns + 1,
          })),
        }));
      } catch (error) {
        set({
          cleanupEvaluation: null,
          cleanupError:
            error instanceof Error ? error.message : "Clean-up challenge evaluation failed.",
        });
      }
    },

    resetActivity() {
      set({ activity: createEmptySustainabilityActivity() });
    },

    experimentProgress(experimentId) {
      return evaluateSustainabilityExperiment(experimentId, get().activity);
    },
  };
});

export function allOrbitalObjects(state: SustainabilityStoreState): OrbitalObject[] {
  return allObjectsOf(state);
}

export function baseOrbitalObjects(state: SustainabilityStoreState): OrbitalObject[] {
  return baseObjectsOf(state);
}

export function regionShortLabelFor(regionId: OrbitalRegionId): string {
  return regionId === "unclassified" ? "Unclassified" : regionShortLabel(regionId);
}

export function objectById(
  state: SustainabilityStoreState,
  id: string | null,
): OrbitalObject | null {
  if (id === null) return null;
  return allObjectsOf(state).find((object) => object.id === id) ?? null;
}

export function selectedConjunctionFromState(
  state: SustainabilityStoreState,
): ConjunctionRecord | null {
  if (state.selectedConjunctionId === null || state.screeningResult === null) return null;
  return (
    state.screeningResult.conjunctions.find(
      (record) => record.id === state.selectedConjunctionId,
    ) ?? null
  );
}
