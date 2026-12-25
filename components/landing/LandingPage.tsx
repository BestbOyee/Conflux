"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Compass,
  DraftingCompass,
  FlaskConical,
  GraduationCap,
  Orbit,
  Play,
  Radar,
  Save,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useClientReady } from "@/hooks/useClientReady";
import { GUIDED_EXPERIMENT_TRACKS } from "@/lib/scenarios/guidedExperiments";
import {
  ENVIRONMENTS,
  environmentHref,
  type EnvironmentId,
} from "@/lib/navigation/environments";
import { formatElapsedSeconds, formatUtcTimestamp } from "@/lib/format/time";
import { EMPTY_RECENT_WORK, readRecentWork, type RecentWork } from "@/lib/storage/recentWorkStorage";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useDesignStore } from "@/store/designStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useScenarioStore } from "@/store/scenarioStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import { cn } from "@/lib/utils/cn";

const ENVIRONMENT_ICONS: Record<EnvironmentId, LucideIcon> = {
  simulation: Orbit,
  engineering: DraftingCompass,
  intelligence: Radar,
  explore: Compass,
};

const RECOMMENDED_EXPERIMENT_IDS = [
  "missing-satellite",
  "ground-network-blackout",
  "design-resilient-constellation",
  "advanced-hidden-bottleneck",
] as const;

export function LandingPage() {
  const router = useRouter();
  const ready = useClientReady();
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const clockState = useSimulationStore((state) => state.clockState);
  const satelliteCount = useSimulationStore((state) => state.simulationState.satellites.length);
  const linkCount = useSimulationStore(
    (state) => state.simulationState.links.filter((link) => link.status === "active").length,
  );
  const designs = useDesignStore((state) => state.designs);
  const currentDesign = useDesignStore((state) => state.currentDesign);
  const savedScenarios = useScenarioStore((state) => state.savedScenarios);
  const tutorialProgress = useTutorialStore((state) => state.progress);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const clearAnalysisVisuals = useInterfaceStore((state) => state.clearAnalysisVisuals);
  const setSelectedGuidedTrackId = useInterfaceStore((state) => state.setSelectedGuidedTrackId);
  const setAnalyticsTab = useAnalyticsStore((state) => state.setActiveTab);
  const loadScenario = useSimulationStore((state) => state.loadScenario);
  const notify = useFeedbackStore((state) => state.notify);
  const recentWork: RecentWork = ready ? readRecentWork() : { ...EMPTY_RECENT_WORK };

  useEffect(() => {
    useDesignStore.getState().refresh();
    useScenarioStore.getState().refreshSavedScenarios();
    useTutorialStore.getState().initialize();
  }, []);

  const recommendedExperiments = useMemo(
    () =>
      RECOMMENDED_EXPERIMENT_IDS.map((id) =>
        GUIDED_EXPERIMENT_TRACKS.find((track) => track.id === id),
      ).filter((track): track is (typeof GUIDED_EXPERIMENT_TRACKS)[number] => track !== undefined),
    [],
  );

  const completedMissions = tutorialProgress.completedMissionIds.length;
  const lastEnvironment =
    recentWork.environment !== null
      ? ENVIRONMENTS.find((entry) => entry.id === recentWork.environment) ?? null
      : null;

  const startExperiment = (track: (typeof GUIDED_EXPERIMENT_TRACKS)[number]): void => {
    clearAnalysisVisuals();
    selectEntity(null);
    setSelectedGuidedTrackId(track.id);
    loadScenario(track.scenarioId);
    if (track.destination === "analytics") {
      const tab = track.analyticsTab ?? "overview";
      setAnalyticsTab(tab);
      if (tab === "optimize" || tab === "design") {
        setWorkspaceMode("optimization");
        router.push(environmentHref("engineering", "optimization"));
      } else {
        setWorkspaceMode("analysis");
        router.push(environmentHref("intelligence", "resilience"));
      }
    } else {
      setWorkspaceMode("simulation");
      setInspectorTab("inspect");
      router.push("/simulation");
    }
    notify({
      kind: "info",
      message: `${track.title} loaded.`,
      detail: "The registered experiment scenario is now the active simulation.",
    });
  };

  const statusLabel = clockState.running
    ? "Running"
    : clockState.timeSeconds > 0
      ? "Paused"
      : "Standby";

  return (
    <div className="h-full overflow-y-auto" data-explain-id="landing">
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        <header className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)] lg:items-center">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-accent">
              <Orbit aria-hidden="true" className="h-4 w-4" />
              Space infrastructure systems lab
            </div>
            <h1 className="mt-2 max-w-2xl text-[26px] font-semibold leading-[1.15] tracking-tight text-ink sm:text-[34px]">
              Understand interconnected space infrastructure by running it.
            </h1>
            <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-ink-muted">
              CONFLUX is a deterministic simulation and engineering platform for satellite constellations,
              ground stations, communication networks, and orbital sustainability. Start with the live
              simulation, then design, analyze, and explore real orbital data in the same workspace.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Link href="/simulation" className="cf-btn cf-btn-primary h-10 px-4 text-[12px]">
                <Play aria-hidden="true" className="h-4 w-4" />
                Open Simulation
              </Link>
              <Link
                href={environmentHref("engineering", "designer")}
                className="cf-btn h-10 px-4 text-[12px]"
              >
                <DraftingCompass aria-hidden="true" className="h-4 w-4" />
                Start Building
              </Link>
              <Link
                href={environmentHref("explore", "academy")}
                className="cf-btn h-10 px-4 text-[12px]"
              >
                <GraduationCap aria-hidden="true" className="h-4 w-4" />
                Visit Academy
              </Link>
            </div>
          </div>

          <section
            aria-label="Resume recent work"
            className="cf-panel p-4"
            data-explain-id="landing-resume"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-semibold text-ink">Continue your work</h2>
              <span className="cf-badge cf-badge-inactive">{statusLabel}</span>
            </div>

            <div className="mt-3 rounded-md border border-line/70 bg-void/25 p-3">
              <div className="text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                Current simulation
              </div>
              <div className="mt-0.5 truncate text-[13px] font-medium text-ink">{activeScenario.name}</div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-ink-faint">
                <span>{formatElapsedSeconds(clockState.timeSeconds)}</span>
                <span>{formatUtcTimestamp(clockState.epochUnixSeconds + clockState.timeSeconds)}</span>
                <span>
                  {satelliteCount} satellites · {linkCount} active links
                </span>
              </div>
              <Link
                href="/simulation"
                className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-accent-strong hover:text-accent"
              >
                Resume simulation
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Link>
            </div>

            {ready && lastEnvironment !== null && recentWork.path !== null ? (
              <Link
                href={recentWork.path}
                className="mt-2 flex items-center justify-between gap-2 rounded-md border border-line/70 px-3 py-2 text-[11px] text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
              >
                <span className="min-w-0">
                  <span className="block text-[9px] uppercase tracking-[0.1em] text-ink-faint">
                    Last environment
                  </span>
                  <span className="truncate">{lastEnvironment.label}</span>
                </span>
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
              </Link>
            ) : null}

            <div className="mt-2 grid grid-cols-2 gap-2 text-[10px]">
              <div className="rounded-md border border-line/70 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[9px] uppercase tracking-[0.08em] text-ink-faint">
                  <Save aria-hidden="true" className="h-3 w-3" />
                  Saved designs
                </div>
                <div className="mt-0.5 font-mono text-[14px] text-ink">{ready ? designs.length : "—"}</div>
                <Link
                  href={environmentHref("engineering", "designer")}
                  className="mt-1 inline-flex items-center gap-1 text-[10px] text-accent-strong hover:text-accent"
                >
                  {currentDesign !== null ? "Continue design" : "Open designer"}
                  <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              <div className="rounded-md border border-line/70 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[9px] uppercase tracking-[0.08em] text-ink-faint">
                  <BookOpen aria-hidden="true" className="h-3 w-3" />
                  Saved scenarios
                </div>
                <div className="mt-0.5 font-mono text-[14px] text-ink">
                  {ready ? savedScenarios.length : "—"}
                </div>
                <Link
                  href="/simulation"
                  className="mt-1 inline-flex items-center gap-1 text-[10px] text-accent-strong hover:text-accent"
                >
                  Open simulation
                  <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-line/70 px-2.5 py-2 text-[10px] text-ink-muted">
              <span>
                Academy progress: <span className="font-mono text-ink">{ready ? completedMissions : "—"}/6</span>{" "}
                missions complete
              </span>
              <Link
                href={environmentHref("explore", "academy")}
                className="shrink-0 text-[10px] text-accent-strong hover:text-accent"
              >
                Continue
              </Link>
            </div>
          </section>
        </header>

        <section aria-label="Four environments" className="mt-10">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-ink">Four environments, one platform</h2>
              <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-ink-muted">
                Simulation is the central environment. The other three share the same simulation state,
                infrastructure models, and saved work.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {ENVIRONMENTS.map((entry) => {
              const Icon = ENVIRONMENT_ICONS[entry.id];
              const featured = entry.id === "simulation";
              return (
                <Link
                  key={entry.id}
                  href={entry.href}
                  className={cn(
                    "group rounded-lg border p-4 transition-colors",
                    featured
                      ? "border-accent/35 bg-accent/[0.06] hover:border-accent/60"
                      : "border-line bg-panel/35 hover:border-line-strong hover:bg-panel/55",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex h-8 w-8 items-center justify-center rounded-md border",
                        featured
                          ? "border-accent/40 bg-accent/10 text-accent"
                          : "border-line text-ink-muted",
                      )}
                    >
                      <Icon aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    {featured ? (
                      <span className="cf-badge cf-badge-selected">Central</span>
                    ) : (
                      <ArrowRight
                        aria-hidden="true"
                        className="h-4 w-4 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink-muted"
                      />
                    )}
                  </div>
                  <h3 className="mt-3 text-[13px] font-semibold text-ink">{entry.label}</h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{entry.purpose}</p>
                  <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">{entry.shortPurpose}</p>
                </Link>
              );
            })}
          </div>
        </section>

        <section aria-label="Recommended experiments" className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-ink">Recommended experiments</h2>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                Short, guided starting points that load a registered simulation scenario.
              </p>
            </div>
            <Link
              href={environmentHref("explore", "academy", "experiments")}
              className="inline-flex items-center gap-1 text-[11px] text-accent-strong hover:text-accent"
            >
              All experiments
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {recommendedExperiments.map((track) => (
              <article
                key={track.id}
                className="flex flex-col rounded-lg border border-line bg-panel/35 p-3.5"
              >
                <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-accent">
                  {track.destination === "analytics" ? (
                    <Sparkles aria-hidden="true" className="h-3 w-3" />
                  ) : (
                    <FlaskConical aria-hidden="true" className="h-3 w-3" />
                  )}
                  {track.tag}
                </div>
                <h3 className="mt-1.5 text-[12px] font-semibold leading-snug text-ink">{track.title}</h3>
                <p className="mt-1.5 flex-1 text-[10px] leading-relaxed text-ink-muted">
                  {track.shortDescription}
                </p>
                <button
                  type="button"
                  onClick={() => startExperiment(track)}
                  className="cf-btn mt-3 h-8 w-full justify-center text-[10px]"
                >
                  Start experiment
                  <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </button>
              </article>
            ))}
          </div>
        </section>

        <section
          aria-label="Academy"
          className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-panel/35 p-4"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-accent/30 bg-accent/[0.08] text-accent">
              <GraduationCap aria-hidden="true" className="h-4.5 w-4.5" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[13px] font-semibold text-ink">Learn on the real tools</h2>
              <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-ink-muted">
                CONFLUX Academy teaches the real simulation, operations, resilience, and optimization
                workflow through six short validated missions. Progress is saved independently.
              </p>
            </div>
          </div>
          <Link
            href={environmentHref("explore", "academy")}
            className="cf-btn cf-btn-primary h-9 shrink-0 px-3.5 text-[11px]"
          >
            Open Academy
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </section>
      </div>
    </div>
  );
}
