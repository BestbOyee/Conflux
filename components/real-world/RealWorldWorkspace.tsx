"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ChartNoAxesCombined,
  FlaskConical,
  Info,
  Layers,
  Orbit,
  Play,
  Pause,
  RefreshCcw,
  Satellite,
  StepBack,
  StepForward,
  Calculator,
} from "lucide-react";
import { categoryOptionsLabel } from "@/lib/real-world/catalog/CatalogSearch";
import { PLAYBACK_SPEED_PRESETS } from "@/lib/real-world/tracking/PlaybackClock";
import { BUNDLED_INITIAL_UNIX_SECONDS } from "@/lib/real-world/data-sources/bundledSnapshot";
import { useQueriedRecords } from "./useQueriedRecords";
import { useRealWorldStore, type RealWorldTab } from "@/store/realWorldStore";
import { cn } from "@/lib/utils/cn";
import { AnalyticsPanel } from "./AnalyticsPanel";
import { CatalogPanel } from "./CatalogPanel";
import { ComparePanel } from "./ComparePanel";
import { DigitalTwinPanel } from "./DigitalTwinPanel";
import { ExperimentsPanel } from "./ExperimentsPanel";
import { PassesPanel } from "./PassesPanel";
import { RealWorldIntro } from "./RealWorldIntro";
import { SelectedSatelliteInspector } from "./SelectedSatelliteInspector";
import { SourcePanel } from "./SourcePanel";
import {
  FreshnessBadge,
  deliveryLabel,
  formatSpeed,
  formatUtc,
  smallButtonClass,
} from "./ui";

const RealWorldScene = dynamic(() => import("./RealWorldScene"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#03060c] text-[10px] text-ink-faint">
      Loading 3D orbital environment…
    </div>
  ),
});

const TABS: readonly { id: RealWorldTab; label: string; shortLabel: string; icon: typeof Orbit }[] = [
  { id: "catalog", label: "Catalog", shortLabel: "Catalog", icon: Satellite },
  { id: "passes", label: "Passes", shortLabel: "Passes", icon: Calculator },
  { id: "compare", label: "Compare", shortLabel: "Compare", icon: Layers },
  { id: "twin", label: "Digital Twin", shortLabel: "Twin", icon: Orbit },
  { id: "analytics", label: "Data Exploration", shortLabel: "Explore", icon: ChartNoAxesCombined },
  { id: "experiments", label: "Guided Experiments", shortLabel: "Experiments", icon: FlaskConical },
  { id: "source", label: "Source & About", shortLabel: "Source", icon: Info },
];

function DataOverviewOverlay() {
  const catalog = useRealWorldStore((state) => state.catalog);
  const catalogStatus = useRealWorldStore((state) => state.catalogStatus);
  const catalogMessage = useRealWorldStore((state) => state.catalogMessage);
  const catalogDegraded = useRealWorldStore((state) => state.catalogDegraded);
  const catalogDelivery = useRealWorldStore((state) => state.catalogDelivery);
  const categoryFilter = useRealWorldStore((state) => state.categoryFilter);
  const records = useQueriedRecords();
  const loadCatalog = useRealWorldStore((state) => state.loadCatalog);
  const openIntro = useRealWorldStore((state) => state.openIntro);
  const passResult = useRealWorldStore((state) => state.passResult);

  const freshness = catalog?.freshness ?? null;
  return (
    <div className="pointer-events-auto w-[min(330px,calc(100vw-1rem))] rounded-lg border border-line bg-abyss/85 p-2.5 shadow-lg backdrop-blur-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Real-World Space</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <h2 className="text-[12px] font-semibold text-ink">Data overview</h2>
            {catalogDelivery !== null ? (
              <span className={cn("cf-badge", catalogDegraded ? "cf-badge-degraded" : "cf-badge-operational")}>
                {deliveryLabel(catalog?.dataMode ?? null)}
              </span>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={() => openIntro(0)}
          className={smallButtonClass()}
          title="Open Real-World Space introduction"
        >
          Tour
        </button>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px]">
        <div className="rounded border border-line bg-void/35 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">Catalog loaded</div>
          <div className="font-mono text-[13px] text-ink">{catalog?.records.length ?? 0}</div>
        </div>
        <div className="rounded border border-line bg-void/35 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">Shown / tracked</div>
          <div className="font-mono text-[13px] text-ink">
            {records.length}
            <span className="ml-1 text-[9px] font-sans text-ink-faint">on screen</span>
          </div>
        </div>
        <div className="rounded border border-line bg-void/35 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">Category filter</div>
          <div className="truncate text-[10px] text-ink">
            {categoryFilter === "all" ? "All categories" : categoryOptionsLabel(categoryFilter)}
          </div>
        </div>
        <div className="rounded border border-line bg-void/35 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">Data source</div>
          <div className="truncate text-[10px] text-ink">{catalog?.source.name ?? "Not loaded"}</div>
        </div>
      </div>

      <div className="mt-1.5 space-y-0.5 text-[9px] leading-relaxed text-ink-faint">
        <div className="flex flex-wrap items-center gap-1.5">
          <span>Elements freshness (oldest):</span>
          {freshness !== null ? <FreshnessBadge status={freshness.status} /> : <span className="text-ink-muted">—</span>}
          <span className="font-mono">{freshness !== null ? `elements ${(freshness.elementAgeSeconds / 3_600).toFixed(1)} h old` : ""}</span>
        </div>
        <div>
          Last retrieval/snapshot:{" "}
          <span className="font-mono text-ink-muted">{formatUtc(catalog?.retrievedAtUnixSeconds ?? Number.NaN)}</span>
        </div>
        <div className="line-clamp-2">
          Sync status: {catalogStatus === "loading" ? "Loading catalog…" : catalogMessage.length > 0 ? catalogMessage : "Idle"}
        </div>
        {catalogDegraded ? (
          <div className="text-warn">Degraded / fallback data. Cached or bundled data is never presented as fresh.</div>
        ) : null}
        {passResult !== null && passResult.passes.length > 0 ? (
          <div className="text-sky-200">
            Next geometric pass: {new Date(passResult.passes[0]!.riseUnixSeconds * 1_000).toISOString().slice(11, 16)} UTC
            · max {passResult.passes[0]!.maxElevationDeg.toFixed(0)}°
          </div>
        ) : null}
      </div>

      <div className="mt-1.5 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => void loadCatalog({ forceRefresh: true })}
          className={smallButtonClass()}
          title="Retrieve a fresh catalog server-side (cached for 2 hours)"
        >
          <RefreshCcw aria-hidden="true" className="h-3 w-3" />
          Refresh data
        </button>
        <Link
          href="/sustainability"
          className={smallButtonClass()}
          title="Open Space Sustainability with this real catalog handoff"
        >
          Space Sustainability →
        </Link>
        <span className="self-center text-[8px] text-ink-faint">
          REAL DATA elements · CALCULATED positions &amp; metrics
        </span>
      </div>
    </div>
  );
}

function TimeControlsOverlay({ resetSignal, onResetView }: { resetSignal: number; onResetView(): void }) {
  const unixSeconds = useRealWorldStore((state) => state.unixSeconds);
  const running = useRealWorldStore((state) => state.playbackRunning);
  const speed = useRealWorldStore((state) => state.playbackSpeed);
  const follow = useRealWorldStore((state) => state.followSelected);
  const togglePlayback = useRealWorldStore((state) => state.togglePlayback);
  const setPlaybackSpeed = useRealWorldStore((state) => state.setPlaybackSpeed);
  const setUnixSeconds = useRealWorldStore((state) => state.setUnixSeconds);
  const stepUnixSeconds = useRealWorldStore((state) => state.stepUnixSeconds);
  const resetTimeToNow = useRealWorldStore((state) => state.resetTimeToNow);
  const setFollowSelected = useRealWorldStore((state) => state.setFollowSelected);
  const selectedId = useRealWorldStore((state) => state.selectedSatelliteId);

  const localValue = new Date(unixSeconds * 1_000).toISOString().slice(0, 16);
  return (
    <div className="pointer-events-auto w-[min(315px,calc(100vw-1rem))] rounded-lg border border-line bg-abyss/85 p-2.5 shadow-lg backdrop-blur-sm" data-reset={resetSignal}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[8px] uppercase tracking-[0.12em] text-ink-faint">Requested time (UTC) · calculated positions</div>
          <div className="font-mono text-[13px] text-ink">{formatUtc(unixSeconds)}</div>
        </div>
        <button
          type="button"
          onClick={togglePlayback}
          aria-label={running ? "Pause real-world playback" : "Play real-world propagation"}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/15 px-2.5 text-[10px] font-semibold text-accent-strong hover:bg-accent/20"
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
        <button type="button" onClick={resetTimeToNow} className={smallButtonClass()} title="Set time to the system clock">
          Now
        </button>
        <select
          aria-label="Playback time acceleration"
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
          aria-label="Jump to UTC date and time"
          value={localValue}
          onChange={(event) => {
            const parsed = Date.parse(`${event.target.value}:00Z`);
            if (Number.isFinite(parsed)) {
              setUnixSeconds(parsed / 1_000);
            }
          }}
          className="h-7 min-w-0 flex-1 rounded border border-line bg-void/50 px-1.5 font-mono text-[9px] text-ink outline-none focus:border-accent/60"
        />
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-ink-faint">
        <label className={cn("inline-flex items-center gap-1.5", selectedId === null ? "opacity-50" : "cursor-pointer")}>
          <input
            type="checkbox"
            checked={follow}
            disabled={selectedId === null}
            onChange={(event) => setFollowSelected(event.target.checked)}
            className="h-3 w-3 accent-sky-400"
          />
          Follow selected satellite
        </label>
        <button type="button" onClick={onResetView} className="cursor-pointer underline decoration-dotted hover:text-ink-muted">
          Reset view
        </button>
        <span className="ml-auto font-mono">{running ? `playing · ${formatSpeed(speed)}` : "paused"}</span>
      </div>
    </div>
  );
}

export function RealWorldWorkspace() {
  const loadCatalog = useRealWorldStore((state) => state.loadCatalog);
  const hydrateIntro = useRealWorldStore((state) => state.hydrateIntro);
  const resetTimeToNow = useRealWorldStore((state) => state.resetTimeToNow);
  const activeTab = useRealWorldStore((state) => state.activeTab);
  const setActiveTab = useRealWorldStore((state) => state.setActiveTab);
  const catalog = useRealWorldStore((state) => state.catalog);
  const allRecords = useMemo(() => catalog?.records ?? [], [catalog]);
  const records = useQueriedRecords();
  const selectedId = useRealWorldStore((state) => state.selectedSatelliteId);
  const unixSeconds = useRealWorldStore((state) => state.unixSeconds);
  const observer = useRealWorldStore((state) => state.observer);
  const followSelected = useRealWorldStore((state) => state.followSelected);
  const compareIds = useRealWorldStore((state) => state.compareRealIds);
  const highlightIds = useRealWorldStore((state) => state.analyticsHighlightedIds);
  const passResult = useRealWorldStore((state) => state.passResult);
  const selectSatellite = useRealWorldStore((state) => state.selectSatellite);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    hydrateIntro();
    const state = useRealWorldStore.getState();
    // Initial time is a fixed hydration-safe constant; switch to the system
    // clock after mount (the user can still request any other time).
    if (state.unixSeconds === BUNDLED_INITIAL_UNIX_SECONDS) {
      resetTimeToNow();
    }
    if (state.catalogStatus === "idle" && state.catalog === null) {
      void state.loadCatalog({ forceRefresh: false });
    }
  }, [hydrateIntro, loadCatalog, resetTimeToNow]);

  useEffect(() => {
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const deltaSeconds = Math.max(0, (now - last) / 1_000);
      last = now;
      useRealWorldStore.getState().tickPlayback(deltaSeconds);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden lg:flex-row">
      <div className="relative h-[46vh] min-h-[320px] w-full shrink-0 overflow-hidden bg-[#03060c] lg:h-auto lg:min-h-0 lg:flex-1">
        <RealWorldScene
          records={records}
          allRecords={allRecords}
          selectedId={selectedId}
          compareIds={compareIds}
          highlightIds={highlightIds}
          unixSeconds={unixSeconds}
          observer={observer}
          followSelected={followSelected}
          onSelect={(id) => selectSatellite(id)}
          resetSignal={resetSignal}
        />

        <div className="pointer-events-none absolute inset-0 flex flex-wrap items-start justify-between gap-2 p-2">
          <DataOverviewOverlay />
          <TimeControlsOverlay resetSignal={resetSignal} onResetView={() => setResetSignal((current) => current + 1)} />
        </div>

        <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-wrap items-end justify-between gap-1.5">
          <div className="rounded border border-line/70 bg-abyss/75 px-2 py-1 text-[8px] leading-relaxed text-ink-faint backdrop-blur-sm">
            Drag to rotate · scroll to zoom · click a marker to select · <span className="text-ink-muted">positions CALCULATED by SGP4</span>{" "}
            for the requested time · <span className="text-signal">REAL DATA</span> orbital elements · observer{" "}
            <span className="text-amber-200">ASSUMED</span>
          </div>
          <div className="hidden rounded border border-line/70 bg-abyss/75 px-2 py-1 text-[8px] text-ink-faint backdrop-blur-sm sm:block">
            {records.length} shown · {allRecords.length} loaded
          </div>
        </div>
      </div>

      <aside className="flex min-h-0 w-full flex-1 flex-col border-t border-line bg-abyss/95 lg:w-[440px] lg:flex-none lg:border-l lg:border-t-0 xl:w-[470px]">
        <SelectedSatelliteInspector />

        <nav aria-label="Real-World Space sections" className="flex shrink-0 flex-wrap gap-0.5 border-b border-line bg-panel/30 px-2 py-1.5">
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
                <span className="xl:hidden">{tab.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {activeTab === "catalog" ? <CatalogPanel /> : null}
          {activeTab === "passes" ? (
            <PassesPanel
              key={
                passResult === null
                  ? "no-pass-result"
                  : `${passResult.startUnixSeconds}-${passResult.passes.length}-${passResult.passes[0]?.riseUnixSeconds ?? "none"}`
              }
            />
          ) : null}
          {activeTab === "compare" ? <ComparePanel /> : null}
          {activeTab === "twin" ? <DigitalTwinPanel /> : null}
          {activeTab === "analytics" ? <AnalyticsPanel /> : null}
          {activeTab === "experiments" ? <ExperimentsPanel /> : null}
          {activeTab === "source" ? <SourcePanel /> : null}
        </div>
      </aside>

      <RealWorldIntro />
    </div>
  );
}
