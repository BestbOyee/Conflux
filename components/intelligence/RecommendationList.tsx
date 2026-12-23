"use client";

import { CheckCircle2, CircleAlert, FlaskConical, Info } from "lucide-react";
import { Collapsible } from "@/components/ui/Collapsible";
import { cn } from "@/lib/utils/cn";
import type { InfrastructureRecommendation } from "@/types/intelligence";

function StatusBadge({ recommendation }: { recommendation: InfrastructureRecommendation }) {
  if (recommendation.status === "tested-improvement") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-medium text-emerald-200">
        <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
        Tested improvement
      </span>
    );
  }
  if (recommendation.status === "tested-no-improvement") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-amber-400/35 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-medium text-amber-200">
        <CircleAlert aria-hidden="true" className="h-3 w-3" />
        Tested · no improvement
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-line bg-white/[0.03] px-1.5 py-0.5 text-[9px] font-medium text-ink-faint">
      <Info aria-hidden="true" className="h-3 w-3" />
      Untested suggestion
    </span>
  );
}

function formatNumber(value: number | null, digits = 1): string {
  return value === null || !Number.isFinite(value) ? "n/a" : value.toFixed(digits);
}

function formatPercent(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "n/a" : `${(value * 100).toFixed(1)}%`;
}

export function RecommendationList({
  recommendations,
  testedCount,
  untestedCount,
  limitations,
}: {
  recommendations: readonly InfrastructureRecommendation[];
  testedCount: number;
  untestedCount: number;
  limitations: string;
}) {
  return (
    <section className="rounded-lg border border-line bg-panel/35 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[13px] font-semibold text-ink">Recommended interventions</h2>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Deterministic candidates from current vulnerabilities. Tested actions ran in isolated copies; untested suggestions never claim an improvement.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] text-ink-faint">
          <span>{testedCount} tested</span>
          <span>{untestedCount} untested</span>
        </div>
      </div>

      {recommendations.length === 0 ? (
        <p className="mt-3 rounded border border-line/70 px-3 py-2 text-[11px] text-ink-muted">
          No recommendations were generated for this snapshot. Recommendations appear only when a supported vulnerability or criticality finding produces a candidate action.
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          {recommendations.map((recommendation, index) => (
            <Collapsible
              key={recommendation.id}
              defaultOpen={index === 0}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  <span>{recommendation.title}</span>
                  <StatusBadge recommendation={recommendation} />
                </span>
              }
              description={recommendation.problem}
            >
              <div className="space-y-2 rounded-md border border-line/70 bg-void/30 p-3 text-[11px]">
                <div>
                  <div className="cf-section-label">Proposed intervention</div>
                  <p className="mt-1 text-ink-muted">{recommendation.proposedIntervention}</p>
                </div>
                <div>
                  <div className="cf-section-label">Expected improvement (measured, not predicted)</div>
                  <p
                    className={cn(
                      "mt-1",
                      recommendation.status === "tested-improvement"
                        ? "text-emerald-200"
                        : recommendation.status === "tested-no-improvement"
                          ? "text-amber-200"
                          : "text-ink-muted",
                    )}
                  >
                    {recommendation.expectedImprovement}
                  </p>
                </div>
                {recommendation.testResult !== null ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] border-collapse text-left font-mono text-[10px]">
                      <thead className="text-ink-faint">
                        <tr>
                          <th className="py-1 pr-3 font-medium">Metric (isolated test)</th>
                          <th className="py-1 pr-3 font-medium">Baseline</th>
                          <th className="py-1 pr-3 font-medium">After</th>
                          <th className="py-1 font-medium">Change</th>
                        </tr>
                      </thead>
                      <tbody className="text-ink-muted">
                        <tr className="border-t border-line/50">
                          <td className="py-1 pr-3">Resilience score</td>
                          <td className="py-1 pr-3">{formatNumber(recommendation.testResult.baseline.resilienceScore, 2)}</td>
                          <td className="py-1 pr-3">{formatNumber(recommendation.testResult.after.resilienceScore, 2)}</td>
                          <td className="py-1">{formatNumber(recommendation.testResult.delta.resilienceScore, 2)}</td>
                        </tr>
                        <tr className="border-t border-line/50">
                          <td className="py-1 pr-3">Served demand (Mbps)</td>
                          <td className="py-1 pr-3">{formatNumber(recommendation.testResult.baseline.servedDemandMbps)}</td>
                          <td className="py-1 pr-3">{formatNumber(recommendation.testResult.after.servedDemandMbps)}</td>
                          <td className="py-1">{formatNumber(recommendation.testResult.delta.servedDemandMbps)}</td>
                        </tr>
                        <tr className="border-t border-line/50">
                          <td className="py-1 pr-3">Unserved demand (Mbps)</td>
                          <td className="py-1 pr-3">{formatNumber(recommendation.testResult.baseline.unservedDemandMbps)}</td>
                          <td className="py-1 pr-3">{formatNumber(recommendation.testResult.after.unservedDemandMbps)}</td>
                          <td className="py-1">{formatNumber(recommendation.testResult.delta.unservedDemandMbps)}</td>
                        </tr>
                        <tr className="border-t border-line/50">
                          <td className="py-1 pr-3">Ground-reachable satellites</td>
                          <td className="py-1 pr-3">{recommendation.testResult.baseline.groundReachableSatellites}</td>
                          <td className="py-1 pr-3">{recommendation.testResult.after.groundReachableSatellites}</td>
                          <td className="py-1">{formatNumber(recommendation.testResult.delta.groundReachableSatellites, 0)}</td>
                        </tr>
                        <tr className="border-t border-line/50">
                          <td className="py-1 pr-3">Ground-network coverage</td>
                          <td className="py-1 pr-3">{formatPercent(recommendation.testResult.baseline.groundNetworkAccessCoverage)}</td>
                          <td className="py-1 pr-3">{formatPercent(recommendation.testResult.after.groundNetworkAccessCoverage)}</td>
                          <td className="py-1">
                            {recommendation.testResult.delta.groundNetworkAccessCoverage === null
                              ? "n/a"
                              : `${(recommendation.testResult.delta.groundNetworkAccessCoverage * 100).toFixed(1)} pp`}
                          </td>
                        </tr>
                        <tr className="border-t border-line/50">
                          <td className="py-1 pr-3">Connected components</td>
                          <td className="py-1 pr-3">{recommendation.testResult.baseline.connectedComponents}</td>
                          <td className="py-1 pr-3">{recommendation.testResult.after.connectedComponents}</td>
                          <td className="py-1">{formatNumber(recommendation.testResult.delta.connectedComponents, 0)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : null}
                <div>
                  <div className="cf-section-label">Evidence</div>
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-ink-muted">
                    {recommendation.evidence.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="cf-section-label">Tradeoffs &amp; cost</div>
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-ink-muted">
                    {recommendation.tradeoffs.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                    <li>
                      {recommendation.estimatedCost.modeled && recommendation.estimatedCost.amount !== null
                        ? `Estimated cost: ${recommendation.estimatedCost.amount} ${recommendation.estimatedCost.unit ?? ""} — ${recommendation.estimatedCost.note}`
                        : `Cost not modeled: ${recommendation.estimatedCost.note}`}
                    </li>
                  </ul>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-ink-faint">
                  <FlaskConical aria-hidden="true" className="h-3 w-3" />
                  Tested at T+{recommendation.testResult?.testedAtSimSeconds.toFixed(1) ?? "0"}s only; a tested result is snapshot evidence, not a guarantee.
                </div>
              </div>
            </Collapsible>
          ))}
        </div>
      )}
      <p className="mt-3 text-[10px] leading-relaxed text-ink-faint">{limitations}</p>
    </section>
  );
}
