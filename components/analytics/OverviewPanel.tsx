"use client";

import { useMemo } from "react";
import { Activity, Gauge, MapPinned, PieChart, RotateCcw, ShieldCheck } from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { Collapsible } from "@/components/ui/Collapsible";
import { formatElapsedSeconds, formatUtcTimestamp } from "@/lib/format/time";
import {
  COVERAGE_REGION_IDS,
  DEFAULT_RESILIENCE_WEIGHTS,
  RESILIENCE_COMPONENT_LABELS,
  calculateBaselinePerformanceRatio,
  calculateResilienceAssessment,
  normalizeResilienceWeights,
} from "@/lib/simulation/analysis/resilience";
import type { ResilienceWeights } from "@/types/analysis";
import { useSimulationStore } from "@/store/simulationStore";
import { cn } from "@/lib/utils/cn";
import type { CoverageUiState } from "./types";
import { toCoverageOptions } from "./types";
import { formatFraction, formatMbps, formatScore } from "./format";

const CARD = "rounded-lg border border-line bg-panel/45 p-3.5";
const LABEL = "text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint";

const REGION_LABELS: Record<(typeof COVERAGE_REGION_IDS)[number] | "custom", string> = {
  global: "Global",
  "north-america": "North America",
  "south-america": "South America",
  europe: "Europe",
  africa: "Africa",
  asia: "Asia",
  oceania: "Oceania",
  polar: "Polar",
  custom: "Custom target area",
};

const DEFINITION_LABELS = {
  "operational-coverage": "Covered by an operational satellite",
  "geometric-visibility": "Geometrically visible from the point",
  "ground-network-access": "Access to the ground-connected network",
} as const;

interface OverviewPanelProps {
  weights: ResilienceWeights;
  onWeightsChange: (weights: ResilienceWeights) => void;
  coverage: CoverageUiState;
  onCoverageChange: (coverage: CoverageUiState) => void;
  activeScenarioName: string;
}

function NumberInput({
  label,
  value,
  onChange,
  min,
  max,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  suffix?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[10px] text-ink-faint">
      {label}
      <span className="flex items-center gap-1">
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step="any"
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onChange(next);
          }}
          className="h-8 w-full min-w-0 rounded border border-line bg-void/50 px-2 font-mono text-[10px] text-ink focus:border-accent/60 focus:outline-none"
        />
        {suffix !== undefined ? <span className="shrink-0 font-mono text-[9px]">{suffix}</span> : null}
      </span>
    </label>
  );
}

export function OverviewPanel({
  weights,
  onWeightsChange,
  coverage,
  onCoverageChange,
  activeScenarioName,
}: OverviewPanelProps) {
  const simulationState = useSimulationStore((state) => state.simulationState);
  const coverageOptions = useMemo(() => toCoverageOptions(coverage), [coverage]);
  const assessment = useMemo(
    () =>
      calculateResilienceAssessment(simulationState, {
        weights,
        coverage: coverageOptions,
      }),
    [simulationState, weights, coverageOptions],
  );

  const baselineQ = simulationState.baselineMetrics?.totalAllocatedDemandMbps ?? 0;
  const currentQ = simulationState.metrics?.totalAllocatedDemandMbps ?? 0;
  const performanceRatio = calculateBaselinePerformanceRatio(baselineQ, currentQ);

  const sliderPercent = (key: keyof ResilienceWeights): number =>
    Math.round(weights[key] * 100);

  const updateWeight = (key: keyof ResilienceWeights, percent: number): void => {
    const clamped = Math.max(0, Math.min(100, percent)) / 100;
    const others = (Object.keys(weights) as (keyof ResilienceWeights)[]).filter(
      (entry) => entry !== key,
    );
    const remaining = 1 - clamped;
    const otherSum = others.reduce((sum, entry) => sum + weights[entry], 0);
    const next: ResilienceWeights = { ...weights, [key]: clamped };
    for (const other of others) {
      next[other] =
        otherSum > 1e-9
          ? (weights[other] / otherSum) * remaining
          : remaining / others.length;
    }
    onWeightsChange(normalizeResilienceWeights(next));
  };

  const severity = (fraction: number | null): string => {
    if (fraction === null) return "text-ink-faint";
    if (fraction >= 0.8) return "text-signal";
    if (fraction >= 0.5) return "text-warn";
    return "text-danger";
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-[1.05fr_1.4fr]">
        <section className={cn(CARD)} data-explain-id="resilience-score">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <div className={LABEL}>Resilience score</div>
              <ExplanationButton explanationId="resilience" />
            </div>
            <button
              type="button"
              onClick={() => onWeightsChange({ ...DEFAULT_RESILIENCE_WEIGHTS })}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] text-ink-faint transition-colors hover:text-ink"
              title="Reset all priority weights to equal"
            >
              <RotateCcw aria-hidden="true" className="h-3 w-3" />
              Equal weights
            </button>
          </div>

          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={cn(
                "font-mono text-4xl leading-none tabular-nums",
                severity(assessment.score === null ? null : assessment.score / 100),
              )}
            >
              {assessment.score === null ? "—" : formatScore(assessment.score)}
            </span>
            <span className="font-mono text-[11px] text-ink-faint">/ 100</span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            Weighted mix of availability, connectivity, coverage, and served demand.
            CONFLUX-defined metric, not a universal standard.
          </p>

          {assessment.score === null ? (
            <p className="mt-3 rounded border border-warn/30 bg-warn/[0.07] px-2.5 py-2 text-[10px] leading-relaxed text-warn">
              {!assessment.weightValidation.valid
                ? (assessment.weightValidation.reason ?? "Weights are invalid.")
                : `Not measurable because these components are missing: ${assessment.missingComponents.map((key) => RESILIENCE_COMPONENT_LABELS[key]).join(", ")}. The score is not replaced with zero.`}
            </p>
          ) : null}

          <div className="mt-3 space-y-1.5">
            {assessment.contributions.map((contribution) => (
              <div key={contribution.key} className="text-[10px]">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-ink-muted">{contribution.label}</span>
                  <span className="font-mono tabular-nums text-ink-faint">
                    {formatFraction(contribution.value)} ·{" "}
                    <span className="text-ink">
                      {contribution.contributionPoints === null
                        ? "—"
                        : `${contribution.contributionPoints.toFixed(1)} pts`}
                    </span>
                  </span>
                </div>
                <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white/[0.05]">
                  <div
                    className="h-full rounded-full bg-accent/80"
                    style={{ width: `${Math.max(0, Math.min(100, (contribution.value ?? 0) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-line/70 pt-2.5 text-[10px] text-ink-faint">
            <span className="inline-flex items-center gap-1">
              Baseline-relative performance
              <ExplanationButton explanationId="baseline-performance" />
            </span>
            <span>
              P = Q<sub>after</sub> / Q<sub>baseline</sub>
            </span>
            <span className="font-mono text-ink">
              {performanceRatio.ratio === null ? "—" : performanceRatio.ratio.toFixed(3)}
            </span>
            <span className="text-ink-faint">
              ({formatMbps(currentQ)} / {formatMbps(baselineQ)})
            </span>
            {performanceRatio.ratio === null ? (
              <span className="text-warn">Baseline Q is zero.</span>
            ) : null}
          </div>
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className={CARD} data-explain-id="availability-card">
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-ink-faint">
              <Activity aria-hidden="true" className="h-3.5 w-3.5" />
              Availability
              <span className="ml-auto flex items-center">
                <ExplanationButton explanationId="infrastructure-availability" />
              </span>
            </div>
            <div className="mt-2 font-mono text-3xl tabular-nums text-ink">
              {formatFraction(assessment.availability.overallAvailabilityFraction)}
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
              {assessment.availability.operationalNodes} of {assessment.availability.totalNodes} nodes operational
              {" "}({assessment.availability.operationalSatellites}/{assessment.availability.totalSatellites} satellites,{" "}
              {assessment.availability.operationalGroundStations}/{assessment.availability.totalGroundStations} stations)
            </p>
          </div>

          <div className={CARD} data-explain-id="connectivity-card">
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-ink-faint">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
              Connectivity
              <span className="ml-auto flex items-center">
                <ExplanationButton explanationId="network-connectivity" />
                <ExplanationButton explanationId="connected-components" />
              </span>
            </div>
            <div className="mt-2 font-mono text-3xl tabular-nums text-ink">
              {formatFraction(assessment.connectivity.groundConnectedSatelliteFraction)}
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
              {assessment.connectivity.groundReachableOperationalSatellites} of {assessment.connectivity.operationalSatellites} operational satellites reach a station
              {" "}· {assessment.connectivity.connectedComponents} components · largest {assessment.connectivity.largestComponentSize}
            </p>
          </div>

          <div className={CARD} data-explain-id="coverage-card">
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-ink-faint">
              <MapPinned aria-hidden="true" className="h-3.5 w-3.5" />
              Coverage
              <span className="ml-auto flex items-center">
                <ExplanationButton explanationId="coverage" />
              </span>
            </div>
            <div className="mt-2 font-mono text-3xl tabular-nums text-ink">
              {formatFraction(assessment.coverage.selected.selectedCoverageFraction)}
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
              {assessment.coverage.selected.selectedCoverageFraction === null
                ? "No samples"
                : `${Math.round(assessment.coverage.selected.selectedCoverageFraction * assessment.coverage.selected.sampleCount)} of ${assessment.coverage.selected.sampleCount} sampled points`}
              {" "}· {assessment.coverage.selected.region} · min elevation {assessment.coverage.selected.minimumElevationDeg}°
            </p>
          </div>

          <div className={CARD} data-explain-id="capacity-card">
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-ink-faint">
              <Gauge aria-hidden="true" className="h-3.5 w-3.5" />
              Demand served
              <span className="ml-auto flex items-center">
                <ExplanationButton explanationId="communication-capacity" />
              </span>
            </div>
            <div className="mt-2 font-mono text-3xl tabular-nums text-ink">
              {formatFraction(assessment.capacity.servedDemandFraction)}
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
              {formatMbps(assessment.capacity.usedCapacityMbps)} served · {formatMbps(assessment.capacity.unservedDemandMbps)} unserved
              {" "}· {assessment.capacity.overloadedLinks} overloaded links
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className={CARD}>
          <Collapsible
            title="Scoring priorities"
            description={`Weights sum to ${Object.values(weights).reduce((sum, value) => sum + value, 0).toFixed(2)} · change how each component contributes`}
            headerRight={<span className="font-mono text-[10px] text-ink-faint">A / C / G / B</span>}
          >
            <p className="text-[10px] leading-relaxed text-ink-faint">
              Moving one slider scales the others proportionally. Different weights express different priorities.
            </p>
            <div className="mt-3 space-y-3">
              {(Object.keys(weights) as (keyof ResilienceWeights)[]).map((key) => (
                <label key={key} className="block">
                  <span className="flex items-baseline justify-between gap-2 text-[11px] text-ink-muted">
                    {RESILIENCE_COMPONENT_LABELS[key]}
                    <span className="font-mono text-[10px] tabular-nums text-ink">{sliderPercent(key)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={sliderPercent(key)}
                    onChange={(event) => updateWeight(key, Number(event.target.value))}
                    aria-label={`${RESILIENCE_COMPONENT_LABELS[key]} weight`}
                    className="mt-1 w-full cursor-pointer accent-sky-400"
                  />
                </label>
              ))}
            </div>
          </Collapsible>
        </section>

        <section className={CARD}>
          <Collapsible
            title="Coverage settings & definitions"
            description={`${REGION_LABELS[coverage.region]} · ${coverage.samplingStepDeg}° grid · ${coverage.minimumElevationDeg}° min elevation`}
            headerRight={<ExplanationButton explanationId="coverage" />}
          >
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded border border-line/70 px-2 py-2">
                <div className="text-[10px] text-ink-faint">Geometric visibility</div>
                <div className="mt-1 font-mono text-[13px] text-ink">
                  {formatFraction(assessment.coverage.selected.geometricCoverageFraction)}
                </div>
                <div className="mt-1 text-[9px] leading-snug text-ink-faint">
                  {assessment.coverage.selected.geometricCoveredPoints}/{assessment.coverage.selected.sampleCount} points see any satellite
                </div>
              </div>
              <div className="rounded border border-line/70 px-2 py-2">
                <div className="text-[10px] text-ink-faint">Operational coverage</div>
                <div className="mt-1 font-mono text-[13px] text-ink">
                  {formatFraction(assessment.coverage.selected.operationalCoverageFraction)}
                </div>
                <div className="mt-1 text-[9px] leading-snug text-ink-faint">
                  {assessment.coverage.selected.operationalCoveredPoints}/{assessment.coverage.selected.sampleCount} points see an operational satellite
                </div>
              </div>
              <div className="rounded border border-line/70 px-2 py-2">
                <div className="text-[10px] text-ink-faint">Ground-network access</div>
                <div className="mt-1 font-mono text-[13px] text-ink">
                  {formatFraction(assessment.coverage.selected.groundNetworkAccessFraction)}
                </div>
                <div className="mt-1 text-[9px] leading-snug text-ink-faint">
                  {assessment.coverage.selected.groundNetworkAccessPoints}/{assessment.coverage.selected.sampleCount} points see a ground-reachable satellite
                </div>
              </div>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
              Sampled grid, not a continuous guarantee. Spacing {coverage.samplingStepDeg}° is about{" "}
              {(coverage.samplingStepDeg * 111).toFixed(0)} km at the equator.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[10px] text-ink-faint">
                Coverage area
                <select
                  value={coverage.region}
                  onChange={(event) =>
                    onCoverageChange({ ...coverage, region: event.target.value as CoverageUiState["region"] })
                  }
                  className="h-8 cursor-pointer rounded border border-line bg-void/50 px-2 text-[10px] text-ink focus:border-accent/60 focus:outline-none"
                >
                  {[...COVERAGE_REGION_IDS, "custom"].map((region) => (
                    <option key={region} value={region}>
                      {REGION_LABELS[region as keyof typeof REGION_LABELS]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-ink-faint">
                Coverage used in score G
                <select
                  value={coverage.definition}
                  onChange={(event) =>
                    onCoverageChange({ ...coverage, definition: event.target.value as CoverageUiState["definition"] })
                  }
                  className="h-8 cursor-pointer rounded border border-line bg-void/50 px-2 text-[10px] text-ink focus:border-accent/60 focus:outline-none"
                >
                  {(Object.keys(DEFINITION_LABELS) as (keyof typeof DEFINITION_LABELS)[]).map((definition) => (
                    <option key={definition} value={definition}>
                      {DEFINITION_LABELS[definition]}
                    </option>
                  ))}
                </select>
              </label>
              <NumberInput
                label="Minimum elevation (°)"
                value={coverage.minimumElevationDeg}
                min={0}
                max={90}
                suffix="deg"
                onChange={(value) => onCoverageChange({ ...coverage, minimumElevationDeg: Math.max(0, Math.min(89, value)) })}
              />
              <label className="flex flex-col gap-1 text-[10px] text-ink-faint">
                Grid spacing
                <select
                  value={coverage.samplingStepDeg}
                  onChange={(event) => onCoverageChange({ ...coverage, samplingStepDeg: Number(event.target.value) })}
                  className="h-8 cursor-pointer rounded border border-line bg-void/50 px-2 text-[10px] text-ink focus:border-accent/60 focus:outline-none"
                >
                  {[30, 20, 15, 10, 5].map((step) => (
                    <option key={step} value={step}>
                      {step}° grid
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {coverage.region === "custom" ? (
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <NumberInput label="Min lat" value={coverage.customBounds.minLatitudeDeg} min={-90} max={90} onChange={(value) => onCoverageChange({ ...coverage, customBounds: { ...coverage.customBounds, minLatitudeDeg: value } })} />
                <NumberInput label="Max lat" value={coverage.customBounds.maxLatitudeDeg} min={-90} max={90} onChange={(value) => onCoverageChange({ ...coverage, customBounds: { ...coverage.customBounds, maxLatitudeDeg: value } })} />
                <NumberInput label="Min lon" value={coverage.customBounds.minLongitudeDeg} min={-180} max={180} onChange={(value) => onCoverageChange({ ...coverage, customBounds: { ...coverage.customBounds, minLongitudeDeg: value } })} />
                <NumberInput label="Max lon" value={coverage.customBounds.maxLongitudeDeg} min={-180} max={180} onChange={(value) => onCoverageChange({ ...coverage, customBounds: { ...coverage.customBounds, maxLongitudeDeg: value } })} />
              </div>
            ) : null}
          </Collapsible>
        </section>
      </div>

      <section className={CARD}>
        <Collapsible
          title="Capacity & status details"
          description={`${activeScenarioName} · ${formatElapsedSeconds(simulationState.simulationTimeSeconds)} elapsed`}
          headerRight={<PieChart aria-hidden="true" className="h-3.5 w-3.5 text-accent" />}
        >
          <dl className="grid gap-x-6 gap-y-1.5 text-[10px] sm:grid-cols-2">
            {[
              ["Scenario", activeScenarioName],
              ["Simulated time", formatElapsedSeconds(simulationState.simulationTimeSeconds)],
              ["UTC", formatUtcTimestamp(simulationState.epochUnixSeconds + simulationState.simulationTimeSeconds)],
              ["Total theoretical capacity", formatMbps(assessment.capacity.totalTheoreticalCapacityMbps)],
              ["Available capacity", formatMbps(assessment.capacity.availableCapacityMbps)],
              ["Used capacity", formatMbps(assessment.capacity.usedCapacityMbps)],
              ["Remaining capacity", formatMbps(assessment.capacity.remainingCapacityMbps)],
              ["Overloaded links / nodes", `${assessment.capacity.overloadedLinks} / ${assessment.capacity.overloadedNodes}`],
              ["Active / failed links", `${assessment.networkMetrics.activeLinks} / ${assessment.networkMetrics.failedLinks}`],
              ["Active disruptions", String(simulationState.activeDisruptions.length)],
            ].map(([term, value]) => (
              <div key={term} className="flex items-baseline justify-between gap-3 border-b border-line/50 py-1">
                <dt className="text-ink-faint">{term}</dt>
                <dd className="text-right font-mono text-[10px] tabular-nums text-ink-muted">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
            Capacity is counted once per node so links sharing an endpoint are not double-counted. Amounts are model demand in Mbps from local link allocation, not routed traffic.
          </p>
        </Collapsible>
      </section>
    </div>
  );
}
