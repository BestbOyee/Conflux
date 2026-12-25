"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight, Leaf } from "lucide-react";
import type { SustainabilityMetricValue } from "@/types/sustainability";
import {
  formatMetricValue,
  metricValueFor,
  sustainabilityRunSummary,
} from "@/lib/sustainability/analytics/SustainabilityAnalytics";
import { computeOrbitalDensity } from "@/lib/sustainability/environment/OrbitalDensity";
import {
  catalogIsSampled,
  catalogSamplingNote,
  summarizeOrbitalEnvironment,
} from "@/lib/sustainability/environment/OrbitalEnvironment";
import { useSustainabilityStore } from "@/store/sustainabilityStore";

const SUMMARY_METRIC_IDS = [
  "total-objects",
  "active-satellites",
  "debris-population",
  "debris-generation-rate",
  "cumulative-removed",
  "cumulative-resource-units",
] as const;

function MetricCard({ id, metric }: { id: string; metric: SustainabilityMetricValue | null }) {
  return (
    <div className="rounded-lg border border-line bg-panel/35 px-3 py-2.5">
      <div className="text-[10px] font-medium uppercase tracking-wide text-ink-faint">
        {metric?.label ?? id}
      </div>
      <div className="mt-1 font-mono text-[17px] leading-none text-ink">
        {metric !== null ? formatMetricValue(metric) : "—"}
      </div>
      <div className="mt-1 text-[9px] leading-snug text-ink-faint">
        {metric !== null ? metric.unit : "not available"}
      </div>
    </div>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel/35 px-3 py-2.5">
      <div className="text-[10px] font-medium uppercase tracking-wide text-ink-faint">{label}</div>
      <div className="mt-1 font-mono text-[17px] leading-none text-ink">{value}</div>
      <div className="mt-1 text-[9px] leading-snug text-ink-faint">{hint}</div>
    </div>
  );
}

/**
 * Analytics view for Phase 13. Reuses the metric definitions and calculation
 * output from Space Sustainability; it does not duplicate metrics or perform a
 * disconnected second calculation of scenario results.
 */
export function SustainabilityAnalyticsPanel() {
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const realCatalog = useSustainabilityStore((state) => state.realCatalog);
  const screeningResult = useSustainabilityStore((state) => state.screeningResult);
  const scenarioRun = useSustainabilityStore((state) => state.scenarioRun);
  const policyComparison = useSustainabilityStore((state) => state.policyComparison);
  const cleanupEvaluation = useSustainabilityStore((state) => state.cleanupEvaluation);
  const setSustainabilityTab = useSustainabilityStore((state) => state.setActiveTab);

  const objects = useMemo(
    () => [...realObjects, ...hypotheticalObjects, ...debrisFragmentObjects],
    [realObjects, hypotheticalObjects, debrisFragmentObjects],
  );
  const environment = useMemo(() => {
    if (objects.length === 0) return null;
    return summarizeOrbitalEnvironment(objects, {
      sampledDataset: catalogIsSampled(realCatalog),
      sampledNote: catalogSamplingNote(realCatalog),
    });
  }, [objects, realCatalog]);
  const density = useMemo(() => {
    if (objects.length === 0) return null;
    return computeOrbitalDensity(objects, {
      sampledDataset: catalogIsSampled(realCatalog),
      sampledNote: catalogSamplingNote(realCatalog),
    });
  }, [objects, realCatalog]);

  const runSummary = scenarioRun !== null ? sustainabilityRunSummary(scenarioRun) : null;
  const densestShell = density !== null
    ? [...density.altitudeShells].filter((shell) => shell.count > 0).sort((a, b) => b.objectsPerMillionKm3 - a.objectsPerMillionKm3)[0] ?? null
    : null;

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-line bg-panel/35 p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Leaf aria-hidden="true" className="h-3.5 w-3.5 text-emerald-300" />
              <h2 className="text-[13px] font-semibold text-ink">Orbital sustainability metrics</h2>
            </div>
            <p className="mt-1 max-w-3xl text-[10px] leading-relaxed text-ink-muted">
              This view integrates the Phase 13 sustainability calculations into the existing Analytics
              workspace. It reads the loaded orbital environment and the latest scenario, policy comparison
              and Clean Up Earth&apos;s Orbit evaluation from Space Sustainability. It does not create a
              separate metric definition or a universal sustainability score.
            </p>
          </div>
          <Link
            href="/sustainability"
            onClick={() => setSustainabilityTab("sustainability")}
            className="cf-btn h-7 shrink-0 text-[10px]"
          >
            Open Space Sustainability <ArrowRight aria-hidden="true" className="h-3 w-3" />
          </Link>
        </div>
      </section>

      {scenarioRun !== null && runSummary !== null ? (
        <section aria-label="Latest sustainability scenario results" className="rounded-lg border border-line bg-panel/35 p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">
                Latest scenario run · {scenarioRun.scenarioName}
              </h2>
              <p className="mt-0.5 text-[10px] leading-relaxed text-ink-muted">
                SIMULATED annual mean-field accounting model · {scenarioRun.inputSnapshot.durationYears} simulated
                years · {scenarioRun.policy} policy. Expected values are modeled counts, not a
                forecast of the real orbital environment.
              </p>
            </div>
            <span className="cf-badge cf-badge-inactive">ASSUMED scenario inputs · CALCULATED results</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {SUMMARY_METRIC_IDS.map((metricId) => (
              <MetricCard key={metricId} id={metricId} metric={metricValueFor(scenarioRun, metricId)} />
            ))}
          </div>
          <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
            Summary: final modeled objects {runSummary.finalTotalObjects.toFixed(0)} (active{" "}
            {runSummary.finalActiveSatellites.toFixed(0)}, debris {runSummary.finalDebris.toFixed(0)});
            cumulative removals {runSummary.totalRemoved.toFixed(0)}; cumulative relative resource units{" "}
            {runSummary.cumulativeResourceUnits.toLocaleString("en-US", { maximumFractionDigits: 0 })};
            debris change from initial {runSummary.debrisChangeFromInitial >= 0 ? "+" : ""}
            {runSummary.debrisChangeFromInitial.toFixed(0)}. Collision and close-approach counts are only
            populated when actual screening or modeled cascade runs are supplied.
          </p>
          {policyComparison !== null ? (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left text-[10px]">
                <thead>
                  <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                    <th className="py-1 pr-2 font-medium">Policy comparison metric</th>
                    {policyComparison.runs.map((run) => (
                      <th key={run.scenarioId} className="py-1 pr-2 text-right font-medium">
                        {run.policy}
                      </th>
                    ))}
                    <th className="py-1 text-right font-medium">Best</th>
                  </tr>
                </thead>
                <tbody>
                  {policyComparison.rows.slice(0, 8).map((row) => (
                    <tr key={row.metricId} className="border-b border-line/50 last:border-b-0">
                      <td className="py-1 pr-2 text-ink-muted">
                        {row.label} <span className="text-[9px] text-ink-faint">({row.unit})</span>
                      </td>
                      {policyComparison.runs.map((run) => {
                        const cell = row.values.find((entry) => entry.scenarioId === run.scenarioId);
                        return (
                          <td key={run.scenarioId} className="py-1 pr-2 text-right font-mono text-ink">
                            {cell?.value === null || cell?.value === undefined ? "—" : cell.value.toFixed(2)}
                          </td>
                        );
                      })}
                      <td className="py-1 text-right font-mono text-ink-faint">
                        {row.bestScenarioId === null
                          ? "—"
                          : row.values.find((entry) => entry.scenarioId === row.bestScenarioId)?.scenarioName ?? row.bestScenarioId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-[9px] text-ink-faint">
                Showing the first {Math.min(8, policyComparison.rows.length)} of {policyComparison.rows.length}{" "}
                comparison rows generated by the shared policy comparison model. Best is metric-specific
                ({policyComparison.rows.length > 0 ? "see row definition in Space Sustainability" : "no rows"});
                there is no composite sustainability score.
              </p>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="rounded-lg border border-dashed border-line bg-panel/25 px-4 py-5 text-[11px] leading-relaxed text-ink-faint">
          No sustainability scenario has been run in this session. Open Space Sustainability to configure
          assumptions and run a scenario or compare policies A–D; results will appear here using the same
          metrics and definitions.
        </section>
      )}

      {cleanupEvaluation !== null ? (
        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <h2 className="text-[13px] font-semibold text-ink">Clean Up Earth&apos;s Orbit challenge</h2>
          <p className="mt-1 text-[10px] leading-relaxed text-ink-muted">
            Latest evaluation: {cleanupEvaluation.strategyName} · {cleanupEvaluation.metCount} of{" "}
            {cleanupEvaluation.totalCount} criteria met ({cleanupEvaluation.passed ? "passed" : "not passed"}).
            This is an isolated modeled challenge, not an operational debris-removal plan.
          </p>
        </section>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <h2 className="text-[13px] font-semibold text-ink">Loaded orbital population snapshot</h2>
          {environment === null || density === null ? (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              No catalog or hypothetical objects are loaded in Space Sustainability. Load a real catalog
              group or create hypothetical objects there to populate this snapshot.
            </p>
          ) : (
            <>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatCard label="Loaded objects" value={String(environment.totalObjects)} hint="CALCULATED · loaded objects only" />
                <StatCard label="Real catalog objects" value={String(environment.realCatalogObjects)} hint="REAL DATA · named source records" />
                <StatCard label="Hypothetical / fragments" value={String(environment.hypotheticalObjects)} hint="SIMULATED · isolated from catalog" />
                <StatCard label="Unclassified" value={String(environment.unclassifiedObjects)} hint="Missing or unusable orbital data" />
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-ink-muted">
                Densest modeled shell:{" "}
                {densestShell !== null
                  ? `${densestShell.label} · ${densestShell.count} object(s) · ${densestShell.objectsPerMillionKm3.toExponential(2)} objects per million km³`
                  : "none"}.
                {environment.sampledDataset ? ` Sampled dataset limitation: ${environment.sampledNote}` : ""}
              </p>
              <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">{density.definitionNote}</p>
              {screeningResult !== null ? (
                <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
                  Latest geometric screening: {screeningResult.conjunctions.length} close approach(es) from{" "}
                  {screeningResult.selectedObjectCount} selected objects over{" "}
                  {((screeningResult.screeningEndUnixSeconds - screeningResult.screeningStartUnixSeconds) / 3_600).toFixed(1)} h
                  at { (screeningResult.thresholdMeters / 1_000).toFixed(0) } km threshold. Operational
                  collision probability is not calculated.
                </p>
              ) : null}
            </>
          )}
        </section>

        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <h2 className="text-[13px] font-semibold text-ink">Model scope and limitations</h2>
          <ul className="mt-2 list-inside list-disc space-y-1 text-[10px] leading-relaxed text-ink-muted">
            <li>Scenario inputs are ASSUMED educational inputs; results are deterministic CALCULATED model outputs, not predictions.</li>
            <li>The annual accounting model includes deployment, retirement, disposal delay, natural decay, seeded fragmentation and optional removal lead time/cost. It excludes full spatial object propagation, collision probability dynamics, solar activity cycles, and atmospheric drag model variation.</li>
            <li>Geometric conjunction screening reports miss distance and relative velocity from propagated positions; it does not report collision probability or operational risk without covariance data.</li>
            <li>Loaded catalog data can be sampled; population and density numbers describe loaded objects only, not a complete census.</li>
            <li>Maneuver, debris and cleanup results are isolated simulations and never modify real catalog records, saved designs or the active simulation.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
