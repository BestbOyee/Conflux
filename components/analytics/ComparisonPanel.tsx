"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { ArrowLeftRight, GitCompareArrows, RefreshCw } from "lucide-react";
import {
  SCENARIO_SUMMARIES,
  createScenarioById,
} from "@/lib/scenarios/scenarioRegistry";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { Collapsible } from "@/components/ui/Collapsible";
import { configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import { compareConfigurations } from "@/lib/simulation/analysis/comparison";
import { createDefaultDisruptionTests } from "@/lib/simulation/analysis/disruptionTesting";
import { formatElapsedSeconds, formatUtcTimestamp } from "@/lib/format/time";
import type {
  ComparisonRow,
  CoverageOptions,
  InfrastructureConfiguration,
  OptimizationResult,
  ResilienceWeights,
  ScenarioComparisonResult,
} from "@/types/analysis";
import { cn } from "@/lib/utils/cn";
import type { ComparisonBarDatum, ComparisonLineDatum } from "./ComparisonChart";
import { formatCost, formatFraction, formatMbps, formatNodeKey, formatScore, formatSigned } from "./format";

const ComparisonChart = dynamic(() => import("./ComparisonChart"), { ssr: false });

const CARD = "rounded-lg border border-line bg-panel/50 p-3";
const LABEL = "text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint";

const OPTIMIZER_OPTION = "__optimizer__";
const DESIGN_OPTION = "__design__";

interface ComparisonOption {
  id: string;
  label: string;
}

interface ComparisonPanelProps {
  activeScenarioId: string;
  activeScenarioName: string;
  activeBaseline: InfrastructureConfiguration;
  optimizerResult: OptimizationResult | null;
  customDesign: InfrastructureConfiguration | null;
  weights: ResilienceWeights;
  coverage: CoverageOptions;
}

function buildSampleTimes(windowMinutes: number, stepMinutes: number): number[] {
  const interval = Math.max(0, windowMinutes) * 60;
  const step = Math.max(1, stepMinutes) * 60;
  if (interval <= 0) return [0];
  const times: number[] = [];
  for (let t = 0; t <= interval + 1e-9; t += step) {
    times.push(Math.min(interval, Math.round(t)));
    if (times.length >= 25) break;
  }
  const last = times[times.length - 1];
  if (last !== undefined && last < interval && times.length < 25) {
    times.push(Math.round(interval));
  }
  return [...new Set(times)];
}

function formatRowValue(row: ComparisonRow, value: number | null): string {
  if (value === null) return "Not measurable";
  switch (row.unit) {
    case "fraction":
      return formatFraction(value, 1);
    case "Mbps":
      return formatMbps(value);
    case "score":
      return value.toFixed(1);
    case "cost":
      return formatCost(value);
    case "count":
      return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }
}

function rowDeltaClass(row: ComparisonRow): string {
  if (row.delta === null || Math.abs(row.delta) < 1e-9) return "text-ink-faint";
  if (row.direction === "neutral") return "text-ink-muted";
  const better = row.direction === "higher-better" ? row.delta > 0 : row.delta < 0;
  return better ? "text-signal" : "text-danger";
}

function formatDelta(row: ComparisonRow): string {
  if (row.delta === null) return "—";
  switch (row.unit) {
    case "fraction":
      return `${formatSigned(row.delta * 100, 1)} pts`;
    case "score":
      return formatSigned(row.delta, 1);
    case "Mbps":
      return `${formatSigned(row.delta, 0)} Mbps`;
    case "cost":
      return `${formatSigned(row.delta, 1)} sim`;
    case "count":
      return formatSigned(row.delta, 1);
  }
}

function averageValues(values: (number | null)[]): number | null {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value));
  return valid.length === 0
    ? null
    : valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

export function ComparisonPanel({
  activeScenarioId,
  activeScenarioName,
  activeBaseline,
  optimizerResult,
  customDesign,
  weights,
  coverage,
}: ComparisonPanelProps) {
  const defaultTests = useMemo(() => createDefaultDisruptionTests(), []);
  const options = useMemo<ComparisonOption[]>(() => {
    const base = SCENARIO_SUMMARIES.map((summary) => ({ id: summary.id, label: summary.name }));
    if (!base.some((entry) => entry.id === activeScenarioId)) {
      base.unshift({ id: activeScenarioId, label: `${activeScenarioName} (working)` });
    }
    if (optimizerResult?.best !== null && optimizerResult !== null) {
      base.push({ id: OPTIMIZER_OPTION, label: "Optimizer best-found recommendation" });
    }
    if (customDesign !== null) {
      base.push({ id: DESIGN_OPTION, label: "My design" });
    }
    return base;
  }, [activeScenarioId, activeScenarioName, optimizerResult, customDesign]);

  const defaultOther = useMemo(() => {
    if (optimizerResult?.best != null) return OPTIMIZER_OPTION;
    if (customDesign !== null) return DESIGN_OPTION;
    return (
      SCENARIO_SUMMARIES.find((summary) => summary.id !== activeScenarioId)?.id ??
      activeScenarioId
    );
  }, [activeScenarioId, optimizerResult, customDesign]);

  const [sourceA, setSourceA] = useState(activeScenarioId);
  const [sourceB, setSourceB] = useState(defaultOther);
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [stepMinutes, setStepMinutes] = useState(30);
  const [selectedKinds, setSelectedKinds] = useState<Set<string>>(
    new Set(["disable-satellite", "disable-ground-station", "capacity-overload"]),
  );
  const [result, setResult] = useState<ScenarioComparisonResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resolveConfig = (id: string): InfrastructureConfiguration | null => {
    if (id === activeScenarioId) {
      return { ...activeBaseline, name: activeScenarioName };
    }
    if (id === OPTIMIZER_OPTION) {
      const best = optimizerResult?.best;
      return best == null ? null : { ...best, name: "Optimizer best-found recommendation" };
    }
    if (id === DESIGN_OPTION) {
      return customDesign === null ? null : { ...customDesign, name: "My design" };
    }
    try {
      return configurationFromScenario(createScenarioById(id));
    } catch {
      return null;
    }
  };

  const labelFor = (id: string): string =>
    options.find((option) => option.id === id)?.label ?? id;

  const selectedTests = useMemo(
    () => defaultTests.filter((test) => selectedKinds.has(test.kind)),
    [defaultTests, selectedKinds],
  );

  const swap = (): void => {
    setSourceA(sourceB);
    setSourceB(sourceA);
    setResult(null);
  };

  const runComparison = (): void => {
    setError(null);
    const a = resolveConfig(sourceA);
    const b = resolveConfig(sourceB);
    if (a === null || b === null) {
      setError("Choose two valid configurations to compare.");
      setResult(null);
      return;
    }
    try {
      const times = buildSampleTimes(windowMinutes, stepMinutes);
      const next = compareConfigurations(a, b, {
        commonEpochUnixSeconds: a.epochUnixSeconds,
        evaluationTimesSeconds: times,
        weights,
        coverage,
        disruptionTests: selectedTests,
      });
      setResult(next);
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const chartData = useMemo(() => {
    if (result === null) return { bars: [], lines: [] };
    const rows = new Map(result.rows.map((row) => [row.key, row]));
    const chartRows: [string, ComparisonRow["key"]][] = [
      ["Coverage", "operationalCoverage"],
      ["Ground link", "groundConnectedSatelliteFraction"],
      ["Resilience", "resilienceScore"],
      ["Post-disruption", "averageAfterDisruptionScore"],
    ];
    const bars: ComparisonBarDatum[] = [];
    for (const [label, key] of chartRows) {
      const row = rows.get(key);
      if (row?.a === null || row?.b === null || row === undefined) continue;
      const multiplier = row.unit === "fraction" ? 100 : 1;
      bars.push({ metric: label, a: row.a * multiplier, b: row.b * multiplier });
    }
    const lines: ComparisonLineDatum[] = result.sampleSeries.map((sample) => ({
      minute: sample.timeSeconds / 60,
      a: sample.a.score,
      b: sample.b.score,
    }));
    return { bars, lines };
  }, [result]);

  const scoreA = result
    ? averageValues(result.sampleSeries.map((sample) => sample.a.score))
    : null;
  const scoreB = result
    ? averageValues(result.sampleSeries.map((sample) => sample.b.score))
    : null;

  return (
    <div className="space-y-4" data-explain-id="comparison-panel">
      <section className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <GitCompareArrows aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
              <div className={LABEL}>Scenario comparison</div>
              <ExplanationButton explanationId="optimization" />
            </div>
            <p className="mt-1 text-[11px] text-ink-faint">
              Both configurations are evaluated at the same epoch, sample times, weights, coverage settings, and disruption tests.
            </p>
          </div>
          {result !== null ? (
            <span className="rounded border border-line px-2 py-1 font-mono text-[9px] text-ink-faint">
              {result.equivalentConditions.sampleCount} matched sample(s)
            </span>
          ) : null}
        </div>

        <div className="mt-3 grid gap-2 lg:grid-cols-[1fr_auto_1fr] lg:items-end">
          <label className="flex min-w-0 flex-col gap-1 text-[10px] text-ink-faint">
            Configuration A
            <select
              value={sourceA}
              onChange={(event) => {
                setSourceA(event.target.value);
                setResult(null);
              }}
              className="h-8 w-full min-w-0 cursor-pointer rounded border border-line bg-void/50 px-2 text-[10px] text-ink focus:border-accent/60 focus:outline-none"
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={swap}
            aria-label="Swap configurations"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-line text-ink-muted hover:text-ink"
          >
            <ArrowLeftRight aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
          <label className="flex min-w-0 flex-col gap-1 text-[10px] text-ink-faint">
            Configuration B
            <select
              value={sourceB}
              onChange={(event) => {
                setSourceB(event.target.value);
                setResult(null);
              }}
              className="h-8 w-full min-w-0 cursor-pointer rounded border border-line bg-void/50 px-2 text-[10px] text-ink focus:border-accent/60 focus:outline-none"
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <Collapsible
          title="Comparison settings"
          description="Observation window, sample step, and disruption tests"
          className="mt-3 border-t border-line/70 pt-3"
        >
        <div className="grid gap-2 sm:grid-cols-4">
          <label className="flex flex-col gap-1 text-[10px] text-ink-faint">
            Window (min)
            <input
              type="number"
              min={0}
              step={5}
              value={windowMinutes}
              onChange={(event) => {
                setWindowMinutes(Math.max(0, Number(event.target.value) || 0));
                setResult(null);
              }}
              className="h-7 rounded border border-line bg-void/50 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-ink-faint">
            Sample step (min)
            <input
              type="number"
              min={1}
              step={5}
              value={stepMinutes}
              onChange={(event) => {
                setStepMinutes(Math.max(1, Number(event.target.value) || 1));
                setResult(null);
              }}
              className="h-7 rounded border border-line bg-void/50 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none"
            />
          </label>
          <div className="sm:col-span-2">
            <div className="text-[10px] text-ink-faint">Disruption tests applied to both</div>
            <div className="mt-1 grid gap-1 sm:grid-cols-2">
              {defaultTests.map((test) => (
                <label key={test.kind} className="flex cursor-pointer items-center gap-1.5 text-[9px] text-ink-muted">
                  <input
                    type="checkbox"
                    checked={selectedKinds.has(test.kind)}
                    onChange={() => {
                      setSelectedKinds((previous) => {
                        const next = new Set(previous);
                        if (next.has(test.kind)) next.delete(test.kind);
                        else next.add(test.kind);
                        return next;
                      });
                      setResult(null);
                    }}
                    className="accent-sky-400"
                  />
                  {test.label}
                </label>
              ))}
            </div>
          </div>
        </div>
        </Collapsible>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-tutorial-action="run-comparison"
            onClick={runComparison}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-3 py-1.5 text-[11px] font-medium text-accent-strong hover:bg-accent/15"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            Compare configurations
          </button>
          <span className="text-[9px] text-ink-faint">
            A = {labelFor(sourceA)} · B = {labelFor(sourceB)}
          </span>
        </div>
        {error !== null ? <p className="mt-2 text-[10px] text-danger">{error}</p> : null}
      </section>

      {result !== null ? (
        <>
          <section className="rounded-lg border border-line bg-panel/40 p-3 text-[10px]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[9px] text-ink-faint">
              <span>Common epoch {formatUtcTimestamp(result.equivalentConditions.epochUnixSeconds)}</span>
              <span>
                {result.equivalentConditions.sameEpoch ? "Source epochs matched" : "Source epochs differed → shared epoch enforced"}
              </span>
              <span>Sample times: {result.evaluationTimesSeconds.map((time) => formatElapsedSeconds(time)).join(", ")}</span>
              <span>Weights and coverage settings identical</span>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div className="rounded border border-line/60 bg-void/25 p-2">
                <div className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">A · {result.a.name}</div>
                <div className="mt-1 text-ink">
                  {result.a.satellites.length} satellites · {result.a.groundStations.length} stations · avg score {formatScore(scoreA)}
                </div>
              </div>
              <div className="rounded border border-line/60 bg-void/25 p-2">
                <div className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">B · {result.b.name}</div>
                <div className="mt-1 text-ink">
                  {result.b.satellites.length} satellites · {result.b.groundStations.length} stations · avg score {formatScore(scoreB)}
                </div>
              </div>
            </div>
          </section>

          <section className={CARD}>
            <div className="flex items-center gap-1.5">
              <div className={LABEL}>Metrics under equivalent conditions</div>
              <ExplanationButton explanationId="resilience" />
              <ExplanationButton explanationId="coverage" />
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left text-[10px]">
                <thead className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">
                  <tr className="border-b border-line/70">
                    <th className="py-1.5 pr-2 font-medium">Metric</th>
                    <th className="py-1.5 pr-2 text-right font-medium">A</th>
                    <th className="py-1.5 pr-2 text-right font-medium">B</th>
                    <th className="py-1.5 text-right font-medium">B − A</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {result.rows.map((row) => (
                    <tr key={row.key}>
                      <td className="py-1.5 pr-2 text-ink-muted">{row.label}</td>
                      <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-faint">{formatRowValue(row, row.a)}</td>
                      <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink">{formatRowValue(row, row.b)}</td>
                      <td className={cn("py-1.5 text-right font-mono tabular-nums", rowDeltaClass(row))}>{formatDelta(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
              Values are averages across the matched observation sample times. Missing measurements are shown as “Not measurable” with no invented delta.
              {result.equivalentConditions.sameEpoch ? "" : " Source epochs differed, so both were evaluated at the shared epoch shown above."}
            </p>
          </section>

          <Collapsible
            title="Charts & detailed breakdown"
            description="Charts, configuration differences, and disruption test results"
            className={CARD}
          >
          <div className="space-y-3">
          <section className={CARD}>
            <div className={LABEL}>Charts</div>
            <div className="mt-2">
              <ComparisonChart
                bars={chartData.bars}
                lines={chartData.lines}
                labelA="A"
                labelB="B"
              />
            </div>
          </section>

          <div className="grid gap-3 xl:grid-cols-[1fr_1fr]">
            <section className={CARD}>
              <div className={LABEL}>Configuration differences</div>
              <dl className="mt-2 space-y-1.5 text-[10px]">
                <div className="flex justify-between gap-2"><dt className="text-ink-faint">Added satellites</dt><dd className="text-right font-mono text-ink-muted">{result.differences.addedSatelliteIds.join(", ") || "none"}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-faint">Removed satellites</dt><dd className="text-right font-mono text-ink-muted">{result.differences.removedSatelliteIds.join(", ") || "none"}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-faint">Changed satellites</dt><dd className="text-right font-mono text-ink-muted">{result.differences.changedSatelliteIds.join(", ") || "none"}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-faint">Added ground stations</dt><dd className="text-right font-mono text-ink-muted">{result.differences.addedGroundStationIds.join(", ") || "none"}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-faint">Removed ground stations</dt><dd className="text-right font-mono text-ink-muted">{result.differences.removedGroundStationIds.join(", ") || "none"}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-faint">Changed ground stations</dt><dd className="text-right font-mono text-ink-muted">{result.differences.changedGroundStationIds.join(", ") || "none"}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-faint">Total simulated cost difference</dt><dd className="text-right font-mono text-ink-muted">{formatSigned(result.differences.totalCostDelta, 1)} sim</dd></div>
              </dl>
              {result.differences.demandChanges.length > 0 ? (
                <div className="mt-2">
                  <div className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">Demand overrides</div>
                  <ul className="mt-1 space-y-1 font-mono text-[9px] text-ink-muted">
                    {result.differences.demandChanges.map((change) => (
                      <li key={change.nodeKey}>
                        {formatNodeKey(change.nodeKey)}: {change.a === null ? "default" : `${change.a} Mbps`} → {change.b === null ? "default" : `${change.b} Mbps`}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {result.differences.capacityChanges.length > 0 ? (
                <div className="mt-2">
                  <div className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">Capacity changes</div>
                  <ul className="mt-1 space-y-1 font-mono text-[9px] text-ink-muted">
                    {result.differences.capacityChanges.map((change) => (
                      <li key={change.nodeKey}>
                        {formatNodeKey(change.nodeKey)}: {change.a} → {change.b} Mbps
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            <section className={CARD}>
              <div className={LABEL}>Disruption results</div>
              {result.disruptionResults.length === 0 ? (
                <p className="mt-2 text-[10px] text-ink-faint">No disruption tests were selected.</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-left text-[10px]">
                    <thead className="text-[9px] uppercase tracking-[0.1em] text-ink-faint">
                      <tr className="border-b border-line/70">
                        <th className="py-1.5 pr-2 font-medium">Test</th>
                        <th className="py-1.5 pr-2 text-right font-medium">A before → after</th>
                        <th className="py-1.5 pr-2 text-right font-medium">B before → after</th>
                        <th className="py-1.5 pr-2 text-right font-medium">B − A after</th>
                        <th className="py-1.5 text-right font-medium">Restored A / B</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/50">
                      {result.disruptionResults.map(({ test, a, b }) => {
                        const delta =
                          a.after?.score !== null &&
                          a.after?.score !== undefined &&
                          b.after?.score !== null &&
                          b.after?.score !== undefined
                            ? b.after.score - a.after.score
                            : null;
                        return (
                          <tr key={test.id}>
                            <td className="py-1.5 pr-2">
                              <div className="text-ink-muted">{test.label}</div>
                              <div className="font-mono text-[9px] text-ink-faint">{test.kind}</div>
                            </td>
                            <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">
                              {a.supported ? `${formatScore(a.before?.score ?? null)} → ${formatScore(a.after?.score ?? null)}` : "unsupported"}
                            </td>
                            <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">
                              {b.supported ? `${formatScore(b.before?.score ?? null)} → ${formatScore(b.after?.score ?? null)}` : "unsupported"}
                            </td>
                            <td className={cn("py-1.5 pr-2 text-right font-mono tabular-nums", delta === null ? "text-ink-faint" : delta >= 0 ? "text-signal" : "text-danger")}>
                              {delta === null ? "—" : formatSigned(delta, 1)}
                            </td>
                            <td className="py-1.5 text-right font-mono tabular-nums text-ink-faint">
                              {a.supported ? formatScore(a.restored?.score ?? null) : "—"} / {b.supported ? formatScore(b.restored?.score ?? null) : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <div className="mt-2 text-[9px] text-ink-faint">
                    Average post-disruption score: A {formatScore(result.averageAfterDisruption.a)} · B {formatScore(result.averageAfterDisruption.b)}
                  </div>
                </div>
              )}
            </section>
          </div>
          </div>
          </Collapsible>
        </>
      ) : null}
    </div>
  );
}
