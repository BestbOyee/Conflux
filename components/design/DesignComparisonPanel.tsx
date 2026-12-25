"use client";

import { AlertTriangle, BarChart3, Check, FlaskConical } from "lucide-react";
import type { DesignComparisonResult, DesignComparisonRow, DesignEvaluationReport } from "@/types/design";
import { evaluateDesignSustainability } from "@/lib/sustainability/analytics/DesignSustainability";
import { SUSTAINABILITY_REGION_IDS, regionLabel } from "@/lib/sustainability/environment/OrbitalRegions";
import { Badge, SectionCard, formatCost, formatNumber, formatPercent, formatScore } from "./ui";

interface DesignComparisonPanelProps {
  result: DesignComparisonResult;
  reportA: DesignEvaluationReport;
  reportB: DesignEvaluationReport;
}

function formatRowValue(row: DesignComparisonRow, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "n/a";
  switch (row.unit) {
    case "fraction":
      return formatPercent(value);
    case "score":
      return formatScore(value);
    case "Mbps":
      return `${formatNumber(value, 1)} Mbps`;
    case "cost":
      return formatCost(value);
    case "count":
    default:
      return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }
}

const CHART_KEYS = [
  "averageCoverage",
  "averageConnectivity",
  "averageServedDemandFraction",
  "averageResilienceScore",
  "averagePostDisruptionResilience",
  "worstPostDisruptionResilience",
  "totalCost",
] as const;

export function DesignComparisonPanel({ result, reportA, reportB }: DesignComparisonPanelProps) {
  const nameA = result.a.name;
  const nameB = result.b.name;
  const sustainabilityA = evaluateDesignSustainability({
    satellites: reportA.inventory.satellites.map((satellite) => ({
      id: satellite.id,
      name: satellite.name,
      semiMajorAxisMeters: satellite.semiMajorAxisKm * 1_000,
    })),
  }, { maxObjectsPerShell: null, maxLeoShare: null });
  const sustainabilityB = evaluateDesignSustainability({
    satellites: reportB.inventory.satellites.map((satellite) => ({
      id: satellite.id,
      name: satellite.name,
      semiMajorAxisMeters: satellite.semiMajorAxisKm * 1_000,
    })),
  }, { maxObjectsPerShell: null, maxLeoShare: null });
  const chartRows = result.rows.filter((row) => (CHART_KEYS as readonly string[]).includes(row.key));
  const maxForRow = (row: DesignComparisonRow): number => {
    const values = [row.a, row.b].filter((value): value is number => value !== null && Number.isFinite(value));
    const max = Math.max(...values.map((value) => Math.abs(value)), 1);
    return max;
  };

  return (
    <div className="space-y-3" data-explain-id="design-comparison">
      <SectionCard
        title={`Comparison · ${nameA} vs ${nameB}`}
        description="Rows are computed from the stored evaluation reports under their recorded conditions. Equivalent conditions are checked explicitly; no hidden re-simulation or normalization occurs."
        explainId="design-comparison-overview"
        actions={
          <Badge tone={result.equivalentConditions.same ? "good" : "warn"}>
            {result.equivalentConditions.same ? "Equivalent evaluation conditions" : "Conditions differ"}
          </Badge>
        }
      >
        {!result.equivalentConditions.same ? (
          <div className="mb-2 rounded border border-warn/35 bg-warn/[0.07] px-2.5 py-2 text-[10px] text-warn" role="status">
            <div className="flex items-center gap-1.5 font-medium">
              <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" /> Not a like-for-like comparison
            </div>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              {result.equivalentConditions.notes.map((note) => <li key={note}>{note}</li>)}
            </ul>
            <p className="mt-1 text-[9px] leading-relaxed">
              Re-evaluate both designs with the same epoch, times, coverage grid, elevation, target regions, network settings, and resilience weights before treating differences as design effects.
            </p>
          </div>
        ) : (
          <div className="mb-2 rounded border border-signal/25 bg-signal/[0.04] px-2.5 py-1.5 text-[10px] text-signal">
            Stored conditions match: epoch, sample times, coverage grid and definition, target regions, inter-satellite links, update interval, and resilience weights.
          </div>
        )}
        <div className="flex flex-wrap gap-1.5 text-[9px] text-ink-faint">
          <span>Report A: fingerprint {reportA.fingerprint.slice(0, 18)}… · times {reportA.conditions.evaluationTimesSeconds.join("/")} s · step {reportA.conditions.coverageSamplingStepDeg}°</span>
          <span>Report B: fingerprint {reportB.fingerprint.slice(0, 18)}… · times {reportB.conditions.evaluationTimesSeconds.join("/")} s · step {reportB.conditions.coverageSamplingStepDeg}°</span>
        </div>
      </SectionCard>

      <SectionCard title="Metric chart" description="Side-by-side measured bars. Longer is not automatically better: cost and demand unserved are better lower; counts are neutral." explainId="design-comparison-chart">
        <div className="space-y-2.5">
          {chartRows.map((row) => {
            const max = maxForRow(row);
            const widthA = row.a === null ? 0 : Math.min(100, (Math.abs(row.a) / max) * 100);
            const widthB = row.b === null ? 0 : Math.min(100, (Math.abs(row.b) / max) * 100);
            return (
              <div key={row.key}>
                <div className="flex flex-wrap items-baseline justify-between gap-1 text-[10px]">
                  <span className="font-medium text-ink">{row.label}</span>
                  <span className="text-[9px] text-ink-faint">
                    {row.direction === "higher-better" ? "higher better" : row.direction === "higher-worse" ? "lower better" : "neutral"}
                  </span>
                </div>
                <div className="mt-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-4 shrink-0 text-[9px] font-semibold text-sky-300">A</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                      <div className="h-full rounded-full bg-sky-400/80" style={{ width: `${widthA}%` }} />
                    </div>
                    <span className="w-24 shrink-0 text-right font-mono text-[9px] text-ink-muted">{formatRowValue(row, row.a)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-4 shrink-0 text-[9px] font-semibold text-[#c084fc]">B</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                      <div className="h-full rounded-full bg-[#c084fc]/80" style={{ width: `${widthB}%` }} />
                    </div>
                    <span className="w-24 shrink-0 text-right font-mono text-[9px] text-ink-muted">{formatRowValue(row, row.b)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="Comparison table" description={`A = ${nameA} · B = ${nameB}. Delta = B − A.`} explainId="design-comparison-table">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left text-[10px]">
            <thead>
              <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                <th className="py-1 pr-2 font-medium">Metric</th>
                <th className="py-1 pr-2 text-right font-medium">A · {nameA}</th>
                <th className="py-1 pr-2 text-right font-medium">B · {nameB}</th>
                <th className="py-1 pr-2 text-right font-medium">Delta (B−A)</th>
                <th className="py-1 font-medium">Better direction</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.key} className="border-b border-line/50 last:border-b-0">
                  <td className="py-1.5 pr-2 font-medium text-ink">{row.label}</td>
                  <td className="py-1.5 pr-2 text-right font-mono text-sky-200">{formatRowValue(row, row.a)}</td>
                  <td className="py-1.5 pr-2 text-right font-mono text-[#e9d5ff]">{formatRowValue(row, row.b)}</td>
                  <td className="py-1.5 pr-2 text-right font-mono text-ink-faint">
                    {row.delta === null ? "n/a" : formatRowValue(row, row.delta)}
                  </td>
                  <td className="py-1.5 text-[9px] text-ink-faint">
                    {row.direction === "higher-better" ? "higher is better" : row.direction === "higher-worse" ? "lower is better" : "neutral"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard
        title="Orbital population comparison (CALCULATED)"
        description="Computed from each stored report's design inventory using the Space Sustainability exploration regions and altitude-shell density definition. These are design-level population counts, not conjunction or collision-risk assessments."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left text-[10px]">
            <thead>
              <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                <th className="py-1 pr-2 font-medium">Metric</th>
                <th className="py-1 pr-2 text-right font-medium">A · {nameA}</th>
                <th className="py-1 pr-2 text-right font-medium">B · {nameB}</th>
                <th className="py-1 text-right font-medium">Delta (B−A)</th>
              </tr>
            </thead>
            <tbody>
              {SUSTAINABILITY_REGION_IDS.map((region) => (
                <tr key={region} className="border-b border-line/50 last:border-b-0">
                  <td className="py-1 pr-2 text-ink-muted">{regionLabel(region)} satellites</td>
                  <td className="py-1 pr-2 text-right font-mono text-sky-200">{sustainabilityA.regionCounts[region]}</td>
                  <td className="py-1 pr-2 text-right font-mono text-[#e9d5ff]">{sustainabilityB.regionCounts[region]}</td>
                  <td className="py-1 text-right font-mono text-ink-faint">{sustainabilityB.regionCounts[region] - sustainabilityA.regionCounts[region]}</td>
                </tr>
              ))}
              <tr className="border-b border-line/50">
                <td className="py-1 pr-2 text-ink-muted">Densest modeled altitude shell</td>
                <td className="py-1 pr-2 text-right font-mono text-sky-200">{sustainabilityA.maxObjectsPerShell} <span className="text-[9px] text-ink-faint">{sustainabilityA.densestShellLabel ?? "—"}</span></td>
                <td className="py-1 pr-2 text-right font-mono text-[#e9d5ff]">{sustainabilityB.maxObjectsPerShell} <span className="text-[9px] text-ink-faint">{sustainabilityB.densestShellLabel ?? "—"}</span></td>
                <td className="py-1 text-right font-mono text-ink-faint">{sustainabilityB.maxObjectsPerShell - sustainabilityA.maxObjectsPerShell}</td>
              </tr>
              <tr>
                <td className="py-1 pr-2 text-ink-muted">LEO share</td>
                <td className="py-1 pr-2 text-right font-mono text-sky-200">{(sustainabilityA.maxLeoShare * 100).toFixed(1)}%</td>
                <td className="py-1 pr-2 text-right font-mono text-[#e9d5ff]">{(sustainabilityB.maxLeoShare * 100).toFixed(1)}%</td>
                <td className="py-1 text-right font-mono text-ink-faint">{(sustainabilityB.maxLeoShare * 100 - sustainabilityA.maxLeoShare * 100).toFixed(1)} pp</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
          LEO is the exploration region below 2,000 km mean altitude. Sharing a region or shell is an object-count concentration measure, not a collision probability. Evaluate designs with the same conditions for a like-for-like comparison, and use the Space Sustainability workspace for real-catalog density and conjunction screening.
        </p>
      </SectionCard>

      <div className="grid gap-3 md:grid-cols-2">
        <SectionCard title={`Measured advantages · A (${nameA})`} explainId="design-comparison-advantages-a">
          {result.advantages.a.length === 0 ? (
            <p className="text-[10px] text-ink-faint">No measured row favors A under the stored conditions.</p>
          ) : (
            <ul className="space-y-1">
              {result.advantages.a.map((entry) => (
                <li key={entry} className="flex items-start gap-1.5 text-[10px] text-ink-muted">
                  <Check aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-sky-300" />
                  {entry}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
        <SectionCard title={`Measured advantages · B (${nameB})`} explainId="design-comparison-advantages-b">
          {result.advantages.b.length === 0 ? (
            <p className="text-[10px] text-ink-faint">No measured row favors B under the stored conditions.</p>
          ) : (
            <ul className="space-y-1">
              {result.advantages.b.map((entry) => (
                <li key={entry} className="flex items-start gap-1.5 text-[10px] text-ink-muted">
                  <Check aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-[#c084fc]" />
                  {entry}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Tradeoffs and interpretation" explainId="design-comparison-tradeoffs">
        <ul className="list-inside list-disc space-y-1 text-[10px] leading-relaxed text-ink-muted">
          {result.tradeoffs.map((note) => <li key={note}>{note}</li>)}
        </ul>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left text-[10px]">
            <thead>
              <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                <th className="py-1 pr-2 font-medium">Disruption (before / after resilience)</th>
                <th className="py-1 pr-2 text-right font-medium">A</th>
                <th className="py-1 pr-2 text-right font-medium">B</th>
                <th className="py-1 text-right font-medium">Unserved after (A / B)</th>
              </tr>
            </thead>
            <tbody>
              {result.disruption.length === 0 ? (
                <tr><td colSpan={4} className="py-2 text-[10px] text-ink-faint">Neither report contains disruption tests.</td></tr>
              ) : (
                result.disruption.map((entry) => (
                  <tr key={entry.id} className="border-b border-line/50 last:border-b-0">
                    <td className="py-1.5 pr-2 text-ink-muted">{entry.label}</td>
                    <td className="py-1.5 pr-2 text-right font-mono text-sky-200">
                      {formatScore(entry.a.before)} / {formatScore(entry.a.after)}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono text-[#e9d5ff]">
                      {formatScore(entry.b.before)} / {formatScore(entry.b.after)}
                    </td>
                    <td className="py-1.5 text-right font-mono text-ink-faint">
                      {entry.a.unservedAfterMbps === null ? "n/a" : `${entry.a.unservedAfterMbps.toFixed(0)} Mbps`} /{" "}
                      {entry.b.unservedAfterMbps === null ? "n/a" : `${entry.b.unservedAfterMbps.toFixed(0)} Mbps`}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <ul className="mt-2 list-inside list-disc space-y-0.5 text-[9px] leading-relaxed text-ink-faint">
          {result.limitations.map((note) => <li key={note}>{note}</li>)}
        </ul>
        <p className="mt-1.5 flex items-start gap-1.5 text-[9px] leading-relaxed text-ink-faint">
          <BarChart3 aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
          Equivalent evaluation conditions and stored report values are required for a fair comparison. A design with more infrastructure is not automatically better; inspect cost, resilience under disruption, and the tradeoffs you value.
        </p>
        <p className="mt-1 flex items-start gap-1.5 text-[9px] leading-relaxed text-ink-faint">
          <FlaskConical aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
          To compare a new alternative, duplicate a design, modify it, evaluate it with the same evaluation settings, save its report, and select both reports here.
        </p>
      </SectionCard>
    </div>
  );
}
