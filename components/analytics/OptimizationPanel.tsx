"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Cpu, Eye, Play, Settings2, Square, TriangleAlert } from "lucide-react";
import { createDefaultDisruptionTests } from "@/lib/simulation/analysis/disruptionTesting";
import {
  cloneInfrastructureConfiguration,
  validateConfigurationStructure,
} from "@/lib/simulation/analysis/configuration";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { Collapsible } from "@/components/ui/Collapsible";
import { createDefaultCandidateSet } from "@/lib/simulation/optimization/candidates";
import { describeOptimizationAction } from "@/lib/simulation/optimization/optimizer";
import type {
  CoverageOptions,
  InfrastructureConfiguration,
  OptimizationCandidateSet,
  OptimizationConstraints,
  OptimizationObjective,
  OptimizationResult,
  OptimizationSettings,
  ResilienceExperimentDefinition,
  ResilienceWeights,
} from "@/types/analysis";
import type {
  OptimizationWorkerRequest,
  OptimizationWorkerResponse,
} from "@/lib/simulation/optimization/workerProtocol";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useAnalyticsVisuals } from "./useAnalyticsVisuals";
import { formatCost, formatFraction, formatScore } from "./format";

const CARD = "rounded-lg border border-line bg-panel/50 p-3";
const LABEL = "text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint";

const OBJECTIVE_LABELS: Record<OptimizationObjective, string> = {
  "maximize-coverage": "Maximize geographic coverage",
  "maximize-ground-connectivity": "Maximize ground-connected satellites",
  "maximize-network-connectivity": "Maximize network connectivity (largest component share)",
  "maximize-demand-served": "Maximize communication demand served",
  "maximize-disruption-resilience": "Maximize resilience against selected disruptions",
  "minimize-cost": "Minimize infrastructure cost while meeting targets",
};

interface OptimizationPanelProps {
  baseline: InfrastructureConfiguration;
  experiment: ResilienceExperimentDefinition | null;
  weights: ResilienceWeights;
  coverage: CoverageOptions;
  optimizerResult: OptimizationResult | null;
  onResult: (result: OptimizationResult | null) => void;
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

function smallInputClass(): string {
  return "h-7 w-full min-w-0 rounded border border-line bg-void/50 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none";
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[10px] text-ink-faint">
      {label}
      {children}
    </label>
  );
}

export function OptimizationPanel({
  baseline,
  experiment,
  weights,
  coverage,
  optimizerResult,
  onResult,
}: OptimizationPanelProps) {
  const { showProposalIn3D } = useAnalyticsVisuals();
  const router = useRouter();
  const loadWorkingScenario = useSimulationStore((state) => state.loadWorkingScenario);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const notify = useFeedbackStore((state) => state.notify);
  const defaultTests = useMemo(() => createDefaultDisruptionTests(), []);
  const [objective, setObjective] = useState<OptimizationObjective>(
    experiment?.objective ?? "maximize-coverage",
  );
  const [totalBudget, setTotalBudget] = useState(baseline.budget.totalBudget);
  const [satelliteCost, setSatelliteCost] = useState(baseline.budget.satelliteCost);
  const [groundStationCost, setGroundStationCost] = useState(baseline.budget.groundStationCost);
  const [capacityCost, setCapacityCost] = useState(
    baseline.budget.capacityUpgradeCostPer100Mbps,
  );
  const [maxSatellites, setMaxSatellites] = useState(
    String(experiment?.constraints.maxSatellites ?? baseline.budget.maxSatellites ?? ""),
  );
  const [maxGroundStations, setMaxGroundStations] = useState(
    String(experiment?.constraints.maxGroundStations ?? baseline.budget.maxGroundStations ?? ""),
  );
  const [minCoveragePct, setMinCoveragePct] = useState(
    experiment?.constraints.minGeographicCoverage !== undefined
      ? String(Math.round(experiment.constraints.minGeographicCoverage * 1000) / 10)
      : "",
  );
  const [minNetworkPct, setMinNetworkPct] = useState(
    experiment?.constraints.minNetworkConnectivity !== undefined
      ? String(Math.round(experiment.constraints.minNetworkConnectivity * 1000) / 10)
      : "",
  );
  const [minDemandPct, setMinDemandPct] = useState(
    experiment?.constraints.minDemandServed !== undefined
      ? String(Math.round(experiment.constraints.minDemandServed * 1000) / 10)
      : "",
  );
  const [minDisruptionScore, setMinDisruptionScore] = useState(
    experiment?.constraints.minPerformanceAfterDisruption !== undefined
      ? String(experiment.constraints.minPerformanceAfterDisruption)
      : "",
  );
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [stepMinutes, setStepMinutes] = useState(30);
  const [selectedKinds, setSelectedKinds] = useState<Set<string>>(
    new Set(
      experiment
        ? experiment.disruptionTests.map((test) => test.kind)
        : ["disable-satellite", "disable-ground-station"],
    ),
  );
  const [maxEvaluations, setMaxEvaluations] = useState(experiment ? 90 : 120);
  const [maxIterations, setMaxIterations] = useState(experiment ? 5 : 4);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    evaluatedConfigurations: number;
    maxEvaluations: number;
    iterations: number;
  } | null>(null);
  const [workerError, setWorkerError] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const candidateSet: OptimizationCandidateSet = useMemo(() => {
    if (experiment !== null) {
      return {
        satellites: experiment.candidateSatellites,
        groundStations: experiment.candidateGroundStations,
        orbitAdjustments: experiment.candidateOrbitAdjustments,
        capacityUpgrades: experiment.candidateCapacityUpgrades,
      };
    }
    return createDefaultCandidateSet(baseline);
  }, [baseline, experiment]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
      workerRef.current?.terminate();
    };
  }, []);

  const budgetedBaseline = useMemo(() => {
    const config = cloneInfrastructureConfiguration(baseline);
    config.budget = {
      ...config.budget,
      totalBudget,
      satelliteCost,
      groundStationCost,
      capacityUpgradeCostPer100Mbps: capacityCost,
    };
    return config;
  }, [baseline, totalBudget, satelliteCost, groundStationCost, capacityCost]);

  const parsedConstraints: OptimizationConstraints = useMemo(() => {
    const parseOptionalNonNegative = (value: string): number | undefined => {
      if (value.trim() === "") return undefined;
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
    };
    const parseOptionalFraction = (value: string): number | undefined => {
      const parsed = parseOptionalNonNegative(value);
      return parsed === undefined ? undefined : Math.max(0, Math.min(1, parsed / 100));
    };
    const maxSat = parseOptionalNonNegative(maxSatellites);
    const maxGs = parseOptionalNonNegative(maxGroundStations);
    return {
      maxSatellites: maxSat === undefined ? undefined : Math.floor(maxSat),
      maxGroundStations: maxGs === undefined ? undefined : Math.floor(maxGs),
      minGeographicCoverage: parseOptionalFraction(minCoveragePct),
      minNetworkConnectivity: parseOptionalFraction(minNetworkPct),
      minDemandServed: parseOptionalFraction(minDemandPct),
      minPerformanceAfterDisruption: parseOptionalNonNegative(minDisruptionScore),
    };
  }, [
    maxSatellites,
    maxGroundStations,
    minCoveragePct,
    minNetworkPct,
    minDemandPct,
    minDisruptionScore,
  ]);

  const selectedTests = useMemo(
    () => defaultTests.filter((test) => selectedKinds.has(test.kind)),
    [defaultTests, selectedKinds],
  );

  const baselineStructure = validateConfigurationStructure(budgetedBaseline, parsedConstraints);
  const baselineCost = budgetedBaseline.satellites.length * satelliteCost +
    budgetedBaseline.groundStations.length * groundStationCost;

  const runOptimization = (): void => {
    if (running) return;
    setWorkerError(null);
    setProgress({ evaluatedConfigurations: 0, maxEvaluations: Math.max(1, Math.floor(maxEvaluations)), iterations: 0 });
    const times = buildSampleTimes(windowMinutes, stepMinutes);
    const settings: OptimizationSettings = {
      objective,
      weights,
      constraints: parsedConstraints,
      evaluationTimesSeconds: times,
      disruptionTests: selectedTests,
      maxEvaluations: Math.max(1, Math.floor(maxEvaluations)),
      maxIterations: Math.max(0, Math.floor(maxIterations)),
      coverageOptions: coverage,
    };
    const request: OptimizationWorkerRequest = {
      type: "optimize",
      baseline: budgetedBaseline,
      settings,
      candidateSet,
    };
    setRunning(true);
    try {
      if (typeof Worker === "undefined") {
        setWorkerError("Web Workers are not available in this browser. Optimization is not started.");
        setRunning(false);
        return;
      }
      const worker = new Worker(new URL("../../workers/optimization.worker.ts", import.meta.url));
      workerRef.current = worker;
      let finished = false;
      timeoutRef.current = setTimeout(() => {
        if (finished) return;
        finished = true;
        worker.terminate();
        workerRef.current = null;
        setRunning(false);
        setProgress(null);
        setWorkerError("Optimization exceeded the 15 s execution limit and was stopped. Lower the evaluation limit or sample window and try again.");
      }, 15_000);
      worker.onmessage = (event: MessageEvent<OptimizationWorkerResponse>) => {
        if (finished) return;
        if (event.data.type === "progress") {
          setProgress({
            evaluatedConfigurations: event.data.evaluatedConfigurations,
            maxEvaluations: event.data.maxEvaluations,
            iterations: event.data.iterations,
          });
          return;
        }
        finished = true;
        if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
        worker.terminate();
        workerRef.current = null;
        setRunning(false);
        setProgress(null);
        if (event.data.type === "result") {
          onResult(event.data.result);
          notify({
            kind: event.data.result.status === "feasible" ? "success" : "warning",
            message:
              event.data.result.status === "feasible"
                ? "Optimization complete: best-found configuration ready."
                : "Optimization complete: no feasible configuration found.",
            detail: "Heuristic best-found result, not a global optimality proof. Baseline is unchanged.",
          });
        } else {
          setWorkerError(event.data.message);
          notify({ kind: "error", message: "Optimization failed.", detail: event.data.message });
        }
      };
      worker.onerror = (event) => {
        if (finished) return;
        finished = true;
        if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
        worker.terminate();
        workerRef.current = null;
        setRunning(false);
        setProgress(null);
        setWorkerError(event.message || "Optimization worker failed.");
        notify({ kind: "error", message: "Optimization worker failed.", detail: event.message || undefined });
      };
      worker.postMessage(request);
    } catch (error) {
      setRunning(false);
      setProgress(null);
      setWorkerError(error instanceof Error ? error.message : String(error));
    }
  };

  const stopOptimization = (): void => {
    if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
    workerRef.current?.terminate();
    workerRef.current = null;
    setRunning(false);
    setProgress(null);
    setWorkerError("Optimization stopped by user.");
    notify({ kind: "info", message: "Optimization stopped." });
  };

  const best = optimizerResult?.best ?? null;
  const bestSummary = optimizerResult?.bestSummary ?? null;
  const baseSummary = optimizerResult?.baselineSummary ?? null;

  const applyToWorkingScenario = (): void => {
    if (best === null) return;
    loadWorkingScenario(best, "Working scenario · Optimizer best-found");
    selectEntity(null);
    setWorkspaceMode("simulation");
    setInspectorTab("inspect");
    router.push("/simulation");
    notify({
      kind: "success",
      message: "Best-found configuration applied to a separate working scenario.",
      detail: "The baseline scenario is unchanged. Reset restores this working configuration.",
    });
  };

  return (
    <div className="space-y-4" data-explain-id="optimization-panel">
      {experiment !== null ? (
        <section className="rounded-lg border border-accent/25 bg-accent/[0.05] p-3 text-[10px] leading-relaxed text-ink-muted">
          <div className="font-semibold uppercase tracking-[0.14em] text-accent-strong">
            Experiment D · Design a Resilient Constellation
          </div>
          <p className="mt-1 text-[11px]">
            Budget {formatCost(experiment.budget.totalBudget)} · coverage target {formatFraction(experiment.targetCoverage)} · ground target {formatFraction(experiment.targetGroundConnectivity)} · post-disruption target {formatScore(experiment.constraints.minPerformanceAfterDisruption ?? null)}. Results are best-found, not a global proof.
          </p>
        </section>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-[1.05fr_1fr]">
        <section className={CARD}>
          <div className="flex items-center gap-1.5">
            <Settings2 aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
            <div className={LABEL}>Optimization controls</div>
            <ExplanationButton explanationId="optimization" />
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Field label="Objective">
              <select
                value={objective}
                onChange={(event) => setObjective(event.target.value as OptimizationObjective)}
                className="h-8 cursor-pointer rounded border border-line bg-void/50 px-2 text-[10px] text-ink focus:border-accent/60 focus:outline-none"
              >
                {(Object.keys(OBJECTIVE_LABELS) as OptimizationObjective[]).map((entry) => (
                  <option key={entry} value={entry}>
                    {OBJECTIVE_LABELS[entry]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Total budget (relative units)">
              <input type="number" min={0} step="10" value={totalBudget} onChange={(event) => setTotalBudget(Math.max(0, Number(event.target.value) || 0))} className={smallInputClass()} />
            </Field>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] text-ink-faint">
            <span className="rounded border border-line px-1.5 py-0.5">
              Baseline assets {formatCost(baselineCost)}
            </span>
            <span className="rounded border border-line px-1.5 py-0.5">
              Max sats {maxSatellites || "—"}
            </span>
            <span className="rounded border border-line px-1.5 py-0.5">
              Max stations {maxGroundStations || "—"}
            </span>
            <span className="rounded border border-line px-1.5 py-0.5">
              Coverage ≥ {minCoveragePct || "—"}%
            </span>
            <span className="rounded border border-line px-1.5 py-0.5">
              Network ≥ {minNetworkPct || "—"}%
            </span>
            <span className="rounded border border-line px-1.5 py-0.5">
              Demand ≥ {minDemandPct || "—"}%
            </span>
            <span className="rounded border border-line px-1.5 py-0.5">
              Post-disruption ≥ {minDisruptionScore || "—"}
            </span>
          </div>

          <Collapsible
            title="Advanced settings"
            description="Cost model, constraint inputs, observation window, and disruption tests"
            className="mt-3 border-t border-line/70 pt-3"
          >
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Satellite deployment cost">
                <input type="number" min={0} step="5" value={satelliteCost} onChange={(event) => setSatelliteCost(Math.max(0, Number(event.target.value) || 0))} className={smallInputClass()} />
              </Field>
              <Field label="Ground station cost">
                <input type="number" min={0} step="5" value={groundStationCost} onChange={(event) => setGroundStationCost(Math.max(0, Number(event.target.value) || 0))} className={smallInputClass()} />
              </Field>
              <Field label="Capacity upgrade / 100 Mbps">
                <input type="number" min={0} step="1" value={capacityCost} onChange={(event) => setCapacityCost(Math.max(0, Number(event.target.value) || 0))} className={smallInputClass()} />
              </Field>
            </div>

            <div className="mt-3 border-t border-line/70 pt-3">
              <div className={LABEL}>Constraints</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <Field label="Max satellites">
                  <input type="number" min={0} step="1" value={maxSatellites} onChange={(event) => setMaxSatellites(event.target.value)} className={smallInputClass()} placeholder="none" />
                </Field>
                <Field label="Max ground stations">
                  <input type="number" min={0} step="1" value={maxGroundStations} onChange={(event) => setMaxGroundStations(event.target.value)} className={smallInputClass()} placeholder="none" />
                </Field>
                <Field label="Min sampled coverage (%)">
                  <input type="number" min={0} max={100} step="1" value={minCoveragePct} onChange={(event) => setMinCoveragePct(event.target.value)} className={smallInputClass()} placeholder="none" />
                </Field>
                <Field label="Min network connectivity (%)">
                  <input type="number" min={0} max={100} step="1" value={minNetworkPct} onChange={(event) => setMinNetworkPct(event.target.value)} className={smallInputClass()} placeholder="none" />
                </Field>
                <Field label="Min demand served (%)">
                  <input type="number" min={0} max={100} step="1" value={minDemandPct} onChange={(event) => setMinDemandPct(event.target.value)} className={smallInputClass()} placeholder="none" />
                </Field>
                <Field label="Required post-disruption score">
                  <input type="number" min={0} max={100} step="1" value={minDisruptionScore} onChange={(event) => setMinDisruptionScore(event.target.value)} className={smallInputClass()} placeholder="none" />
                </Field>
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
                Coverage, connectivity, and demand targets are checked at the minimum sampled value. The disruption target uses the worst selected test. Missing metrics reject a candidate.
              </p>
            </div>

            <div className="mt-3 border-t border-line/70 pt-3">
              <div className={LABEL}>Observation window and disruption tests</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                <Field label="Window (min)">
                  <input type="number" min={0} step="5" value={windowMinutes} onChange={(event) => setWindowMinutes(Math.max(0, Number(event.target.value) || 0))} className={smallInputClass()} />
                </Field>
                <Field label="Sample step (min)">
                  <input type="number" min={1} step="5" value={stepMinutes} onChange={(event) => setStepMinutes(Math.max(1, Number(event.target.value) || 1))} className={smallInputClass()} />
                </Field>
                <Field label="Max evaluations">
                  <input type="number" min={1} step="10" value={maxEvaluations} onChange={(event) => setMaxEvaluations(Math.max(1, Number(event.target.value) || 1))} className={smallInputClass()} />
                </Field>
                <Field label="Max iterations">
                  <input type="number" min={0} step="1" value={maxIterations} onChange={(event) => setMaxIterations(Math.max(0, Number(event.target.value) || 0))} className={smallInputClass()} />
                </Field>
              </div>
              <div className="mt-2 grid gap-1 sm:grid-cols-2">
                {defaultTests.map((test) => (
                  <label key={test.kind} className="flex cursor-pointer items-center gap-2 text-[10px] text-ink-muted">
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
                      }}
                      className="accent-sky-400"
                    />
                    {test.label}
                  </label>
                ))}
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">
                Tests use isolated copies of the event engine. Compare and Design reuse them.
              </p>
            </div>
          </Collapsible>

          {baselineStructure.violations.length > 0 ? (
            <p className="mt-2 rounded border border-warn/30 bg-warn/[0.06] px-2 py-1.5 text-[9px] leading-relaxed text-warn">
              Current baseline structure warnings: {baselineStructure.violations.join(" ")}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-tutorial-id="run-optimizer"
              onClick={runOptimization}
              disabled={running}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-3 py-1.5 text-[11px] font-medium text-accent-strong hover:bg-accent/15 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {running ? <Cpu aria-hidden="true" className="h-3.5 w-3.5 animate-pulse" /> : <Play aria-hidden="true" className="h-3.5 w-3.5" />}
              {running ? "Running in worker…" : "Run optimizer"}
            </button>
            {running ? (
              <button
                type="button"
                onClick={stopOptimization}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-[10px] text-ink-muted hover:text-ink"
              >
                <Square aria-hidden="true" className="h-3 w-3" />
                Stop
              </button>
            ) : null}
            {optimizerResult !== null && !running ? (
              <button
                type="button"
                onClick={() => onResult(null)}
                className="cursor-pointer rounded-md border border-line px-2.5 py-1.5 text-[10px] text-ink-muted hover:text-ink"
              >
                Clear result
              </button>
            ) : null}
            <span className="text-[9px] text-ink-faint">15 s execution cap · deterministic greedy search</span>
          </div>
          {running ? (
            <div className="mt-2" role="status" aria-live="polite">
              <div className="flex items-center justify-between gap-2 font-mono text-[9px] text-ink-faint">
                <span>
                  Evaluating candidates in a Web Worker · {progress?.evaluatedConfigurations ?? 0} / {progress?.maxEvaluations ?? maxEvaluations}
                </span>
                <span>{progress?.iterations ?? 0} step(s) accepted</span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full bg-accent/80 transition-[width] duration-150 ease-out motion-reduce:transition-none"
                  style={{
                    width: `${Math.min(100, Math.round(((progress?.evaluatedConfigurations ?? 0) / Math.max(1, progress?.maxEvaluations ?? maxEvaluations)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          ) : null}
          {workerError !== null ? (
            <p className="mt-2 flex items-start gap-1.5 rounded border border-warn/30 bg-warn/[0.06] px-2 py-1.5 text-[10px] text-warn">
              <TriangleAlert aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
              {workerError}
            </p>
          ) : null}
        </section>

        <section className={CARD}>
          <div className="flex items-center justify-between gap-2">
            <div className={LABEL}>Optimizer result</div>
            {optimizerResult !== null ? (
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[9px] ${
                  optimizerResult.status === "feasible"
                    ? "border-signal/35 text-signal"
                    : "border-danger/35 text-danger"
                }`}
              >
                {optimizerResult.status === "feasible" ? "Feasible · best found" : "No feasible solution"}
              </span>
            ) : null}
          </div>
          {optimizerResult === null ? (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              No result yet. Choose an objective and click Run optimizer. The search runs on isolated copies of the simulation; the active scenario is not changed.
            </p>
          ) : (
            <div className="mt-2 space-y-3 text-[10px]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] text-ink-faint">
                <span>{optimizerResult.evaluatedConfigurations} configurations evaluated</span>
                <span>{optimizerResult.iterations} accepted step(s)</span>
                <span>{optimizerResult.limitReason ?? "completed"}</span>
                <span>best-found, not global proof</span>
              </div>

              {optimizerResult.status === "no-feasible-solution" ? (
                <div className="rounded border border-danger/30 bg-danger/[0.05] px-2.5 py-2 leading-relaxed text-danger">
                  <div className="font-medium">No feasible solution was found.</div>
                  {optimizerResult.reasons.map((reason) => (
                    <p key={reason} className="mt-1 text-[10px] text-ink-muted">{reason}</p>
                  ))}
                  <p className="mt-1 text-[9px] text-ink-faint">Constraints were not relaxed to produce a recommendation.</p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      ["Budget used", `${formatCost(bestSummary?.cost.totalCost ?? 0)} / ${formatCost(best?.budget.totalBudget ?? baseline.budget.totalBudget)}`],
                      ["Satellites", `${baseSummary?.satelliteCount ?? "—"} → ${bestSummary?.satelliteCount ?? "—"}`],
                      ["Ground stations", `${baseSummary?.groundStationCount ?? "—"} → ${bestSummary?.groundStationCount ?? "—"}`],
                      ["Avg coverage", `${formatFraction(baseSummary?.averageCoverage ?? null)} → ${formatFraction(bestSummary?.averageCoverage ?? null)}`],
                      ["Avg ground-connected", `${formatFraction(baseSummary?.averageGroundConnectivity ?? null)} → ${formatFraction(bestSummary?.averageGroundConnectivity ?? null)}`],
                      ["Avg demand served", `${formatFraction(baseSummary?.averageDemandServed ?? null)} → ${formatFraction(bestSummary?.averageDemandServed ?? null)}`],
                      ["Avg resilience score", `${formatScore(baseSummary?.averageResilienceScore ?? null)} → ${formatScore(bestSummary?.averageResilienceScore ?? null)}`],
                      ["Post-disruption (worst)", `${formatScore(baseSummary?.worstPostDisruptionResilience ?? null)} → ${formatScore(bestSummary?.worstPostDisruptionResilience ?? null)}`],
                    ].slice(0, 8).map(([label, value]) => (
                      <div key={label} className="rounded border border-line/60 bg-void/25 p-2">
                        <div className="text-[9px] uppercase tracking-[0.08em] text-ink-faint">{label}</div>
                        <div className="mt-0.5 font-mono text-[10px] text-ink">{value}</div>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-faint">Selected changes</div>
                    {optimizerResult.actions.length === 0 ? (
                      <p className="mt-1 text-[10px] text-ink-muted">No change was selected beyond the baseline.</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {optimizerResult.actions.map((action, index) => (
                          <li key={`${index}:${action.kind}`} className="rounded border border-line/60 bg-void/25 px-2 py-1 text-[10px] text-ink">
                            {describeOptimizationAction(action)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-faint">Why this result</div>
                    <ul className="mt-1 space-y-1 text-[10px] leading-relaxed text-ink-muted">
                      {optimizerResult.explanation.map((line) => (
                        <li key={line}>• {line}</li>
                      ))}
                    </ul>
                  </div>

                  {best !== null ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => showProposalIn3D(best, optimizerResult.baseline, "Optimizer best-found proposal")}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-[10px] text-accent-strong hover:bg-accent/15"
                      >
                        <Eye aria-hidden="true" className="h-3 w-3" />
                        Preview best-found infrastructure in 3D
                      </button>
                      <button
                        type="button"
                        onClick={applyToWorkingScenario}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-signal/40 bg-signal/10 px-2.5 py-1.5 text-[10px] font-medium text-signal hover:bg-signal/15"
                      >
                        Apply to working scenario
                      </button>
                    </div>
                  ) : null}
                </>
              )}
              <p className="text-[9px] leading-relaxed text-ink-faint">
                Metric values use {optimizerResult.objective === "minimize-cost" ? "cost optimization" : OBJECTIVE_LABELS[optimizerResult.objective]} at the sampled simulation times.
                {" "}The result is available in the Compare tab as “Optimizer best-found”.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
