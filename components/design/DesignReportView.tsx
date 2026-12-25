"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Circle,
  FileText,
  Leaf,
  Save,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import {
  DEFAULT_DESIGN_SUSTAINABILITY_LIMITS,
  evaluateDesignSustainability,
} from "@/lib/sustainability/analytics/DesignSustainability";
import { SUSTAINABILITY_REGION_IDS, regionLabel } from "@/lib/sustainability/environment/OrbitalRegions";
import type {
  DesignDisruptionMetrics,
  DesignDisruptionResult,
  DesignEvaluationReport,
} from "@/types/design";
import { Badge, SectionCard, formatCost, formatNumber, formatPercent, formatScore } from "./ui";
import { cn } from "@/lib/utils/cn";

interface DesignReportViewProps {
  report: DesignEvaluationReport;
  isCurrent?: boolean;
  onSaveReport?: () => void;
  saveReportDisabled?: boolean;
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-md border border-line/60 bg-panel-inset px-2.5 py-2">
      <div className="text-[9px] uppercase tracking-wide text-ink-faint">{label}</div>
      <div className="mt-0.5 font-mono text-[12px] font-semibold text-ink">{value}</div>
      {hint !== undefined ? <div className="mt-0.5 text-[9px] leading-snug text-ink-faint">{hint}</div> : null}
    </div>
  );
}

function SideBySide({
  label,
  before,
  after,
  formatter,
}: {
  label: string;
  before: number | null;
  after: number | null;
  formatter: (value: number | null) => string;
}) {
  const delta = before !== null && after !== null ? after - before : null;
  return (
    <tr className="border-b border-line/50 last:border-b-0">
      <td className="py-1 pr-2 text-ink-muted">{label}</td>
      <td className="py-1 pr-2 text-right font-mono text-ink-faint">{formatter(before)}</td>
      <td className="py-1 pr-2 text-right font-mono text-ink">{formatter(after)}</td>
      <td className={cn("py-1 text-right font-mono", delta !== null && delta < 0 ? "text-warn" : delta !== null && delta > 0 ? "text-signal" : "text-ink-faint")}>
        {delta === null ? "n/a" : `${delta > 0 ? "+" : ""}${formatter(delta)}`}
      </td>
    </tr>
  );
}

function DisruptionSideBySide({ disruption }: { disruption: DesignDisruptionResult }) {
  const before = disruption.before;
  const after = disruption.after;
  const formatMbps = (value: number | null) => (value === null ? "n/a" : `${value.toFixed(0)} Mbps`);
  const formatCount = (value: number | null) => (value === null ? "n/a" : String(value));
  const metrics: Array<{ label: string; key: keyof DesignDisruptionMetrics; formatter: (value: number | null) => string }> = [
    { label: "Resilience score", key: "resilienceScore", formatter: formatScore },
    { label: "Operational coverage", key: "operationalCoverage", formatter: formatPercent },
    { label: "Ground-network coverage", key: "groundNetworkAccessCoverage", formatter: formatPercent },
    { label: "Connected components", key: "connectedComponents", formatter: formatCount },
    { label: "Active links", key: "activeLinks", formatter: formatCount },
    { label: "Served demand", key: "servedDemandMbps", formatter: formatMbps },
    { label: "Unserved demand", key: "unservedDemandMbps", formatter: formatMbps },
    { label: "Infrastructure availability", key: "availabilityFraction", formatter: formatPercent },
  ];
  return (
    <div className="mt-2 rounded-md border border-line/70 bg-panel-inset p-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold text-ink">{disruption.label}</div>
          <div className="mt-0.5 text-[9px] leading-snug text-ink-faint">{disruption.description}</div>
          <div className="mt-0.5 text-[9px] text-ink-muted">Target: {disruption.targetSummary}</div>
        </div>
        <Badge tone={disruption.supported ? (disruption.after === null ? "warn" : "info") : "warn"}>
          {disruption.supported ? (disruption.after === null ? "not measurable" : "measured") : "unsupported"}
        </Badge>
      </div>
      {disruption.reason !== null ? (
        <div className="mt-1.5 rounded border border-warn/30 bg-warn/[0.06] px-2 py-1.5 text-[9px] text-warn">{disruption.reason}</div>
      ) : null}
      {after !== null ? (
        <table className="mt-2 w-full border-collapse text-left text-[10px]">
          <thead>
            <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
              <th className="py-1 pr-2 font-medium">Metric</th>
              <th className="py-1 pr-2 text-right font-medium">Original design</th>
              <th className="py-1 pr-2 text-right font-medium">Disrupted</th>
              <th className="py-1 text-right font-medium">Delta</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map((entry) => (
              <SideBySide
                key={entry.key}
                label={entry.label}
                before={before[entry.key] as number | null}
                after={after[entry.key] as number | null}
                formatter={entry.formatter}
              />
            ))}
          </tbody>
        </table>
      ) : null}
      <div className="mt-2 grid gap-1.5 text-[9px] leading-relaxed text-ink-faint sm:grid-cols-2">
        <div>
          <strong className="font-medium text-ink-muted">Recovery:</strong>{" "}
          {disruption.restored !== null
            ? `Restored snapshot measured: resilience ${formatScore(disruption.restored.resilienceScore)}, unserved demand ${disruption.restored.unservedDemandMbps.toFixed(0)} Mbps.`
            : "No automatic restoration snapshot is modeled for this event type."}{" "}
          {disruption.recoveryNote ?? "The test engine restores node/link state after measurement; the active simulation is never involved."}
        </div>
        <div>
          <strong className="font-medium text-ink-muted">Propagation:</strong>{" "}
          {disruption.propagation !== null
            ? `${disruption.propagation.stages.length} stage(s) recorded by the existing failure propagation analysis.`
            : "The existing propagation chain is reported when node impacts are present."}
        </div>
      </div>
    </div>
  );
}

export function DesignReportView({
  report,
  isCurrent = true,
  onSaveReport,
  saveReportDisabled = false,
}: DesignReportViewProps) {
  const [selectedDisruptionId, setSelectedDisruptionId] = useState<string | null>(null);
  const performance = report.performance;
  const conditions = report.conditions;
  const inventory = report.inventory;
  const intelligence = report.intelligence;
  const objective = report.objective;
  const selectedDisruption =
    report.disruptions.find((entry) => entry.id === selectedDisruptionId) ??
    report.disruptions[0] ??
    null;
  const [sustainConstraintsEnabled, setSustainConstraintsEnabled] = useState(false);
  const [maxShellInput, setMaxShellInput] = useState(String(DEFAULT_DESIGN_SUSTAINABILITY_LIMITS.maxObjectsPerShell));
  const [maxLeoInput, setMaxLeoInput] = useState(String(Math.round(DEFAULT_DESIGN_SUSTAINABILITY_LIMITS.maxLeoShare * 100)));
  const sustainability = useMemo(() => {
    const maxShellParsed = Number(maxShellInput);
    const maxLeoParsed = Number(maxLeoInput);
    const validMaxShell = Number.isFinite(maxShellParsed) && maxShellParsed >= 0;
    const validMaxLeo = Number.isFinite(maxLeoParsed) && maxLeoParsed >= 0 && maxLeoParsed <= 100;
    return evaluateDesignSustainability(
      {
        satellites: report.inventory.satellites.map((satellite) => ({
          id: satellite.id,
          name: satellite.name,
          semiMajorAxisMeters: satellite.semiMajorAxisKm * 1_000,
        })),
      },
      sustainConstraintsEnabled
        ? {
            maxObjectsPerShell: validMaxShell ? Math.round(maxShellParsed) : DEFAULT_DESIGN_SUSTAINABILITY_LIMITS.maxObjectsPerShell,
            maxLeoShare: validMaxLeo ? maxLeoParsed / 100 : DEFAULT_DESIGN_SUSTAINABILITY_LIMITS.maxLeoShare,
          }
        : { maxObjectsPerShell: null, maxLeoShare: null },
    );
  }, [report.inventory.satellites, sustainConstraintsEnabled, maxShellInput, maxLeoInput]);

  return (
    <div className="space-y-3" data-explain-id="design-report">
      <SectionCard
        title={`Design report · ${report.designName}`}
        description="Every value below is a measured result from the isolated simulation engine for this exact design fingerprint. No values are fabricated or predicted."
        explainId="design-report-overview"
        actions={
          onSaveReport !== undefined ? (
            <button type="button" onClick={onSaveReport} disabled={saveReportDisabled} className="cf-btn cf-btn-primary h-8 text-[10px]">
              <Save aria-hidden="true" className="h-3.5 w-3.5" /> Save report
            </button>
          ) : null
        }
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={report.valid ? "good" : "bad"}>
            {report.valid ? "Valid evaluation" : "Invalid design report"}
          </Badge>
          <Badge tone={isCurrent ? "info" : "warn"}>{isCurrent ? "Matches current draft" : "Earlier draft version"}</Badge>
          <Badge>schema v{report.schemaVersion}</Badge>
          <span className="font-mono text-[9px] text-ink-faint">fingerprint {report.fingerprint.slice(0, 26)}…</span>
        </div>
        {!report.valid ? (
          <div className="mt-2 rounded border border-danger/35 bg-danger/[0.07] px-2.5 py-2 text-[10px] text-danger" role="alert">
            <div className="flex items-center gap-1.5 font-medium">
              <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" /> Evaluation stopped before simulation
            </div>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              {report.constraintViolations.map((violation) => <li key={violation}>{violation}</li>)}
            </ul>
          </div>
        ) : null}

        <div className="mt-2 rounded-md border border-line/60 bg-panel-inset px-2.5 py-2 text-[10px] leading-relaxed text-ink">
          <div className="font-medium text-ink">{report.summary.headline}</div>
          <div className="mt-1 text-[9px] leading-relaxed text-ink-muted">
            <strong className="text-ink-muted">Why:</strong> {report.summary.reasons.join(" ")}
          </div>
          {report.summary.tradeoffs.length > 0 ? (
            <ul className="mt-1 list-inside list-disc space-y-0.5 text-[9px] leading-relaxed text-ink-muted">
              {report.summary.tradeoffs.map((note) => <li key={note}>{note}</li>)}
            </ul>
          ) : null}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
          <Metric label="Total cost" value={formatCost(report.cost.totalCost)} hint={`Remaining ${formatCost(report.remainingBudget)}`} />
          <Metric label="Coverage" value={formatPercent(performance?.averageCoverage)} hint={`Min ${formatPercent(performance?.minimumCoverage)}`} />
          <Metric label="Connectivity" value={formatPercent(performance?.averageConnectivity)} hint={`Min ${formatPercent(performance?.minimumConnectivity)}`} />
          <Metric label="Resilience" value={formatScore(performance?.averageResilienceScore)} hint={`Worst post ${formatScore(performance?.worstPostDisruptionResilience)}`} />
          <Metric label="Served demand" value={formatPercent(performance?.averageServedDemandFraction)} hint={`${formatNumber(performance?.averageUnservedDemandMbps ?? 0, 1)} Mbps unserved avg`} />
          <Metric label="Configured capacity" value={`${formatNumber(inventory.totalConfiguredCapacityMbps, 0)} Mbps`} hint={`${inventory.satelliteCount} sat · ${inventory.groundStationCount} GS`} />
        </div>

        <details className="mt-2 text-[10px] text-ink-muted" open>
          <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">Evaluation conditions stored with this report</summary>
          <div className="mt-1.5 grid gap-1 text-[9px] leading-relaxed sm:grid-cols-2">
            <div>Epoch UTC: <span className="font-mono text-ink-muted">{new Date(conditions.epochUnixSeconds * 1000).toISOString()}</span></div>
            <div>Sample times: <span className="font-mono text-ink-muted">{conditions.evaluationTimesSeconds.join(", ")} s</span></div>
            <div>Coverage grid: <span className="font-mono text-ink-muted">{conditions.coverageSamplingStepDeg}° step · min elevation {conditions.coverageMinimumElevationDeg}°</span></div>
            <div>Coverage definition: <span className="font-mono text-ink-muted">{conditions.coverageDefinition}</span></div>
            <div>Target regions: <span className="font-mono text-ink-muted">{conditions.targetRegions.join(", ")}</span></div>
            <div>Inter-satellite links: <span className="font-mono text-ink-muted">{conditions.interSatelliteLinksEnabled ? "enabled" : "disabled"} · update every {conditions.networkUpdateIntervalSeconds} s</span></div>
            <div>Resilience weights: <span className="font-mono text-ink-muted">{Object.entries(conditions.resilienceWeights).map(([key, value]) => `${key} ${value}`).join(" · ")}</span></div>
            <div>Disruptions selected: <span className="font-mono text-ink-muted">{report.disruptions.length > 0 ? report.disruptions.map((entry) => entry.id).join(", ") : "none"}</span></div>
          </div>
        </details>
      </SectionCard>

      {performance !== null ? (
        <>
          <SectionCard title="Objective assessment and tradeoffs" description="The selected objective headline is shown with all individual objective values and the documented formula. The score is not a universal ranking." explainId="design-report-objectives">
            {objective !== null ? (
              <>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-[11px] font-semibold text-ink">{objective.primaryLabel}</span>
                  <span className="font-mono text-[13px] font-semibold text-accent-strong">{objective.scoreDisplay}</span>
                </div>
                <p className="mt-1 font-mono text-[9px] leading-relaxed text-ink-faint">{objective.formula}</p>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[620px] border-collapse text-left text-[10px]">
                    <thead>
                      <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                        <th className="py-1 pr-2 font-medium">Objective</th>
                        <th className="py-1 pr-2 font-medium">Measured value</th>
                        <th className="py-1 pr-2 font-medium">Weight</th>
                        <th className="py-1 pr-2 font-medium">Used in score</th>
                        <th className="py-1 font-medium">Formula</th>
                      </tr>
                    </thead>
                    <tbody>
                      {objective.metrics.map((metric) => (
                        <tr key={metric.id} className="border-b border-line/50 align-top last:border-b-0">
                          <td className="py-1.5 pr-2 font-medium text-ink">{metric.label}</td>
                          <td className="py-1.5 pr-2 font-mono text-ink-muted">{metric.displayValue}</td>
                          <td className="py-1.5 pr-2 font-mono text-ink-faint">{(metric.weight * 100).toFixed(1)}%</td>
                          <td className="py-1.5 pr-2 text-ink-muted">{metric.usedInScore ? "Yes" : "No"}</td>
                          <td className="py-1.5 font-mono text-[9px] leading-snug text-ink-faint">{metric.formula}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="mt-2 list-inside list-disc space-y-0.5 text-[10px] leading-relaxed text-ink-muted">
                  {objective.tradeoffNotes.map((note) => <li key={note}>{note}</li>)}
                </ul>
              </>
            ) : (
              <p className="text-[10px] text-ink-faint">No objective assessment available for this report.</p>
            )}
          </SectionCard>

          <SectionCard title="Coverage results" description={`Sampled ${conditions.coverageSamplingStepDeg}° grid, ${conditions.coverageMinimumElevationDeg}° minimum elevation, definition ${conditions.coverageDefinition}.`} explainId="design-report-coverage">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <Metric label="Average coverage" value={formatPercent(performance.averageCoverage)} />
              <Metric label="Minimum sampled coverage" value={formatPercent(performance.minimumCoverage)} />
              <Metric label="Average ground-connected" value={formatPercent(performance.averageGroundConnectedFraction)} />
              <Metric label="Minimum ground-connected" value={formatPercent(performance.minimumGroundConnectedFraction)} />
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-left text-[10px]">
                <thead>
                  <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                    <th className="py-1 pr-2 font-medium">Region</th>
                    <th className="py-1 pr-2 text-right font-medium">Average coverage</th>
                    <th className="py-1 pr-2 text-right font-medium">Minimum coverage</th>
                    <th className="py-1 text-right font-medium">Avg ground-network coverage</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.values(performance.targetRegionCoverage).map((entry) => (
                    <tr key={entry.region} className="border-b border-line/50 last:border-b-0">
                      <td className="py-1 pr-2 text-ink-muted">{entry.region}</td>
                      <td className="py-1 pr-2 text-right font-mono text-ink">{formatPercent(entry.averageCoverage)}</td>
                      <td className="py-1 pr-2 text-right font-mono text-ink-faint">{formatPercent(entry.minimumCoverage)}</td>
                      <td className="py-1 text-right font-mono text-ink-muted">{formatPercent(entry.averageGroundNetworkCoverage)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
              Coverage is evaluated from the actual satellite positions, line-of-sight rules, minimum elevation, operational status, and ground-network path checks. The regional grid is coarse (a point represents a large area) and is not population-weighted.
            </p>
          </SectionCard>

          <SectionCard title="Connectivity, capacity, and network characteristics" description="Averaged over the sampled evaluation times in the isolated engine." explainId="design-report-network">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
              <Metric label="Average connectivity" value={formatPercent(performance.averageConnectivity)} />
              <Metric label="Network connectivity metric" value={formatPercent(performance.averageNetworkConnectivity)} hint="Ground-connected + largest component" />
              <Metric label="Served demand fraction" value={formatPercent(performance.averageServedDemandFraction)} />
              <Metric label="Served demand" value={`${formatNumber(performance.averageServedDemandMbps, 1)} Mbps`} />
              <Metric label="Unserved demand" value={`${formatNumber(performance.averageUnservedDemandMbps, 1)} Mbps`} />
              <Metric label="Average active links" value={formatNumber(performance.averageActiveLinks, 2)} hint={`${formatNumber(performance.averageIsolatedNodes, 2)} isolated nodes avg`} />
            </div>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-4">
              <Metric label="Total nodes" value={String(performance.redundancy.totalNodes)} />
              <Metric label="Single points of failure" value={String(performance.redundancy.singlePointOfFailureNodeCount)} hint={`${performance.redundancy.articulationPointCount} articulation nodes`} />
              <Metric label="Bridge links" value={String(performance.redundancy.bridgeLinkCount)} />
              <Metric label="Vulnerable nodes" value={String(performance.redundancy.vulnerableNodeCount)} />
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-left text-[10px]">
                <thead>
                  <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                    <th className="py-1 pr-2 font-medium">Sample time</th>
                    <th className="py-1 pr-2 text-right font-medium">Resilience</th>
                    <th className="py-1 pr-2 text-right font-medium">Coverage</th>
                    <th className="py-1 pr-2 text-right font-medium">Connectivity</th>
                    <th className="py-1 pr-2 text-right font-medium">Served demand</th>
                    <th className="py-1 pr-2 text-right font-medium">Active links</th>
                    <th className="py-1 text-right font-medium">Operational</th>
                  </tr>
                </thead>
                <tbody>
                  {report.samples.map((sample) => (
                    <tr key={sample.simulationTimeSeconds} className="border-b border-line/50 last:border-b-0">
                      <td className="py-1 pr-2 font-mono text-ink-muted">T+{sample.simulationTimeSeconds.toFixed(0)} s</td>
                      <td className="py-1 pr-2 text-right font-mono text-ink">{formatScore(sample.resilienceScore)}</td>
                      <td className="py-1 pr-2 text-right font-mono text-ink">{formatPercent(sample.coverage)}</td>
                      <td className="py-1 pr-2 text-right font-mono text-ink">{formatPercent(sample.connectivity)}</td>
                      <td className="py-1 pr-2 text-right font-mono text-ink">{formatPercent(sample.servedDemandFraction)}</td>
                      <td className="py-1 pr-2 text-right font-mono text-ink-faint">{sample.activeLinks}</td>
                      <td className="py-1 text-right font-mono text-ink-faint">{sample.operationalSatellites} sat · {sample.operationalGroundStations} GS</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard title="Resilience and disruption test results" description="Before/after resilience under the selected disruption scenarios. Each test uses the existing disruption system and restores state after measurement." explainId="design-report-disruptions">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <Metric label="Average baseline resilience" value={formatScore(performance.averageResilienceScore)} hint={`Min ${formatScore(performance.minimumResilienceScore)}`} />
              <Metric label="Average post-disruption" value={formatScore(performance.averagePostDisruptionResilience)} />
              <Metric label="Worst post-disruption" value={formatScore(performance.worstPostDisruptionResilience)} />
              <Metric label="Disruption tests run" value={String(report.disruptions.length)} />
            </div>
            {report.disruptions.length === 0 ? (
              <p className="mt-2 text-[10px] text-ink-faint">No disruption tests were selected. Post-disruption metrics are unavailable; the resilience objective falls back to baseline resilience when no disruptions are selected.</p>
            ) : (
              <>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-[10px]">
                    <thead>
                      <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                        <th className="py-1 pr-2 font-medium">Disruption</th>
                        <th className="py-1 pr-2 text-right font-medium">Before resilience</th>
                        <th className="py-1 pr-2 text-right font-medium">After resilience</th>
                        <th className="py-1 pr-2 text-right font-medium">Delta</th>
                        <th className="py-1 pr-2 text-right font-medium">Unserved after</th>
                        <th className="py-1 pr-2 text-right font-medium">Availability after</th>
                        <th className="py-1 text-right font-medium">Restored</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.disruptions.map((disruption) => (
                        <tr key={disruption.id} className="border-b border-line/50 last:border-b-0">
                          <td className="py-1.5 pr-2">
                            <button
                              type="button"
                              onClick={() => setSelectedDisruptionId(disruption.id)}
                              className="cursor-pointer text-left font-medium text-accent-strong underline decoration-dotted underline-offset-2"
                            >
                              {disruption.label}
                            </button>
                            <div className="text-[9px] text-ink-faint">{disruption.supported ? disruption.targetSummary : disruption.reason ?? "unsupported"}</div>
                          </td>
                          <td className="py-1.5 pr-2 text-right font-mono text-ink-faint">{formatScore(disruption.before.resilienceScore)}</td>
                          <td className="py-1.5 pr-2 text-right font-mono text-ink">{formatScore(disruption.after?.resilienceScore ?? null)}</td>
                          <td className={cn("py-1.5 pr-2 text-right font-mono", (disruption.deltas?.resilienceScore ?? 0) < 0 ? "text-warn" : "text-ink-faint")}>
                            {disruption.deltas?.resilienceScore === null || disruption.deltas === null ? "n/a" : `${disruption.deltas.resilienceScore > 0 ? "+" : ""}${disruption.deltas.resilienceScore.toFixed(2)}`}
                          </td>
                          <td className="py-1.5 pr-2 text-right font-mono text-ink-faint">{disruption.after === null ? "n/a" : `${disruption.after.unservedDemandMbps.toFixed(0)} Mbps`}</td>
                          <td className="py-1.5 pr-2 text-right font-mono text-ink-faint">{formatPercent(disruption.after?.availabilityFraction ?? null)}</td>
                          <td className="py-1.5 text-right font-mono text-ink-faint">{formatScore(disruption.restored?.resilienceScore ?? null)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {selectedDisruption !== null ? <DisruptionSideBySide disruption={selectedDisruption} /> : null}
              </>
            )}
          </SectionCard>
        </>
      ) : null}

      <SectionCard title="Infrastructure inventory and orbital configuration" description="Saved configuration of the evaluated design; values come from the design inventory, not inferred." explainId="design-report-inventory">
        <div className="flex flex-wrap gap-1.5">
          <Badge>{inventory.satelliteCount} satellites</Badge>
          <Badge>{inventory.groundStationCount} ground stations</Badge>
          <Badge>{inventory.operationalStationCount} operational stations</Badge>
          <Badge>{inventory.offlineStationCount} offline stations</Badge>
          <Badge>{inventory.interSatelliteLinksEnabled ? "Inter-satellite links on" : "Inter-satellite links off"}</Badge>
          <Badge>Update interval {inventory.networkUpdateIntervalSeconds} s</Badge>
        </div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-[10px]">
            <thead>
              <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                <th className="py-1 pr-2 font-medium">Satellite</th>
                <th className="py-1 pr-2 font-medium">Category</th>
                <th className="py-1 pr-2 text-right font-medium">Altitude</th>
                <th className="py-1 pr-2 text-right font-medium">Inclination</th>
                <th className="py-1 pr-2 text-right font-medium">RAAN</th>
                <th className="py-1 pr-2 text-right font-medium">Anomaly</th>
                <th className="py-1 pr-2 text-right font-medium">Capacity</th>
                <th className="py-1 text-right font-medium">Range</th>
              </tr>
            </thead>
            <tbody>
              {inventory.satellites.map((satellite) => (
                <tr key={satellite.id} className="border-b border-line/50 last:border-b-0">
                  <td className="py-1 pr-2 text-ink">{satellite.name} <span className="font-mono text-[9px] text-ink-faint">({satellite.id})</span></td>
                  <td className="py-1 pr-2 text-ink-muted">{satellite.category}</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(satellite.altitudeKm, 0)} km</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(satellite.inclinationDeg, 1)}°</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(satellite.raanDeg, 1)}°</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(satellite.meanAnomalyDeg, 1)}°</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(satellite.communicationCapacityMbps, 0)} Mbps</td>
                  <td className="py-1 text-right font-mono text-ink-muted">{formatNumber(satellite.communicationRangeKm, 0)} km</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {inventory.groundStations.length > 0 ? (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-[10px]">
              <thead>
                <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                  <th className="py-1 pr-2 font-medium">Ground station</th>
                  <th className="py-1 pr-2 text-right font-medium">Latitude</th>
                  <th className="py-1 pr-2 text-right font-medium">Longitude</th>
                  <th className="py-1 pr-2 text-right font-medium">Min elevation</th>
                  <th className="py-1 pr-2 text-right font-medium">Capacity</th>
                  <th className="py-1 pr-2 text-right font-medium">Range</th>
                  <th className="py-1 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {inventory.groundStations.map((station) => (
                  <tr key={station.id} className="border-b border-line/50 last:border-b-0">
                    <td className="py-1 pr-2 text-ink">{station.name} <span className="font-mono text-[9px] text-ink-faint">({station.id})</span></td>
                    <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(station.latitudeDeg, 2)}°</td>
                    <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(station.longitudeDeg, 2)}°</td>
                    <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(station.minimumElevationDeg, 1)}°</td>
                    <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(station.communicationCapacityMbps, 0)} Mbps</td>
                    <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(station.communicationRangeKm, 0)} km</td>
                    <td className="py-1 text-right font-mono text-ink-muted">{station.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="mt-2 rounded border border-line/60 bg-panel-inset px-2.5 py-2 text-[9px] leading-relaxed text-ink-faint">
          <strong className="font-medium text-ink-muted">Cost breakdown:</strong> {report.cost.satelliteCount} satellites × {report.cost.satelliteCost / Math.max(1, report.cost.satelliteCount)} + {report.cost.groundStationCount} stations × {report.cost.groundStationCost / Math.max(1, report.cost.groundStationCount)} + capacity upgrades {formatNumber(report.cost.capacityUpgradeCost, 0)} = <strong className="font-mono text-ink">{formatCost(report.cost.totalCost)}</strong>. Remaining budget {formatCost(report.remainingBudget)}. Simplified illustrative relative units, not real prices.
        </div>
      </SectionCard>

      <SectionCard
        title="Constraint checks and violations"
        description="Configured gates are compared with measured results. Unmet checks are reported as violations and never auto-corrected."
        explainId="design-report-constraints"
        actions={<Badge tone={report.constraintViolations.length === 0 ? "good" : "bad"}>{report.constraintViolations.length} violation(s)</Badge>}
      >
        {report.constraintViolations.length > 0 ? (
          <ul className="mb-2 list-inside list-disc space-y-1 rounded border border-danger/30 bg-danger/[0.06] px-2.5 py-2 text-[10px] text-danger">
            {report.constraintViolations.map((violation) => <li key={violation}>{violation}</li>)}
          </ul>
        ) : null}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-[10px]">
            <thead>
              <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                <th className="py-1 pr-2 font-medium">Check</th>
                <th className="py-1 pr-2 font-medium">Actual</th>
                <th className="py-1 pr-2 font-medium">Target</th>
                <th className="py-1 pr-2 font-medium">Status</th>
                <th className="py-1 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {report.constraintChecks.map((check) => (
                <tr key={check.id} className="border-b border-line/50 align-top last:border-b-0">
                  <td className="py-1.5 pr-2 font-medium text-ink">{check.label}</td>
                  <td className="py-1.5 pr-2 font-mono text-ink-muted">{String(check.actual ?? "n/a")}</td>
                  <td className="py-1.5 pr-2 font-mono text-ink-faint">{String(check.target ?? "n/a")}</td>
                  <td className="py-1.5 pr-2">
                    <span className={cn("inline-flex items-center gap-1", check.met ? "text-signal" : "text-danger")}>
                      {check.met ? <CheckCircle2 aria-hidden="true" className="h-3 w-3" /> : <Circle aria-hidden="true" className="h-3 w-3" />}
                      {check.met ? "Met" : "Violated"}
                    </span>
                  </td>
                  <td className="py-1.5 text-[9px] leading-snug text-ink-faint">{check.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard
        title="Identified vulnerabilities and suggested improvements"
        description="Computed by the existing Infrastructure Intelligence engine on the isolated design state. Suggestions are not automatically applied; only recommendations marked tested were checked in isolated copies."
        explainId="design-report-intelligence"
      >
        {intelligence !== null ? (
          <>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone="bad">Critical {intelligence.vulnerabilities.countsBySeverity.critical}</Badge>
              <Badge tone="warn">High {intelligence.vulnerabilities.countsBySeverity.high}</Badge>
              <Badge>Medium {intelligence.vulnerabilities.countsBySeverity.medium}</Badge>
              <Badge>Low {intelligence.vulnerabilities.countsBySeverity.low}</Badge>
              <Badge tone="info">Single points of failure {intelligence.criticality.singlePointOfFailureNodeKeys.length}</Badge>
              <Badge>Articulation nodes {intelligence.criticality.articulationPointKeys.length}</Badge>
            </div>
            {intelligence.vulnerabilities.vulnerabilities.length > 0 ? (
              <details className="mt-2 text-[10px] text-ink-muted" open>
                <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">
                  <ShieldAlert aria-hidden="true" className="mr-1 inline h-3 w-3" />
                  Vulnerability findings ({intelligence.vulnerabilities.vulnerabilities.length})
                </summary>
                <ul className="mt-1.5 space-y-1.5">
                  {intelligence.vulnerabilities.vulnerabilities.slice(0, 12).map((finding) => (
                    <li key={finding.id} className="rounded border border-line/60 bg-panel-inset px-2 py-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-medium text-ink">{finding.name}</span>
                        <Badge tone={finding.severity === "critical" || finding.severity === "high" ? "bad" : finding.severity === "medium" ? "warn" : "neutral"}>
                          {finding.severity}
                        </Badge>
                        <span className="text-[9px] text-ink-faint">{finding.category}</span>
                      </div>
                      <p className="mt-0.5 text-[9px] leading-relaxed text-ink-muted">{finding.whyExists}</p>
                      {finding.evidence.length > 0 ? (
                        <p className="mt-0.5 text-[9px] leading-snug text-ink-faint">Evidence: {finding.evidence.join(" ")}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {intelligence.vulnerabilities.vulnerabilities.length > 12 ? (
                  <p className="mt-1 text-[9px] text-ink-faint">Showing the first 12 findings; full findings are stored in the saved report.</p>
                ) : null}
              </details>
            ) : (
              <p className="mt-2 text-[10px] text-ink-faint">No vulnerability findings were produced for this snapshot.</p>
            )}
            {intelligence.criticality.nodes.length > 0 ? (
              <details className="mt-2 text-[10px] text-ink-muted">
                <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">
                  Most critical infrastructure nodes
                </summary>
                <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
                  {intelligence.criticality.nodes.slice(0, 6).map((node) => (
                    <li key={node.key} className="rounded border border-line/60 bg-panel-inset px-2 py-1.5 text-[9px] leading-snug text-ink-muted">
                      <span className="font-medium text-ink">#{node.rank} {node.name}</span> · score {node.criticalityScore.toFixed(2)} · {node.kind}
                      {node.measures.articulationPoint ? " · articulation point" : ""}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </>
        ) : (
          <p className="text-[10px] text-ink-faint">The design was not valid, or intelligence analysis was unavailable, so no vulnerability findings were computed.</p>
        )}

        <div className="mt-2">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink">
            <Wrench aria-hidden="true" className="h-3.5 w-3.5 text-accent" /> Suggested improvements ({report.suggestedImprovements.length})
          </div>
          {report.suggestedImprovements.length === 0 ? (
            <p className="mt-1 text-[10px] text-ink-faint">No suggested improvements were returned for this design.</p>
          ) : (
            <ul className="mt-1.5 space-y-1.5">
              {report.suggestedImprovements.slice(0, 4).map((recommendation) => (
                <li key={recommendation.id} className="rounded border border-line/60 bg-panel-inset px-2 py-1.5 text-[10px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-ink">{recommendation.title}</span>
                    <Badge tone={recommendation.status === "tested-improvement" ? "good" : recommendation.status === "tested-no-improvement" ? "warn" : "neutral"}>
                      {recommendation.status}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[9px] leading-relaxed text-ink-muted">{recommendation.problem}</p>
                  <p className="mt-0.5 text-[9px] leading-relaxed text-ink-muted">
                    <strong className="text-ink-muted">Proposed:</strong> {recommendation.proposedIntervention}{" "}
                    <strong className="text-ink-muted">Expected:</strong> {recommendation.expectedImprovement}
                  </p>
                  {recommendation.tradeoffs.length > 0 ? (
                    <p className="mt-0.5 text-[9px] leading-snug text-ink-faint">Tradeoffs: {recommendation.tradeoffs.join(" ")}</p>
                  ) : null}
                  {!recommendation.tested ? (
                    <p className="mt-0.5 text-[9px] text-ink-faint">Untested suggestion: not validated as an improvement for this design. Use the optimizer or your own edit and evaluate to measure it.</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="Orbital sustainability check (optional design objective)"
        description="CALCULATED from this report's saved design inventory using the same exploration regions, altitude shells and density definitions as Space Sustainability. This check never changes the report's objective score or saved design."
        actions={
          <Link href="/sustainability" className="cf-btn h-7 text-[10px]">
            <Leaf aria-hidden="true" className="h-3 w-3" /> Open Space Sustainability
          </Link>
        }
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line/70 bg-panel-inset px-2 py-1.5 text-[10px] text-ink-muted">
            <input
              type="checkbox"
              checked={sustainConstraintsEnabled}
              onChange={(event) => setSustainConstraintsEnabled(event.target.checked)}
              className="h-3 w-3 accent-sky-400"
            />
            Apply optional sustainability constraints to this check
          </label>
          <label className="inline-flex items-center gap-1 text-[9px] text-ink-faint">
            Max objects per shell
            <input
              type="number"
              min={0}
              step={1}
              value={maxShellInput}
              disabled={!sustainConstraintsEnabled}
              onChange={(event) => setMaxShellInput(event.target.value)}
              className="cf-input h-7 w-16 font-mono text-[10px]"
              aria-label="Maximum design objects per altitude shell"
            />
          </label>
          <label className="inline-flex items-center gap-1 text-[9px] text-ink-faint">
            Max LEO share (%)
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={maxLeoInput}
              disabled={!sustainConstraintsEnabled}
              onChange={(event) => setMaxLeoInput(event.target.value)}
              className="cf-input h-7 w-16 font-mono text-[10px]"
              aria-label="Maximum percentage of design satellites in LEO"
            />
          </label>
          <Badge tone={sustainConstraintsEnabled ? (sustainability.constraintsMet ? "good" : "warn") : "neutral"}>
            {sustainConstraintsEnabled
              ? sustainability.constraintsMet
                ? "Optional constraints met"
                : "Optional constraints not met"
              : "Constraints disabled · check only"}
          </Badge>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <Metric label="Design satellites checked" value={String(sustainability.satelliteCount)} />
          <Metric label="LEO share" value={`${(sustainability.maxLeoShare * 100).toFixed(1)}%`} hint="Exploration region below 2,000 km mean altitude" />
          <Metric label="Objects in densest shell" value={String(sustainability.maxObjectsPerShell)} hint={sustainability.densestShellLabel ?? "No satellites"} />
          <Metric
            label="Peak modeled shell density"
            value={`${Math.max(...sustainability.altitudeShells.map((shell) => shell.objectsPerMillionKm3), 0).toExponential(2)}`}
            hint="Design objects per million km³ (mean-altitude shell volume)"
          />
        </div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-[10px]">
            <thead>
              <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                <th className="py-1 pr-2 font-medium">Region or shell</th>
                <th className="py-1 pr-2 text-right font-medium">Design satellites</th>
                <th className="py-1 pr-2 text-right font-medium">Share / density</th>
                <th className="py-1 text-right font-medium">Definition</th>
              </tr>
            </thead>
            <tbody>
              {SUSTAINABILITY_REGION_IDS.map((region) => (
                <tr key={region} className="border-b border-line/50 last:border-b-0">
                  <td className="py-1 pr-2 text-ink-muted">{regionLabel(region)}</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink">{sustainability.regionCounts[region]}</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink-muted">{(sustainability.regionShares[region] * 100).toFixed(1)}%</td>
                  <td className="py-1 text-right text-[9px] text-ink-faint">Exploration altitude region; not a risk class</td>
                </tr>
              ))}
              {sustainability.altitudeShells.filter((shell) => shell.count > 0).map((shell) => (
                <tr key={shell.label} className="border-b border-line/50 last:border-b-0">
                  <td className="py-1 pr-2 text-ink-muted">{shell.label}</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink">{shell.count}</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink-muted">{shell.objectsPerMillionKm3.toExponential(2)} / 10⁶ km³</td>
                  <td className="py-1 text-right text-[9px] text-ink-faint">Mean-altitude shell volume</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sustainConstraintsEnabled && !sustainability.constraintsMet ? (
          <div className="mt-2 rounded border border-warn/35 bg-warn/[0.06] px-2.5 py-2 text-[9px] text-warn">
            {sustainability.constraints
              .filter((constraint) => !constraint.met)
              .map((constraint) => `${constraint.label}: ${constraint.value.toFixed(0)} ${constraint.unit} exceeds limit ${constraint.limit.toFixed(0)} ${constraint.unit}.`)
              .join(" ")}
          </div>
        ) : null}
        {sustainability.findings.length > 0 ? (
          <ul className="mt-2 space-y-1">
            {sustainability.findings.map((finding) => (
              <li key={finding.id} className="rounded border border-line/60 bg-panel-inset px-2 py-1.5 text-[9px] leading-relaxed text-ink-muted">
                <span className="font-medium text-ink">{finding.title}.</span> {finding.evidence.join(" ")} <span className="text-ink-faint">{finding.recommendation}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <ul className="mt-2 list-inside list-disc space-y-0.5 text-[9px] leading-relaxed text-ink-faint">
          {sustainability.limitations.map((entry) => <li key={entry}>{entry}</li>)}
        </ul>
      </SectionCard>

      <SectionCard title="Report limitations" description="Model scope and interpretation cautions; these limits are part of the stored report." explainId="design-report-limitations">
        <ul className="list-inside list-disc space-y-0.5 text-[9px] leading-relaxed text-ink-faint">
          {report.limitations.map((entry) => <li key={entry}>{entry}</li>)}
        </ul>
        <div className="mt-1.5 flex items-start gap-1.5 text-[9px] leading-relaxed text-ink-faint">
          <FileText aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
          <span>
            Reports are deterministic for equivalent design fingerprints and stored evaluation conditions; saved reports can be compared later. The evaluation is a simplified engineering model, not a real-world deployment prediction. <BarChart3 aria-hidden="true" className="ml-0.5 inline h-3 w-3" />
          </span>
        </div>
      </SectionCard>
    </div>
  );
}
