"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Activity, Play } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { evaluateConfigurationTimeSeries } from "@/lib/simulation/analysis/evaluation";
import { formatElapsedSeconds } from "@/lib/format/time";
import type {
  CoverageOptions,
  InfrastructureConfiguration,
  ResilienceWeights,
  TimeSeriesEvaluation,
} from "@/types/analysis";
import type { TimeSeriesChartDatum } from "./TimeSeriesChart";
import { formatFraction, formatScore } from "./format";

const TimeSeriesChart = dynamic(() => import("./TimeSeriesChart"), { ssr: false });

const CARD = "rounded-lg border border-line bg-panel/50 p-3";
const LABEL = "text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint";

interface TimeSeriesPanelProps {
  baseline: InfrastructureConfiguration;
  scenarioName: string;
  weights: ResilienceWeights;
  coverage: CoverageOptions;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0 s";
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds - minutes * 60);
  return remainder === 0 ? `${minutes} min` : `${minutes} min ${remainder} s`;
}

export function TimeSeriesPanel({
  baseline,
  scenarioName,
  weights,
  coverage,
}: TimeSeriesPanelProps) {
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [stepMinutes, setStepMinutes] = useState(10);
  const [result, setResult] = useState<TimeSeriesEvaluation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (): void => {
    setError(null);
    try {
      if (windowMinutes <= 0) throw new RangeError("Observation window must be positive.");
      if (stepMinutes <= 0) throw new RangeError("Sampling interval must be positive.");
      if (windowMinutes * 60 / (stepMinutes * 60) > 200) {
        throw new RangeError("Too many samples requested. Increase the sample interval or shorten the window (maximum 200 samples).");
      }
      setResult(
        evaluateConfigurationTimeSeries(baseline, {
          intervalSeconds: windowMinutes * 60,
          sampleIntervalSeconds: stepMinutes * 60,
          weights,
          coverage,
        }),
      );
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const chartData: TimeSeriesChartDatum[] = useMemo(() => {
    if (result === null) return [];
    return result.samples.map((sample) => ({
      minute: sample.simulationTimeSeconds / 60,
      coverage:
        sample.resilience.coverage.selected.selectedCoverageFraction === null
          ? null
          : sample.resilience.coverage.selected.selectedCoverageFraction * 100,
      ground:
        sample.resilience.connectivity.groundConnectedSatelliteFraction === null
          ? null
          : sample.resilience.connectivity.groundConnectedSatelliteFraction * 100,
      network:
        sample.resilience.connectivity.largestComponentFraction === null
          ? null
          : sample.resilience.connectivity.largestComponentFraction * 100,
      score: sample.resilience.score,
    }));
  }, [result]);

  return (
    <div className="space-y-4" data-explain-id="time-series-panel">
      <section className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Activity aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
              <div className={LABEL}>Multi-time resilience evaluation</div>
              <ExplanationButton explanationId="resilience" />
              <ExplanationButton explanationId="coverage" />
            </div>
            <p className="mt-1 max-w-3xl text-[10px] leading-relaxed text-ink-faint">
              Evaluate {scenarioName} over a defined simulation interval. Orbital geometry changes over time, so a single snapshot can miss outages.
              Samples are held piecewise-constant between sample times; these are sampled estimates, not continuous guarantees.
            </p>
          </div>
          {result !== null ? (
            <span className="rounded border border-line px-2 py-1 font-mono text-[9px] text-ink-faint">
              {result.sampleCount} samples · {result.deterministic ? "deterministic" : "non-deterministic"}
            </span>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[10px] text-ink-faint">
            Observation window (min)
            <input
              type="number"
              min={1}
              step={5}
              value={windowMinutes}
              onChange={(event) => {
                setWindowMinutes(Math.max(1, Number(event.target.value) || 1));
                setResult(null);
              }}
              className="h-7 w-32 rounded border border-line bg-void/50 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-[10px] text-ink-faint">
            Sampling interval (min)
            <input
              type="number"
              min={1}
              step={1}
              value={stepMinutes}
              onChange={(event) => {
                setStepMinutes(Math.max(1, Number(event.target.value) || 1));
                setResult(null);
              }}
              className="h-7 w-32 rounded border border-line bg-void/50 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={run}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-3 text-[10px] font-medium text-accent-strong hover:bg-accent/15"
          >
            <Play aria-hidden="true" className="h-3 w-3" />
            Evaluate time series
          </button>
          <span className="text-[9px] text-ink-faint">Uses the scenario baseline configuration and current weights/coverage settings.</span>
        </div>
        {error !== null ? <p className="mt-2 text-[10px] text-danger">{error}</p> : null}
      </section>

      {result === null ? (
        <section className={CARD}>
          <p className="text-[10px] leading-relaxed text-ink-faint">
            No time series has been evaluated yet. Choose an observation window and sampling interval, then select Evaluate time series.
            The output reports average and minimum coverage, average and minimum network connectivity, full-connectivity fraction,
            outage intervals, total outage duration, and maximum uninterrupted outage duration.
          </p>
        </section>
      ) : (
        <>
          <section className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={LABEL}>Summary</div>
              <div className="font-mono text-[9px] text-ink-faint">
                Window 0 → {formatElapsedSeconds(result.intervalSeconds)} · step {formatElapsedSeconds(result.sampleIntervalSeconds)}
              </div>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {[
                ["Avg coverage", formatFraction(result.averageGeographicCoverage)],
                ["Min coverage", formatFraction(result.minimumGeographicCoverage)],
                ["Avg ground-connected", formatFraction(result.averageGroundConnectedSatelliteFraction)],
                ["Min ground-connected", formatFraction(result.minimumGroundConnectedSatelliteFraction)],
                ["Avg network connectivity", formatFraction(result.averageNetworkConnectivity)],
                ["Min network connectivity", formatFraction(result.minimumNetworkConnectivity)],
                ["Avg resilience score", formatScore(result.averageResilienceScore)],
                ["Min resilience score", formatScore(result.minimumResilienceScore)],
                ["Full-connectivity fraction", formatFraction(result.fullConnectivityFraction)],
                ["Outage total / max", `${formatDuration(result.totalOutageDurationSeconds)} / ${formatDuration(result.maximumUninterruptedOutageSeconds)}`],
              ].map(([label, value]) => (
                <div key={label} className="rounded border border-line/60 bg-void/25 p-2">
                  <div className="text-[9px] uppercase tracking-[0.08em] text-ink-faint">{label}</div>
                  <div className="mt-0.5 font-mono text-[12px] text-ink">{value}</div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">{result.limitations}</p>
          </section>

          <section className={CARD}>
            <div className={LABEL}>Metrics over observation time</div>
            <div className="mt-2">
              <TimeSeriesChart data={chartData} />
            </div>
          </section>

          <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
            <section className={CARD}>
              <div className={LABEL}>Outage intervals</div>
              <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
                The network is treated as fully connected at a sample when every operational satellite has a path to an operational ground station.
                An outage interval is a sampled period in which that condition is not met.
              </p>
              {result.outageIntervals.length === 0 ? (
                <p className="mt-2 text-[10px] text-signal">No sampled outage intervals in this observation window.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-[10px]">
                  {result.outageIntervals.map((interval, index) => (
                    <li key={`${interval.startSimulationSeconds}:${index}`} className="flex items-center justify-between gap-2 rounded border border-line/60 bg-void/25 px-2 py-1">
                      <span className="font-mono text-ink-muted">
                        {formatElapsedSeconds(interval.startSimulationSeconds)} → {formatElapsedSeconds(interval.endSimulationSeconds)}
                      </span>
                      <span className="font-mono text-[9px] text-warn">{formatDuration(interval.durationSeconds)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-[9px] text-ink-faint">
                Full connectivity for {formatFraction(result.fullConnectivityFraction, 1)} of the sampled window.
                Changing the sampling interval can change the detected outages and their durations.
              </p>
            </section>

            <section className={CARD}>
              <div className={LABEL}>Sample table</div>
              <div className="mt-2 max-h-[320px] overflow-auto">
                <table className="w-full min-w-[460px] border-collapse text-left text-[10px]">
                  <thead className="sticky top-0 bg-panel text-[9px] uppercase tracking-[0.1em] text-ink-faint">
                    <tr className="border-b border-line/70">
                      <th className="py-1.5 pr-2 font-medium">Time</th>
                      <th className="py-1.5 pr-2 text-right font-medium">Coverage</th>
                      <th className="py-1.5 pr-2 text-right font-medium">Ground-conn.</th>
                      <th className="py-1.5 pr-2 text-right font-medium">Largest comp.</th>
                      <th className="py-1.5 text-right font-medium">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {result.samples.map((sample) => (
                      <tr key={sample.simulationTimeSeconds}>
                        <td className="py-1.5 pr-2 font-mono text-ink-muted">{formatElapsedSeconds(sample.simulationTimeSeconds)}</td>
                        <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">{formatFraction(sample.resilience.coverage.selected.selectedCoverageFraction, 0)}</td>
                        <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">{formatFraction(sample.resilience.connectivity.groundConnectedSatelliteFraction, 0)}</td>
                        <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-ink-muted">{formatFraction(sample.resilience.connectivity.largestComponentFraction, 0)}</td>
                        <td className="py-1.5 text-right font-mono tabular-nums text-ink">{formatScore(sample.resilience.score)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
