"use client";

import { useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  ChartNoAxesCombined,
  CircleHelp,
  FlaskConical,
  GitBranch,
  GitCompareArrows,
  SlidersHorizontal,
  Wrench,
} from "lucide-react";
import { configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import { createDefaultDisruptionTests } from "@/lib/simulation/analysis/disruptionTesting";
import { createDefaultCandidateSet } from "@/lib/simulation/optimization/candidates";
import type {
  InfrastructureConfiguration,
  OptimizationResult,
} from "@/types/analysis";
import { useSimulationStore } from "@/store/simulationStore";
import { useAnalyticsStore } from "@/store/analyticsStore";
import type { AnalyticsTabId } from "@/store/analyticsStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { cn } from "@/lib/utils/cn";
import { OverviewPanel } from "./OverviewPanel";
import { BottleneckPanel } from "./BottleneckPanel";
import { toCoverageOptions } from "./types";
import { formatCost, formatFraction, formatScore } from "./format";

function PanelLoading({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center rounded-lg border border-line bg-panel/40 px-4 py-10 text-[11px] text-ink-faint">
      Loading {label}…
    </div>
  );
}

const OptimizationPanel = dynamic(() => import("./OptimizationPanel").then((mod) => mod.OptimizationPanel), {
  loading: () => <PanelLoading label="optimization controls" />,
});
const DesignPanel = dynamic(() => import("./DesignPanel").then((mod) => mod.DesignPanel), {
  loading: () => <PanelLoading label="design workspace" />,
});
const ComparisonPanel = dynamic(() => import("./ComparisonPanel").then((mod) => mod.ComparisonPanel), {
  loading: () => <PanelLoading label="comparison" />,
});
const TimeSeriesPanel = dynamic(() => import("./TimeSeriesPanel").then((mod) => mod.TimeSeriesPanel), {
  loading: () => <PanelLoading label="time series" />,
});

const TABS: { id: AnalyticsTabId; label: string; icon: typeof ChartNoAxesCombined; group: "analysis" | "optimization" }[] = [
  { id: "overview", label: "Overview", icon: ChartNoAxesCombined, group: "analysis" },
  { id: "bottlenecks", label: "Bottlenecks", icon: GitBranch, group: "analysis" },
  { id: "compare", label: "Compare", icon: GitCompareArrows, group: "analysis" },
  { id: "time", label: "Time Series", icon: Activity, group: "analysis" },
  { id: "optimize", label: "Optimize", icon: SlidersHorizontal, group: "optimization" },
  { id: "design", label: "My Design", icon: Wrench, group: "optimization" },
];

export function ResilienceWorkspace() {
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const activeScenarioId = activeScenario.id;
  const tab = useAnalyticsStore((state) => state.activeTab);
  const setTab = useAnalyticsStore((state) => state.setActiveTab);
  const weights = useAnalyticsStore((state) => state.weights);
  const setWeights = useAnalyticsStore((state) => state.setWeights);
  const coverage = useAnalyticsStore((state) => state.coverage);
  const setCoverage = useAnalyticsStore((state) => state.setCoverage);
  const storedOptimizer = useAnalyticsStore((state) => state.optimizerResult);
  const setStoredOptimizer = useAnalyticsStore((state) => state.setStoredOptimizer);
  const storedDesign = useAnalyticsStore((state) => state.customDesign);
  const setStoredDesign = useAnalyticsStore((state) => state.setStoredDesign);
  const criteriaOpen = useAnalyticsStore((state) => state.criteriaOpen);
  const toggleCriteria = useAnalyticsStore((state) => state.toggleCriteria);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);

  const scenario = activeScenario;
  const baseline = useMemo(() => configurationFromScenario(scenario), [scenario]);
  const experiment = scenario.resilienceExperiment ?? null;
  const coverageOptions = useMemo(() => toCoverageOptions(coverage), [coverage]);
  const defaultTests = useMemo(() => createDefaultDisruptionTests(), []);
  const designTests = useMemo(
    () =>
      experiment?.disruptionTests ??
      defaultTests.filter((test) => test.kind === "disable-satellite"),
    [experiment, defaultTests],
  );
  const designConstraints = useMemo(() => experiment?.constraints ?? {}, [experiment]);
  const designCandidateSet = useMemo(
    () =>
      experiment !== null
        ? {
            satellites: experiment.candidateSatellites,
            groundStations: experiment.candidateGroundStations,
            orbitAdjustments: experiment.candidateOrbitAdjustments,
            capacityUpgrades: experiment.candidateCapacityUpgrades,
          }
        : createDefaultCandidateSet(baseline),
    [baseline, experiment],
  );

  const settingsKey = useMemo(
    () => JSON.stringify({ scenarioId: activeScenarioId, weights, coverage }),
    [activeScenarioId, weights, coverage],
  );
  // A result is valid only for the scenario and analysis settings it was run with.
  const optimizerResult =
    storedOptimizer !== null &&
    storedOptimizer.scenarioId === activeScenarioId &&
    storedOptimizer.settingsKey === settingsKey
      ? storedOptimizer.result
      : null;
  const customDesign =
    storedDesign !== null && storedDesign.scenarioId === activeScenarioId
      ? storedDesign.config
      : null;
  const handleOptimizerResult = useCallback(
    (result: OptimizationResult | null) => {
      if (result === null) setStoredOptimizer(null);
      else {
        setStoredOptimizer({
          scenarioId: activeScenarioId,
          settingsKey,
          result,
        });
      }
    },
    [activeScenarioId, settingsKey, setStoredOptimizer],
  );
  const handleDesignChange = useCallback(
    (config: InfrastructureConfiguration | null) => {
      if (config === null) setStoredDesign(null);
      else setStoredDesign({ scenarioId: activeScenarioId, config });
    },
    [activeScenarioId, setStoredDesign],
  );

  const selectTab = (next: AnalyticsTabId): void => {
    setTab(next);
    setWorkspaceMode(next === "optimize" || next === "design" ? "optimization" : "analysis");
  };

  return (
    <div className="h-full overflow-y-auto" data-explain-id="analytics-workspace">
      <div className="mx-auto w-full max-w-[1400px] px-4 pb-16 pt-4 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-accent">
              {tab === "optimize" || tab === "design" ? "Optimization workspace" : "Analysis workspace"}
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink">
              Resilience analysis, optimization, and comparison
            </h1>
            <p className="mt-1 max-w-3xl text-[11px] leading-relaxed text-ink-muted">
              Measure availability, connectivity, capacity, and geographic coverage separately, inspect hypothetical node-removal bottlenecks,
              optimize a configuration under explicit budgets and constraints, compare configurations under equivalent conditions, and evaluate how orbital motion changes performance over time.
            </p>
          </div>
          <div className="rounded-lg border border-line bg-panel/50 px-3 py-2 text-right">
            <div className="text-[9px] uppercase tracking-[0.14em] text-ink-faint">Active scenario</div>
            <div className="mt-0.5 text-[12px] font-medium text-ink">{scenario.name}</div>
            <div className="mt-0.5 font-mono text-[9px] text-ink-faint">
              {baseline.satellites.length} sats · {baseline.groundStations.length} stations · {formatCost(baseline.budget.totalBudget)} budget
            </div>
          </div>
        </header>

        {experiment !== null ? (
          <section className="mt-4 rounded-lg border border-accent/25 bg-accent/[0.045] p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-accent-strong">
                  <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
                  Experiment D · Design a Resilient Constellation
                </div>
                <p className="mt-1 max-w-3xl text-[10px] leading-relaxed text-ink-muted">{experiment.explanation}</p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[9px] text-ink-faint">
                  <span>Budget {formatCost(experiment.budget.totalBudget)}</span>
                  <span>Target coverage {formatFraction(experiment.targetCoverage)}</span>
                  <span>Target ground-connected {formatFraction(experiment.targetGroundConnectivity)}</span>
                  <span>Post-disruption target {formatScore(experiment.constraints.minPerformanceAfterDisruption ?? null)}</span>
                  <span>{experiment.disruptionTests.map((test) => test.label).join(" · ")}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleCriteria}
                className="cf-btn"
              >
                <CircleHelp aria-hidden="true" className="h-3 w-3" />
                {criteriaOpen ? "Hide criteria" : "Completion criteria"}
              </button>
            </div>
            {criteriaOpen ? (
              <div className="mt-2 border-t border-line/60 pt-2 text-[10px]">
                <ul className="list-inside list-disc space-y-0.5 text-ink-muted">
                  {experiment.completionCriteria.map((criterion) => (
                    <li key={criterion}>{criterion}</li>
                  ))}
                </ul>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => selectTab("design")}
                    className="cf-btn cf-btn-primary"
                  >
                    Build my design
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab("optimize")}
                    className="cf-btn"
                  >
                    Run optimizer
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="sticky top-0 z-10 -mx-4 mt-4 border-b border-line bg-abyss/95 px-4 backdrop-blur sm:-mx-6 sm:px-6">
          <div className="flex gap-1 overflow-x-auto py-2" role="tablist" aria-label="Analysis and optimization views">
            {TABS.map((entry, index) => {
              const Icon = entry.icon;
              const active = tab === entry.id;
              const startsOptimization = entry.group === "optimization" && index > 0 && TABS[index - 1]?.group === "analysis";
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  data-tutorial-id={`analytics-tab-${entry.id}`}
                  aria-selected={active}
                  onClick={() => selectTab(entry.id)}
                  className={cn(
                    "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] transition-colors",
                    startsOptimization && "ml-3",
                    active
                      ? "border-accent/40 bg-accent/[0.1] text-accent-strong"
                      : "border-transparent text-ink-muted hover:bg-white/[0.035] hover:text-ink",
                  )}
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                  {entry.label}
                  {entry.id === "design" && experiment !== null && customDesign !== null ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-label="Design saved" />
                  ) : null}
                  {entry.id === "optimize" && optimizerResult !== null ? (
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        optimizerResult.status === "feasible" ? "bg-signal" : "bg-danger",
                      )}
                      aria-label="Optimizer result ready"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4">
          {tab === "overview" ? (
            <OverviewPanel
              weights={weights}
              onWeightsChange={setWeights}
              coverage={coverage}
              onCoverageChange={setCoverage}
              activeScenarioName={scenario.name}
            />
          ) : null}
          {tab === "bottlenecks" ? (
            <BottleneckPanel interSatelliteLinksEnabled={baseline.interSatelliteLinksEnabled} />
          ) : null}
          {tab === "optimize" ? (
            <OptimizationPanel
              key={`optimize-${activeScenarioId}`}
              baseline={baseline}
              experiment={experiment}
              weights={weights}
              coverage={coverageOptions}
              optimizerResult={optimizerResult}
              onResult={handleOptimizerResult}
            />
          ) : null}
          {tab === "design" ? (
            <DesignPanel
              key={`design-${activeScenarioId}`}
              baseline={baseline}
              candidateSet={designCandidateSet}
              weights={weights}
              coverage={coverageOptions}
              constraints={designConstraints}
              disruptionTests={designTests}
              targetGroundConnectivity={experiment?.targetGroundConnectivity}
              experimentMode={experiment !== null}
              onDesignChange={handleDesignChange}
            />
          ) : null}
          {tab === "compare" ? (
            <ComparisonPanel
              key={`compare-${activeScenarioId}`}
              activeScenarioId={activeScenarioId}
              activeScenarioName={scenario.name}
              activeBaseline={baseline}
              optimizerResult={optimizerResult}
              customDesign={customDesign}
              weights={weights}
              coverage={coverageOptions}
            />
          ) : null}
          {tab === "time" ? (
            <TimeSeriesPanel
              baseline={baseline}
              scenarioName={scenario.name}
              weights={weights}
              coverage={coverageOptions}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
