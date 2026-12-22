"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Eye, Play, RotateCcw, Wrench, X } from "lucide-react";
import {
  calculateInfrastructureCost,
  cloneInfrastructureConfiguration,
  validateConfigurationStructure,
} from "@/lib/simulation/analysis/configuration";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { Collapsible } from "@/components/ui/Collapsible";
import { evaluateConfigurationAtTimes } from "@/lib/simulation/analysis/evaluation";
import { runDisruptionTestSuite } from "@/lib/simulation/analysis/disruptionTesting";
import {
  applyOptimizationAction,
  generateCandidateActions,
} from "@/lib/simulation/optimization/candidates";
import { describeOptimizationAction } from "@/lib/simulation/optimization/optimizer";
import type {
  CoverageOptions,
  DisruptionTestSpec,
  InfrastructureConfiguration,
  OptimizationAction,
  OptimizationCandidateSet,
  OptimizationConstraints,
  ResilienceWeights,
} from "@/types/analysis";
import { useAnalyticsVisuals } from "./useAnalyticsVisuals";
import { formatCost, formatFraction, formatScore } from "./format";

const CARD = "rounded-lg border border-line bg-panel/50 p-3";
const LABEL = "text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint";

interface DesignEvaluation {
  cost: number;
  budget: number;
  structureViolations: string[];
  averageCoverage: number | null;
  minimumCoverage: number | null;
  averageGroundConnectivity: number | null;
  averageNetworkConnectivity: number | null;
  minimumNetworkConnectivity: number | null;
  averageDemandServed: number | null;
  averageResilience: number | null;
  averagePostDisruption: number | null;
  worstPostDisruption: number | null;
  constraintResults: { label: string; pass: boolean; actual: string; target: string }[];
}

interface DesignPanelProps {
  baseline: InfrastructureConfiguration;
  candidateSet: OptimizationCandidateSet;
  weights: ResilienceWeights;
  coverage: CoverageOptions;
  constraints: OptimizationConstraints;
  disruptionTests: DisruptionTestSpec[];
  targetGroundConnectivity?: number;
  experimentMode: boolean;
  onDesignChange: (config: InfrastructureConfiguration | null) => void;
}

function averageOrNull(values: (number | null)[]): number | null {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value));
  return valid.length === 0
    ? null
    : valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function minimumOrNull(values: (number | null)[]): number | null {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value));
  return valid.length === 0 ? null : Math.min(...valid);
}

function defaultTimes(): number[] {
  return [0, 1_800, 3_600];
}

export function DesignPanel({
  baseline,
  candidateSet,
  weights,
  coverage,
  constraints,
  disruptionTests,
  targetGroundConnectivity,
  experimentMode,
  onDesignChange,
}: DesignPanelProps) {
  const { showProposalIn3D } = useAnalyticsVisuals();
  const actions = useMemo(
    () => generateCandidateActions(baseline, candidateSet),
    [baseline, candidateSet],
  );
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [evaluation, setEvaluation] = useState<DesignEvaluation | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const composed = useMemo(() => {
    let config = cloneInfrastructureConfiguration(baseline);
    for (const index of [...selected].sort((left, right) => left - right)) {
      const action = actions[index];
      if (action === undefined) continue;
      const next = applyOptimizationAction(config, action);
      if (next !== null) config = next;
    }
    return config;
  }, [actions, baseline, selected]);

  useEffect(() => {
    onDesignChange(cloneInfrastructureConfiguration(composed));
  }, [composed, onDesignChange]);

  const cost = calculateInfrastructureCost(composed);
  const structure = validateConfigurationStructure(composed, constraints);
  const overBudget = cost.totalCost > composed.budget.totalBudget + 1e-6;

  const toggle = (index: number): void => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
    setEvaluation(null);
    setError(null);
  };

  const runEvaluation = (): void => {
    setEvaluating(true);
    setError(null);
    try {
      const samples = evaluateConfigurationAtTimes(composed, defaultTimes(), {
        weights,
        coverage,
      });
      const coverageValues = samples.map(
        (sample) => sample.resilience.coverage.selected.selectedCoverageFraction,
      );
      const groundValues = samples.map(
        (sample) => sample.resilience.connectivity.groundConnectedSatelliteFraction,
      );
      const networkValues = samples.map(
        (sample) => sample.resilience.connectivity.largestComponentFraction,
      );
      const demandValues = samples.map(
        (sample) => sample.resilience.capacity.servedDemandFraction,
      );
      const scoreValues = samples.map((sample) => sample.resilience.score);
      const averageCoverage = averageOrNull(coverageValues);
      const minimumCoverage = minimumOrNull(coverageValues);
      const averageGroundConnectivity = averageOrNull(groundValues);
      const averageNetworkConnectivity = averageOrNull(networkValues);
      const minimumNetworkConnectivity = minimumOrNull(networkValues);
      const averageDemandServed = averageOrNull(demandValues);
      const averageResilience = averageOrNull(scoreValues);

      let averagePostDisruption: number | null = null;
      let worstPostDisruption: number | null = null;
      if (disruptionTests.length > 0) {
        const suite = runDisruptionTestSuite(composed, disruptionTests, {
          weights,
          coverage,
          startTimeSeconds: 0,
        });
        averagePostDisruption = suite.averageAfterResilienceScore;
        worstPostDisruption = suite.worstAfterResilienceScore;
      }

      const constraintResults: DesignEvaluation["constraintResults"] = [];
      if (constraints.minGeographicCoverage !== undefined) {
        constraintResults.push({
          label: "Minimum sampled coverage",
          pass:
            minimumCoverage !== null &&
            minimumCoverage >= constraints.minGeographicCoverage - 1e-9,
          actual: formatFraction(minimumCoverage),
          target: formatFraction(constraints.minGeographicCoverage),
        });
      }
      if (targetGroundConnectivity !== undefined) {
        constraintResults.push({
          label: "Average ground-connected satellites",
          pass:
            averageGroundConnectivity !== null &&
            averageGroundConnectivity >= targetGroundConnectivity - 1e-9,
          actual: formatFraction(averageGroundConnectivity),
          target: formatFraction(targetGroundConnectivity),
        });
      }
      if (constraints.minNetworkConnectivity !== undefined) {
        constraintResults.push({
          label: "Minimum network connectivity (largest component share)",
          pass:
            minimumNetworkConnectivity !== null &&
            minimumNetworkConnectivity >= constraints.minNetworkConnectivity - 1e-9,
          actual: formatFraction(minimumNetworkConnectivity),
          target: formatFraction(constraints.minNetworkConnectivity),
        });
      }
      if (constraints.minPerformanceAfterDisruption !== undefined) {
        constraintResults.push({
          label: "Worst post-disruption resilience",
          pass:
            worstPostDisruption !== null &&
            worstPostDisruption >= constraints.minPerformanceAfterDisruption - 1e-9,
          actual: formatScore(worstPostDisruption),
          target: formatScore(constraints.minPerformanceAfterDisruption),
        });
      }

      setEvaluation({
        cost: cost.totalCost,
        budget: composed.budget.totalBudget,
        structureViolations: structure.violations,
        averageCoverage,
        minimumCoverage,
        averageGroundConnectivity,
        averageNetworkConnectivity,
        minimumNetworkConnectivity,
        averageDemandServed,
        averageResilience,
        averagePostDisruption,
        worstPostDisruption,
        constraintResults,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setEvaluation(null);
    } finally {
      setEvaluating(false);
    }
  };

  const groups: { title: string; predicate: (action: OptimizationAction) => boolean }[] = [
    { title: "Add satellites", predicate: (action) => action.kind === "add-satellite" },
    { title: "Add ground stations", predicate: (action) => action.kind === "add-ground-station" },
    { title: "Adjust existing orbits", predicate: (action) => action.kind === "adjust-orbit" },
    { title: "Upgrade capacity", predicate: (action) => action.kind === "increase-capacity" },
    { title: "Change demand", predicate: (action) => action.kind === "change-demand" },
  ];

  return (
    <div className="space-y-4" data-explain-id="design-panel">
      <section className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Wrench aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
              <div className={LABEL}>
                {experimentMode ? "My design · interactive configuration" : "Configuration builder"}
              </div>
              <ExplanationButton explanationId="optimization" />
            </div>
            <p className="mt-1 text-[11px] text-ink-faint">
              Select proposed changes, then evaluate them in an isolated engine. Nothing changes in the active simulation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded border px-2 py-1 font-mono text-[10px] ${overBudget ? "border-danger/40 text-danger" : "border-line text-ink-muted"}`}>
              {formatCost(cost.totalCost)} / {formatCost(composed.budget.totalBudget)}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelected(new Set());
                setEvaluation(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-line px-2 py-1 text-[10px] text-ink-muted hover:text-ink"
            >
              <RotateCcw aria-hidden="true" className="h-3 w-3" />
              Reset
            </button>
          </div>
        </div>
        {overBudget ? (
          <p className="mt-2 rounded border border-danger/30 bg-danger/[0.06] px-2.5 py-1.5 text-[10px] text-danger">
            This design exceeds the simulated budget by {formatCost(cost.totalCost - composed.budget.totalBudget)}. It can be inspected, but it is not a valid budgeted design.
          </p>
        ) : null}
        {structure.violations.length > 0 && !overBudget ? (
          <p className="mt-2 text-[10px] text-danger">{structure.violations[0]}</p>
        ) : null}
      </section>

      <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
        <section className={CARD}>
          <div className={LABEL}>Available changes</div>
          <div className="mt-2 space-y-1.5">
            {groups.map((group) => {
              const indexed = actions
                .map((action, index) => ({ action, index }))
                .filter(({ action }) => group.predicate(action));
              if (indexed.length === 0) return null;
              const selectedCount = indexed.filter(({ index }) => selected.has(index)).length;
              return (
                <Collapsible
                  key={group.title}
                  title={`${group.title} (${indexed.length}${selectedCount > 0 ? ` · ${selectedCount} selected` : ""})`}
                  defaultOpen={group.title === "Add satellites"}
                  className="border-b border-line/50 pb-2 last:border-0"
                >
                  <ul className="space-y-1">
                    {indexed.map(({ action, index }) => (
                      <li key={`${index}:${action.kind}`}>
                        <label className="flex cursor-pointer items-start gap-2 rounded border border-line/60 bg-void/25 px-2 py-1.5 text-[10px] text-ink-muted hover:border-line-strong">
                          <input
                            type="checkbox"
                            checked={selected.has(index)}
                            onChange={() => toggle(index)}
                            className="mt-0.5 accent-sky-400"
                          />
                          <span className="min-w-0">
                            <span className="block text-ink">{describeOptimizationAction(action)}</span>
                            <span className="font-mono text-[9px] text-ink-faint">
                              {action.kind === "add-satellite"
                                ? `+ ${formatCost(composed.budget.satelliteCost)}`
                                : action.kind === "add-ground-station"
                                  ? `+ ${formatCost(composed.budget.groundStationCost)}`
                                  : action.kind === "increase-capacity"
                                    ? `+ ${formatCost((action.addedCapacityMbps / 100) * composed.budget.capacityUpgradeCostPer100Mbps)}`
                                    : "No deployment cost"}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </Collapsible>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={runEvaluation}
              disabled={evaluating || structure.violations.length > 0}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-[10px] font-medium text-accent-strong hover:bg-accent/15 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play aria-hidden="true" className="h-3 w-3" />
              {evaluating ? "Evaluating…" : "Evaluate my design"}
            </button>
            <button
              type="button"
              onClick={() => showProposalIn3D(composed, baseline, "My design proposal")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-[10px] text-ink-muted hover:text-ink"
            >
              <Eye aria-hidden="true" className="h-3 w-3" />
              View design in 3D
            </button>
          </div>
          {error !== null ? <p className="mt-2 text-[10px] text-danger">{error}</p> : null}
        </section>

        <section className={CARD}>
          <div className={LABEL}>Design evaluation</div>
          {evaluation === null ? (
            <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
              Choose changes, then select Evaluate my design. The result shows before/after metrics, constraint checks, and the specified disruption result.
            </p>
          ) : (
            <div className="mt-3 space-y-3 text-[10px]">
              <div className="grid grid-cols-2 gap-2">
                {[
                  ["Average coverage", formatFraction(evaluation.averageCoverage)],
                  ["Minimum sampled coverage", formatFraction(evaluation.minimumCoverage)],
                  ["Average ground-connected", formatFraction(evaluation.averageGroundConnectivity)],
                  ["Average network connectivity", formatFraction(evaluation.averageNetworkConnectivity)],
                  ["Average demand served", formatFraction(evaluation.averageDemandServed)],
                  ["Average resilience", formatScore(evaluation.averageResilience)],
                  ["Post-disruption (avg)", formatScore(evaluation.averagePostDisruption)],
                  ["Post-disruption (worst)", formatScore(evaluation.worstPostDisruption)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded border border-line/60 bg-void/25 p-2">
                    <div className="text-[9px] uppercase tracking-[0.08em] text-ink-faint">{label}</div>
                    <div className="mt-0.5 font-mono text-[12px] text-ink">{value}</div>
                  </div>
                ))}
              </div>
              <div>
                <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-faint">Targets and constraints</div>
                <ul className="mt-1.5 space-y-1">
                  <li className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 text-ink-muted">
                      {overBudget ? <X className="h-3 w-3 text-danger" /> : <Check className="h-3 w-3 text-signal" />}
                      Budget
                    </span>
                    <span className="font-mono text-[9px] text-ink-faint">
                      {formatCost(evaluation.cost)} / {formatCost(evaluation.budget)}
                    </span>
                  </li>
                  {evaluation.constraintResults.map((check) => (
                    <li key={check.label} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1 text-ink-muted">
                        {check.pass ? <Check className="h-3 w-3 text-signal" /> : <X className="h-3 w-3 text-danger" />}
                        {check.label}
                      </span>
                      <span className="font-mono text-[9px] text-ink-faint">
                        {check.actual} / target {check.target}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              {evaluation.structureViolations.length > 0 ? (
                <p className="text-[10px] text-danger">{evaluation.structureViolations.join(" ")}</p>
              ) : null}
              <p className="text-[9px] leading-relaxed text-ink-faint">
                This design is saved as “My design” for the Compare tab. The optimizer recommendation appears after running the Optimize tab; compare both under the same times and tests.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
