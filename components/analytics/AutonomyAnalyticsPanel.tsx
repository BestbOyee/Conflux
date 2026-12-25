"use client";

import Link from "next/link";
import { ArrowRight, Bot } from "lucide-react";
import type { PolicyComparisonResult } from "@/types/agents";
import { useAutonomyStore } from "@/store/autonomyStore";
import { UTILITY_FORMULA_DISPLAY, UTILITY_FORMULA_LEGEND, formatMetric, formatPercent } from "@/components/autonomy/agentUi";

function ComparisonSummary({ result }: { result: PolicyComparisonResult }) {
  return (
    <div className="rounded-lg border border-line bg-panel/35 p-3">
      <div className="text-[10px] font-semibold text-ink">
        {result.runs.length} strategies compared under identical scenario initial state and event sequence
      </div>
      <div className="mt-1.5 overflow-x-auto">
        <table className="w-full min-w-[460px] border-collapse text-left text-[10px]">
          <thead>
            <tr className="border-b border-line text-[8px] uppercase tracking-[0.05em] text-ink-faint">
              <th className="py-1 pr-2">Run</th>
              <th className="py-1 pr-2">Actions</th>
              <th className="py-1 pr-2">Tasks done / failed</th>
              <th className="py-1 pr-2">Response s</th>
              <th className="py-1 pr-2">Pending approvals</th>
              <th className="py-1">Unserved Mbps</th>
            </tr>
          </thead>
          <tbody>
            {result.runs.map((run) => (
              <tr key={run.configId} className="border-b border-line/50">
                <td className="py-1 pr-2 text-ink">{run.label}</td>
                <td className="py-1 pr-2 font-mono text-ink">{run.metrics.actionsExecuted}</td>
                <td className="py-1 pr-2 font-mono text-ink">{run.metrics.tasksCompleted} / {run.metrics.tasksFailed}</td>
                <td className="py-1 pr-2 font-mono text-ink">{formatMetric(run.metrics.averageResponseTimeSeconds)}</td>
                <td className="py-1 pr-2 font-mono text-ink">{run.pendingApprovals}</td>
                <td className="py-1 font-mono text-ink">{formatMetric(run.finalUnservedDemandMbps)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Analytics view for Phase 14. Reuses runtime metrics and isolated policy
 * comparison results; it does not duplicate decision or simulation logic.
 */
export function AutonomyAnalyticsPanel() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const policyComparison = useAutonomyStore((state) => state.policyComparison);
  const strategyComparison = useAutonomyStore((state) => state.strategyComparison);
  const runPolicyComparison = useAutonomyStore((state) => state.runPolicyComparison);
  const runStrategyComparison = useAutonomyStore((state) => state.runStrategyComparison);
  if (snapshot === null) {
    return (
      <div className="rounded-lg border border-line bg-panel/35 p-4 text-[11px] text-ink-muted">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>No agent runtime is initialized yet. Open Autonomous Systems to initialize agents and record decisions.</span>
          <Link href="/autonomy" className="cf-btn h-7 text-[9px]">
            Open Autonomous Systems <ArrowRight aria-hidden="true" className="h-3 w-3" />
          </Link>
        </div>
      </div>
    );
  }
  const metrics = snapshot.metrics;
  const cards: Array<{ label: string; value: string; hint: string }> = [
    { label: "Mission completion", value: formatPercent(metrics.missionCompletionRate), hint: `${metrics.tasksCompleted} completed · ${metrics.tasksFailed} failed` },
    { label: "Average response", value: `${formatMetric(metrics.averageResponseTimeSeconds)} s`, hint: "Recorded from decision execution timing" },
    { label: "Average recovery", value: `${formatMetric(metrics.averageRecoveryTimeSeconds)} s`, hint: "Recorded from recovery actions" },
    { label: "Resource consumption", value: `${formatMetric(metrics.resourceUnitsUsed)} u`, hint: "Illustrative agent resource units" },
    { label: "Coordination overhead", value: formatMetric(metrics.coordinationOverhead), hint: `${metrics.messagesDelivered} messages delivered` },
    { label: "Communication failures", value: String(metrics.communicationFailures), hint: "Messages that could not be delivered" },
    { label: "Unauthorized attempts", value: String(metrics.unauthorizedActionAttempts), hint: "Blocked by capability or authorization" },
    { label: "Human interventions", value: String(metrics.humanInterventions), hint: "Approvals, pauses, overrides" },
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold text-ink">Autonomous systems analytics</h2>
          <p className="mt-0.5 max-w-3xl text-[10px] leading-relaxed text-ink-muted">
            Metrics come from actual runtime decisions, tasks, messages, approvals, and isolated policy comparisons. Agents are deterministic educational models, not trained machine learning or real spacecraft autonomy.
          </p>
        </div>
        <Link href="/autonomy" className="cf-btn h-7 text-[9px]">
          <Bot aria-hidden="true" className="h-3 w-3" /> Open Autonomous Systems
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-lg border border-line bg-panel/35 px-3 py-2.5">
            <div className="text-[9px] font-medium uppercase tracking-wide text-ink-faint">{card.label}</div>
            <div className="mt-1 font-mono text-[17px] leading-none text-ink">{card.value}</div>
            <div className="mt-1 text-[8px] leading-snug text-ink-faint">{card.hint}</div>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-line bg-panel/35 p-3 text-[9px] leading-relaxed text-ink-muted">
        <div className="font-mono text-[11px] text-ink">{UTILITY_FORMULA_DISPLAY}</div>
        <div>{UTILITY_FORMULA_LEGEND}</div>
        <div className="mt-0.5">Utility-based policy scores candidates with this normalized formula. Rule-based, priority-based, and cooperative policies use documented deterministic selection rules and communicate candidate scores and explanations.</div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={runPolicyComparison} className="cf-btn h-8 text-[10px]">
          Run policy comparison
        </button>
        <button type="button" onClick={runStrategyComparison} className="cf-btn h-8 text-[10px]">
          Run autonomy strategy comparison
        </button>
      </div>

      {policyComparison !== null ? (
        <div>
          <div className="mb-1.5 text-[11px] font-semibold text-ink">Policy comparison · {policyComparison.scenarioName}</div>
          <ComparisonSummary result={policyComparison} />
        </div>
      ) : (
        <p className="text-[10px] text-ink-faint">No policy comparison result yet. Run a comparison to evaluate policies under identical conditions.</p>
      )}
      {strategyComparison !== null ? (
        <div>
          <div className="mb-1.5 text-[11px] font-semibold text-ink">Manual versus autonomous strategy comparison</div>
          <ComparisonSummary result={strategyComparison} />
        </div>
      ) : null}

      <div className="rounded-lg border border-line bg-panel/35 p-3 text-[9px] leading-relaxed text-ink-faint">
        Decision counts: {snapshot.decisions.length} recorded · {snapshot.messages.length} messages · {snapshot.approvals.length} approval records · {snapshot.auditLog.length} human audit entries.
        {policyComparison !== null ? ` Latest policy comparison: ${policyComparison.runs.length} isolated runs over ${policyComparison.durationSimSeconds} s.` : ""}
      </div>
    </div>
  );
}
