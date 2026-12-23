"use client";

import { Activity, CheckCircle2, Circle, Play, Square, TestTube2 } from "lucide-react";
import {
  COST_MODEL_NOTE,
  DESIGN_DISRUPTION_OPTIONS,
  DESIGN_OBJECTIVE_FORMULAS,
  calculateDesignCost,
} from "@/lib/simulation/design/designConfig";
import { buildPreEvaluationChecks } from "@/lib/simulation/design/designEvaluation";
import type {
  DesignEvaluationReport,
  DesignOptimizationResult,
  DesignOptimizationSettings,
  EngineeringDesign,
} from "@/types/design";
import type { DesignEvaluationProgressState } from "@/hooks/useDesignEvaluation";
import type { DesignOptimizationProgressState } from "@/hooks/useDesignOptimization";
import { DesignOptimizerPanel } from "./DesignOptimizerPanel";
import { Badge, NumberField, SectionCard, SelectField, formatCost, formatPercent, formatScore } from "./ui";
import { useApplyEdit } from "./useDesignEditing";
import { cn } from "@/lib/utils/cn";

interface SimulateStageProps {
  design: EngineeringDesign;
  designFingerprint: string;
  evaluationState: DesignEvaluationProgressState;
  onRunEvaluation: () => void;
  onCancelEvaluation: () => void;
  report: DesignEvaluationReport | null;
  reportIsCurrent: boolean;
  optimizationState: DesignOptimizationProgressState;
  onRunOptimization: (settings: Partial<DesignOptimizationSettings>) => void;
  onCancelOptimization: () => void;
  proposal: DesignOptimizationResult | null;
  onApplyProposal: () => void;
  onRejectProposal: () => void;
  onOpenReport: () => void;
}

export function SimulateStage({
  design,
  designFingerprint,
  evaluationState,
  onRunEvaluation,
  onCancelEvaluation,
  report,
  reportIsCurrent,
  optimizationState,
  onRunOptimization,
  onCancelOptimization,
  proposal,
  onApplyProposal,
  onRejectProposal,
  onOpenReport,
}: SimulateStageProps) {
  const applyEdit = useApplyEdit();
  const preChecks = buildPreEvaluationChecks(design);
  const blocking = preChecks.filter((check) => !check.met);
  const times = design.evaluation.evaluationTimesSeconds;
  const firstTime = times[0] ?? 0;
  const lastTime = times[times.length - 1] ?? 1800;
  const cost = calculateDesignCost(design);
  const selectedDisruptions = new Set(design.disruptions);

  const updateTimes = (nextFirst: number, nextLast: number): string | null => {
    if (!Number.isFinite(nextFirst) || !Number.isFinite(nextLast)) return "Sample times must be finite numbers.";
    if (nextFirst < 0 || nextLast < 0) return "Sample times must be non-negative.";
    if (nextFirst > nextLast) return "The first sample time must not exceed the last sample time.";
    return applyEdit((current) => ({
      ...current,
      evaluation: { ...current.evaluation, evaluationTimesSeconds: [nextFirst, nextLast] },
    }));
  };

  const toggleDisruption = (id: EngineeringDesign["disruptions"][number]): void => {
    const nextSet = new Set(design.disruptions);
    if (nextSet.has(id)) nextSet.delete(id);
    else nextSet.add(id);
    const next = DESIGN_DISRUPTION_OPTIONS.map((option) => option.id).filter((entry) => nextSet.has(entry));
    applyEdit((current) => ({ ...current, disruptions: next }));
  };

  return (
    <div className="space-y-3">
      <SectionCard
        title="Validation before evaluation"
        description="Configuration, budget, count, and capacity gates are checked before any simulation starts. Performance constraints are measured by the isolated evaluation engine."
        explainId="design-validation"
      >
        <div className="grid gap-1.5 sm:grid-cols-2">
          {preChecks.map((check) => (
            <div
              key={check.id}
              className={cn(
                "flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-[10px]",
                check.met ? "border-signal/25 bg-signal/[0.04]" : "border-warn/35 bg-warn/[0.06]",
              )}
            >
              {check.met ? (
                <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" />
              ) : (
                <Circle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
              )}
              <div className="min-w-0">
                <div className="font-medium text-ink">{check.label}</div>
                <div className="mt-0.5 break-words text-[9px] leading-snug text-ink-muted">{check.detail}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 rounded-md border border-line/60 bg-panel-inset px-2.5 py-2 text-[9px] leading-relaxed text-ink-faint">
          <strong className="font-medium text-ink-muted">Performance gates measured during evaluation:</strong>{" "}
          coverage ≥ {formatPercent(design.constraints.minGeographicCoverage)} · connectivity ≥ {formatPercent(design.constraints.minNetworkConnectivity)} · resilience ≥ {formatScore(design.constraints.minResilience)} · post-disruption resilience ≥ {formatScore(design.constraints.minPerformanceAfterDisruption)} · configured capacity ≥ {design.constraints.minTotalCapacityMbps.toFixed(0)} Mbps. A gate set to 0 is disabled. The evaluation report shows every check with its actual measured value; the design is never changed to satisfy a gate.
        </div>
        {blocking.length > 0 ? (
          <div className="mt-2 rounded border border-warn/35 bg-warn/[0.07] px-2.5 py-2 text-[10px] text-warn" role="status">
            The design has {blocking.length} blocking configuration issue(s). Evaluation can still be requested; it will return an invalid-design report without running the simulation. Fix the issues above to evaluate actual performance.
          </div>
        ) : null}
      </SectionCard>

      <SectionCard
        title="Evaluation settings"
        description="Equivalent conditions make designs comparable. The same epoch, sample times, coverage grid, elevation, target regions, network settings, and resilience weights are stored in every report."
        explainId="design-evaluation-settings"
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <NumberField
            id="evaluation-first-time"
            label="First sample time"
            unit="simulated seconds"
            value={firstTime}
            min={0}
            max={86400}
            step={30}
            help="Relative to the design epoch. Default 0 s."
            onCommit={(value) => updateTimes(value, lastTime)}
          />
          <NumberField
            id="evaluation-last-time"
            label="Last sample time"
            unit="simulated seconds"
            value={lastTime}
            min={0}
            max={86400}
            step={30}
            help="Default 1,800 s (30 minutes). Both times are sampled in one isolated engine run."
            onCommit={(value) => updateTimes(firstTime, value)}
          />
          <SelectField
            label="Coverage grid step"
            value={String(design.evaluation.coverageSamplingStepDeg)}
            options={[
              { value: "15", label: "15° (finer, slower)" },
              { value: "30", label: "30° (default)" },
              { value: "45", label: "45° (coarser, faster)" },
              { value: "60", label: "60° (coarsest, fastest)" },
            ]}
            onChange={(value) => {
              const step = Number(value);
              applyEdit((current) => ({
                ...current,
                evaluation: { ...current.evaluation, coverageSamplingStepDeg: step },
              }));
            }}
            help="Latitude/longitude sampling step for coverage. Regional grid points are coarse; a single point represents a large area."
          />
          <NumberField
            id="evaluation-min-elevation"
            label="Coverage minimum elevation"
            unit="degrees"
            value={design.evaluation.coverageMinimumElevationDeg}
            min={0}
            max={90}
            step={1}
            help="A grid point counts as covered only when a satellite is at least this high above its horizon."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                evaluation: { ...current.evaluation, coverageMinimumElevationDeg: value },
              }))
            }
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[9px] leading-relaxed text-ink-faint">
          <span>Epoch: <span className="font-mono text-ink-muted">{new Date(design.epochUnixSeconds * 1000).toISOString()}</span></span>
          <span>Target regions: <span className="text-ink-muted">{design.objectives.targetRegions.join(", ")}</span></span>
          <span>Coverage definition: <span className="text-ink-muted">{design.objectives.coverageDefinition}</span></span>
          <span>Resilience weights: equal defaults (availability/connectivity/coverage/demand-served 0.25 each)</span>
        </div>
        <details className="mt-2 text-[10px] text-ink-muted">
          <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">How evaluation works and what it does not do</summary>
          <ul className="mt-1.5 list-inside list-disc space-y-0.5 leading-relaxed">
            <li>Validates the configuration, then builds a fresh isolated simulation engine from your design; the active simulation and saved designs are not touched.</li>
            <li>Propagates all satellites with the two-body model, computes visibility and links with the existing network model, calculates coverage and capacity, evaluates resilience, and runs only the disruption tests you selected.</li>
            <li>Runs the existing Infrastructure Intelligence engine for vulnerabilities and up to four suggested improvements. Suggestions are analysis, not silently applied changes.</li>
            <li>Records a structured report with actual measured results, reasons, tradeoffs, conditions, and limitations. Equivalent inputs produce the same measured results (timestamps are metadata only).</li>
            <li>Costs are illustrative relative units: {COST_MODEL_NOTE}</li>
          </ul>
        </details>
      </SectionCard>

      <SectionCard
        title="Disruption-based design testing"
        description="Select any combination of existing disruption models. Each runs in an isolated engine with the selected design and restores state after measurement; the active simulation never changes."
        explainId="design-disruptions"
        actions={<Badge tone={design.disruptions.length > 0 ? "info" : "warn"}>{design.disruptions.length} selected</Badge>}
      >
        <div className="grid gap-1.5 sm:grid-cols-2">
          {DESIGN_DISRUPTION_OPTIONS.map((option) => {
            const checked = selectedDisruptions.has(option.id);
            return (
              <label
                key={option.id}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2",
                  checked ? "border-accent/35 bg-accent/[0.05]" : "border-line/70 bg-panel-inset/60 hover:border-line-strong",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleDisruption(option.id)}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-sky-400"
                />
                <span className="min-w-0">
                  <span className="block text-[10px] font-medium text-ink">{option.label}</span>
                  <span className="mt-0.5 block text-[9px] leading-snug text-ink-faint">{option.description}</span>
                </span>
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
          For node/link and compound scenarios, deterministic targets are chosen from the design (for example the first operational satellite or ground station in id order) using the existing disruption test engine. Environmental effects use the engine&apos;s communication-interference, demand-surge, and space-weather events for 600 simulated seconds and then end. If no disruption is selected, the resilience objective falls back to baseline resilience and a post-disruption constraint above 0 is reported as unmet.
        </p>
      </SectionCard>

      <SectionCard
        title="Run evaluation"
        description={`Objective: ${design.objectives.primary}. ${DESIGN_OBJECTIVE_FORMULAS[design.objectives.primary]}`}
        explainId="design-run-evaluation"
      >
        <div className="flex flex-wrap items-center gap-2">
          {evaluationState.running ? (
            <>
              <button type="button" onClick={onCancelEvaluation} className="cf-btn cf-btn-danger h-8 text-[10px]">
                <Square aria-hidden="true" className="h-3 w-3" /> Cancel evaluation
              </button>
              <div className="min-w-0 flex-1 text-[10px] text-ink-muted" role="status" aria-live="polite">
                <div className="flex items-center gap-1.5">
                  <Activity aria-hidden="true" className="h-3.5 w-3.5 animate-pulse text-accent" />
                  {evaluationState.label || "Evaluating design…"}
                </div>
                <div className="mt-0.5 text-[9px] text-ink-faint">Stage: {evaluationState.stage || "starting"} · isolated engine, no active-simulation changes</div>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={onRunEvaluation}
              className="cf-btn cf-btn-primary h-8 text-[10px]"
              data-explain-id="design-evaluate-button"
            >
              <Play aria-hidden="true" className="h-3.5 w-3.5" /> Evaluate design
            </button>
          )}
          <span className="text-[9px] text-ink-faint">
            {design.satellites.length} sat · {design.groundStations.length} GS · cost {formatCost(cost.totalCost)} · {design.disruptions.length} disruption test(s)
          </span>
        </div>
        {evaluationState.running ? (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-label="Evaluation progress">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-accent" />
          </div>
        ) : null}
        {evaluationState.error !== null ? (
          <div className="mt-2 rounded border border-danger/35 bg-danger/[0.07] px-2.5 py-2 text-[10px] text-danger" role="alert">
            {evaluationState.error}
          </div>
        ) : null}

        {report !== null ? (
          <div
            className={cn(
              "mt-2 rounded-md border px-2.5 py-2",
              reportIsCurrent ? "border-signal/30 bg-signal/[0.045]" : "border-warn/35 bg-warn/[0.06]",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[10px] text-ink">
                {reportIsCurrent ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-signal">
                    <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" /> Latest evaluation matches this draft
                  </span>
                ) : (
                  <span className="font-medium text-warn">Report is from an earlier version of this draft — re-evaluate to refresh</span>
                )}
              </div>
              <button type="button" onClick={onOpenReport} className="cf-btn h-7 text-[10px]">
                Open report in Stage 5 →
              </button>
            </div>
            {reportIsCurrent ? (
              report.performance !== null ? (
                <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
                  <div className="rounded border border-line/60 bg-panel-inset px-2 py-1.5">
                    <div className="text-[8px] uppercase tracking-wide text-ink-faint">Coverage</div>
                    <div className="font-mono text-[11px] text-ink">{formatPercent(report.performance.averageCoverage)}</div>
                  </div>
                  <div className="rounded border border-line/60 bg-panel-inset px-2 py-1.5">
                    <div className="text-[8px] uppercase tracking-wide text-ink-faint">Connectivity</div>
                    <div className="font-mono text-[11px] text-ink">{formatPercent(report.performance.averageConnectivity)}</div>
                  </div>
                  <div className="rounded border border-line/60 bg-panel-inset px-2 py-1.5">
                    <div className="text-[8px] uppercase tracking-wide text-ink-faint">Resilience</div>
                    <div className="font-mono text-[11px] text-ink">{formatScore(report.performance.averageResilienceScore)}</div>
                  </div>
                  <div className="rounded border border-line/60 bg-panel-inset px-2 py-1.5">
                    <div className="text-[8px] uppercase tracking-wide text-ink-faint">Post-disruption</div>
                    <div className="font-mono text-[11px] text-ink">{formatScore(report.performance.averagePostDisruptionResilience)}</div>
                  </div>
                  <div className="rounded border border-line/60 bg-panel-inset px-2 py-1.5">
                    <div className="text-[8px] uppercase tracking-wide text-ink-faint">Served demand</div>
                    <div className="font-mono text-[11px] text-ink">{formatPercent(report.performance.averageServedDemandFraction)}</div>
                  </div>
                  <div className="rounded border border-line/60 bg-panel-inset px-2 py-1.5">
                    <div className="text-[8px] uppercase tracking-wide text-ink-faint">Cost</div>
                    <div className="font-mono text-[11px] text-ink">{report.cost.totalCost.toFixed(0)} units</div>
                  </div>
                </div>
              ) : (
                <p className="mt-1.5 text-[10px] text-warn">Invalid design report: {report.constraintViolations.join(" ")}</p>
              )
            ) : null}
            {report.designId === design.id && report.fingerprint !== designFingerprint ? (
              <div className="mt-1 text-[9px] text-warn">
                Last evaluated fingerprint differs from the current draft fingerprint. Re-run evaluation before using the report in comparison or challenge completion.
              </div>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 flex items-center gap-1.5 text-[10px] text-ink-faint">
            <TestTube2 aria-hidden="true" className="h-3.5 w-3.5" />
            No evaluation report yet. Run evaluation to compute coverage, connectivity, capacity, resilience, vulnerabilities, disruption results, and the structured report.
          </p>
        )}
      </SectionCard>

      <DesignOptimizerPanel
        design={design}
        state={optimizationState}
        proposal={proposal}
        onRun={onRunOptimization}
        onCancel={onCancelOptimization}
        onApplyProposal={onApplyProposal}
        onRejectProposal={onRejectProposal}
      />
    </div>
  );
}
