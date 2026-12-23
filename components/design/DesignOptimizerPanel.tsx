"use client";

import { useState } from "react";
import { Check, RotateCcw, Sparkles, Square, X } from "lucide-react";
import {
  DESIGN_OBJECTIVE_LABELS,
  DESIGN_SINGLE_OBJECTIVE_IDS,
  designFingerprint,
} from "@/lib/simulation/design/designConfig";
import {
  DEFAULT_DESIGN_OPTIMIZATION_LIMITS,
} from "@/lib/simulation/design/designOptimizer";
import type {
  DesignObjectiveId,
  DesignOptimizationResult,
  DesignOptimizationSettings,
  DesignOptimizationSummary,
  EngineeringDesign,
} from "@/types/design";
import type { DesignOptimizationProgressState } from "@/hooks/useDesignOptimization";
import { Badge, NumberField, SectionCard, SelectField, formatPercent, formatScore } from "./ui";

interface DesignOptimizerPanelProps {
  design: EngineeringDesign;
  state: DesignOptimizationProgressState;
  proposal: DesignOptimizationResult | null;
  onRun: (settings: Partial<DesignOptimizationSettings>) => void;
  onCancel: () => void;
  onApplyProposal: () => void;
  onRejectProposal: () => void;
}

function SummaryColumn({ label, summary }: { label: string; summary: DesignOptimizationSummary | null }) {
  if (summary === null) {
    return (
      <div className="rounded-md border border-line/60 bg-panel-inset px-2.5 py-2 text-[10px] text-ink-faint">
        {label}: no feasible design in this result.
      </div>
    );
  }
  return (
    <div className="rounded-md border border-line/60 bg-panel-inset px-2.5 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">{label}</div>
      <dl className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
        <dt className="text-ink-faint">Cost</dt>
        <dd className="text-right font-mono text-ink">{summary.totalCost.toFixed(0)} units</dd>
        <dt className="text-ink-faint">Coverage</dt>
        <dd className="text-right font-mono text-ink">{formatPercent(summary.coverage)}</dd>
        <dt className="text-ink-faint">Connectivity</dt>
        <dd className="text-right font-mono text-ink">{formatPercent(summary.connectivity)}</dd>
        <dt className="text-ink-faint">Served demand</dt>
        <dd className="text-right font-mono text-ink">{formatPercent(summary.servedDemandFraction)}</dd>
        <dt className="text-ink-faint">Resilience</dt>
        <dd className="text-right font-mono text-ink">{formatScore(summary.averageResilienceScore)}</dd>
        <dt className="text-ink-faint">Post-disruption</dt>
        <dd className="text-right font-mono text-ink">{formatScore(summary.averagePostDisruptionResilience)}</dd>
        <dt className="text-ink-faint">Worst case</dt>
        <dd className="text-right font-mono text-ink">{formatScore(summary.worstPostDisruptionResilience)}</dd>
        <dt className="text-ink-faint">Objective score</dt>
        <dd className="text-right font-mono text-ink">{summary.objectiveScore === null ? "n/a" : summary.objectiveScore.toFixed(3)}</dd>
        <dt className="text-ink-faint">Inventory</dt>
        <dd className="text-right font-mono text-ink">{summary.satelliteCount} sat · {summary.groundStationCount} GS</dd>
        <dt className="text-ink-faint">Configured capacity</dt>
        <dd className="text-right font-mono text-ink">{summary.totalConfiguredCapacityMbps.toFixed(0)} Mbps</dd>
        <dt className="text-ink-faint">Constraints</dt>
        <dd className={`text-right font-mono ${summary.constraintsSatisfied ? "text-signal" : "text-warn"}`}>
          {summary.constraintsSatisfied ? "satisfied" : `${summary.violations.length} issue(s)`}
        </dd>
      </dl>
      {summary.violations.length > 0 ? (
        <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-[9px] leading-snug text-warn">
          {summary.violations.map((item) => <li key={item}>{item}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

export function DesignOptimizerPanel({
  design,
  state,
  proposal,
  onRun,
  onCancel,
  onApplyProposal,
  onRejectProposal,
}: DesignOptimizerPanelProps) {
  const [objective, setObjective] = useState<DesignObjectiveId>(design.objectives.primary);
  const [maxEvaluations, setMaxEvaluations] = useState<number>(DEFAULT_DESIGN_OPTIMIZATION_LIMITS.maxEvaluations);
  const [maxIterations, setMaxIterations] = useState<number>(DEFAULT_DESIGN_OPTIMIZATION_LIMITS.maxIterations);

  const progressPercent =
    state.maxEvaluations > 0 ? Math.min(100, (state.evaluatedConfigurations / state.maxEvaluations) * 100) : 0;
  const staleProposal =
    proposal !== null &&
    state.running === false &&
    designFingerprint(proposal.baselineDesign) !== designFingerprint(design);

  return (
    <SectionCard
      title="Design optimization"
      description="Constraint-aware greedy local search over your design. The result is a best-found proposal; it never overwrites your design without an explicit Accept action."
      explainId="design-optimizer"
      actions={<Badge tone="proposed">Best found, not global proof</Badge>}
    >
      <div className="grid gap-2 sm:grid-cols-3">
        <SelectField
          label="Optimization objective"
          value={objective}
          options={DESIGN_SINGLE_OBJECTIVE_IDS.map((id) => ({ value: id, label: DESIGN_OBJECTIVE_LABELS[id] }))}
          onChange={(value) => setObjective(value as DesignObjectiveId)}
          help="Single objective used to rank candidates. Constraints always apply."
        />
        <NumberField
          id="optimizer-max-evaluations"
          label="Evaluation limit"
          unit="candidate configurations"
          value={maxEvaluations}
          min={5}
          max={500}
          step={5}
          help="Hard cap on candidate simulations per run (5–500). Smaller limits finish faster."
          onCommit={(value) => {
            if (!Number.isFinite(value) || value < 5 || value > 500) return "Evaluation limit must be between 5 and 500.";
            setMaxEvaluations(Math.round(value));
            return null;
          }}
        />
        <NumberField
          id="optimizer-max-iterations"
          label="Iteration limit"
          unit="accepted changes"
          value={maxIterations}
          min={1}
          max={20}
          step={1}
          help="Maximum accepted improving actions (1–20)."
          onCommit={(value) => {
            if (!Number.isFinite(value) || value < 1 || value > 20) return "Iteration limit must be between 1 and 20.";
            setMaxIterations(Math.round(value));
            return null;
          }}
        />
      </div>

      <div className="mt-2 rounded-md border border-line/60 bg-panel-inset px-2.5 py-2 text-[9px] leading-relaxed text-ink-muted">
        <strong className="font-medium text-ink">How the search works:</strong> each iteration generates deterministic candidate actions (add satellites and phase-shifted copies, add ground stations at candidate sites, adjust satellite RAAN/phase/inclination, increase node capacity; for cost efficiency, remove infrastructure). Each candidate is evaluated with the real orbital, visibility, network, capacity, resilience, and selected disruption models in an isolated engine and must satisfy your structure, budget, count, capacity, and performance constraints. One best improving feasible action is accepted per iteration. The engine does not run an exhaustive search and does not prove global optimality. If the baseline already satisfies constraints and the objective is cost efficiency, only removal actions are searched because additions cannot reduce cost.
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {state.running ? (
          <>
            <button type="button" onClick={onCancel} className="cf-btn cf-btn-danger h-8 text-[10px]">
              <Square aria-hidden="true" className="h-3 w-3" /> Cancel optimization
            </button>
            <span className="text-[10px] text-ink-muted" role="status" aria-live="polite">
              Searching: evaluated {state.evaluatedConfigurations} / {state.maxEvaluations} candidates · {state.iterations} / {state.maxIterations} accepted changes
            </span>
          </>
        ) : (
          <button
            type="button"
            onClick={() => onRun({ objective, maxEvaluations, maxIterations })}
            className="cf-btn cf-btn-primary h-8 text-[10px]"
            data-explain-id="design-optimize-button"
          >
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5" /> Run design optimization
          </button>
        )}
      </div>
      {state.running ? (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-valuemin={0} aria-valuemax={state.maxEvaluations} aria-valuenow={state.evaluatedConfigurations} aria-label="Optimization candidate evaluation progress">
          <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${progressPercent}%` }} />
        </div>
      ) : null}
      {state.error !== null ? (
        <div className="mt-2 rounded border border-danger/35 bg-danger/[0.07] px-2.5 py-2 text-[10px] text-danger" role="alert">
          {state.error}
        </div>
      ) : null}

      {proposal !== null ? (
        <div className="mt-3 rounded-lg border border-[#c084fc]/35 bg-[#c084fc]/[0.045] p-2.5" data-explain-id="design-optimization-proposal">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-[#d8b4fe]">
                Proposal · {proposal.objectiveLabel}
              </div>
              <p className="mt-0.5 text-[9px] leading-snug text-ink-muted">
                Evaluated {proposal.evaluatedConfigurations} candidate configuration(s), accepted {proposal.iterations} change(s). Limit: {proposal.limitReason ?? "none"}. Nothing has been applied to your draft.
              </p>
            </div>
            <Badge tone={proposal.bestDesign !== null ? "proposed" : "warn"}>
              {proposal.bestDesign !== null ? "Best-found feasible design" : "No feasible solution found"}
            </Badge>
          </div>

          <div className="mt-2 grid gap-2 md:grid-cols-2">
            <SummaryColumn label="Baseline (before)" summary={proposal.baselineSummary} />
            <SummaryColumn label="Best found (proposal)" summary={proposal.bestSummary} />
          </div>

          {proposal.actions.length > 0 ? (
            <div className="mt-2">
              <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Accepted changes (in order)</div>
              <ol className="mt-1 list-inside list-decimal space-y-0.5 text-[10px] text-ink-muted">
                {proposal.actions.map((action, index) => (
                  <li key={`${action.kind}-${action.targetId ?? index}-${index}`}>{action.label}</li>
                ))}
              </ol>
            </div>
          ) : null}

          {proposal.improvements.length > 0 ? (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[380px] border-collapse text-left text-[10px]">
                <thead>
                  <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                    <th className="py-1 pr-2 font-medium">Measured metric</th>
                    <th className="py-1 pr-2 font-medium">Before</th>
                    <th className="py-1 pr-2 font-medium">After</th>
                    <th className="py-1 font-medium">Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {proposal.improvements.map((row) => (
                    <tr key={row.metric} className="border-b border-line/50 last:border-b-0">
                      <td className="py-1 pr-2 text-ink-muted">{row.metric}</td>
                      <td className="py-1 pr-2 font-mono text-ink-faint">{row.before === null ? "n/a" : row.before.toFixed(3)}</td>
                      <td className="py-1 pr-2 font-mono text-ink">{row.after === null ? "n/a" : row.after.toFixed(3)}</td>
                      <td className={`py-1 font-mono ${row.delta !== null && row.delta > 0 ? "text-signal" : row.delta !== null && row.delta < 0 ? "text-warn" : "text-ink-faint"}`}>
                        {row.delta === null ? "n/a" : `${row.delta > 0 ? "+" : ""}${row.delta.toFixed(3)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {proposal.tradeoffs.length > 0 ? (
            <ul className="mt-2 list-inside list-disc space-y-0.5 text-[10px] leading-relaxed text-ink-muted">
              {proposal.tradeoffs.map((note) => <li key={note}>{note}</li>)}
            </ul>
          ) : null}

          <details className="mt-2 text-[10px] text-ink-muted">
            <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">Search explanation and reasons</summary>
            <ul className="mt-1.5 list-inside list-disc space-y-0.5 leading-relaxed">
              {proposal.explanation.map((entry) => <li key={entry}>{entry}</li>)}
              {proposal.reasons.map((entry) => <li key={entry}>{entry}</li>)}
            </ul>
            <p className="mt-1 text-[9px] text-ink-faint">{proposal.strategy}</p>
          </details>

          {staleProposal ? (
            <p className="mt-2 text-[9px] text-ink-faint">
              Proposal preview: components proposed for addition are drawn in violet wireframe in the 3D view. Accept applies only if your draft still matches the optimizer baseline.
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap gap-2">
            {proposal.bestDesign !== null ? (
              <button
                type="button"
                onClick={onApplyProposal}
                className="cf-btn cf-btn-primary h-8 text-[10px]"
                data-explain-id="design-accept-optimization"
              >
                <Check aria-hidden="true" className="h-3.5 w-3.5" /> Accept proposal (apply to draft)
              </button>
            ) : (
              <button type="button" onClick={onRun.bind(null, { objective, maxEvaluations, maxIterations })} className="cf-btn h-8 text-[10px]">
                <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" /> Try again with larger limits
              </button>
            )}
            <button type="button" onClick={onRejectProposal} className="cf-btn h-8 text-[10px]">
              <X aria-hidden="true" className="h-3.5 w-3.5" /> Reject / dismiss proposal
            </button>
          </div>
        </div>
      ) : null}
    </SectionCard>
  );
}
