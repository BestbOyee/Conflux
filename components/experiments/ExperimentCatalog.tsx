"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChartNoAxesCombined,
  CheckCircle2,
  Circle,
  Clock,
  FlaskConical,
  GraduationCap,
  RotateCcw,
  Target,
} from "lucide-react";
import type { ScenarioDefinition } from "@/types/scenarios";
import {
  CONGESTED_ORBIT_DEFAULT_OPTIONS,
  CONGESTED_ORBIT_SCENARIO_ID,
} from "@/lib/scenarios/advancedScenarios";
import { GUIDED_EXPERIMENT_TRACKS, type GuidedExperimentTrack } from "@/lib/scenarios/guidedExperiments";
import { evaluateExperimentProgress } from "@/lib/scenarios/experimentProgress";
import { OPERATIONS_CHALLENGE_DEFINITIONS } from "@/lib/operations/challenges/operationsChallenges";
import { createScenarioById } from "@/lib/scenarios/scenarioRegistry";
import { calculateInfrastructureCost, configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import { evaluateConfigurationAt } from "@/lib/simulation/analysis/evaluation";
import { formatCost, formatFraction, formatMbps, formatScore } from "@/components/analytics/format";
import { Collapsible } from "@/components/ui/Collapsible";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { cn } from "@/lib/utils/cn";

interface InitialMetrics {
  satellites: number;
  stations: number;
  links: number;
  score: number | null;
  coverage: number | null;
  unassigned: number | null;
  unservedMbps: number | null;
  cost: number;
}

function computeInitialMetrics(scenario: ScenarioDefinition): InitialMetrics {
  const config = configurationFromScenario(scenario);
  try {
    const sample = evaluateConfigurationAt(config, 0);
    return {
      satellites: config.satellites.length,
      stations: config.groundStations.length,
      links: sample.state.metrics?.activeLinks ?? 0,
      score: sample.resilience.score,
      coverage: sample.resilience.coverage.selected.selectedCoverageFraction,
      unassigned: sample.resilience.connectivity.groundConnectedSatelliteFraction,
      unservedMbps: sample.resilience.capacity.unservedDemandMbps,
      cost: calculateInfrastructureCost(config).totalCost,
    };
  } catch {
    return {
      satellites: config.satellites.length,
      stations: config.groundStations.length,
      links: 0,
      score: null,
      coverage: null,
      unassigned: null,
      unservedMbps: null,
      cost: calculateInfrastructureCost(config).totalCost,
    };
  }
}

function difficultyFor(track: GuidedExperimentTrack): { label: string; minutes: number } {
  if (track.difficulty !== undefined) {
    return { label: track.difficulty, minutes: track.estimatedMinutes ?? 6 };
  }
  if (track.tag === "Baseline") return { label: "Starter", minutes: 3 };
  if (track.recommended) return { label: "Starter", minutes: 5 };
  if (track.tag === "Challenge") return { label: "Intermediate", minutes: 8 };
  if (track.destination === "analytics") return { label: "Advanced", minutes: 12 };
  return { label: "Guided", minutes: 6 };
}

function StatusDot({ complete }: { complete: boolean }) {
  return complete ? (
    <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-signal" />
  ) : (
    <Circle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
  );
}

/**
 * Guided experiment catalog. Each card opens an existing scenario from the
 * registry and shows its goal, difficulty, and start action first. Detailed
 * configuration, steps, indicators, and results sit behind disclosures.
 */
export function ExperimentCatalog() {
  const router = useRouter();
  const loadScenario = useSimulationStore((state) => state.loadScenario);
  const resetSimulation = useSimulationStore((state) => state.reset);
  const activeScenarioId = useSimulationStore((state) => state.activeScenarioId);
  const simulationState = useSimulationStore((state) => state.simulationState);
  const selectedTrackId = useInterfaceStore((state) => state.selectedGuidedTrackId);
  const setSelectedTrackId = useInterfaceStore((state) => state.setSelectedGuidedTrackId);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const clearAnalysisVisuals = useInterfaceStore((state) => state.clearAnalysisVisuals);
  const setAnalyticsTab = useAnalyticsStore((state) => state.setActiveTab);
  const notify = useFeedbackStore((state) => state.notify);

  const [fallbackTrackId, setFallbackTrackId] = useState("missing-satellite");
  const [orbitPopulation, setOrbitPopulation] = useState({
    planeCount: String(CONGESTED_ORBIT_DEFAULT_OPTIONS.planeCount),
    satellitesPerPlane: String(CONGESTED_ORBIT_DEFAULT_OPTIONS.satellitesPerPlane),
    clusterSatellites: String(CONGESTED_ORBIT_DEFAULT_OPTIONS.clusterSatellites),
  });
  const selectedTrack = useMemo(
    () =>
      GUIDED_EXPERIMENT_TRACKS.find((track) => track.id === selectedTrackId) ??
      GUIDED_EXPERIMENT_TRACKS.find((track) => track.id === fallbackTrackId) ??
      GUIDED_EXPERIMENT_TRACKS[0]!,
    [selectedTrackId, fallbackTrackId],
  );

  const scenario = useMemo(() => {
    if (selectedTrack.scenarioId === CONGESTED_ORBIT_SCENARIO_ID) {
      const options = {
        planeCount: Number(orbitPopulation.planeCount),
        satellitesPerPlane: Number(orbitPopulation.satellitesPerPlane),
        clusterSatellites: Number(orbitPopulation.clusterSatellites),
      };
      try {
        return createScenarioById(selectedTrack.scenarioId, { congestedOrbit: options });
      } catch {
        return createScenarioById(selectedTrack.scenarioId);
      }
    }
    return createScenarioById(selectedTrack.scenarioId);
  }, [selectedTrack.scenarioId, orbitPopulation]);
  const initialMetrics = useMemo(() => computeInitialMetrics(scenario), [scenario]);
  const isActiveScenario = activeScenarioId === selectedTrack.scenarioId;
  const progress = useMemo(
    () =>
      isActiveScenario
        ? evaluateExperimentProgress(scenario.id, simulationState)
        : { steps: [], completedCount: 0, totalCount: 0, complete: false },
    [isActiveScenario, scenario.id, simulationState],
  );
  const difficulty = difficultyFor(selectedTrack);

  const selectTrack = (track: GuidedExperimentTrack): void => {
    setSelectedTrackId(track.id);
    setFallbackTrackId(track.id);
  };

  const openTrack = (track: GuidedExperimentTrack): void => {
    if (track.scenarioId === CONGESTED_ORBIT_SCENARIO_ID) {
      try {
        loadScenario(track.scenarioId, {
          congestedOrbit: {
            planeCount: Number(orbitPopulation.planeCount),
            satellitesPerPlane: Number(orbitPopulation.satellitesPerPlane),
            clusterSatellites: Number(orbitPopulation.clusterSatellites),
          },
        });
      } catch (caught) {
        notify({
          kind: "error",
          message: "Could not load orbital population.",
          detail: caught instanceof Error ? caught.message : String(caught),
        });
        return;
      }
    } else {
      loadScenario(track.scenarioId);
    }
    selectEntity(null);
    clearAnalysisVisuals();
    setInspectorTab("inspect");
    if (track.destination === "analytics") {
      setAnalyticsTab(track.analyticsTab ?? "optimize");
      setWorkspaceMode(track.analyticsTab === "compare" ? "analysis" : "optimization");
    } else {
      setWorkspaceMode("simulation");
    }
    notify({
      kind: "info",
      message: `${track.title} loaded.`,
      detail: track.destination === "analytics" ? "Opening the Analysis workspace." : "Initial scenario state restored at T+00:00:00.",
    });
    router.push(track.destination === "analytics" ? "/analytics" : "/simulation");
  };

  const resetActiveExperiment = (): void => {
    resetSimulation();
    selectEntity(null);
    clearAnalysisVisuals();
    notify({
      kind: "info",
      message: `${selectedTrack.title} reset.`,
      detail: "Initial configuration restored; events cleared.",
    });
  };

  const openOperationalChallenge = (definition: (typeof OPERATIONS_CHALLENGE_DEFINITIONS)[number]): void => {
    loadScenario(definition.scenarioId);
    selectEntity(null);
    clearAnalysisVisuals();
    router.push("/operations");
    notify({
      kind: "info",
      message: `Loaded operations challenge: ${definition.title}`,
      detail: "Operational challenges run in Operations Control with live scheduling, telemetry, and evaluation.",
    });
  };

  return (
    <div className="h-full overflow-y-auto" data-explain-id="experiments-catalog">
      <div className="mx-auto w-full max-w-[1140px] px-4 pb-16 pt-4 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-ink">Experiments</h1>
            <p className="mt-1 max-w-2xl text-[12px] text-ink-muted">
              Run an open-ended experiment in the live simulation. Each experiment uses a registered scenario.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push("/academy")}
            className="cf-btn h-9 px-3"
          >
            <GraduationCap aria-hidden="true" className="h-3.5 w-3.5" />
            Guided tutorials in Academy
          </button>
        </header>

        <section
          aria-label="Operational challenges"
          className="mt-4 rounded-lg border border-line bg-panel/40 p-3"
          data-explain-id="operations-challenges-catalog"
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-muted">
                Operations challenges (Operations Control)
              </h2>
              <p className="mt-1 max-w-2xl text-[10px] leading-relaxed text-ink-faint">
                Four time-dependent challenges use the real operations scheduler, network allocation, telemetry, and
                evaluation. Each opens in Operations Control; existing guided experiments below are unchanged.
              </p>
            </div>
            <button
              type="button"
              onClick={() => router.push("/operations")}
              className="cf-btn h-8 text-[10px]"
            >
              Open Operations Control
              <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {OPERATIONS_CHALLENGE_DEFINITIONS.map((definition) => (
              <button
                key={definition.id}
                type="button"
                onClick={() => openOperationalChallenge(definition)}
                className="flex h-full flex-col items-start gap-1 rounded-md border border-line bg-void/30 p-2.5 text-left transition-colors hover:border-accent/45 hover:bg-accent/[0.05]"
              >
                <span className="cf-badge cf-badge-inactive">{definition.difficulty}</span>
                <span className="text-[11px] font-medium leading-snug text-ink">{definition.title}</span>
                <span className="text-[9px] leading-relaxed text-ink-faint">{definition.tagline}</span>
                <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[10px] text-accent-strong">
                  Load challenge <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </span>
              </button>
            ))}
          </div>
        </section>

        <div className="mt-4 grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <div>
            <label className="block lg:hidden">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                Choose an experiment
              </span>
              <select
                value={selectedTrack.id}
                onChange={(event) => {
                  const next = GUIDED_EXPERIMENT_TRACKS.find((track) => track.id === event.target.value);
                  if (next !== undefined) selectTrack(next);
                }}
                className="cf-input h-9 w-full cursor-pointer font-sans text-[12px]"
              >
                {GUIDED_EXPERIMENT_TRACKS.map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.title}
                  </option>
                ))}
              </select>
            </label>

            <nav aria-label="Experiment tracks" className="hidden space-y-1 lg:block">
              {GUIDED_EXPERIMENT_TRACKS.map((track) => {
                const active = track.id === selectedTrack.id;
                const running = activeScenarioId === track.scenarioId;
                const trackDifficulty = difficultyFor(track);
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => selectTrack(track)}
                    aria-pressed={active}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-left transition-colors",
                      active
                        ? "border-accent/45 bg-accent/[0.09]"
                        : "border-line/70 bg-panel/35 hover:border-line-strong hover:bg-white/[0.025]",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[12px] font-medium", active ? "text-ink" : "text-ink-muted")}>
                        {track.title}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-ink-faint">
                        {trackDifficulty.label}
                        {running ? <span className="text-signal"> · active</span> : null}
                      </span>
                    </span>
                    {track.recommended ? (
                      <span className="shrink-0 rounded border border-accent/30 bg-accent/10 px-1.5 py-0.5 font-mono text-[9px] text-accent-strong">
                        Start here
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </div>

          <article className="cf-panel min-w-0 p-4 sm:p-5" aria-label={`Experiment guide: ${selectedTrack.title}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="cf-badge cf-badge-selected normal-case tracking-normal">{selectedTrack.tag}</span>
              <span className="inline-flex items-center gap-1 rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                <Clock aria-hidden="true" className="h-3 w-3" />
                {difficulty.label} · ~{difficulty.minutes} min
              </span>
              {isActiveScenario ? (
                <span className="cf-badge cf-badge-operational">Active</span>
              ) : null}
            </div>

            <h2 className="mt-2 text-lg font-semibold tracking-tight text-ink">{selectedTrack.title}</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">{selectedTrack.shortDescription}</p>

            <div className="mt-3 flex gap-2 rounded-md border border-line/70 bg-void/30 px-3 py-2.5">
              <Target aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                  Learning objective
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">{selectedTrack.learningObjective}</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openTrack(selectedTrack)}
                className="cf-btn cf-btn-primary h-10 px-4 text-[12px]"
              >
                {selectedTrack.destination === "analytics" ? (
                  <ChartNoAxesCombined aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                {isActiveScenario ? "Restart experiment" : "Start experiment"}
                <ArrowRight aria-hidden="true" className="h-3 w-3" />
              </button>
              {isActiveScenario ? (
                <button type="button" onClick={resetActiveExperiment} className="cf-btn h-10 px-3">
                  <RotateCcw aria-hidden="true" className="h-3 w-3" />
                  Reset active experiment
                </button>
              ) : null}
              <p className="max-w-md text-[10px] leading-snug text-ink-faint">
                Start loads the registered scenario at T+00:00:00 and clears events. Reset restores that same baseline.
              </p>
            </div>

            {isActiveScenario && progress.totalCount > 0 ? (
              <section className="mt-4 rounded-md border border-accent/25 bg-accent/[0.04] p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                    Live progress
                  </h3>
                  <span className="font-mono text-[10px] text-accent-strong">
                    {progress.completedCount}/{progress.totalCount}
                  </span>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {progress.steps.map((step) => (
                    <li key={step.id} className="flex items-start gap-2 text-[11px] leading-snug">
                      <StatusDot complete={step.complete} />
                      <span className={step.complete ? "text-ink" : "text-ink-muted"}>
                        <span className="font-medium">{step.label}.</span>{" "}
                        <span className="text-ink-faint">{step.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                {progress.complete ? (
                  <p className="mt-2 rounded border border-signal/30 bg-signal/10 px-2 py-1.5 text-[10px] text-signal">
                    All observed steps for this experiment are complete.
                  </p>
                ) : null}
              </section>
            ) : null}

            {selectedTrack.scenarioId === CONGESTED_ORBIT_SCENARIO_ID ? (
              <Collapsible
                title="Orbital population configuration"
                description={`Default ${CONGESTED_ORBIT_DEFAULT_OPTIONS.satellitesPerPlane} sats × ${CONGESTED_ORBIT_DEFAULT_OPTIONS.planeCount} planes + ${CONGESTED_ORBIT_DEFAULT_OPTIONS.clusterSatellites} cluster satellites`}
                className="mt-4 rounded-md border border-line/70 bg-void/25 px-3 py-2"
              >
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1 text-[9px] text-ink-faint">
                    Planes (1–6)
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={orbitPopulation.planeCount}
                      onChange={(event) =>
                        setOrbitPopulation((previous) => ({ ...previous, planeCount: event.target.value }))
                      }
                      className="h-7 rounded border border-line bg-void/60 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[9px] text-ink-faint">
                    Sats / plane (1–12)
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={orbitPopulation.satellitesPerPlane}
                      onChange={(event) =>
                        setOrbitPopulation((previous) => ({ ...previous, satellitesPerPlane: event.target.value }))
                      }
                      className="h-7 rounded border border-line bg-void/60 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[9px] text-ink-faint">
                    Cluster sats (0–60)
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={orbitPopulation.clusterSatellites}
                      onChange={(event) =>
                        setOrbitPopulation((previous) => ({ ...previous, clusterSatellites: event.target.value }))
                      }
                      className="h-7 rounded border border-line bg-void/60 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none"
                    />
                  </label>
                </div>
                <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
                  Invalid values fall back to defaults for the preview. Starting or restarting the
                  scenario loads the chosen population and validates bounds. Changing this resets
                  the clock and events.
                </p>
              </Collapsible>
            ) : null}

            <div className="mt-4 space-y-2 border-t border-line/70 pt-3">
              <Collapsible
                title="Initial configuration & metrics"
                description={`${initialMetrics.satellites} satellites · ${initialMetrics.stations} stations · ${initialMetrics.links} active links`}
                className="border-b border-line/50 pb-2"
              >
                <div className="grid grid-cols-3 gap-1.5 text-center sm:grid-cols-6">
                  {[
                    ["Links", String(initialMetrics.links)],
                    ["Resilience", formatScore(initialMetrics.score)],
                    ["Coverage", formatFraction(initialMetrics.coverage)],
                    ["Ground path", formatFraction(initialMetrics.unassigned)],
                    ["Unserved", formatMbps(initialMetrics.unservedMbps ?? 0)],
                    ["Cost", formatCost(initialMetrics.cost)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded border border-line/70 px-1.5 py-1.5">
                      <div className="text-[9px] text-ink-faint">{label}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-ink">{value}</div>
                    </div>
                  ))}
                </div>
                <dl className="mt-2 space-y-1 text-[10px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-ink-faint">Inter-satellite links</dt>
                    <dd className="font-mono text-ink-muted">
                      {scenario.network?.interSatelliteLinksEnabled === true ? "Enabled" : "Disabled"}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-ink-faint">Simulated budget</dt>
                    <dd className="font-mono text-ink-muted">
                      {scenario.resilienceExperiment !== undefined
                        ? formatCost(scenario.resilienceExperiment.budget.totalBudget)
                        : "Not constrained"}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="shrink-0 text-ink-faint">Registered scenario</dt>
                    <dd className="text-right font-mono text-ink-muted">{scenario.name} · {scenario.id}</dd>
                  </div>
                </dl>
                <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
                  {scenario.satellites.map((satellite) => satellite.name).join(", ")}
                </p>
              </Collapsible>

              <Collapsible
                title="How to run this experiment"
                description={`${selectedTrack.instructions.length} steps · ${selectedTrack.indicators.length} indicators`}
                className="border-b border-line/50 pb-2"
              >
                <ol className="space-y-1.5 text-[10px] leading-relaxed text-ink-muted">
                  {selectedTrack.instructions.map((instruction, index) => (
                    <li key={instruction} className="flex gap-1.5">
                      <span className="font-mono text-ink-faint">{index + 1}.</span>
                      <span>{instruction}</span>
                    </li>
                  ))}
                </ol>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                      Indicators to watch
                    </div>
                    <ul className="mt-1 flex flex-wrap gap-1.5">
                      {selectedTrack.indicators.map((indicator) => (
                        <li key={indicator} className="cf-badge normal-case tracking-normal">
                          {indicator}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                      Completion criteria
                    </div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10px] leading-relaxed text-ink-muted">
                      {selectedTrack.completionCriteria.map((criterion) => (
                        <li key={criterion}>{criterion}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Collapsible>

              <Collapsible
                title="What the results mean"
                description="Interpretation and model limits"
                className="pb-1"
              >
                <p className="text-[10px] leading-relaxed text-ink-muted">{selectedTrack.explanation}</p>
              </Collapsible>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
