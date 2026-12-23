"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Ban, FlaskConical, Play, RotateCcw } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { Collapsible } from "@/components/ui/Collapsible";
import {
  createPairwiseFailureSpecs,
  createStandardStressSpecs,
  DEFAULT_MAX_COMBINATION_TESTS,
  runStressTest,
  runStressTestBatch,
} from "@/lib/simulation/intelligence/stressTesting";
import { stressSpecLabel } from "@/lib/simulation/intelligence/hypothetical";
import { useSimulationStore } from "@/store/simulationStore";
import { cn } from "@/lib/utils/cn";
import type {
  FailurePropagationStage,
  HypotheticalOptions,
  HypotheticalStateEvaluation,
  InfrastructureIntelligenceReport,
  IntelligenceStateInput,
  StressTestResult,
  StressTestSpec,
} from "@/types/intelligence";

const CHUNK_SIZE = 4;
const COVERAGE_STEP_DEG = 30;

const SPEC_GROUPS: readonly { kind: StressTestSpec["kind"]; label: string }[] = [
  { kind: "remove-satellite", label: "Single satellite removal" },
  { kind: "remove-ground-station", label: "Single ground-station removal" },
  { kind: "fail-link", label: "Communication link failure" },
  { kind: "regional-loss", label: "Loss of infrastructure in a region" },
  { kind: "percentage-loss", label: "Percentage of infrastructure lost" },
  { kind: "capacity-reduction", label: "Capacity reduction" },
  { kind: "demand-increase", label: "Increased communication demand" },
];

const STAGE_LABELS: Record<FailurePropagationStage["kind"], string> = {
  "direct-failure": "Direct failure / direct change",
  "network-disconnection": "Network disconnection",
  "capacity-shift": "Capacity degradation / traffic shift",
  "coverage-loss": "Geographic coverage loss",
  "secondary-failure": "Genuine secondary infrastructure failure",
};

const STAGE_STYLES: Record<FailurePropagationStage["kind"], string> = {
  "direct-failure": "border-red-400/35 bg-red-400/[0.06]",
  "network-disconnection": "border-violet-400/35 bg-violet-400/[0.06]",
  "capacity-shift": "border-fuchsia-400/35 bg-fuchsia-400/[0.06]",
  "coverage-loss": "border-amber-400/35 bg-amber-400/[0.06]",
  "secondary-failure": "border-orange-500/40 bg-orange-500/[0.08]",
};

interface BatchView {
  suiteLabel: string;
  results: StressTestResult[];
  requestedCount: number;
  testedCount: number;
  notApplicableCount: number;
  skippedCount: number;
  cancelled: boolean;
  complete: boolean;
  maxTests: number;
  limitationReason: string | null;
  totalCandidateCount: number | null;
  testedAtSimSeconds: number;
}

interface ProgressView {
  completed: number;
  total: number;
  currentLabel: string;
}

function freshStateInput(): IntelligenceStateInput {
  const state = useSimulationStore.getState().simulationState;
  return {
    satellites: state.satellites,
    groundStations: state.groundStations,
    links: state.links,
    metrics: state.metrics,
    failedLinkIds: state.failedLinkIds,
    demandByNodeKey: state.demandByNodeKey,
    environmentalEffects: state.environmentalEffects,
    epochUnixSeconds: state.epochUnixSeconds,
    simulationTimeSeconds: state.simulationTimeSeconds,
    baselineMetrics: state.baselineMetrics,
  };
}

function freshOptions(interSatelliteLinksEnabled: boolean): HypotheticalOptions {
  return {
    interSatelliteLinksEnabled,
    coverageStepDeg: COVERAGE_STEP_DEG,
    coverageMinimumElevationDeg: 10,
  };
}

function formatNumber(value: number | null, digits = 2): string {
  return value === null || !Number.isFinite(value) ? "n/a" : value.toFixed(digits);
}

function formatPercent(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "n/a" : `${(value * 100).toFixed(1)}%`;
}

function formatDelta(value: number | null, digits = 2, suffix = ""): string {
  if (value === null || !Number.isFinite(value)) return "n/a";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}${suffix}`;
}

function ComparisonRow({
  label,
  before,
  after,
  delta,
  invertGood = false,
}: {
  label: string;
  before: string;
  after: string;
  delta: string;
  invertGood?: boolean;
}) {
  const deltaValue = Number.parseFloat(delta);
  const positive = deltaValue > 0.0001;
  const negative = deltaValue < -0.0001;
  const good = invertGood ? negative : positive;
  const bad = invertGood ? positive : negative;
  return (
    <tr className="border-t border-line/50">
      <td className="py-1 pr-3 text-ink-muted">{label}</td>
      <td className="py-1 pr-3 text-right font-mono">{before}</td>
      <td className="py-1 pr-3 text-right font-mono">{after}</td>
      <td
        className={cn(
          "py-1 text-right font-mono",
          good ? "text-emerald-200" : bad ? "text-red-200" : "text-ink-faint",
        )}
      >
        {delta}
      </td>
    </tr>
  );
}

function MetricTable({
  result,
}: {
  result: StressTestResult;
}) {
  const before = result.baseline;
  const after = result.after;
  const delta = result.deltas;
  if (before === null || after === null || delta === null) return null;
  const baseCoverage = before.resilience.coverage.global;
  const afterCoverage = after.resilience.coverage.global;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-left text-[10px]">
        <thead className="text-ink-faint">
          <tr>
            <th className="py-1 pr-3 font-medium">Metric</th>
            <th className="py-1 pr-3 text-right font-medium">Baseline (isolated)</th>
            <th className="py-1 pr-3 text-right font-medium">After hypothetical</th>
            <th className="py-1 text-right font-medium">Change</th>
          </tr>
        </thead>
        <tbody>
          <ComparisonRow
            label="Composite resilience score (0–100)"
            before={formatNumber(before.resilience.score, 2)}
            after={formatNumber(after.resilience.score, 2)}
            delta={formatDelta(delta.resilienceScore, 2)}
          />
          <ComparisonRow
            label="Served demand (Mbps)"
            before={formatNumber(before.metrics.totalAllocatedDemandMbps, 1)}
            after={formatNumber(after.metrics.totalAllocatedDemandMbps, 1)}
            delta={formatDelta(delta.servedDemandMbps, 1)}
          />
          <ComparisonRow
            label="Unserved demand (Mbps)"
            before={formatNumber(before.metrics.unservedDemandMbps, 1)}
            after={formatNumber(after.metrics.unservedDemandMbps, 1)}
            delta={formatDelta(delta.unservedDemandMbps, 1)}
            invertGood
          />
          <ComparisonRow
            label="Ground-reachable satellites"
            before={String(before.metrics.groundReachableSatellites)}
            after={String(after.metrics.groundReachableSatellites)}
            delta={formatDelta(delta.groundReachableSatellites, 0)}
          />
          <ComparisonRow
            label="Active links"
            before={String(before.metrics.activeLinks)}
            after={String(after.metrics.activeLinks)}
            delta={formatDelta(delta.activeLinks, 0)}
          />
          <ComparisonRow
            label="Connected components"
            before={String(before.metrics.connectedComponents)}
            after={String(after.metrics.connectedComponents)}
            delta={formatDelta(delta.connectedComponents, 0)}
            invertGood
          />
          <ComparisonRow
            label="Isolated nodes"
            before={String(before.metrics.isolatedNodes)}
            after={String(after.metrics.isolatedNodes)}
            delta={formatDelta(delta.isolatedNodes, 0)}
            invertGood
          />
          <ComparisonRow
            label="Operational ground stations"
            before={String(before.metrics.operationalGroundStations)}
            after={String(after.metrics.operationalGroundStations)}
            delta={formatDelta(delta.operationalGroundStations, 0)}
          />
          <ComparisonRow
            label="Operational satellites"
            before={String(before.metrics.operationalSatellites)}
            after={String(after.metrics.operationalSatellites)}
            delta={formatDelta(delta.operationalSatellites, 0)}
          />
          <ComparisonRow
            label="Ground-network-access coverage (sampled)"
            before={formatPercent(baseCoverage.groundNetworkAccessFraction)}
            after={formatPercent(afterCoverage.groundNetworkAccessFraction)}
            delta={
              delta.groundNetworkAccessCoverage === null
                ? "n/a"
                : `${delta.groundNetworkAccessCoverage > 0 ? "+" : ""}${(delta.groundNetworkAccessCoverage * 100).toFixed(1)} pp`
            }
          />
          <ComparisonRow
            label="Operational coverage (sampled)"
            before={formatPercent(baseCoverage.operationalCoverageFraction)}
            after={formatPercent(afterCoverage.operationalCoverageFraction)}
            delta={
              delta.operationalCoverage === null
                ? "n/a"
                : `${delta.operationalCoverage > 0 ? "+" : ""}${(delta.operationalCoverage * 100).toFixed(1)} pp`
            }
          />
        </tbody>
      </table>
    </div>
  );
}

function EvaluationCaveats({ evaluation }: { evaluation: HypotheticalStateEvaluation }) {
  return (
    <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
      Baseline snapshot: {evaluation.metrics.totalSatellites} satellites, {evaluation.metrics.totalGroundStations} stations, {evaluation.metrics.activeLinks} active links at T+{evaluation.simulatedTimeSeconds.toFixed(1)}s. After-state is recalculated from geometry with the same network, capacity, and demand models.
    </p>
  );
}

function PropagationChain({ result }: { result: StressTestResult }) {
  const chain = result.propagation;
  if (chain === null) return null;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[12px] font-semibold text-ink">Failure propagation chain</h3>
        <ExplanationButton explanationId="failure-propagation" mode="chip" />
      </div>
      {chain.stages.length === 0 ? (
        <p className="mt-2 text-[10px] text-ink-muted">No stage was supported by the recalculation.</p>
      ) : (
        <ol className="mt-2 space-y-1.5">
          {chain.stages.map((stage, index) => (
            <li
              key={stage.id}
              className={cn("rounded-md border px-2.5 py-2", STAGE_STYLES[stage.kind])}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                    Stage {index + 1} · {STAGE_LABELS[stage.kind]}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium leading-snug text-ink">{stage.title}</div>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded border px-1.5 py-0.5 text-[9px]",
                    stage.supported
                      ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-200"
                      : "border-line text-ink-faint",
                  )}
                >
                  {stage.supported ? "supported by calculations" : "not supported"}
                </span>
              </div>
              <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-[10px] leading-relaxed text-ink-muted">
                {stage.evidence.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {stage.affectedNodeKeys.length > 0 || stage.affectedLinkIds.length > 0 ? (
                <div className="mt-1 font-mono text-[9px] leading-relaxed text-ink-faint">
                  {stage.affectedNodeKeys.length > 0 ? `nodes: ${stage.affectedNodeKeys.join(", ")}` : ""}
                  {stage.affectedNodeKeys.length > 0 && stage.affectedLinkIds.length > 0 ? " · " : ""}
                  {stage.affectedLinkIds.length > 0 ? `links: ${stage.affectedLinkIds.join(", ")}` : ""}
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {!chain.stages.some((stage) => stage.kind === "secondary-failure") ? (
        <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
          No genuine secondary infrastructure failure was calculated in this isolated snapshot. Lost links and unserved demand are reported as network disconnection or capacity shift, not mislabeled as failed nodes. Time-dependent cascades from scenario events are recorded by the simulation engine&apos;s event history.
        </p>
      ) : null}
      <p className="mt-1 text-[10px] leading-relaxed text-ink-faint">{chain.limitations}</p>
    </div>
  );
}

function ResultDetail({ result }: { result: StressTestResult }) {
  return (
    <section className="rounded-lg border border-line bg-panel/40 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="cf-section-label">Selected isolated test</div>
          <h2 className="mt-0.5 text-[13px] font-semibold text-ink">{result.label}</h2>
          <p className="mt-0.5 font-mono text-[10px] text-ink-faint">
            {result.id} · tested at T+{result.baseline?.simulatedTimeSeconds.toFixed(1) ?? "0"}s · isolated copy · active simulation unchanged
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium",
            result.applicable
              ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-200"
              : "border-amber-400/35 bg-amber-400/10 text-amber-200",
          )}
        >
          {result.applicable ? "Test calculated" : "Not applicable"}
        </span>
      </div>
      {!result.applicable ? (
        <p className="mt-3 rounded border border-amber-400/25 bg-amber-400/[0.04] px-3 py-2 text-[11px] text-amber-100">
          {result.reason ?? "This test could not be applied to the current state."}
        </p>
      ) : (
        <>
          <div className="mt-3">
            <MetricTable result={result} />
            {result.baseline !== null ? <EvaluationCaveats evaluation={result.baseline} /> : null}
          </div>
          <div className="mt-3 border-t border-line/60 pt-3">
            <PropagationChain result={result} />
          </div>
        </>
      )}
    </section>
  );
}

function ResultTable({
  results,
  selectedId,
  onSelect,
}: {
  results: readonly StressTestResult[];
  selectedId: string | null;
  onSelect: (result: StressTestResult) => void;
}) {
  if (results.length === 0) {
    return <p className="text-[11px] text-ink-faint">No test results yet.</p>;
  }
  return (
    <div className="cf-scroll-region max-h-72 overflow-auto rounded-lg border border-line">
      <table className="w-full min-w-[760px] border-collapse text-left text-[10px]">
        <thead className="sticky top-0 z-10 bg-abyss/95 text-ink-faint">
          <tr>
            <th className="px-2 py-1.5 font-medium">Test</th>
            <th className="px-2 py-1.5 text-right font-medium">Resilience Δ</th>
            <th className="px-2 py-1.5 text-right font-medium">Served demand Δ</th>
            <th className="px-2 py-1.5 text-right font-medium">Unserved Δ</th>
            <th className="px-2 py-1.5 text-right font-medium">Ground reach Δ</th>
            <th className="px-2 py-1.5 text-right font-medium">Active links Δ</th>
            <th className="px-2 py-1.5 text-right font-medium">Components Δ</th>
          </tr>
        </thead>
        <tbody>
          {results.map((result) => {
            const delta = result.deltas;
            return (
              <tr
                key={result.id}
                onClick={() => onSelect(result)}
                className={cn(
                  "cursor-pointer border-t border-line/50 transition-colors hover:bg-white/[0.035]",
                  selectedId === result.id && "bg-accent/[0.08]",
                )}
              >
                <td className="px-2 py-1.5 text-ink-muted">
                  <span className="block max-w-[320px] truncate">{result.label}</span>
                  {!result.applicable ? <span className="text-[9px] text-amber-200">not applicable</span> : null}
                </td>
                <td className="px-2 py-1.5 text-right font-mono text-ink-muted">{delta === null ? "—" : formatDelta(delta.resilienceScore)}</td>
                <td className="px-2 py-1.5 text-right font-mono text-ink-muted">{delta === null ? "—" : formatDelta(delta.servedDemandMbps, 1)}</td>
                <td className="px-2 py-1.5 text-right font-mono text-ink-muted">{delta === null ? "—" : formatDelta(delta.unservedDemandMbps, 1)}</td>
                <td className="px-2 py-1.5 text-right font-mono text-ink-muted">{delta === null ? "—" : formatDelta(delta.groundReachableSatellites, 0)}</td>
                <td className="px-2 py-1.5 text-right font-mono text-ink-muted">{delta === null ? "—" : formatDelta(delta.activeLinks, 0)}</td>
                <td className="px-2 py-1.5 text-right font-mono text-ink-muted">{delta === null ? "—" : formatDelta(delta.connectedComponents, 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function StressTestingPanel({
  report,
  interSatelliteLinksEnabled,
}: {
  report: InfrastructureIntelligenceReport;
  interSatelliteLinksEnabled: boolean;
}) {
  // Refresh the target lists when a new intelligence snapshot arrives, even though
  // the snapshot's analytical content itself is not read here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const specInput = useMemo(() => freshStateInput(), [report]);
  const standardSpecs = useMemo(() => createStandardStressSpecs(specInput), [specInput]);
  const defaultQuickId = useMemo(
    () => standardSpecs.find((spec) => spec.kind === "remove-ground-station")?.id ?? standardSpecs[0]?.id ?? "",
    [standardSpecs],
  );
  const [quickSpecId, setQuickSpecId] = useState("");
  const effectiveQuickSpecId = standardSpecs.some((spec) => spec.id === quickSpecId) ? quickSpecId : defaultQuickId;
  const [batchView, setBatchView] = useState<BatchView | null>(null);
  const [detailResult, setDetailResult] = useState<StressTestResult | null>(null);
  const [running, setRunning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [progress, setProgress] = useState<ProgressView | null>(null);
  const [selectedSatelliteIds, setSelectedSatelliteIds] = useState<string[]>([]);
  const [selectedStationIds, setSelectedStationIds] = useState<string[]>([]);
  const [selectedLinkIds, setSelectedLinkIds] = useState<string[]>([]);
  const cancelRef = useRef(false);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
    };
  }, []);

  const satelliteTargets = useMemo(
    () => specInput.satellites.filter((satellite) => satellite.status !== "offline").slice().sort((a, b) => a.id.localeCompare(b.id)),
    [specInput],
  );
  const stationTargets = useMemo(
    () => specInput.groundStations.filter((station) => station.status !== "offline").slice().sort((a, b) => a.id.localeCompare(b.id)),
    [specInput],
  );
  const linkTargets = useMemo(
    () => specInput.links.filter((link) => link.status === "active").slice().sort((a, b) => a.id.localeCompare(b.id)),
    [specInput],
  );

  const toggleTarget = (setter: Dispatch<SetStateAction<string[]>>, id: string): void => {
    setter((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id].sort()));
  };

  const runSingle = (spec: StressTestSpec): void => {
    if (running) return;
    const input = freshStateInput();
    const result = runStressTest(input, spec, freshOptions(interSatelliteLinksEnabled));
    setBatchView(null);
    setDetailResult(result);
  };

  const runCustomFailure = (): void => {
    if (running) return;
    const spec: StressTestSpec = {
      id: "custom-multiple-failures",
      kind: "multiple-failures",
      satelliteIds: [...selectedSatelliteIds].sort(),
      groundStationIds: [...selectedStationIds].sort(),
      linkIds: [...selectedLinkIds].sort(),
      label: `Custom simultaneous failure (${selectedSatelliteIds.length + selectedStationIds.length} node(s), ${selectedLinkIds.length} link(s))`,
    };
    runSingle(spec);
  };

  const runSuite = async (suite: "standard" | "pairs"): Promise<void> => {
    if (running) return;
    const input = freshStateInput();
    const options = freshOptions(interSatelliteLinksEnabled);
    let specs: StressTestSpec[];
    let suiteLabel: string;
    let totalCandidates: number | null = null;
    let pairLimit: number | null = null;
    let pairLimitation: string | null = null;
    if (suite === "standard") {
      specs = createStandardStressSpecs(input);
      suiteLabel = "Standard stress suite (single removals, links, regions, percentages, capacity, demand)";
    } else {
      const pairSpecs = createPairwiseFailureSpecs(input, DEFAULT_MAX_COMBINATION_TESTS);
      specs = pairSpecs.specs;
      totalCandidates = pairSpecs.totalCombinations;
      pairLimit = pairSpecs.limit;
      pairLimitation = pairSpecs.limitation;
      suiteLabel = `Simultaneous failure pairs (${specs.length} of ${pairSpecs.totalCombinations} possible operational node pairs)`;
    }
    if (specs.length === 0) {
      setBatchView(null);
      return;
    }
    cancelRef.current = false;
    setRunning(true);
    setCancelling(false);
    setDetailResult(null);
    setProgress({ completed: 0, total: specs.length, currentLabel: "Preparing isolated copies…" });
    const collected: StressTestResult[] = [];
    let testedCount = 0;
    let notApplicableCount = 0;
    let cancelled = false;
    const testedAt = input.simulationTimeSeconds ?? 0;

    for (let start = 0; start < specs.length; start += CHUNK_SIZE) {
      if (cancelRef.current) {
        cancelled = true;
        break;
      }
      const chunk = specs.slice(start, start + CHUNK_SIZE);
      const chunkResult = runStressTestBatch(input, chunk, {
        maxTests: chunk.length,
        hypotheticalOptions: options,
        shouldCancel: () => cancelRef.current,
      });
      collected.push(...chunkResult.results);
      testedCount += chunkResult.testedCount;
      notApplicableCount += chunkResult.notApplicableCount;
      if (chunkResult.cancelled) {
        cancelled = true;
      }
      const lastLabel = chunkResult.results[chunkResult.results.length - 1]?.label ?? "";
      setProgress({ completed: collected.length, total: specs.length, currentLabel: lastLabel });
      if (collected.length > 0) {
        setDetailResult((current) => current ?? collected[0] ?? null);
      }
      if (cancelled) break;
      // Yield between chunks so the 3D simulation and controls stay responsive.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    }

    if (cancelRef.current && collected.length < specs.length) {
      cancelled = true;
    }
    const complete = !cancelled && collected.length === specs.length;
    const requestedCount = specs.length;
    const limitationParts: string[] = [];
    if (pairLimitation !== null) limitationParts.push(pairLimitation);
    if (suite === "pairs" && totalCandidates !== null) {
      limitationParts.push(
        `Total possible operational node pairs: ${totalCandidates}; configured sweep limit: ${pairLimit ?? specs.length}.`,
      );
    }
    if (cancelled) {
      limitationParts.push(
        `Cancelled after completing ${collected.length} of ${requestedCount} scheduled case(s); remaining cases were not evaluated.`,
      );
    }
    setBatchView({
      suiteLabel,
      results: collected,
      requestedCount,
      testedCount,
      notApplicableCount,
      skippedCount: requestedCount - collected.length,
      cancelled,
      complete,
      maxTests: suite === "pairs" ? (pairLimit ?? specs.length) : requestedCount,
      limitationReason: limitationParts.length > 0 ? limitationParts.join(" ") : null,
      totalCandidateCount: totalCandidates,
      testedAtSimSeconds: testedAt,
    });
    setRunning(false);
    setCancelling(false);
    setProgress(null);
  };

  const handleCancel = (): void => {
    cancelRef.current = true;
    setCancelling(true);
  };

  const clearCustom = (): void => {
    setSelectedSatelliteIds([]);
    setSelectedStationIds([]);
    setSelectedLinkIds([]);
  };

  const quickSpec = standardSpecs.find((spec) => spec.id === effectiveQuickSpecId) ?? null;
  const pairSummary = useMemo(
    () => createPairwiseFailureSpecs(specInput, DEFAULT_MAX_COMBINATION_TESTS),
    [specInput],
  );

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-line bg-panel/35 p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[13px] font-semibold text-ink">System stress testing</h2>
            <p className="mt-0.5 max-w-3xl text-[11px] leading-relaxed text-ink-muted">
              Each test clones the current simulated state, applies a hypothetical loss or load change, recomputes visibility, links, connectivity, capacity, coverage, and resilience with the normal models, then compares with the baseline. The active simulation and saved designs are never changed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ExplanationButton explanationId="stress-testing" mode="chip" />
            <ExplanationButton explanationId="failure-propagation" mode="chip" />
          </div>
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="rounded-md border border-line/70 bg-void/30 p-3">
            <div className="cf-section-label">Quick test</div>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <select
                aria-label="Choose a quick stress test"
                value={effectiveQuickSpecId}
                disabled={running}
                onChange={(event) => setQuickSpecId(event.target.value)}
                className="h-8 min-w-0 flex-1 cursor-pointer rounded-md border border-line bg-void/60 px-2 text-[11px] text-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                {SPEC_GROUPS.map((group) => {
                  const groupSpecs = standardSpecs.filter((spec) => spec.kind === group.kind);
                  if (groupSpecs.length === 0) return null;
                  return (
                    <optgroup key={group.kind} label={group.label}>
                      {groupSpecs.map((spec) => (
                        <option key={spec.id ?? stressSpecLabel(specInput, spec)} value={spec.id ?? ""}>
                          {stressSpecLabel(specInput, spec)}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              <button
                type="button"
                disabled={running || quickSpec === null}
                onClick={() => quickSpec !== null && runSingle(quickSpec)}
                className="cf-btn cf-btn-primary h-8 shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play aria-hidden="true" className="h-3 w-3" />
                Run test
              </button>
            </div>
            <p className="mt-1.5 text-[10px] leading-snug text-ink-faint">
              Deterministic single-failure, regional, percentage-loss, capacity-reduction, and demand-increase cases generated from the current snapshot. Percentage loss removes operational nodes in sorted qualified-key order.
            </p>
          </div>

          <div className="rounded-md border border-line/70 bg-void/30 p-3">
            <div className="cf-section-label">Suites &amp; combination limits</div>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={running}
                onClick={() => void runSuite("standard")}
                className="cf-btn h-8 text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FlaskConical aria-hidden="true" className="h-3 w-3" />
                Run standard suite ({standardSpecs.length})
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => void runSuite("pairs")}
                className="cf-btn h-8 text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FlaskConical aria-hidden="true" className="h-3 w-3" />
                Run failure pairs ({pairSummary.specs.length}/{pairSummary.totalCombinations})
              </button>
              {running ? (
                <button type="button" onClick={handleCancel} disabled={cancelling} className="cf-btn h-8 text-[11px] text-amber-200 disabled:opacity-60">
                  <Ban aria-hidden="true" className="h-3 w-3" />
                  {cancelling ? "Cancelling…" : "Cancel"}
                </button>
              ) : null}
            </div>
            <p className="mt-1.5 text-[10px] leading-snug text-ink-faint">
              Batch limit: {DEFAULT_MAX_COMBINATION_TESTS} simultaneous-failure pairs per sweep. All possible operational node pairs: {pairSummary.totalCombinations}. If the candidate count exceeds the limit, only the first deterministic subset runs and the tested/untested counts are reported explicitly.
            </p>
          </div>
        </div>

        {running && progress !== null ? (
          <div className="mt-3 rounded-md border border-accent/30 bg-accent/[0.04] p-3" role="status" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-accent-strong">
                Running isolated stress tests… {progress.completed}/{progress.total}
              </span>
              <span className="truncate font-mono text-[9px] text-ink-faint">{progress.currentLabel}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-void/70">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-150"
                style={{ width: `${progress.total > 0 ? Math.min(100, (progress.completed / progress.total) * 100) : 0}%` }}
              />
            </div>
            <p className="mt-1.5 text-[10px] text-ink-faint">
              Tests run in small chunks between browser yields so the 3D view stays responsive. Cancel stops after the current chunk; completed cases remain in the results.
            </p>
          </div>
        ) : null}
      </section>

      <Collapsible
        title={`Custom simultaneous failures (${selectedSatelliteIds.length + selectedStationIds.length} node(s), ${selectedLinkIds.length} link(s) selected)`}
        description="Select any mix of operational satellites, ground stations, and active links to fail together in one isolated test."
      >
        <div className="rounded-md border border-line/70 bg-void/30 p-3">
          <div className="grid gap-3 lg:grid-cols-3">
            <fieldset>
              <legend className="cf-section-label mb-1">Satellites</legend>
              <div className="cf-scroll-region max-h-36 space-y-0.5 overflow-auto rounded border border-line/70 p-1.5">
                {satelliteTargets.map((satellite) => (
                  <label key={satellite.id} className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-[10px] text-ink-muted hover:bg-white/[0.035]">
                    <input
                      type="checkbox"
                      checked={selectedSatelliteIds.includes(satellite.id)}
                      disabled={running}
                      onChange={() => toggleTarget(setSelectedSatelliteIds, satellite.id)}
                      className="h-3 w-3 accent-sky-400"
                    />
                    <span className="truncate">{satellite.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="cf-section-label mb-1">Ground stations</legend>
              <div className="cf-scroll-region max-h-36 space-y-0.5 overflow-auto rounded border border-line/70 p-1.5">
                {stationTargets.map((station) => (
                  <label key={station.id} className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-[10px] text-ink-muted hover:bg-white/[0.035]">
                    <input
                      type="checkbox"
                      checked={selectedStationIds.includes(station.id)}
                      disabled={running}
                      onChange={() => toggleTarget(setSelectedStationIds, station.id)}
                      className="h-3 w-3 accent-sky-400"
                    />
                    <span className="truncate">{station.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="cf-section-label mb-1">Active communication links</legend>
              <div className="cf-scroll-region max-h-36 space-y-0.5 overflow-auto rounded border border-line/70 p-1.5">
                {linkTargets.map((link) => (
                  <label key={link.id} className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 font-mono text-[9px] text-ink-muted hover:bg-white/[0.035]">
                    <input
                      type="checkbox"
                      checked={selectedLinkIds.includes(link.id)}
                      disabled={running}
                      onChange={() => toggleTarget(setSelectedLinkIds, link.id)}
                      className="h-3 w-3 accent-sky-400"
                    />
                    <span className="truncate">{link.id}</span>
                  </label>
                ))}
                {linkTargets.length === 0 ? <span className="text-[10px] text-ink-faint">No active links.</span> : null}
              </div>
            </fieldset>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={running || selectedSatelliteIds.length + selectedStationIds.length + selectedLinkIds.length === 0}
              onClick={runCustomFailure}
              className="cf-btn cf-btn-primary h-8 text-[11px] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play aria-hidden="true" className="h-3 w-3" />
              Run simultaneous failure
            </button>
            <button type="button" onClick={clearCustom} disabled={running} className="cf-btn h-8 text-[11px] disabled:opacity-50">
              <RotateCcw aria-hidden="true" className="h-3 w-3" />
              Clear selection
            </button>
            <span className="text-[10px] text-ink-faint">All selected targets fail at the same simulated instant in one isolated copy.</span>
          </div>
        </div>
      </Collapsible>

      {batchView !== null ? (
        <section className="rounded-lg border border-line bg-panel/35 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">{batchView.suiteLabel}</h2>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Snapshot at T+{batchView.testedAtSimSeconds.toFixed(1)}s · tested <span className="font-mono text-ink">{batchView.testedCount}</span> applicable case(s),{" "}
                <span className="font-mono text-ink">{batchView.notApplicableCount}</span> not applicable,{" "}
                <span className="font-mono text-ink">{batchView.skippedCount}</span> skipped of{" "}
                <span className="font-mono text-ink">{batchView.requestedCount}</span> requested. Limit {batchView.maxTests}.
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded border px-2 py-0.5 text-[10px]",
                batchView.cancelled
                  ? "border-amber-400/35 bg-amber-400/10 text-amber-200"
                  : batchView.complete
                    ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-200"
                    : "border-line text-ink-faint",
              )}
            >
              {batchView.cancelled ? "Cancelled · incomplete" : batchView.complete ? "Complete" : "Incomplete"}
            </span>
          </div>
          {batchView.limitationReason !== null ? (
            <p className="mt-2 rounded border border-amber-400/25 bg-amber-400/[0.04] px-2.5 py-1.5 text-[10px] leading-relaxed text-amber-100">
              {batchView.limitationReason}
            </p>
          ) : null}
          <p className="mt-1.5 text-[10px] text-ink-faint">Click any row to inspect its before/after metrics and supported failure-propagation chain.</p>
          <div className="mt-2">
            <ResultTable
              results={batchView.results}
              selectedId={detailResult?.id ?? null}
              onSelect={(result) => setDetailResult(result)}
            />
          </div>
        </section>
      ) : null}

      {detailResult !== null ? (
        <ResultDetail result={detailResult} />
      ) : (
        <p className="rounded-lg border border-line bg-panel/35 p-4 text-[11px] text-ink-muted">
          Choose a quick test, a suite, or a custom simultaneous failure above. Results show baseline vs isolated hypothetical metrics and a propagation chain that includes only calculation-supported stages.
        </p>
      )}

      <p className="text-[10px] leading-relaxed text-ink-faint">
        Stress tests are evaluated at one simulated instant with visibility recalculated at that same time, deterministic percentage selection, and a {COVERAGE_STEP_DEG}° coverage grid. They do not simulate time-dependent cascades, repair, or future orbital motion. Coverage fractions are sampled approximations; resilience score weights are the existing Phase 5 defaults.
      </p>
    </div>
  );
}
