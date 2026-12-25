"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  FlaskConical,
  Layers,
  Leaf,
  Orbit,
  Pause,
  Play,
  Radar,
  RefreshCcw,
  RotateCcw,
  ShieldCheck,
  StepBack,
  StepForward,
  X,
} from "lucide-react";
import type { OrbitalObject } from "@/types/sustainability";
import { PLAYBACK_SPEED_PRESETS } from "@/lib/real-world/tracking/PlaybackClock";
import { BUNDLED_INITIAL_UNIX_SECONDS } from "@/lib/real-world/data-sources/bundledSnapshot";
import { cn } from "@/lib/utils/cn";
import {
  useSustainabilityStore,
  type SustainabilityStoreState,
  type SustainabilityTab,
} from "@/store/sustainabilityStore";
import { filterOrbitalObjects } from "@/lib/sustainability/catalog/OrbitalObjectRegistry";
import {
  SUSTAINABILITY_CATEGORY_COLORS,
  SUSTAINABILITY_CATEGORY_SHAPES,
  categoryLabel,
} from "@/lib/sustainability/catalog/ObjectClassification";
import { computeOrbitalDensity } from "@/lib/sustainability/environment/OrbitalDensity";
import { catalogIsSampled, catalogSamplingNote } from "@/lib/sustainability/environment/OrbitalEnvironment";
import { regionShortLabel } from "@/lib/sustainability/environment/OrbitalRegions";
import { AvoidancePanel } from "./AvoidancePanel";
import { ConjunctionPanel } from "./ConjunctionPanel";
import { EnvironmentPanel } from "./EnvironmentPanel";
import { ExperimentsPanel } from "./ExperimentsPanel";
import { SustainabilityPanel } from "./SustainabilityPanel";
import {
  BadgeChip,
  DataLabelBadge,
  FreshnessBadge,
  formatSpeed,
  formatUtc,
  smallButtonClass,
} from "./ui";

const SustainabilityScene = dynamic(() => import("./SustainabilityScene"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#03060c] text-[10px] text-ink-faint">
      Loading 3D orbital environment…
    </div>
  ),
});

const TABS: readonly {
  id: SustainabilityTab;
  label: string;
  shortLabel: string;
  icon: typeof Orbit;
}[] = [
  { id: "environment", label: "Orbital Environment", shortLabel: "Environment", icon: Orbit },
  { id: "conjunctions", label: "Conjunctions", shortLabel: "Conjunctions", icon: Radar },
  { id: "avoidance", label: "Avoidance Laboratory", shortLabel: "Avoidance", icon: ShieldCheck },
  { id: "sustainability", label: "Sustainability", shortLabel: "Sustainability", icon: Leaf },
  { id: "experiments", label: "Experiments", shortLabel: "Experiments", icon: FlaskConical },
];

const LAYER_OPTIONS: readonly {
  key: keyof import("@/store/sustainabilityStore").SustainabilityLayers;
  label: string;
  hint: string;
}[] = [
  { key: "activeSatellites", label: "Active satellites", hint: "Real catalog active payloads from named source groups." },
  { key: "inactiveSatellites", label: "Inactive satellites", hint: "Only when a reliable source supplies non-operational status." },
  { key: "catalogedDebris", label: "Cataloged debris", hint: "Real catalog debris from reliable source groups." },
  { key: "rocketBodies", label: "Rocket bodies", hint: "Real catalog spent rocket stages." },
  { key: "otherObjects", label: "Other cataloged objects", hint: "Cataloged objects without a more specific classification." },
  { key: "hypotheticalObjects", label: "Hypothetical objects & fragments", hint: "User-created objects and simulated fragments (SIMULATED, isolated)." },
  { key: "trajectories", label: "Selected orbital trajectories", hint: "Selected, compared, screening-selected and conjunction trajectories; modeled maneuver paths." },
  { key: "altitudeBands", label: "Orbital altitude regions", hint: "LEO boundary, GEO belt and exploration-region markers." },
  { key: "selectedConjunctions", label: "Selected conjunction geometry", hint: "Amber line between the two positions at closest approach. Geometric, not a collision prediction." },
  { key: "densityIndicators", label: "Density indicator shells", hint: "Top non-empty altitude shells with calculated objects per million km³." },
];

function shapeGlyph(shape: "sphere" | "octahedron" | "box"): string {
  return shape === "box" ? "■" : shape === "octahedron" ? "◆" : "●";
}

function DataOverviewOverlay() {
  const realCatalog = useSustainabilityStore((state) => state.realCatalog);
  const catalogStatus = useSustainabilityStore((state) => state.catalogStatus);
  const catalogMessage = useSustainabilityStore((state) => state.catalogMessage);
  const catalogDegraded = useSustainabilityStore((state) => state.catalogDegraded);
  const catalogGroup = useSustainabilityStore((state) => state.catalogGroup);
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const screeningResult = useSustainabilityStore((state) => state.screeningResult);
  const loadRealCatalog = useSustainabilityStore((state) => state.loadRealCatalog);

  const total = realObjects.length + hypotheticalObjects.length + debrisFragmentObjects.length;
  const sampled = catalogIsSampled(realCatalog);
  return (
    <div className="pointer-events-auto w-[min(300px,calc(100vw-1rem))] rounded-lg border border-line bg-abyss/88 p-2.5 shadow-lg backdrop-blur-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[8px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Space Sustainability</div>
          <h2 className="mt-0.5 text-[12px] font-semibold leading-tight text-ink">Orbital environment overview</h2>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          <Link href="/autonomy" className={smallButtonClass()} title="Open Autonomous Systems and sustainability monitoring agent">
            Agents →
          </Link>
          <Link href="/real-world" className={smallButtonClass()} title="Open Real-World Space">
            Real-World →
          </Link>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[9px]">
        <div className="rounded border border-line bg-void/35 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Loaded objects</div>
          <div className="font-mono text-[13px] text-ink">{total}</div>
          <div className="text-[8px] text-ink-faint">
            {realObjects.length} real · {hypotheticalObjects.length + debrisFragmentObjects.length} hyp/fragments
          </div>
        </div>
        <div className="rounded border border-line bg-void/35 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Real catalog</div>
          <div className="font-mono text-[13px] text-ink">{realObjects.length}</div>
          <div className="truncate text-[8px] text-ink-faint">
            {catalogGroup !== null ? `group · ${catalogGroup}` : realCatalog?.source.name ?? "not loaded"}
          </div>
        </div>
        <div className="rounded border border-line bg-void/35 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Screened conjunctions</div>
          <div className="font-mono text-[13px] text-sky-200">{screeningResult?.conjunctions.length ?? 0}</div>
          <div className="text-[8px] text-ink-faint">geometric only</div>
        </div>
        <div className="rounded border border-line bg-void/35 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Catalog freshness</div>
          <div className="mt-0.5">
            {realCatalog !== null ? <FreshnessBadge status={realCatalog.freshness.status} /> : <span className="text-[9px] text-ink-faint">—</span>}
          </div>
          <div className="mt-0.5 truncate text-[8px] text-ink-faint">
            {realCatalog !== null ? `retrieved ${formatUtc(realCatalog.retrievedAtUnixSeconds).slice(0, 16)}…` : "load catalog below"}
          </div>
        </div>
      </div>

      <div className="mt-1.5 space-y-0.5 text-[8px] leading-relaxed text-ink-faint">
        <div className="flex flex-wrap items-center gap-1">
          <DataLabelBadge label="REAL DATA" className="px-1 py-0 text-[7px]" />
          <span>elements from named source</span>
          <DataLabelBadge label="CALCULATED" className="ml-1 px-1 py-0 text-[7px]" />
          <span>propagation, density, screening</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <DataLabelBadge label="SIMULATED" className="px-1 py-0 text-[7px]" />
          <span>hypotheticals, debris, maneuvers, scenarios</span>
          <DataLabelBadge label="ASSUMED" className="ml-1 px-1 py-0 text-[7px]" />
        </div>
        {sampled ? <div className="text-warn">Sampled dataset: {catalogSamplingNote(realCatalog)}</div> : null}
        {catalogDegraded ? <div className="text-warn">Cached/bundled fallback data is not live.</div> : null}
        <div className="line-clamp-2">
          {catalogStatus === "loading" ? "Loading catalog…" : catalogMessage.length > 0 ? catalogMessage : "Catalog idle."}
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => void loadRealCatalog({ forceRefresh: true })}
          disabled={catalogStatus === "loading"}
          className={smallButtonClass()}
          title="Retrieve fresh catalog server-side"
        >
          <RefreshCcw aria-hidden="true" className={cn("h-3 w-3", catalogStatus === "loading" && "animate-spin")} />
          {catalogStatus === "loading" ? "Loading…" : "Refresh catalog"}
        </button>
      </div>
    </div>
  );
}

function LayersOverlay() {
  const layers = useSustainabilityStore((state) => state.layers);
  const toggleLayer = useSustainabilityStore((state) => state.toggleLayer);
  const filterRegion = useSustainabilityStore((state) => state.filter.region);
  const [open, setOpen] = useState(false);
  const enabledCount = Object.values(layers).filter(Boolean).length;
  return (
    <div className="pointer-events-auto w-[min(300px,calc(100vw-1rem))]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-line bg-abyss/88 px-2.5 py-2 text-left text-[10px] font-medium text-ink shadow-lg backdrop-blur-sm transition-colors hover:border-line-strong"
      >
        <span className="inline-flex items-center gap-1.5">
          <Layers aria-hidden="true" className="h-3.5 w-3.5 text-ink-muted" />
          3D layers
          <span className="font-mono text-[9px] text-ink-faint">{enabledCount}/{LAYER_OPTIONS.length} on</span>
        </span>
        <span className="text-[9px] text-ink-faint">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? (
        <div className="mt-1 max-h-[min(46vh,360px)] overflow-y-auto rounded-lg border border-line bg-abyss/92 p-2 shadow-lg backdrop-blur-sm">
          <div className="space-y-1">
            {LAYER_OPTIONS.map((option) => (
              <label
                key={option.key}
                className="flex cursor-pointer items-start gap-2 rounded border border-line/50 bg-void/25 px-2 py-1 text-[9px] leading-snug text-ink-muted hover:border-line-strong"
              >
                <input
                  type="checkbox"
                  checked={layers[option.key]}
                  onChange={() => toggleLayer(option.key)}
                  className="mt-0.5 h-3 w-3 shrink-0 accent-sky-400"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{option.label}</span>
                  <span className="block text-[8px] text-ink-faint">{option.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-[8px] leading-relaxed text-ink-faint">
            Region highlight: {filterRegion === "all" ? "all regions" : regionShortLabel(filterRegion)} (set in Orbital Environment).
            Layer toggles change only the 3D view; catalog, density, screening and model calculations are unchanged.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function TimeControlsOverlay({ onResetView }: { onResetView(): void }) {
  const unixSeconds = useSustainabilityStore((state) => state.unixSeconds);
  const running = useSustainabilityStore((state) => state.playbackRunning);
  const speed = useSustainabilityStore((state) => state.playbackSpeed);
  const togglePlayback = useSustainabilityStore((state) => state.togglePlayback);
  const setPlaybackSpeed = useSustainabilityStore((state) => state.setPlaybackSpeed);
  const setUnixSeconds = useSustainabilityStore((state) => state.setUnixSeconds);
  const stepUnixSeconds = useSustainabilityStore((state) => state.stepUnixSeconds);
  const resetTimeToNow = useSustainabilityStore((state) => state.resetTimeToNow);
  const localValue = new Date(unixSeconds * 1_000).toISOString().slice(0, 16);
  return (
    <div className="pointer-events-auto w-[min(300px,calc(100vw-1rem))] rounded-lg border border-line bg-abyss/88 p-2.5 shadow-lg backdrop-blur-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[8px] uppercase tracking-[0.1em] text-ink-faint">Displayed simulation time (UTC) · CALCULATED positions</div>
          <div className="truncate font-mono text-[12px] text-ink">{formatUtc(unixSeconds)}</div>
        </div>
        <button
          type="button"
          onClick={togglePlayback}
          aria-label={running ? "Pause orbital time playback" : "Play orbital time playback"}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/15 px-2.5 text-[10px] font-semibold text-accent-strong hover:bg-accent/20"
        >
          {running ? <Pause aria-hidden="true" className="h-3.5 w-3.5" /> : <Play aria-hidden="true" className="h-3.5 w-3.5" />}
          {running ? "Pause" : "Play"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button type="button" onClick={() => stepUnixSeconds(-3_600)} className={smallButtonClass()} title="Back 1 hour">
          <StepBack aria-hidden="true" className="h-3 w-3" />
          1h
        </button>
        <button type="button" onClick={() => stepUnixSeconds(3_600)} className={smallButtonClass()} title="Forward 1 hour">
          1h
          <StepForward aria-hidden="true" className="h-3 w-3" />
        </button>
        <button type="button" onClick={() => resetTimeToNow()} className={smallButtonClass()} title="Set time to the system clock">
          Now
        </button>
        <select
          aria-label="Time playback speed"
          value={speed}
          onChange={(event) => setPlaybackSpeed(Number(event.target.value))}
          className="h-7 rounded border border-line bg-void/50 px-1.5 text-[10px] text-ink outline-none focus:border-accent/60"
        >
          {PLAYBACK_SPEED_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {formatSpeed(preset)}
            </option>
          ))}
        </select>
        <input
          type="datetime-local"
          aria-label="Set displayed simulation time (UTC)"
          value={localValue}
          onChange={(event) => {
            const parsed = Date.parse(`${event.target.value}:00Z`);
            if (Number.isFinite(parsed)) setUnixSeconds(parsed / 1_000);
          }}
          className="h-7 min-w-0 flex-1 rounded border border-line bg-void/50 px-1.5 font-mono text-[9px] text-ink outline-none focus:border-accent/60"
        />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[8px] text-ink-faint">
        <button type="button" onClick={onResetView} className="inline-flex cursor-pointer items-center gap-1 underline decoration-dotted hover:text-ink-muted">
          <RotateCcw aria-hidden="true" className="h-2.5 w-2.5" />
          Reset camera view
        </button>
        <span className="ml-auto font-mono">{running ? `playing · ${formatSpeed(speed)}` : "paused"}</span>
      </div>
      <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
        Real catalog positions use SGP4; hypothetical/fragments use the documented two-body Kepler model. Playback changes the
        requested display time only; it never modifies records.
      </p>
    </div>
  );
}

function SelectedObjectBar() {
  const selectedObjectId = useSustainabilityStore((state) => state.selectedObjectId);
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const selectObject = useSustainabilityStore((state) => state.selectObject);
  const activeTab = useSustainabilityStore((state) => state.activeTab);
  const setActiveTab = useSustainabilityStore((state) => state.setActiveTab);
  if (selectedObjectId === null) return null;
  const object =
    [...realObjects, ...hypotheticalObjects, ...debrisFragmentObjects].find((entry) => entry.id === selectedObjectId) ?? null;
  if (object === null) return null;
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-line bg-panel/35 px-3 py-1.5">
      <span
        aria-hidden="true"
        className="text-[12px]"
        style={{ color: SUSTAINABILITY_CATEGORY_COLORS[object.objectCategory] }}
      >
        {shapeGlyph(SUSTAINABILITY_CATEGORY_SHAPES[object.objectCategory])}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[10px] font-medium text-ink">{object.name}</span>
          <BadgeChip tone={object.origin === "real-catalog" ? "real" : "sim"}>
            {object.origin === "real-catalog" ? "REAL CATALOG" : "HYPOTHETICAL · SIMULATED"}
          </BadgeChip>
          <span className="hidden text-[9px] text-ink-faint sm:inline">{categoryLabel(object.objectCategory)}</span>
        </div>
      </div>
      {activeTab !== "environment" ? (
        <button type="button" onClick={() => setActiveTab("environment")} className={smallButtonClass()}>
          Inspect
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => selectObject(null)}
        aria-label="Clear selected object"
        className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border border-line text-ink-faint hover:text-ink"
      >
        <X aria-hidden="true" className="h-3 w-3" />
      </button>
    </div>
  );
}

function SceneLegend() {
  return (
    <div className="rounded border border-line/70 bg-abyss/82 px-2 py-1.5 text-[8px] leading-relaxed text-ink-faint shadow backdrop-blur-sm">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
        {(
          [
            ["active-satellite", "Active sat"],
            ["inactive-satellite", "Inactive sat"],
            ["rocket-body", "Rocket body"],
            ["cataloged-debris", "Cataloged debris"],
            ["other-object", "Other"],
            ["hypothetical-satellite", "Hypothetical sat"],
            ["hypothetical-fragment", "Hypothetical fragment"],
          ] as const
        ).map(([category, label]) => (
          <span key={category} className="inline-flex items-center gap-1">
            <span aria-hidden="true" style={{ color: SUSTAINABILITY_CATEGORY_COLORS[category] }}>
              {shapeGlyph(SUSTAINABILITY_CATEGORY_SHAPES[category])}
            </span>
            {label}
          </span>
        ))}
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-0.5 w-3 bg-sky-400" />
          selected / original trajectory
        </span>
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-0.5 w-3 bg-violet-400" />
          modified maneuver trajectory
        </span>
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-0.5 w-3 bg-amber-300" />
          geometric closest approach
        </span>
        <span className="text-ink-muted">Close markers are not a collision prediction.</span>
      </div>
    </div>
  );
}

function createHighlightObjects(state: Pick<SustainabilityStoreState, "realObjects" | "hypotheticalObjects" | "debrisFragmentObjects" | "selectedObjectId" | "compareObjectId">, conjunctionObjects: OrbitalObject[]): OrbitalObject[] {
  const all = [...state.realObjects, ...state.hypotheticalObjects, ...state.debrisFragmentObjects];
  const ids = new Set<string>();
  if (state.selectedObjectId !== null) ids.add(state.selectedObjectId);
  if (state.compareObjectId !== null) ids.add(state.compareObjectId);
  for (const object of conjunctionObjects) ids.add(object.id);
  const result: OrbitalObject[] = [];
  for (const id of ids) {
    const found = all.find((object) => object.id === id);
    if (found !== undefined) result.push(found);
  }
  return result;
}

export function SustainabilityWorkspace() {
  const activeTab = useSustainabilityStore((state) => state.activeTab);
  const setActiveTab = useSustainabilityStore((state) => state.setActiveTab);
  const unixSeconds = useSustainabilityStore((state) => state.unixSeconds);
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const filter = useSustainabilityStore((state) => state.filter);
  const layers = useSustainabilityStore((state) => state.layers);
  const selectedObjectId = useSustainabilityStore((state) => state.selectedObjectId);
  const compareObjectId = useSustainabilityStore((state) => state.compareObjectId);
  const screeningSelectedIds = useSustainabilityStore((state) => state.screeningSelectedIds);
  const screeningResult = useSustainabilityStore((state) => state.screeningResult);
  const selectedConjunctionId = useSustainabilityStore((state) => state.selectedConjunctionId);
  const maneuverEvaluation = useSustainabilityStore((state) => state.maneuverEvaluation);
  const selectObject = useSustainabilityStore((state) => state.selectObject);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    const state = useSustainabilityStore.getState();
    if (state.unixSeconds === BUNDLED_INITIAL_UNIX_SECONDS) {
      state.resetTimeToNow();
    }
    if (state.catalogStatus === "idle" && state.realCatalog === null) {
      void state.loadRealCatalog({ forceRefresh: false });
    }
  }, []);

  useEffect(() => {
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const deltaSeconds = Math.max(0, (now - last) / 1_000);
      last = now;
      useSustainabilityStore.getState().tickPlayback(deltaSeconds);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  const allObjects = useMemo(
    () => [...realObjects, ...hypotheticalObjects, ...debrisFragmentObjects],
    [realObjects, hypotheticalObjects, debrisFragmentObjects],
  );
  const visibleObjects = useMemo(() => filterOrbitalObjects(allObjects, filter), [allObjects, filter]);
  const selectedConjunction = useMemo(
    () =>
      screeningResult !== null && selectedConjunctionId !== null
        ? screeningResult.conjunctions.find((record) => record.id === selectedConjunctionId) ?? null
        : null,
    [screeningResult, selectedConjunctionId],
  );
  const conjunctionObjects = useMemo(() => {
    if (selectedConjunction === null) return [];
    const ids = new Set([selectedConjunction.first.objectId, selectedConjunction.second.objectId]);
    return allObjects.filter((object) => ids.has(object.id));
  }, [selectedConjunction, allObjects]);
  const highlightObjects = useMemo(
    () =>
      createHighlightObjects(
        { realObjects, hypotheticalObjects, debrisFragmentObjects, selectedObjectId, compareObjectId },
        conjunctionObjects,
      ),
    [realObjects, hypotheticalObjects, debrisFragmentObjects, selectedObjectId, compareObjectId, conjunctionObjects],
  );
  const screeningObjects = useMemo(() => {
    const set = new Set(screeningSelectedIds);
    return allObjects.filter((object) => set.has(object.id));
  }, [allObjects, screeningSelectedIds]);
  const sceneDensity = useMemo(() => {
    if (!layers.densityIndicators) return null;
    return computeOrbitalDensity(visibleObjects, {
      sampledDataset: catalogIsSampled(useSustainabilityStore.getState().realCatalog),
      sampledNote: catalogSamplingNote(useSustainabilityStore.getState().realCatalog),
    });
  }, [visibleObjects, layers.densityIndicators]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden lg:flex-row">
      <div className="relative h-[46vh] min-h-[340px] w-full shrink-0 overflow-hidden bg-[#03060c] lg:h-auto lg:min-h-0 lg:flex-1">
        <SustainabilityScene
          objects={visibleObjects}
          highlightObjects={highlightObjects}
          screeningObjects={screeningObjects}
          layers={layers}
          density={sceneDensity}
          filterRegion={filter.region}
          unixSeconds={unixSeconds}
          selectedObjectId={selectedObjectId}
          compareObjectId={compareObjectId}
          screeningSelectedIds={screeningSelectedIds}
          selectedConjunction={selectedConjunction}
          maneuverEvaluation={maneuverEvaluation}
          onSelect={(id) => selectObject(id)}
          resetSignal={resetSignal}
        />

        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-2 p-2">
          <div className="flex min-h-0 items-start justify-between gap-2">
            <div className="flex min-h-0 max-w-[66%] flex-col gap-2 overflow-y-auto pr-0.5 sm:max-w-none">
              <DataOverviewOverlay />
              <LayersOverlay />
            </div>
            <TimeControlsOverlay onResetView={() => setResetSignal((value) => value + 1)} />
          </div>
          <div className="flex flex-wrap items-end justify-between gap-1.5">
            <div className="pointer-events-auto">
              <SceneLegend />
            </div>
            <div className="rounded border border-line/70 bg-abyss/82 px-2 py-1 text-[8px] leading-relaxed text-ink-faint shadow backdrop-blur-sm">
              <div>
                {visibleObjects.length} of {allObjects.length} loaded objects pass filters · 3D markers capped at 70 for
                performance (priority to selected, compare, screening-selected and conjunction objects).
              </div>
              <div>
                Counts, density, screening and models always use the full relevant object set.{" "}
                <span className="text-ink-muted">Drag to rotate · scroll to zoom · click a marker to select.</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <aside className="flex min-h-0 w-full flex-1 flex-col border-t border-line bg-abyss/95 lg:w-[500px] lg:flex-none lg:border-l lg:border-t-0 xl:w-[540px]">
        <SelectedObjectBar />
        <nav aria-label="Space Sustainability sections" className="flex shrink-0 flex-wrap gap-0.5 border-b border-line bg-panel/30 px-2 py-1.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? "page" : undefined}
                title={tab.label}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1 rounded px-1.5 text-[10px] transition-colors",
                  active
                    ? "bg-accent/[0.14] font-medium text-accent-strong"
                    : "text-ink-muted hover:bg-white/[0.04] hover:text-ink",
                )}
              >
                <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
                <span className="hidden xl:inline">{tab.label}</span>
                <span className="xl:hidden">{tab.label === "Orbital Environment" ? "Environment" : tab.label === "Avoidance Laboratory" ? "Avoidance" : tab.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {activeTab === "environment" ? <EnvironmentPanel /> : null}
          {activeTab === "conjunctions" ? <ConjunctionPanel /> : null}
          {activeTab === "avoidance" ? <AvoidancePanel /> : null}
          {activeTab === "sustainability" ? <SustainabilityPanel /> : null}
          {activeTab === "experiments" ? <ExperimentsPanel /> : null}
        </div>
      </aside>
    </div>
  );
}
