"use client";

import { useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  Bot,
  ChartNoAxesCombined,
  CircleHelp,
  FlaskConical,
  GitBranch,
  GitCompareArrows,
  Leaf,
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
const SustainabilityAnalyticsPanel = dynamic(
  () => import("./SustainabilityPanel").then((mod) => mod.SustainabilityAnalyticsPanel),
  { loading: () => <PanelLoading label="sustainability analytics" /> },
);
const AutonomyAnalyticsPanel = dynamic(
  () => import("./AutonomyAnalyticsPanel").then((mod) => mod.AutonomyAnalyticsPanel),
  { loading: () => <PanelLoading label="autonomy analytics" /> },
);

const TABS: { id: AnalyticsTabId; label: string; icon: typeof ChartNoAxesCombined; group: "analysis" | "optimization" }[] = [
  { id: "overview", label: "Overview", icon: ChartNoAxesCombined, group: "analysis" },
  { id: "bottlenecks", label: "Bottlenecks", icon: GitBranch, group: "analysis" },
  { id: "compare", label: "Compare", icon: GitCompareArrows, group: "analysis" },
  { id: "time", label: "Time series", icon: Activity, group: "analysis" },
  { id: "sustainability", label: "Sustainability", icon: Leaf, group: "analysis" },
  { id: "autonomy", label: "Autonomy", icon: Bot, group: "analysis" },
  { id: "optimize", label: "Optimize", icon: SlidersHorizontal, group: "optimization" },
  { id: "design", label: "My design", icon: Wrench, group: "optimization" },
];

export function ResilienceWorkspace({
  lockedGroup,
}: {
  /** Phase 15: lock the workspace to one environment tool group. Omit for legacy behavior. */
  lockedGroup?: "analysis" | "optimization";
} = {}) {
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
  const workspaceMode = useInterfaceStore((state) => state.workspaceMode);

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

  const workspaceGroup = lockedGroup ?? (workspaceMode === "optimization" ? "optimization" : "analysis");
  const visibleTabs = TABS.filter((entry) => entry.group === workspaceGroup);
  const displayedTab = visibleTabs.some((entry) => entry.id === tab)
    ? tab
    : (visibleTabs[0]?.id ?? "overview");
  const selectWorkspace = (group: "analysis" | "optimization"): void => {
    setWorkspaceMode(group);
    if (group === "optimization") {
      if (tab !== "optimize" && tab !== "design") setTab("optimize");
    } else if (tab === "optimize" || tab === "design") {
      setTab("overview");
    }
  };

  return (
    <div className="h-full overflow-y-auto" data-explain-id="analytics-workspace">
      <div className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-4 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              {workspaceGroup === "optimization" ? "Optimization" : "Analysis"}
            </h1>
            <p className="mt-1 max-w-2xl text-[12px] text-ink-muted">
              {workspaceGroup === "optimization"
                ? "Configure constraints, run the optimizer, and compare designs."
                : "Measure resilience, compare scenarios, and find weak points."}
            </p>
          </div>
          <div className="rounded-md border border-line px-3 py-2 text-right">
            <div className="text-[10px] text-ink-faint">Active scenario</div>
            <div className="mt-0.5 text-[12px] font-medium text-ink">{scenario.name}</div>
            <div className="mt-0.5 font-mono text-[10px] text-ink-faint">
              {baseline.satellites.length} sats · {baseline.groundStations.length} stations · {formatCost(baseline.budget.totalBudget)} budget
            </div>
          </div>
        </header>

        {experiment !== null ? (
          <section className="mt-3 rounded-lg border border-accent/25 bg-accent/[0.04] px-3.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-accent-strong">
                  <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
                  Experiment D · Design a Resilient Constellation
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-ink-faint">
                  <span>Budget {formatCost(experiment.budget.totalBudget)}</span>
                  <span>Coverage {formatFraction(experiment.targetCoverage)}</span>
                  <span>Ground {formatFraction(experiment.targetGroundConnectivity)}</span>
                  <span>Post-disruption {formatScore(experiment.constraints.minPerformanceAfterDisruption ?? null)}</span>
                </div>
              </div>
              <button type="button" onClick={toggleCriteria} className="cf-btn h-8">
                <CircleHelp aria-hidden="true" className="h-3 w-3" />
                {criteriaOpen ? "Hide criteria" : "Completion criteria"}
              </button>
            </div>
            {criteriaOpen ? (
              <div className="mt-2.5 border-t border-line/60 pt-2.5 text-[11px]">
                <p className="text-ink-muted">{experiment.explanation}</p>
                <ul className="mt-2 list-inside list-disc space-y-0.5 text-[10px] text-ink-muted">
                  {experiment.completionCriteria.map((criterion) => (
                    <li key={criterion}>{criterion}</li>
                  ))}
                </ul>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => selectTab("design")} className="cf-btn cf-btn-primary h-8">
                    Build my design
                  </button>
                  <button type="button" onClick={() => selectTab("optimize")} className="cf-btn h-8">
                    Run optimizer
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="sticky top-0 z-10 -mx-4 mt-4 border-b border-line bg-abyss/95 px-4 backdrop-blur sm:-mx-6 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
            {lockedGroup === undefined ? (
              <div
                role="group"
                aria-label="Workspace"
                className="inline-flex shrink-0 rounded-md border border-line bg-void/40 p-0.5"
              >
                <button
                  type="button"
                  data-tutorial-id="workspace-switch-analysis"
                  aria-pressed={workspaceGroup === "analysis"}
                  onClick={() => selectWorkspace("analysis")}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded px-2.5 text-[11px] font-medium transition-colors",
                    workspaceGroup === "analysis"
                      ? "bg-accent/15 text-accent-strong"
                      : "text-ink-faint hover:text-ink",
                  )}
                >
                  <ChartNoAxesCombined aria-hidden="true" className="h-3.5 w-3.5" />
                  Analysis
                </button>
                <button
                  type="button"
                  data-tutorial-id="workspace-switch-optimization"
                  aria-pressed={workspaceGroup === "optimization"}
                  onClick={() => selectWorkspace("optimization")}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded px-2.5 text-[11px] font-medium transition-colors",
                    workspaceGroup === "optimization"
                      ? "bg-accent/15 text-accent-strong"
                      : "text-ink-faint hover:text-ink",
                  )}
                >
                  <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
                  Optimization
                </button>
              </div>
            ) : null}

            <div
              className="flex min-w-0 flex-wrap gap-1"
              role="tablist"
              aria-label={workspaceGroup === "optimization" ? "Optimization views" : "Analysis views"}
            >
              {visibleTabs.map((entry) => {
                const Icon = entry.icon;
                const active = displayedTab === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="tab"
                    data-tutorial-id={`analytics-tab-${entry.id}`}
                    aria-selected={active}
                    onClick={() => selectTab(entry.id)}
                    className={cn(
                      "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[11px] transition-colors",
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
        </div>

        <div className="mt-4">
          {displayedTab === "overview" ? (
            <OverviewPanel
              weights={weights}
              onWeightsChange={setWeights}
              coverage={coverage}
              onCoverageChange={setCoverage}
              activeScenarioName={scenario.name}
            />
          ) : null}
          {displayedTab === "bottlenecks" ? (
            <BottleneckPanel interSatelliteLinksEnabled={baseline.interSatelliteLinksEnabled} />
          ) : null}
          {displayedTab === "optimize" ? (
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
          {displayedTab === "design" ? (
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
          {displayedTab === "compare" ? (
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
          {displayedTab === "time" ? (
            <TimeSeriesPanel
              baseline={baseline}
              scenarioName={scenario.name}
              weights={weights}
              coverage={coverageOptions}
            />
          ) : null}
          {displayedTab === "sustainability" ? <SustainabilityAnalyticsPanel /> : null}
          {displayedTab === "autonomy" ? <AutonomyAnalyticsPanel /> : null}
        </div>
      </div>
    </div>
  );
}
