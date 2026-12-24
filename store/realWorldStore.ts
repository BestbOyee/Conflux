/**
 * Real-World Space workspace store.
 *
 * Independent of the default simulation store and design store: playback time,
 * observer, passes, comparison and Digital Twin state live here. Digital Twin
 * Mode owns a separate DigitalTwinManager instance; catalog records are never
 * modified by simulations.
 */

import { create } from "zustand";
import { useDesignStore } from "@/store/designStore";
import {
  createBrowserLocalStorageAdapter,
  createDefaultStorageAdapter,
  type StorageAdapter,
} from "@/lib/storage/storageAdapter";
import { StorageCatalogCache } from "@/lib/real-world/ingestion/CatalogCache";
import {
  CATALOG_CACHE_TTL_SECONDS,
  loadRealWorldCatalog,
  loadCatalogFromTleImport,
} from "@/lib/real-world/ingestion/DataIngestionService";
import { compareRealWorldWithCustom, compareRealWorldWithSavedDesign } from "@/lib/real-world/comparison/RealWorldComparison";
import { evaluateDataFreshness } from "@/lib/real-world/provenance/DataFreshness";
import { predictPasses } from "@/lib/real-world/tracking/PassPredictor";
import { OBSERVER_PRESETS } from "@/lib/real-world/tracking/ObserverGeometry";
import {
  DEFAULT_DIGITAL_TWIN_ASSUMPTIONS,
  sanitizeDigitalTwinAssumptions,
} from "@/lib/real-world/digital-twin/AssumptionRegistry";
import { DigitalTwinManager } from "@/lib/real-world/digital-twin/DigitalTwinManager";
import {
  createEmptyRealWorldActivity,
  evaluateRealWorldExperiment,
} from "@/lib/real-world/experiments/realWorldExperiments";
import { REAL_WORLD_INTRO_STORAGE_KEY } from "@/lib/real-world/intro/realWorldIntro";
import { BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX } from "@/lib/real-world/data-sources/bundledSnapshot";
import type {
  CatalogDelivery,
  CatalogLoadResult,
  CustomOrbitalConfiguration,
  DataFreshnessInfo,
  DigitalTwinAssumptions,
  DigitalTwinConfig,
  DigitalTwinGroundStationInput,
  DigitalTwinSnapshot,
  ObserverLocation,
  OrbitClassification,
  PassPredictionResult,
  RealSatelliteCategory,
  RealSatelliteRecord,
  RealWorldActivity,
  RealWorldComparisonResult,
  RealWorldDataSourceId,
  RealWorldExperimentId,
  RealWorldExperimentProgress,
  SatelliteCatalog,
} from "@/types/realWorld";
import type { CatalogQuery, CatalogSortKey, SortDirection } from "@/lib/real-world/catalog/CatalogSearch";
import { queryCatalogRecords } from "@/lib/real-world/catalog/CatalogSearch";

export type RealWorldTab =
  | "catalog"
  | "passes"
  | "compare"
  | "twin"
  | "analytics"
  | "experiments"
  | "source";

type NetworkSource = Extract<RealWorldDataSourceId, "celestrak" | "spacetrack" | "bundled-snapshot">;

export interface RealWorldStoreState {
  catalog: SatelliteCatalog | null;
  catalogStatus: "idle" | "loading" | "ready" | "error";
  catalogDelivery: CatalogDelivery | null;
  catalogDegraded: boolean;
  catalogMessage: string;
  catalogErrors: string[];
  catalogSourceId: NetworkSource;
  catalogLastAttemptUnix: number | null;
  catalogLastSuccessUnix: number | null;

  selectedSatelliteId: string | null;
  activeTab: RealWorldTab;
  searchQuery: string;
  categoryFilter: RealSatelliteCategory | "all";
  orbitClassFilter: OrbitClassification | "all";
  sortBy: CatalogSortKey;
  sortDirection: SortDirection;

  unixSeconds: number;
  playbackRunning: boolean;
  playbackSpeed: number;
  followSelected: boolean;

  observer: ObserverLocation;
  passSearchHours: number;
  passMinElevationDeg: number;
  passResult: PassPredictionResult | null;
  passError: string | null;

  compareRealIds: string[];
  comparisonTargetKind: "saved-design" | "custom";
  selectedDesignId: string | null;
  customConfig: CustomOrbitalConfiguration;
  comparisonResult: RealWorldComparisonResult | null;
  comparisonError: string | null;
  analyticsHighlightedIds: string[];

  twinSelectedRealIds: string[];
  twinAssumptions: DigitalTwinAssumptions;
  twinStationPresetIds: string[];
  twinError: string | null;
  twinActionMessage: string;
  twinSnapshot: DigitalTwinSnapshot | null;
  twinLoaded: boolean;

  activity: RealWorldActivity;
  introOpen: boolean;
  introStep: number;

  loadCatalog(options?: { forceRefresh?: boolean; sourceId?: NetworkSource }): Promise<void>;
  importTle(text: string, defaultCategory: RealSatelliteCategory): void;
  setActiveTab(tab: RealWorldTab): void;
  selectSatellite(id: string | null): void;
  setSearchQuery(query: string): void;
  setCategoryFilter(category: RealSatelliteCategory | "all"): void;
  setOrbitClassFilter(orbitClass: OrbitClassification | "all"): void;
  setSort(sortBy: CatalogSortKey, sortDirection?: SortDirection): void;
  resetCatalogQuery(): void;

  tickPlayback(realDeltaSeconds: number): void;
  togglePlayback(): void;
  setPlaybackRunning(running: boolean): void;
  setPlaybackSpeed(speed: number): void;
  setUnixSeconds(unixSeconds: number): void;
  stepUnixSeconds(deltaSeconds: number): void;
  resetTimeToNow(): void;
  setFollowSelected(follow: boolean): void;

  setObserver(observer: ObserverLocation): void;
  setPassSearchHours(hours: number): void;
  setPassMinElevationDeg(deg: number): void;
  predictPassesForSelected(): void;

  toggleCompareRealId(id: string): void;
  setCompareRealIds(ids: string[]): void;
  setComparisonTargetKind(kind: "saved-design" | "custom"): void;
  setSelectedDesignId(id: string | null): void;
  setCustomConfig(partial: Partial<CustomOrbitalConfiguration>): void;
  runComparison(): void;
  setAnalyticsHighlightedIds(ids: string[]): void;

  toggleTwinRealId(id: string): void;
  setTwinSelection(ids: string[]): void;
  updateTwinAssumption(key: keyof DigitalTwinAssumptions, value: DigitalTwinAssumptions[keyof DigitalTwinAssumptions]): void;
  resetTwinAssumptions(): void;
  toggleTwinStationPreset(presetId: string): void;
  loadDigitalTwin(): void;
  twinStepOnce(): void;
  twinToggleClock(): void;
  twinSetSpeed(speed: number): void;
  twinReset(): void;
  twinDisableSatellite(id: string): void;
  twinRestoreSatellite(id: string): void;
  twinDisableStation(id: string): void;
  twinEnableStation(id: string): void;

  resetActivity(): void;
  openIntro(step?: number): void;
  closeIntro(): void;
  setIntroStep(step: number): void;
  hydrateIntro(): void;
  experimentProgress(experimentId: RealWorldExperimentId): RealWorldExperimentProgress;
}

let twinManager: DigitalTwinManager | null = null;
let cachedStorage: StorageAdapter | null = null;

function getStorage(): StorageAdapter {
  if (cachedStorage === null) {
    cachedStorage = typeof window === "undefined" ? createDefaultStorageAdapter() : createBrowserLocalStorageAdapter() ?? createDefaultStorageAdapter();
  }
  return cachedStorage;
}

function getBrowserCatalogCache(): StorageCatalogCache | null {
  if (typeof window === "undefined") return null;
  return new StorageCatalogCache(getStorage());
}

function nowUnixSeconds(): number {
  return Math.floor(Date.now() / 1_000);
}

function updateRecordFreshnessAtCatalogMode(
  catalog: SatelliteCatalog,
  dataMode: SatelliteCatalog["dataMode"],
  atUnixSeconds: number,
): SatelliteCatalog {
  const records = catalog.records.map((record) => ({
    ...record,
    source: { ...record.source, dataMode },
    freshness: evaluateDataFreshness({
      sourceEpochUnixSeconds: record.source.sourceEpochUnixSeconds,
      retrievedAtUnixSeconds: record.source.retrievedAtUnixSeconds,
      atUnixSeconds,
      dataMode,
    }),
  }));
  const oldestEpoch =
    records.length > 0 ? Math.min(...records.map((record) => record.elements.epochUnixSeconds)) : null;
  return {
    ...catalog,
    dataMode,
    records,
    freshness: evaluateDataFreshness({
      sourceEpochUnixSeconds: oldestEpoch,
      retrievedAtUnixSeconds: catalog.retrievedAtUnixSeconds,
      atUnixSeconds,
      dataMode,
    }),
  };
}

function defaultSelectedId(catalog: SatelliteCatalog): string | null {
  const iss = catalog.records.find((record) => record.noradCatalogId === 25544);
  return iss?.id ?? catalog.records[0]?.id ?? null;
}

function buildCatalogQuery(state: Pick<RealWorldStoreState, "searchQuery" | "categoryFilter" | "orbitClassFilter" | "sortBy" | "sortDirection">): CatalogQuery {
  return {
    searchQuery: state.searchQuery,
    category: state.categoryFilter,
    orbitClass: state.orbitClassFilter,
    sortBy: state.sortBy,
    sortDirection: state.sortDirection,
  };
}

function withActivity(
  activity: RealWorldActivity,
  updater: (current: RealWorldActivity) => RealWorldActivity,
): RealWorldActivity {
  const next = updater(activity);
  return {
    inspectedNoradIds: [...new Set(next.inspectedNoradIds)],
    categoriesExplored: [...new Set(next.categoriesExplored)],
    searched: next.searched,
    filtered: next.filtered,
    passPredictedFor: [...new Set(next.passPredictedFor)],
    comparedRealIds: [...new Set(next.comparedRealIds)],
    comparedDesign: next.comparedDesign,
    comparedCustom: next.comparedCustom,
    twinLoaded: next.twinLoaded,
    twinDisableCount: next.twinDisableCount,
    twinRestoreCount: next.twinRestoreCount,
    twinStepCount: next.twinStepCount,
  };
}

function sanitizeNetworkSource(value: unknown): NetworkSource {
  return value === "spacetrack" || value === "bundled-snapshot" ? value : "celestrak";
}

async function fetchCatalogApiResult(
  sourceId: NetworkSource,
  forceRefresh: boolean,
): Promise<CatalogLoadResult> {
  const response = await fetch(
    `/api/real-world/catalog?source=${encodeURIComponent(sourceId)}${forceRefresh ? "&refresh=1" : ""}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );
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

function twinStationInputsForPresetIds(presetIds: readonly string[]): DigitalTwinGroundStationInput[] {
  const inputs: DigitalTwinGroundStationInput[] = [];
  for (const presetId of presetIds) {
    const preset = OBSERVER_PRESETS.find((item) => item.id === presetId);
    if (preset === undefined) continue;
    inputs.push({
      id: `twin-gs-${preset.id.replace(/^observer-/, "")}`,
      name: `${preset.name.replace(/ \(illustrative\)$/, "")} (hypothetical twin station)`,
      latitudeDeg: preset.latitudeDeg,
      longitudeDeg: preset.longitudeDeg,
      altitudeMeters: preset.altitudeMeters,
    });
  }
  return inputs;
}

function setCatalogStateFromResult(
  result: CatalogLoadResult,
  extra: { failedRefresh?: boolean } = {},
): Partial<RealWorldStoreState> {
  const now = nowUnixSeconds();
  const catalog = result.catalog;
  const selectedId = defaultSelectedId(catalog);
  const failed = extra.failedRefresh ?? false;
  return {
    catalog,
    catalogStatus: "ready",
    catalogDelivery: result.delivery,
    catalogDegraded: failed || result.degraded,
    catalogMessage: result.message,
    catalogErrors: result.errors,
    catalogLastSuccessUnix: result.delivery === "network" ? now : result.delivery === "import" ? now : null,
    catalogLastAttemptUnix: now,
    selectedSatelliteId: selectedId,
    passResult: null,
    passError: null,
    comparisonResult: null,
    comparisonError: null,
    analyticsHighlightedIds: [],
    twinSelectedRealIds: catalog.records.slice(0, 6).map((record) => record.id),
    twinError: null,
    twinLoaded: false,
    twinSnapshot: null,
    activity: createEmptyRealWorldActivity(),
  };
}

export const useRealWorldStore = create<RealWorldStoreState>()((set, get) => ({
  catalog: null,
  catalogStatus: "idle",
  catalogDelivery: null,
  catalogDegraded: false,
  catalogMessage: "",
  catalogErrors: [],
  catalogSourceId: "celestrak",
  catalogLastAttemptUnix: null,
  catalogLastSuccessUnix: null,

  selectedSatelliteId: null,
  activeTab: "catalog",
  searchQuery: "",
  categoryFilter: "all",
  orbitClassFilter: "all",
  sortBy: "name",
  sortDirection: "asc",

  // Deterministic initial time keeps server and client markup identical during
  // hydration. The workspace effect switches to the system clock after mount.
  unixSeconds: BUNDLED_SNAPSHOT_RETRIEVED_AT_UNIX,
  playbackRunning: false,
  playbackSpeed: 1,
  followSelected: false,

  observer: { ...OBSERVER_PRESETS[0]! },
  passSearchHours: 24,
  passMinElevationDeg: 10,
  passResult: null,
  passError: null,

  compareRealIds: [],
  comparisonTargetKind: "saved-design",
  selectedDesignId: null,
  customConfig: {
    id: "custom-1",
    name: "Custom circular constellation",
    satelliteCount: 6,
    altitudeKm: 1_200,
    inclinationDeg: 60,
    raanDeg: 0,
  },
  comparisonResult: null,
  comparisonError: null,
  analyticsHighlightedIds: [],

  twinSelectedRealIds: [],
  twinAssumptions: { ...DEFAULT_DIGITAL_TWIN_ASSUMPTIONS },
  twinStationPresetIds: ["observer-london", "observer-new-york", "observer-singapore"],
  twinError: null,
  twinActionMessage: "",
  twinSnapshot: null,
  twinLoaded: false,

  activity: createEmptyRealWorldActivity(),
  introOpen: false,
  introStep: 0,

  async loadCatalog(options = {}) {
    const sourceId = sanitizeNetworkSource(options.sourceId ?? get().catalogSourceId);
    const forceRefresh = options.forceRefresh ?? false;
    const now = nowUnixSeconds();
    const browserCache = getBrowserCatalogCache();
    const currentCatalog = get().catalog;
    set((state) => ({
      catalogStatus: currentCatalog === null ? "loading" : state.catalogStatus,
      catalogSourceId: sourceId,
      catalogLastAttemptUnix: now,
      catalogMessage: currentCatalog === null ? "Loading real-world catalog…" : "Refreshing catalog…",
    }));

    // Reuse a fresh browser cache without making a request.
    if (!forceRefresh && browserCache !== null) {
      const envelope = browserCache.read();
      if (
        envelope !== null &&
        envelope.catalog.source.id === sourceId &&
        now - envelope.savedAtUnixSeconds <= CATALOG_CACHE_TTL_SECONDS
      ) {
        const catalog = updateRecordFreshnessAtCatalogMode(envelope.catalog, "cached", now);
        set({
          ...setCatalogStateFromResult(
            {
              catalog,
              delivery: "cache",
              degraded: false,
              message: `Using browser-cached ${catalog.source.name} data retrieved at ${catalog.retrievalTimestampIso}. Not freshly retrieved.`,
              errors: [],
            },
          ),
          catalogLastSuccessUnix: null,
          comparisonTargetKind: "saved-design",
        });
        return;
      }
    }

    const staleEnvelope =
      browserCache !== null && browserCache.read()?.catalog.source.id === sourceId ? browserCache.read() : null;

    try {
      const result = await fetchCatalogApiResult(sourceId, forceRefresh);
      if (
        result.delivery === "bundled-fallback" &&
        result.degraded &&
        staleEnvelope !== null &&
        browserCache !== null
      ) {
        // A failed live refresh should prefer previously cached real data over
        // the older bundled snapshot, and must clearly label it as cached.
        const catalog = updateRecordFreshnessAtCatalogMode(staleEnvelope.catalog, "cached", nowUnixSeconds());
        set({
          ...setCatalogStateFromResult(
            {
              catalog,
              delivery: "cache",
              degraded: true,
              message: `Live refresh failed. Showing cached data retrieved at ${staleEnvelope.catalog.retrievalTimestampIso}. This is not a fresh update. ${result.message}`,
              errors: result.errors,
            },
            { failedRefresh: true },
          ),
        });
        return;
      }
      if (result.delivery === "network" && browserCache !== null) {
        browserCache.write(result.catalog, nowUnixSeconds());
      }
      set(setCatalogStateFromResult(result, { failedRefresh: result.degraded }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown catalog request error.";
      if (staleEnvelope !== null && browserCache !== null) {
        const catalog = updateRecordFreshnessAtCatalogMode(staleEnvelope.catalog, "cached", nowUnixSeconds());
        set(
          setCatalogStateFromResult(
            {
              catalog,
              delivery: "cache",
              degraded: true,
              message: `Could not reach the catalog API. Showing cached data retrieved at ${staleEnvelope.catalog.retrievalTimestampIso}. Not a fresh update.`,
              errors: [message],
            },
            { failedRefresh: true },
          ),
        );
        return;
      }
      try {
        // API unavailable and no browser cache: use the bundled offline snapshot directly.
        const fallback = await loadRealWorldCatalog({ sourceId: "bundled-snapshot" });
        set(
          setCatalogStateFromResult(
            {
              ...fallback,
              degraded: true,
              message: `Catalog API unavailable (${message}). ${fallback.message}`,
              errors: [message],
            },
            { failedRefresh: true },
          ),
        );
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

  importTle(text, defaultCategory) {
    const result = loadCatalogFromTleImport({
      text,
      defaultCategory,
      nowUnixSeconds: nowUnixSeconds(),
    });
    if (result.catalog.records.length === 0) {
      set({
        catalogErrors: result.errors.length > 0 ? result.errors : [result.message],
        catalogMessage: "No valid TLE records were imported. Check TLE lines, checksums and catalog numbers.",
      });
      return;
    }
    set(setCatalogStateFromResult(result));
  },

  setActiveTab(tab) {
    set({ activeTab: tab });
  },

  selectSatellite(id) {
    const state = get();
    const record = state.catalog?.records.find((item) => item.id === id) ?? null;
    set({
      selectedSatelliteId: id,
      passResult: null,
      passError: null,
      activity: record === null
        ? state.activity
        : withActivity(state.activity, (activity) => ({
            ...activity,
            inspectedNoradIds: [...activity.inspectedNoradIds, record.noradCatalogId],
            categoriesExplored: [...activity.categoriesExplored, record.category],
          })),
    });
  },

  setSearchQuery(query) {
    set((state) => ({
      searchQuery: query,
      activity: query.trim().length > 0
        ? withActivity(state.activity, (activity) => ({ ...activity, searched: true }))
        : state.activity,
    }));
  },

  setCategoryFilter(category) {
    set((state) => ({
      categoryFilter: category,
      activity:
        category !== "all"
          ? withActivity(state.activity, (activity) => ({
              ...activity,
              filtered: true,
              categoriesExplored: [...activity.categoriesExplored, category],
            }))
          : state.activity,
    }));
  },

  setOrbitClassFilter(orbitClass) {
    set((state) => ({
      orbitClassFilter: orbitClass,
      activity: orbitClass !== "all" ? withActivity(state.activity, (activity) => ({ ...activity, filtered: true })) : state.activity,
    }));
  },

  setSort(sortBy, sortDirection) {
    set((state) => ({
      sortBy,
      sortDirection: sortDirection ?? (state.sortBy === sortBy ? (state.sortDirection === "asc" ? "desc" : "asc") : "asc"),
    }));
  },

  resetCatalogQuery() {
    set({ searchQuery: "", categoryFilter: "all", orbitClassFilter: "all", sortBy: "name", sortDirection: "asc" });
  },

  tickPlayback(realDeltaSeconds) {
    if (!Number.isFinite(realDeltaSeconds) || realDeltaSeconds <= 0) return;
    const state = get();
    if (!state.playbackRunning && !(state.twinSnapshot?.clockRunning ?? false)) return;
    const cappedDelta = Math.min(realDeltaSeconds, 0.5);
    const next: Partial<RealWorldStoreState> = {};
    if (state.playbackRunning) {
      next.unixSeconds = state.unixSeconds + cappedDelta * state.playbackSpeed;
    }
    if (twinManager !== null && state.twinSnapshot?.clockRunning === true) {
      const twinResult = twinManager.run(cappedDelta);
      next.twinSnapshot = twinResult.snapshot;
      if (twinResult.stepsExecuted > 0) {
        next.activity = withActivity(state.activity, (activity) => ({
          ...activity,
          twinStepCount: activity.twinStepCount + twinResult.stepsExecuted,
        }));
      }
    }
    set(next);
  },

  togglePlayback() {
    set((state) => ({ playbackRunning: !state.playbackRunning }));
  },

  setPlaybackRunning(running) {
    set({ playbackRunning: running });
  },

  setPlaybackSpeed(speed) {
    if (!Number.isFinite(speed) || speed <= 0 || speed > 1_000_000) return;
    set({ playbackSpeed: speed });
  },

  setUnixSeconds(unixSeconds) {
    if (!Number.isFinite(unixSeconds)) return;
    set({ unixSeconds, passResult: null, passError: null });
  },

  stepUnixSeconds(deltaSeconds) {
    if (!Number.isFinite(deltaSeconds)) return;
    set((state) => ({ unixSeconds: state.unixSeconds + deltaSeconds, passResult: null, passError: null }));
  },

  resetTimeToNow() {
    set({ unixSeconds: nowUnixSeconds(), passResult: null, passError: null });
  },

  setFollowSelected(follow) {
    set({ followSelected: follow });
  },

  setObserver(observer) {
    set({ observer: { ...observer }, passResult: null, passError: null });
  },

  setPassSearchHours(hours) {
    if (!Number.isFinite(hours)) return;
    set({ passSearchHours: Math.min(168, Math.max(1, hours)), passResult: null, passError: null });
  },

  setPassMinElevationDeg(deg) {
    if (!Number.isFinite(deg)) return;
    set({ passMinElevationDeg: Math.min(90, Math.max(0, deg)), passResult: null, passError: null });
  },

  predictPassesForSelected() {
    const state = get();
    const record = state.catalog?.records.find((item) => item.id === state.selectedSatelliteId) ?? null;
    if (record === null) {
      set({ passResult: null, passError: "Select a satellite before predicting passes." });
      return;
    }
    try {
      const result = predictPasses(record, state.observer, {
        startUnixSeconds: Math.floor(state.unixSeconds),
        searchHours: state.passSearchHours,
        maxPasses: 8,
        sampleStepSeconds: 30,
        minimumElevationDeg: state.passMinElevationDeg,
      });
      set((current) => ({
        passResult: result,
        passError: null,
        activity: withActivity(current.activity, (activity) => ({
          ...activity,
          inspectedNoradIds: [...activity.inspectedNoradIds, record.noradCatalogId],
          categoriesExplored: [...activity.categoriesExplored, record.category],
          passPredictedFor: [...activity.passPredictedFor, record.noradCatalogId],
        })),
      }));
    } catch (error) {
      set({
        passResult: null,
        passError: error instanceof Error ? error.message : "Pass prediction failed.",
      });
    }
  },

  toggleCompareRealId(id) {
    set((state) => {
      const exists = state.compareRealIds.includes(id);
      const next = exists ? state.compareRealIds.filter((item) => item !== id) : [...state.compareRealIds, id];
      return {
        compareRealIds: next,
        comparisonResult: null,
        comparisonError: null,
        activity: exists
          ? state.activity
          : withActivity(state.activity, (activity) => ({
              ...activity,
              comparedRealIds: [...activity.comparedRealIds, id],
            })),
      };
    });
  },

  setCompareRealIds(ids) {
    set((state) => ({
      compareRealIds: [...new Set(ids)],
      comparisonResult: null,
      comparisonError: null,
      activity: withActivity(state.activity, (activity) => ({
        ...activity,
        comparedRealIds: [...activity.comparedRealIds, ...ids],
      })),
    }));
  },

  setComparisonTargetKind(kind) {
    set({ comparisonTargetKind: kind, comparisonResult: null, comparisonError: null });
  },

  setSelectedDesignId(id) {
    set({ selectedDesignId: id, comparisonResult: null, comparisonError: null });
  },

  setCustomConfig(partial) {
    set((state) => ({
      customConfig: { ...state.customConfig, ...partial },
      comparisonResult: null,
      comparisonError: null,
    }));
  },

  setAnalyticsHighlightedIds(ids) {
    const catalog = get().catalog;
    const valid = new Set(catalog?.records.map((record) => record.id) ?? []);
    set({ analyticsHighlightedIds: [...new Set(ids)].filter((id) => valid.has(id)) });
  },

  runComparison() {
    const state = get();
    const catalog = state.catalog;
    if (catalog === null || catalog.records.length === 0) {
      set({ comparisonError: "Load a real-world catalog before comparing." });
      return;
    }
    const recordById = new Map(catalog.records.map((record) => [record.id, record]));
    const requestedIds = state.compareRealIds.length > 0
      ? state.compareRealIds
      : state.selectedSatelliteId !== null
        ? [state.selectedSatelliteId]
        : [];
    const records = requestedIds
      .map((id) => recordById.get(id))
      .filter((record): record is RealSatelliteRecord => record !== undefined);
    if (records.length === 0) {
      set({ comparisonError: "Select at least one real satellite for the comparison group." });
      return;
    }
    const group = {
      id: "real-world-selection",
      name: records.length === 1 ? records[0]!.name : `${records.length} selected real satellites`,
      records,
    };
    const comparisonTimeUnixSeconds = Math.floor(state.unixSeconds);
    try {
      if (state.comparisonTargetKind === "saved-design") {
        const designs = useDesignStore.getState().designs;
        const design =
          designs.find((item) => item.id === state.selectedDesignId) ?? designs[0] ?? null;
        if (design === null) {
          set({
            comparisonError:
              "No saved CONFLUX design is available. Save a design in the Engineering Design Laboratory or switch the comparison target to a custom configuration.",
          });
          return;
        }
        const result = compareRealWorldWithSavedDesign(group, design, comparisonTimeUnixSeconds);
        set((current) => ({
          comparisonResult: result,
          comparisonError: null,
          selectedDesignId: design.id,
          activity: withActivity(current.activity, (activity) => ({
            ...activity,
            comparedRealIds: [...activity.comparedRealIds, ...records.map((record) => record.id)],
            comparedDesign: true,
          })),
        }));
      } else {
        const result = compareRealWorldWithCustom(group, state.customConfig, comparisonTimeUnixSeconds);
        set((current) => ({
          comparisonResult: result,
          comparisonError: null,
          activity: withActivity(current.activity, (activity) => ({
            ...activity,
            comparedRealIds: [...activity.comparedRealIds, ...records.map((record) => record.id)],
            comparedCustom: true,
          })),
        }));
      }
    } catch (error) {
      set({
        comparisonResult: null,
        comparisonError: error instanceof Error ? error.message : "Comparison failed.",
      });
    }
  },

  toggleTwinRealId(id) {
    set((state) => ({
      twinSelectedRealIds: state.twinSelectedRealIds.includes(id)
        ? state.twinSelectedRealIds.filter((item) => item !== id)
        : [...state.twinSelectedRealIds, id],
      twinError: null,
    }));
  },

  setTwinSelection(ids) {
    set({ twinSelectedRealIds: [...new Set(ids)], twinError: null });
  },

  updateTwinAssumption(key, value) {
    set((state) => ({
      twinAssumptions: sanitizeDigitalTwinAssumptions({ ...state.twinAssumptions, [key]: value }),
      twinError: null,
      twinActionMessage: "",
    }));
  },

  resetTwinAssumptions() {
    set({ twinAssumptions: { ...DEFAULT_DIGITAL_TWIN_ASSUMPTIONS }, twinError: null });
  },

  toggleTwinStationPreset(presetId) {
    set((state) => ({
      twinStationPresetIds: state.twinStationPresetIds.includes(presetId)
        ? state.twinStationPresetIds.filter((item) => item !== presetId)
        : [...state.twinStationPresetIds, presetId],
      twinError: null,
    }));
  },

  loadDigitalTwin() {
    const state = get();
    const catalog = state.catalog;
    if (catalog === null || catalog.records.length === 0) {
      set({ twinError: "Load a real-world catalog before creating a Digital Twin." });
      return;
    }
    let ids = state.twinSelectedRealIds;
    if (ids.length === 0) {
      ids = state.compareRealIds.length > 0
        ? state.compareRealIds
        : state.selectedSatelliteId !== null
          ? [state.selectedSatelliteId]
          : [];
    }
    if (ids.length === 0) {
      set({ twinError: "Select at least one real satellite for Digital Twin Mode." });
      return;
    }
    const config: DigitalTwinConfig = {
      name: "Real-World Digital Twin",
      realSatelliteIds: ids,
      groundStations: twinStationInputsForPresetIds(state.twinStationPresetIds),
      assumptions: { ...state.twinAssumptions },
      epochUnixSeconds: Math.floor(state.unixSeconds),
      fixedStepSeconds: 1,
    };
    try {
      twinManager = new DigitalTwinManager(catalog.records);
      const snapshot = twinManager.load(config);
      set((current) => ({
        twinSnapshot: snapshot,
        twinLoaded: true,
        twinError: null,
        twinActionMessage: `Digital Twin loaded with ${snapshot.satellites.length} real satellite geometry model(s) and ${snapshot.groundStationIds.length} hypothetical ground station(s).`,
        activity: withActivity(current.activity, (activity) => ({
          ...activity,
          twinLoaded: true,
        })),
      }));
    } catch (error) {
      twinManager = null;
      set({
        twinSnapshot: null,
        twinLoaded: false,
        twinError: error instanceof Error ? error.message : "Digital Twin could not be loaded.",
      });
    }
  },

  twinStepOnce() {
    if (twinManager === null) {
      set({ twinError: "Load a Digital Twin first." });
      return;
    }
    try {
      const result = twinManager.stepOnce();
      set((state) => ({
        twinSnapshot: result.snapshot,
        twinActionMessage: `Stepped 1 simulation second. Total steps: ${result.snapshot.activity.stepsRun}.`,
        twinError: null,
        activity: withActivity(state.activity, (activity) => ({
          ...activity,
          twinStepCount: activity.twinStepCount + result.stepsExecuted,
        })),
      }));
    } catch (error) {
      set({ twinError: error instanceof Error ? error.message : "Digital Twin step failed." });
    }
  },

  twinToggleClock() {
    if (twinManager === null) {
      set({ twinError: "Load a Digital Twin first." });
      return;
    }
    set({ twinSnapshot: twinManager.toggleClock(), twinError: null });
  },

  twinSetSpeed(speed) {
    if (twinManager === null) return;
    if (!Number.isFinite(speed) || speed <= 0) return;
    set({ twinSnapshot: twinManager.setSpeed(speed), twinError: null });
  },

  twinReset() {
    if (twinManager === null) {
      set({ twinError: "Load a Digital Twin first." });
      return;
    }
    set({
      twinSnapshot: twinManager.reset(),
      twinActionMessage: "Digital Twin reset to its initial isolated state.",
      twinError: null,
    });
  },

  twinDisableSatellite(id) {
    if (twinManager === null) return;
    const result = twinManager.disableSatellite(id);
    set((state) => ({
      twinSnapshot: result.snapshot,
      twinError: result.accepted ? null : result.reason,
      twinActionMessage: result.accepted ? "Satellite disabled in the isolated Digital Twin simulation." : "",
      activity: result.accepted
        ? withActivity(state.activity, (activity) => ({ ...activity, twinDisableCount: activity.twinDisableCount + 1 }))
        : state.activity,
    }));
  },

  twinRestoreSatellite(id) {
    if (twinManager === null) return;
    const result = twinManager.restoreSatellite(id);
    set((state) => ({
      twinSnapshot: result.snapshot,
      twinError: result.accepted ? null : result.reason,
      twinActionMessage: result.accepted ? "Satellite restored in the isolated Digital Twin simulation." : "",
      activity: result.accepted
        ? withActivity(state.activity, (activity) => ({ ...activity, twinRestoreCount: activity.twinRestoreCount + 1 }))
        : state.activity,
    }));
  },

  twinDisableStation(id) {
    if (twinManager === null) return;
    const result = twinManager.disableGroundStation(id);
    set({
      twinSnapshot: result.snapshot,
      twinError: result.accepted ? null : result.reason,
      twinActionMessage: result.accepted ? "Ground station disabled in the twin (ASSUMED disruption)." : "",
    });
  },

  twinEnableStation(id) {
    if (twinManager === null) return;
    const result = twinManager.enableGroundStation(id);
    set({
      twinSnapshot: result.snapshot,
      twinError: result.accepted ? null : result.reason,
      twinActionMessage: result.accepted ? "Ground station restored in the twin." : "",
    });
  },

  resetActivity() {
    set({ activity: createEmptyRealWorldActivity() });
  },

  openIntro(step = 0) {
    set({ introOpen: true, introStep: Math.max(0, step) });
  },

  closeIntro() {
    set({ introOpen: false });
    try {
      getStorage().setItem(REAL_WORLD_INTRO_STORAGE_KEY, "seen");
    } catch {
      // ignore storage errors
    }
  },

  setIntroStep(step) {
    set({ introStep: Math.max(0, Math.min(5, step)) });
  },

  hydrateIntro() {
    const seen = getStorage().getItem(REAL_WORLD_INTRO_STORAGE_KEY) === "seen";
    set({ introOpen: !seen, introStep: 0 });
  },

  experimentProgress(experimentId) {
    return evaluateRealWorldExperiment(experimentId, get().activity);
  },
}));

/** Convenience selector: query results for the current catalog and filters. */
export function selectQueriedRecords(state: RealWorldStoreState): RealSatelliteRecord[] {
  return queryCatalogRecords(state.catalog, buildCatalogQuery(state));
}

export function catalogSourceLabel(sourceId: RealWorldDataSourceId): string {
  switch (sourceId) {
    case "celestrak":
      return "CelesTrak GP";
    case "spacetrack":
      return "Space-Track GP";
    case "bundled-snapshot":
      return "Bundled offline snapshot";
    case "tle-import":
    default:
      return "Local TLE import";
  }
}

export function freshnessForRecordAt(record: RealSatelliteRecord, atUnixSeconds: number): DataFreshnessInfo {
  return evaluateDataFreshness({
    sourceEpochUnixSeconds: record.source.sourceEpochUnixSeconds,
    retrievedAtUnixSeconds: record.source.retrievedAtUnixSeconds,
    atUnixSeconds,
    dataMode: record.source.dataMode,
  });
}
