"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  GraduationCap,
  ChartNoAxesCombined,
  CheckCircle2,
  Circle,
  FlaskConical,
  ListChecks,
  RotateCcw,
  Target,
} from "lucide-react";
import type { ScenarioDefinition } from "@/types/scenarios";
import { GUIDED_EXPERIMENT_TRACKS, type GuidedExperimentTrack } from "@/lib/scenarios/guidedExperiments";
import { evaluateExperimentProgress } from "@/lib/scenarios/experimentProgress";
import { createScenarioById, SCENARIO_SUMMARIES } from "@/lib/scenarios/scenarioRegistry";
import { calculateInfrastructureCost, configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import { evaluateConfigurationAt } from "@/lib/simulation/analysis/evaluation";
import { formatCost, formatFraction, formatMbps, formatScore } from "@/components/analytics/format";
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
  groundConnected: number | null;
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
      groundConnected: sample.resilience.connectivity.groundConnectedSatelliteFraction,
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
      groundConnected: null,
      unservedMbps: null,
      cost: calculateInfrastructureCost(config).totalCost,
    };
  }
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
 * registry and shows its learning objective, initial configuration/metrics,
 * instructions, indicators, completion criteria, and result explanation.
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
  const selectedTrack = useMemo(
    () =>
      GUIDED_EXPERIMENT_TRACKS.find((track) => track.id === selectedTrackId) ??
      GUIDED_EXPERIMENT_TRACKS.find((track) => track.id === fallbackTrackId) ??
      GUIDED_EXPERIMENT_TRACKS[0]!,
    [selectedTrackId, fallbackTrackId],
  );

  const scenario = useMemo(() => createScenarioById(selectedTrack.scenarioId), [selectedTrack.scenarioId]);
  const initialMetrics = useMemo(() => computeInitialMetrics(scenario), [scenario]);
  const isActiveScenario = activeScenarioId === selectedTrack.scenarioId;
  const progress = useMemo(
    () =>
      isActiveScenario
        ? evaluateExperimentProgress(scenario.id, simulationState)
        : { steps: [], completedCount: 0, totalCount: 0, complete: false },
    [isActiveScenario, scenario.id, simulationState],
  );
  const scenariosById = useMemo(
    () => new Map(SCENARIO_SUMMARIES.map((summary) => [summary.id, summary])),
    [],
  );

  const selectTrack = (track: GuidedExperimentTrack): void => {
    setSelectedTrackId(track.id);
    setFallbackTrackId(track.id);
  };

  const openTrack = (track: GuidedExperimentTrack): void => {
    loadScenario(track.scenarioId);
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

  return (
    <div className="h-full overflow-y-auto" data-explain-id="experiments-catalog">
      <div className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-4 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-accent">
              <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
              Experiments
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink">Guided experiments</h1>
            <p className="mt-1 max-w-3xl text-[11px] leading-relaxed text-ink-muted">
              Space infrastructure is an interconnected system. Each track below uses the same live
              simulation engine, network graph, and typed event system. Challenge tracks reuse
              existing scenarios with a different investigative goal.
            </p>
          </div>
          <div className="cf-panel px-3 py-2 text-[10px] text-ink-faint">
            <div>
              {GUIDED_EXPERIMENT_TRACKS.length} guided tracks ·{" "}
              {new Set(GUIDED_EXPERIMENT_TRACKS.map((track) => track.scenarioId)).size} engine scenarios
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line/70 pt-2">
              <span>These are open-ended normal experiments.</span>
              <button
                type="button"
                onClick={() => router.push("/academy")}
                className="cf-btn h-7 text-[9px]"
              >
                <GraduationCap aria-hidden="true" className="h-3 w-3" />
                Open CONFLUX Academy
              </button>
            </div>
            <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
              Academy missions are guided tutorials with validated steps and progress, using these
              same registered scenarios.
            </p>
          </div>
        </header>

        <div className="mt-5 grid gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
          <nav aria-label="Experiment tracks" className="space-y-1.5">
            {GUIDED_EXPERIMENT_TRACKS.map((track) => {
              const active = track.id === selectedTrack.id;
              const running = activeScenarioId === track.scenarioId;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => selectTrack(track)}
                  aria-pressed={active}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2 text-left transition-colors",
                    active
                      ? "border-accent/45 bg-accent/[0.09]"
                      : "border-line/70 bg-panel/35 hover:border-line-strong hover:bg-white/[0.025]",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className={cn("text-[11px] font-medium leading-tight", active ? "text-ink" : "text-ink-muted")}>
                        {track.title}
                      </span>
                      {track.recommended ? (
                        <span className="cf-badge cf-badge-selected">Start here</span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-[9px] leading-tight text-ink-faint">
                      {track.subtitle}
                    </span>
                    <span className="mt-1 block text-[9px] leading-tight text-ink-faint">
                      {scenariosById.get(track.scenarioId)?.name ?? track.scenarioId}
                      {running ? <span className="text-signal"> · active</span> : null}
                    </span>
                  </span>
                  <ArrowRight aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-ink-faint" />
                </button>
              );
            })}
          </nav>

          <article className="cf-panel p-4 sm:p-5" aria-label={`Experiment guide: ${selectedTrack.title}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="cf-badge cf-badge-selected">{selectedTrack.tag}</span>
                  {isActiveScenario ? (
                    <span className="cf-badge cf-badge-operational">Scenario active</span>
                  ) : null}
                </div>
                <h2 className="mt-1.5 text-[18px] font-semibold tracking-tight text-ink">
                  {selectedTrack.title}
                </h2>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                  {selectedTrack.shortDescription}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <div className="cf-section-label">Engine scenario</div>
                <div className="mt-1 max-w-[220px] text-[11px] font-medium text-ink">
                  {scenario.name}
                </div>
                <div className="mt-0.5 font-mono text-[9px] text-ink-faint">
                  {scenario.id}
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <section className="cf-panel-inset p-3">
                <h3 className="cf-section-label flex items-center gap-1.5">
                  <Target aria-hidden="true" className="h-3 w-3 text-accent" />
                  Learning objective
                </h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">
                  {selectedTrack.learningObjective}
                </p>
              </section>
              <section className="cf-panel-inset p-3">
                <h3 className="cf-section-label">Initial system metrics (t = 0)</h3>
                <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                  {[
                    ["Links", String(initialMetrics.links)],
                    ["Resilience", formatScore(initialMetrics.score)],
                    ["Coverage", formatFraction(initialMetrics.coverage)],
                    ["Ground path", formatFraction(initialMetrics.groundConnected)],
                    ["Unserved", formatMbps(initialMetrics.unservedMbps ?? 0)],
                    ["Cost", formatCost(initialMetrics.cost)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded border border-line/70 bg-void/30 px-1.5 py-1.5">
                      <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">{label}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-ink">{value}</div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <section className="cf-panel-inset p-3">
                <h3 className="cf-section-label">Initial infrastructure</h3>
                <dl className="mt-2 space-y-1.5 text-[10px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-ink-faint">Satellites</dt>
                    <dd className="font-mono text-ink-muted">
                      {initialMetrics.satellites}
                      {scenario.resilienceExperiment !== undefined
                        ? ` (max ${scenario.resilienceExperiment.constraints.maxSatellites ?? "—"})`
                        : ""}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-ink-faint">Ground stations</dt>
                    <dd className="font-mono text-ink-muted">
                      {initialMetrics.stations}
                      {scenario.resilienceExperiment !== undefined
                        ? ` (max ${scenario.resilienceExperiment.constraints.maxGroundStations ?? "—"})`
                        : ""}
                    </dd>
                  </div>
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
                </dl>
                <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
                  {initialMetrics.satellites} satellites:{" "}
                  {scenario.satellites.map((satellite) => satellite.name).join(", ")}
                </p>
              </section>

              <section className="cf-panel-inset p-3">
                <h3 className="cf-section-label">What you do</h3>
                <ol className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-ink-muted">
                  {selectedTrack.instructions.map((instruction, index) => (
                    <li key={instruction} className="flex gap-1.5">
                      <span className="font-mono text-ink-faint">{index + 1}.</span>
                      <span>{instruction}</span>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <section className="cf-panel-inset p-3">
                <h3 className="cf-section-label">Performance indicators</h3>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {selectedTrack.indicators.map((indicator) => (
                    <li key={indicator} className="cf-badge normal-case tracking-normal">
                      {indicator}
                    </li>
                  ))}
                </ul>
              </section>
              <section className="cf-panel-inset p-3">
                <h3 className="cf-section-label flex items-center gap-1.5">
                  <ListChecks aria-hidden="true" className="h-3 w-3 text-accent" />
                  Completion criteria
                </h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[10px] leading-relaxed text-ink-muted">
                  {selectedTrack.completionCriteria.map((criterion) => (
                    <li key={criterion}>{criterion}</li>
                  ))}
                </ul>
              </section>
            </div>

            {isActiveScenario && progress.totalCount > 0 ? (
              <section className="mt-3 rounded-md border border-accent/25 bg-accent/[0.04] p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="cf-section-label">Live progress for the active simulation</h3>
                  <span className="font-mono text-[10px] text-accent-strong">
                    {progress.completedCount}/{progress.totalCount}
                  </span>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {progress.steps.map((step) => (
                    <li key={step.id} className="flex items-start gap-2 text-[10px] leading-relaxed">
                      <StatusDot complete={step.complete} />
                      <span className={step.complete ? "text-ink" : "text-ink-muted"}>
                        <span className="font-medium">{step.label}.</span>{" "}
                        <span className="text-ink-faint">{step.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                {progress.complete ? (
                  <p className="mt-2 rounded border border-signal/30 bg-signal/10 px-2 py-1.5 text-[10px] leading-relaxed text-signal">
                    All observed steps for this track are complete. Review what you learned below,
                    or reset to try another configuration.
                  </p>
                ) : null}
              </section>
            ) : null}

            <section className="mt-3 cf-panel-inset p-3">
              <h3 className="cf-section-label">What the results mean</h3>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ink-muted">
                {selectedTrack.explanation}
              </p>
            </section>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openTrack(selectedTrack)}
                className="cf-btn cf-btn-primary h-9 px-3 text-[11px] font-medium"
              >
                {selectedTrack.destination === "analytics" ? (
                  <ChartNoAxesCombined aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                {selectedTrack.destination === "analytics"
                  ? "Open in Analysis workspace"
                  : "Start experiment in Simulation"}
                <ArrowRight aria-hidden="true" className="h-3 w-3" />
              </button>
              {isActiveScenario ? (
                <button type="button" onClick={resetActiveExperiment} className="cf-btn h-9 px-3">
                  <RotateCcw aria-hidden="true" className="h-3 w-3" />
                  Reset active experiment
                </button>
              ) : null}
              <span className="text-[9px] leading-snug text-ink-faint">
                Sets the active scenario to its initial state at T+00:00:00 and clears events.
              </span>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
