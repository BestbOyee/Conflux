"use client";

import { useMemo } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Check, Play, X } from "lucide-react";
import type {
  RegionPopulationCounts,
  SustainabilityIntervention,
  SustainabilityRegionId,
  SustainabilityScenarioInput,
} from "@/types/sustainability";
import { useSustainabilityStore } from "@/store/sustainabilityStore";
import { cn } from "@/lib/utils/cn";
import {
  CLEANUP_CHALLENGE,
  CLEANUP_STRATEGIES,
  type CleanupStrategyId,
} from "@/lib/sustainability/sustainability/MitigationModel";
import { ALTITUDE_DISTRIBUTION_PRESETS } from "@/lib/sustainability/sustainability/MitigationModel";
import {
  SUSTAINABILITY_POLICY_DEFINITIONS,
  type SustainabilityPolicyDefinition,
} from "@/lib/sustainability/sustainability/SustainabilityScenario";
import {
  formatMetricValue,
  metricValueFor,
  sustainabilityRunSummary,
} from "@/lib/sustainability/analytics/SustainabilityAnalytics";
import { Collapsible } from "@/components/ui/Collapsible";
import {
  BadgeChip,
  ConceptLinkButton,
  InlineNotice,
  LabelMuted,
  NumberField,
  SectionCard,
  SelectField,
  ToggleRow,
  formatNumber,
  formatPercentFraction,
  smallButtonClass,
} from "./ui";

const REGION_ORDER: readonly SustainabilityRegionId[] = ["leo", "meo", "geo", "high"];
const REGION_LABELS: Record<SustainabilityRegionId, string> = {
  leo: "LEO",
  meo: "MEO",
  geo: "GEO belt",
  high: "High / HEO",
};
const REGION_OPTIONS = REGION_ORDER.map((region) => ({ value: region, label: REGION_LABELS[region] }));
const REMOVAL_REGION_OPTIONS = [
  { value: "all", label: "All regions" },
  ...REGION_OPTIONS,
];
const TOOLTIP_STYLE = {
  backgroundColor: "#0b1220",
  border: "1px solid rgba(148,163,184,0.3)",
  borderRadius: 6,
  fontSize: 10,
  color: "#e2e8f0",
};

function distributionSum(input: SustainabilityScenarioInput): number {
  return REGION_ORDER.reduce((sum, region) => sum + (Number.isFinite(input.altitudeDistribution[region]) ? input.altitudeDistribution[region] : 0), 0);
}

function BaselineTable({ input, compact = false }: { input: SustainabilityScenarioInput; compact?: boolean }) {
  const totals = REGION_ORDER.reduce(
    (accumulator, region) => {
      const bucket = input.baseline[region];
      accumulator.active += bucket.activeSatellites;
      accumulator.inactive += bucket.inactiveSatellites;
      accumulator.rocket += bucket.rocketBodies;
      accumulator.debris += bucket.debris;
      accumulator.other += bucket.otherObjects;
      accumulator.total +=
        bucket.activeSatellites + bucket.inactiveSatellites + bucket.rocketBodies + bucket.debris + bucket.otherObjects;
      return accumulator;
    },
    { active: 0, inactive: 0, rocket: 0, debris: 0, other: 0, total: 0 },
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[380px] border-collapse text-[9px]">
        <caption className="pb-1 text-left text-[9px] leading-relaxed text-ink-faint">
          Starting population · {input.baselineLabel}
          {input.baselineLabel === "SIMULATED HYPOTHETICAL BASELINE" ? " (SIMULATED, illustrative counts, not real debris measurements)" : " (computed from loaded objects)"}
        </caption>
        <thead>
          <tr className="border-b border-line text-left text-ink-faint">
            <th className="py-1 pr-2 font-medium">Region</th>
            <th className="py-1 pr-2 text-right font-medium">Active</th>
            <th className="py-1 pr-2 text-right font-medium">Inactive</th>
            <th className="py-1 pr-2 text-right font-medium">Rocket bodies</th>
            <th className="py-1 pr-2 text-right font-medium">Debris</th>
            <th className="py-1 pr-2 text-right font-medium">Other</th>
            <th className="py-1 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {REGION_ORDER.map((region) => {
            const bucket: RegionPopulationCounts = input.baseline[region];
            const total = bucket.activeSatellites + bucket.inactiveSatellites + bucket.rocketBodies + bucket.debris + bucket.otherObjects;
            return (
              <tr key={region} className="border-b border-line/50">
                <td className="py-1 pr-2 text-ink-muted">{REGION_LABELS[region]}</td>
                <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(bucket.activeSatellites, 0)}</td>
                <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(bucket.inactiveSatellites, 0)}</td>
                <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(bucket.rocketBodies, 0)}</td>
                <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(bucket.debris, 0)}</td>
                <td className="py-1 pr-2 text-right font-mono text-ink-muted">{formatNumber(bucket.otherObjects, 0)}</td>
                <td className="py-1 text-right font-mono text-ink">{formatNumber(total, 0)}</td>
              </tr>
            );
          })}
          <tr className="bg-void/30 font-medium">
            <td className="py-1 pr-2 text-ink">Total</td>
            <td className="py-1 pr-2 text-right font-mono text-ink">{formatNumber(totals.active, 0)}</td>
            <td className="py-1 pr-2 text-right font-mono text-ink">{formatNumber(totals.inactive, 0)}</td>
            <td className="py-1 pr-2 text-right font-mono text-ink">{formatNumber(totals.rocket, 0)}</td>
            <td className="py-1 pr-2 text-right font-mono text-ink">{formatNumber(totals.debris, 0)}</td>
            <td className="py-1 pr-2 text-right font-mono text-ink">{formatNumber(totals.other, 0)}</td>
            <td className="py-1 text-right font-mono text-ink">{formatNumber(totals.total, 0)}</td>
          </tr>
        </tbody>
      </table>
      {!compact ? (
        <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">{input.baselineNote}</p>
      ) : null}
    </div>
  );
}

function DistributionEditor({
  input,
  onDistribution,
}: {
  input: SustainabilityScenarioInput;
  onDistribution(region: SustainabilityRegionId, weight: number): void;
}) {
  const sum = distributionSum(input);
  const sumValid = Math.abs(sum - 1) <= 1e-6;
  return (
    <div className="rounded border border-line/70 bg-void/25 p-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
            Orbital altitude distribution of deployments & debris
          </div>
          <p className="mt-0.5 text-[8px] leading-relaxed text-ink-faint">
            Relative regional shares applied to deployment rate and scenario debris generation. Must sum to 1.
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {ALTITUDE_DISTRIBUTION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                for (const region of REGION_ORDER) onDistribution(region, preset.distribution[region]);
              }}
              className={smallButtonClass()}
              title={preset.description}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {REGION_ORDER.map((region) => (
          <NumberField
            key={region}
            label={REGION_LABELS[region]}
            value={input.altitudeDistribution[region]}
            onCommit={(value) => onDistribution(region, value)}
            min={0}
            max={1}
            step={0.01}
            hint={`${(input.altitudeDistribution[region] * 100).toFixed(1)}%`}
          />
        ))}
      </div>
      <p className={cn("mt-1 font-mono text-[9px]", sumValid ? "text-signal" : "text-warn")}>
        Sum = {sum.toFixed(4)} {sumValid ? "(valid)" : "(must equal 1 before running)"}
      </p>
    </div>
  );
}

function AssumptionFields({
  input,
  onNumber,
  onDistribution,
  onRemoval,
  onLifetime,
  showLifetime = true,
}: {
  input: SustainabilityScenarioInput;
  onNumber(
    field:
      | "deploymentPerYear"
      | "annualRetirementRate"
      | "disposalCompliance"
      | "disposalDelayYears"
      | "debrisGenerationPerYear"
      | "debrisEventsPerYear"
      | "durationYears",
    value: number,
  ): void;
  onDistribution(region: SustainabilityRegionId, weight: number): void;
  onRemoval(patch: Partial<SustainabilityIntervention>): void;
  onLifetime?: (region: SustainabilityRegionId, lifetimeYears: number) => void;
  showLifetime?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <NumberField label="Simulated period" value={input.durationYears} onCommit={(value) => onNumber("durationYears", value)} min={1} max={100} step={1} unit="years" hint="Whole years, 1–100" />
        <NumberField label="Satellite deployment rate" value={input.deploymentPerYear} onCommit={(value) => onNumber("deploymentPerYear", value)} min={0} max={1_000_000} step={10} unit="satellites/year" hint="New active satellites at the start of each year" />
        <NumberField label="Annual retirement rate" value={input.annualRetirementRate} onCommit={(value) => onNumber("annualRetirementRate", value)} min={0} max={1} step={0.01} unit="fraction/year" hint={`${(input.annualRetirementRate * 100).toFixed(1)}% of active satellites retired per year`} />
        <NumberField label="End-of-life disposal compliance" value={input.disposalCompliance} onCommit={(value) => onNumber("disposalCompliance", value)} min={0} max={1} step={0.05} unit="fraction" hint={`${(input.disposalCompliance * 100).toFixed(0)}% of retired satellites receive idealized disposal`} />
        <NumberField label="Disposal delay" value={input.disposalDelayYears} onCommit={(value) => onNumber("disposalDelayYears", value)} min={0} max={100} step={1} unit="years" hint="Whole years between retirement and removal; compliant satellites stay inactive until then" />
        <NumberField label="Debris generation rate" value={input.debrisGenerationPerYear} onCommit={(value) => onNumber("debrisGenerationPerYear", value)} min={0} max={1_000_000} step={1} unit="fragments/year" hint="Scenario-input debris added per year, distributed by altitude shares" />
        <NumberField label="Debris-generating events" value={input.debrisEventsPerYear} onCommit={(value) => onNumber("debrisEventsPerYear", value)} min={0} max={100_000} step={1} unit="events/year" hint="Reported as a scenario flow; does not create fragments beyond the rate above" />
      </div>

      <DistributionEditor input={input} onDistribution={onDistribution} />

      {showLifetime && onLifetime !== undefined ? (
        <div className="rounded border border-line/70 bg-void/25 p-2">
          <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
            Object lifetime assumptions · natural decay
          </div>
          <p className="mt-0.5 text-[8px] leading-relaxed text-ink-faint">
            Natural decay applies an annual fraction = 1 / lifetime to inactive satellites, rocket bodies, debris and other
            objects in each region (capped at 100% per year). Constant-lifetime approximation; real lifetimes vary with
            altitude, area-to-mass ratio and solar activity.
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {REGION_ORDER.map((region) => (
              <NumberField
                key={region}
                label={`${REGION_LABELS[region]} lifetime`}
                value={input.naturalLifetimeYears[region]}
                onCommit={(value) => onLifetime(region, value)}
                min={0.5}
                max={100000}
                step={1}
                unit="years"
              />
            ))}
          </div>
        </div>
      ) : null}

      <div className="rounded border border-line/70 bg-void/25 p-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
            Active debris removal intervention (hypothetical)
          </div>
          <ToggleRow
            checked={input.removal.enabled}
            onChange={(checked) => onRemoval({ enabled: checked })}
            label="Enable removal mission"
            hint="Objects are removed only after lead time, by capacity × success fraction; never instantly."
          />
        </div>
        <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
          <SelectField
            label="Target region"
            value={input.removal.targetRegion}
            onChange={(value) => onRemoval({ targetRegion: value as SustainabilityRegionId | "all" })}
            options={REMOVAL_REGION_OPTIONS}
            disabled={!input.removal.enabled}
          />
          <NumberField
            label="Target removals per year"
            value={input.removal.targetRemovalsPerYear}
            onCommit={(value) => onRemoval({ targetRemovalsPerYear: value })}
            min={0}
            max={1_000_000}
            step={5}
            unit="objects/year"
            disabled={!input.removal.enabled}
            hint="Capacity target for debris + inactive objects in the target region"
          />
          <NumberField
            label="Mission lead time"
            value={input.removal.missionLeadTimeYears}
            onCommit={(value) => onRemoval({ missionLeadTimeYears: value })}
            min={0}
            max={100}
            step={1}
            unit="years"
            disabled={!input.removal.enabled}
            hint="Removals begin the first year after this lead time"
          />
          <NumberField
            label="Removal success fraction"
            value={input.removal.successFraction}
            onCommit={(value) => onRemoval({ successFraction: value })}
            min={0}
            max={1}
            step={0.05}
            unit="fraction"
            disabled={!input.removal.enabled}
            hint={`${(input.removal.successFraction * 100).toFixed(0)}% of attempted removals succeed`}
          />
          <NumberField
            label="Resource cost per removed object"
            value={input.removal.resourceCostUnitsPerObject}
            onCommit={(value) => onRemoval({ resourceCostUnitsPerObject: value })}
            min={0}
            max={1_000_000}
            step={5}
            unit="relative units"
            disabled={!input.removal.enabled}
            hint="Illustrative relative resource units, not currency or launch cost"
          />
        </div>
        <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
          Removal uses expected fractions on the debris + inactive pool: annual attempted = target removals × success fraction,
          split across target regions proportional to available objects (or applied to the selected region) and capped by
          available inventory. Resource use accrues only for successful removals.
        </p>
      </div>
    </div>
  );
}

function ScenarioRunView() {
  const scenarioRun = useSustainabilityStore((state) => state.scenarioRun);
  if (scenarioRun === null) return null;
  const summary = sustainabilityRunSummary(scenarioRun);
  const chartData = scenarioRun.years.map((year) => ({
    year: year.year,
    total: year.totals.totalObjects,
    active: year.totals.activeSatellites,
    debris: year.totals.debris,
    inactive: year.totals.inactiveSatellites,
  }));
  const highlightMetrics = [
    "total-objects",
    "active-satellites",
    "inactive-satellites",
    "debris-population",
    "population-growth",
    "cumulative-removed",
    "cumulative-resource-units",
    "modeled-close-approaches",
    "modeled-collision-events",
    "screening-workload-pairs",
  ];
  const metrics = highlightMetrics
    .map((id) => metricValueFor(scenarioRun, id))
    .filter((metric): metric is NonNullable<typeof metric> => metric !== null);
  return (
    <>
      <SectionCard
        title="Scenario run result"
        subtitle={`${scenarioRun.scenarioName} · ${scenarioRun.inputSnapshot.durationYears}-year simulated period · baseline ${scenarioRun.inputSnapshot.baselineLabel}`}
        right={<BadgeChip tone="sim">SIMULATED</BadgeChip>}
      >
        {scenarioRun.warnings.length > 0 ? (
          <ul className="mb-2 list-disc space-y-0.5 rounded border border-warn/35 bg-warn/[0.05] px-5 py-1.5 text-[9px] leading-relaxed text-warn">
            {scenarioRun.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        ) : null}
        <div className="grid gap-1.5 sm:grid-cols-2">
          {metrics.map((metric) => (
            <div key={metric.id} className="rounded border border-line bg-void/30 px-2 py-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">{metric.label}</div>
                <BadgeChip tone={metric.labelKind === "SIMULATED" ? "sim" : metric.labelKind === "ASSUMED" ? "assumed" : "calc"} className="px-1 py-0 text-[7px]">
                  {metric.labelKind}
                </BadgeChip>
              </div>
              <div className="mt-0.5 font-mono text-[13px] text-ink">{formatMetricValue(metric)}</div>
              <div className="mt-0.5 text-[8px] leading-snug text-ink-faint">{metric.definition}</div>
            </div>
          ))}
        </div>
        <p className="mt-1.5 rounded border border-line bg-void/25 px-2 py-1.5 text-[9px] leading-relaxed text-ink-muted">
          “Modeled close approaches” and “modeled collision events” are not computed by this mean-field accounting model. They
          are reported as not calculated rather than invented. Run conjunction screening or debris impact analysis for actual
          geometric close-approach counts on loaded objects.
        </p>
        <div className="mt-2 rounded border border-line/70 bg-void/25 p-2">
          <div className="mb-1 flex flex-wrap items-center gap-2 text-[9px] text-ink-faint">
            <span className="font-semibold uppercase tracking-[0.08em]">Population evolution</span>
            <BadgeChip tone="sim">SIMULATED · annual model</BadgeChip>
            <span>Year 0 = starting population; values are expected modeled counts</span>
          </div>
          <div className="min-w-0">
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={chartData} margin={{ top: 6, right: 10, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="year" tick={{ fontSize: 9, fill: "#94a3b8" }} tickFormatter={(value: number) => `Y${value}`} />
                <YAxis tick={{ fontSize: 9, fill: "#94a3b8" }} tickFormatter={(value: number) => (value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.round(value)))} />
                <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(value) => `Year ${value}`} formatter={(value, name) => [formatNumber(Number(value), 0), String(name)]} />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Line type="monotone" dataKey="total" name="Total modeled objects" stroke="#e2e8f0" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="active" name="Active satellites" stroke="#7aa7ff" dot={false} strokeWidth={1.8} />
                <Line type="monotone" dataKey="debris" name="Debris population" stroke="#fb7185" dot={false} strokeWidth={1.8} />
                <Line type="monotone" dataKey="inactive" name="Inactive / rocket / other*" stroke="#94a3b8" dot={false} strokeWidth={1.4} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
            *Inactive line shows inactive satellites only. Yearly flows (final year): deployed {formatNumber(scenarioRun.final.flows.deployedActive, 1)},
            retired {formatNumber(scenarioRun.final.flows.retiredActive, 1)}, disposed removed {formatNumber(scenarioRun.final.flows.disposedRemoved, 1)},
            naturally decayed {formatNumber(scenarioRun.final.flows.naturallyDecayed, 1)}, debris generated {formatNumber(scenarioRun.final.flows.debrisGenerated, 1)},
            active removal {formatNumber(scenarioRun.final.flows.debrisRemoved, 1)}. Final totals: {formatNumber(summary.finalTotalObjects, 1)} objects.
          </p>
        </div>
      </SectionCard>

      <div className="grid gap-2 sm:grid-cols-2">
        <SectionCard title="Included processes" subtitle="What this mean-field accounting model actually computes.">
          <ul className="list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-muted">
            {scenarioRun.includedProcesses.map((process, index) => (
              <li key={index}>{process}</li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard title="Excluded processes & limitations" subtitle="What it does not model; do not read results as a forecast of the real orbital environment.">
          <ul className="list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-muted">
            {scenarioRun.excludedProcesses.map((process, index) => (
              <li key={index}>{process}</li>
            ))}
            {scenarioRun.limitations.map((limitation, index) => (
              <li key={`lim-${index}`}>{limitation}</li>
            ))}
          </ul>
        </SectionCard>
      </div>

      <Collapsible title="All metric definitions & limitations" description="Every metric is transparent; there is no single universal sustainability score.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-[9px]">
            <thead>
              <tr className="border-b border-line text-left text-ink-faint">
                <th className="py-1 pr-2 font-medium">Metric</th>
                <th className="py-1 pr-2 text-right font-medium">Value</th>
                <th className="py-1 pr-2 font-medium">Unit</th>
                <th className="py-1 font-medium">Definition / limitation</th>
              </tr>
            </thead>
            <tbody>
              {scenarioRun.metrics.map((metric) => (
                <tr key={metric.id} className="border-b border-line/40 align-top">
                  <td className="py-1 pr-2 text-ink-muted">{metric.label}</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink">{formatMetricValue(metric)}</td>
                  <td className="py-1 pr-2 text-ink-faint">{metric.unit}</td>
                  <td className="py-1 text-ink-faint">
                    {metric.definition} <span className="block text-[8px]">{metric.limitation}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
          All counts are deterministic expected modeled values from user-selected scenario inputs, not observations. Year 0 is the
          baseline population; results are reproducible for identical inputs.
        </p>
      </Collapsible>
    </>
  );
}

function PolicyComparisonView() {
  const policyComparison = useSustainabilityStore((state) => state.policyComparison);
  const comparisonError = useSustainabilityStore((state) => state.comparisonError);
  if (policyComparison === null) {
    return comparisonError !== null ? (
      <p className="rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] text-warn">{comparisonError}</p>
    ) : null;
  }
  return (
    <div className="mt-2">
      <SectionCard
        title="Four-policy comparison"
        subtitle="Scenarios A–D use the same starting population, duration and natural lifetimes. Each run is SIMULATED; no composite score is calculated."
        right={<BadgeChip tone="sim">SIMULATED</BadgeChip>}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-[9px]">
            <thead>
              <tr className="border-b border-line text-left text-ink-faint">
                <th className="py-1 pr-2 font-medium">Metric</th>
                {policyComparison.runs.map((run) => (
                  <th key={run.scenarioId} className="py-1 pr-2 text-right font-medium">
                    {SUSTAINABILITY_POLICY_DEFINITIONS.find((definition) => definition.id === run.policy)?.shortLabel ?? run.policy}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {policyComparison.rows.map((row) => (
                <tr key={row.metricId} className="border-b border-line/50 align-top">
                  <td className="py-1 pr-2 text-ink-muted">
                    {row.label}
                    <span className="block text-[8px] text-ink-faint">{row.unit}</span>
                  </td>
                  {row.values.map((entry) => (
                    <td key={entry.scenarioId} className="py-1 pr-2 text-right font-mono text-ink">
                      <span className={row.bestScenarioId === entry.scenarioId ? "text-signal" : ""}>
                        {entry.value === null ? "—" : formatNumber(entry.value, row.unit === "%" ? 1 : Math.abs(entry.value) >= 100 ? 0 : 2)}
                      </span>
                      {row.bestScenarioId === entry.scenarioId ? (
                        <span className="ml-1 rounded border border-signal/40 bg-signal/10 px-1 py-0 text-[7px] font-sans uppercase text-signal">
                          {row.bestIsLower ? "lowest" : "highest"}
                        </span>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-faint">
          {policyComparison.notes.map((note, index) => (
            <li key={index}>{note}</li>
          ))}
          {policyComparison.limitations.map((limitation, index) => (
            <li key={`lim-${index}`}>{limitation}</li>
          ))}
        </ul>
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {policyComparison.runs.map((run) => (
            <div key={run.scenarioId} className="rounded border border-line/60 bg-void/25 px-2 py-1.5 text-[9px] text-ink-muted">
              <div className="font-medium text-ink">{run.scenarioName}</div>
              <div className="mt-0.5 font-mono text-[9px] text-ink-faint">
                final objects {formatNumber(run.final.totals.totalObjects, 1)} · active {formatNumber(run.final.totals.activeSatellites, 1)} · debris {formatNumber(run.final.totals.debris, 1)} · removed {formatNumber(run.final.flows.cumulativeRemovals, 1)} · resource {formatNumber(run.final.flows.cumulativeResourceCostUnits, 0)}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <ConceptLinkButton explanationId="long-term-orbital-sustainability" />
          <ConceptLinkButton explanationId="debris-mitigation" />
        </div>
      </SectionCard>
    </div>
  );
}

function CleanupChallengeSection() {
  const cleanupStrategyId = useSustainabilityStore((state) => state.cleanupStrategyId);
  const cleanupInput = useSustainabilityStore((state) => state.cleanupInput);
  const cleanupErrors = useSustainabilityStore((state) => state.cleanupErrors);
  const cleanupEvaluation = useSustainabilityStore((state) => state.cleanupEvaluation);
  const cleanupError = useSustainabilityStore((state) => state.cleanupError);
  const selectCleanupStrategy = useSustainabilityStore((state) => state.selectCleanupStrategy);
  const updateCleanupField = useSustainabilityStore((state) => state.updateCleanupField);
  const updateCleanupDistribution = useSustainabilityStore((state) => state.updateCleanupDistribution);
  const updateCleanupRemoval = useSustainabilityStore((state) => state.updateCleanupRemoval);
  const runCleanupChallenge = useSustainabilityStore((state) => state.runCleanupChallenge);
  const evaluation = cleanupEvaluation;

  return (
    <SectionCard
      title={CLEANUP_CHALLENGE.title}
      subtitle={CLEANUP_CHALLENGE.description}
      right={<BadgeChip tone="sim">SIMULATED CHALLENGE</BadgeChip>}
    >
      <InlineNotice tone="info">
        <span className="font-medium text-ink">{CLEANUP_CHALLENGE.subtitle}.</span> Starting population is the clearly labeled
        hypothetical baseline (not real debris measurements). Compare your isolated mitigation strategy against the
        no-intervention unrestricted-growth baseline with the same starting population and duration. Interventions are modeled
        with mission lead time, capacity, success fraction and relative resource cost; nothing disappears instantly.
      </InlineNotice>
      <Collapsible title="Challenge workflow" description="Inspect → identify congested region → examine debris/close approaches → choose strategy → configure → run isolated simulation → compare → evaluate tradeoffs." className="mt-2">
        <ol className="list-decimal space-y-0.5 pl-5 text-[9px] leading-relaxed text-ink-muted">
          {CLEANUP_CHALLENGE.workflow.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      </Collapsible>

      <div className="mt-2">
        <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Select mitigation strategy</div>
        <div className="mt-1 grid gap-1.5 sm:grid-cols-2">
          {CLEANUP_STRATEGIES.map((strategy) => {
            const active = cleanupStrategyId === strategy.id;
            return (
              <button
                key={strategy.id}
                type="button"
                onClick={() => selectCleanupStrategy(strategy.id as CleanupStrategyId)}
                aria-pressed={active}
                className={cn(
                  "cursor-pointer rounded border p-2 text-left transition-colors",
                  active
                    ? "border-accent/50 bg-accent/[0.08]"
                    : "border-line/60 bg-void/20 hover:border-line-strong",
                )}
              >
                <span className="block text-[10px] font-medium text-ink">{strategy.name}</span>
                <span className="mt-0.5 block text-[9px] leading-relaxed text-ink-faint">{strategy.description}</span>
                <span className="mt-1 block text-[8px] leading-snug text-ink-muted">{strategy.interventionSummary.join(" · ")}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
          {cleanupStrategyId === "custom"
            ? "Strategy: Custom configuration (preset assumptions modified)."
            : "Select a preset, then modify any assumption below; the strategy becomes Custom."}
        </p>
      </div>

      <div className="mt-2 rounded border border-line/70 bg-void/25 p-2">
        <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
          Challenge baseline · {cleanupInput.baselineLabel}
        </div>
        <div className="mt-1">
          <BaselineTable input={cleanupInput} compact />
        </div>
        <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">{cleanupInput.baselineNote}</p>
      </div>

      <div className="mt-2">
        <AssumptionFields
          input={cleanupInput}
          onNumber={(field, value) => updateCleanupField(field, value)}
          onDistribution={(region, weight) => updateCleanupDistribution(region, weight)}
          onRemoval={(patch) => updateCleanupRemoval(patch)}
          showLifetime={false}
        />
      </div>

      {cleanupErrors.length > 0 ? (
        <ul className="mt-1.5 list-disc space-y-0.5 rounded border border-warn/35 bg-warn/[0.05] px-5 py-1.5 text-[9px] leading-relaxed text-warn">
          {cleanupErrors.map((error, index) => (
            <li key={index}>{error}</li>
          ))}
        </ul>
      ) : null}
      {cleanupError !== null ? (
        <p className="mt-1.5 rounded border border-danger/40 bg-danger/[0.06] px-2 py-1 text-[9px] text-danger">{cleanupError}</p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => runCleanupChallenge()} className={smallButtonClass(true)}>
          <Play aria-hidden="true" className="h-3 w-3" />
          Run isolated challenge simulation
        </button>
        <LabelMuted className="self-center">
          Duration {cleanupInput.durationYears} years · baseline unrestricted growth uses the same starting population and duration.
        </LabelMuted>
      </div>

      {evaluation !== null ? (
        <div className="mt-2 space-y-2">
          <div
            className={cn(
              "rounded border p-2",
              evaluation.passed ? "border-signal/40 bg-signal/[0.05]" : "border-warn/40 bg-warn/[0.05]",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-ink">
                {evaluation.strategyName} · {evaluation.metCount}/{evaluation.totalCount} modeled criteria met
              </div>
              <BadgeChip tone={evaluation.passed ? "real" : "warn"}>
                {evaluation.passed ? "ALL CRITERIA MET" : "NOT ALL CRITERIA MET"}
              </BadgeChip>
            </div>
            <p className="mt-1 text-[9px] leading-relaxed text-ink-muted">{evaluation.debrief}</p>
          </div>

          <div className="grid gap-1.5 sm:grid-cols-2">
            <div className="rounded border border-line bg-void/25 p-2">
              <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Modeled outcome comparison</div>
              <dl className="mt-1 space-y-0.5 text-[9px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-faint">Final modeled debris (baseline → strategy)</dt>
                  <dd className="font-mono text-ink">
                    {formatNumber(evaluation.metrics.baselineFinalDebris, 0)} → {formatNumber(evaluation.metrics.finalDebris, 0)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-faint">Debris reduction</dt>
                  <dd className="font-mono text-ink">
                    {evaluation.metrics.debrisReductionFraction !== null ? formatPercentFraction(evaluation.metrics.debrisReductionFraction, 1) : "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-faint">Final active satellites (baseline → strategy)</dt>
                  <dd className="font-mono text-ink">
                    {formatNumber(evaluation.metrics.baselineFinalActiveSatellites, 0)} → {formatNumber(evaluation.metrics.finalActiveSatellites, 0)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-faint">Infrastructure retention</dt>
                  <dd className="font-mono text-ink">
                    {evaluation.metrics.infrastructureImpactFraction !== null
                      ? formatPercentFraction(1 + evaluation.metrics.infrastructureImpactFraction, 1)
                      : "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-faint">Active removals achieved</dt>
                  <dd className="font-mono text-ink">{formatNumber(evaluation.metrics.totalRemovals, 1)} objects</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-faint">Resource consumption</dt>
                  <dd className="font-mono text-ink">{formatNumber(evaluation.metrics.totalResourceConsumptionUnits, 0)} relative units</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-faint">Years until 10% debris reduction vs baseline</dt>
                  <dd className="font-mono text-ink">
                    {evaluation.metrics.timeUntilTargetReductionYears !== null ? `Year ${evaluation.metrics.timeUntilTargetReductionYears}` : "Not reached in horizon"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-faint">Candidate-pair workload proxy reduction</dt>
                  <dd className="font-mono text-ink">
                    {evaluation.metrics.candidatePairReductionFraction !== null
                      ? formatPercentFraction(evaluation.metrics.candidatePairReductionFraction, 1)
                      : "—"}
                  </dd>
                </div>
              </dl>
              <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
                Baseline final totals: {formatNumber(evaluation.baselineRun.final.totals.totalObjects, 0)} objects; strategy final totals:{" "}
                {formatNumber(evaluation.run.final.totals.totalObjects, 0)} objects. Resource units are illustrative relative units, not
                currency or launch cost. Candidate-pair workload proxy is N(N−1)/2 for final modeled objects, not an actual screening
                result.
              </p>
            </div>
            <div className="rounded border border-line bg-void/25 p-2">
              <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Evaluation criteria</div>
              <ul className="mt-1 space-y-1">
                {evaluation.criteria.map((criterion) => (
                  <li key={criterion.id} className="rounded border border-line/60 bg-void/25 px-2 py-1.5">
                    <div className="flex items-start gap-1.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                          criterion.met ? "border-signal/50 text-signal" : "border-warn/50 text-warn",
                        )}
                      >
                        {criterion.met ? <Check className="h-2.5 w-2.5" /> : <X className="h-2.5 w-2.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[9px] font-medium leading-snug text-ink">
                          {criterion.label}{" "}
                          <span className={criterion.met ? "text-signal" : "text-warn"}>({criterion.met ? "Met" : "Not met"})</span>
                        </div>
                        <div className="mt-0.5 text-[8px] leading-snug text-ink-muted">
                          Target: {criterion.targetText} · Actual: {criterion.actualText}
                        </div>
                        <div className="mt-0.5 text-[8px] leading-snug text-ink-faint">{criterion.detail}</div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <ul className="list-disc space-y-0.5 rounded border border-line bg-void/25 px-5 py-1.5 text-[9px] leading-relaxed text-ink-faint">
            {evaluation.limitations.map((limitation, index) => (
              <li key={index}>{limitation}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </SectionCard>
  );
}

export function SustainabilityPanel() {
  const scenarioInput = useSustainabilityStore((state) => state.scenarioInput);
  const scenarioErrors = useSustainabilityStore((state) => state.scenarioErrors);
  const scenarioRun = useSustainabilityStore((state) => state.scenarioRun);
  const comparisonError = useSustainabilityStore((state) => state.comparisonError);
  const updateScenarioField = useSustainabilityStore((state) => state.updateScenarioField);
  const updateScenarioDistribution = useSustainabilityStore((state) => state.updateScenarioDistribution);
  const updateScenarioLifetime = useSustainabilityStore((state) => state.updateScenarioLifetime);
  const updateScenarioRemoval = useSustainabilityStore((state) => state.updateScenarioRemoval);
  const applyPolicyPreset = useSustainabilityStore((state) => state.applyPolicyPreset);
  const applyLoadedCatalogBaseline = useSustainabilityStore((state) => state.applyLoadedCatalogBaseline);
  const applyHypotheticalBaseline = useSustainabilityStore((state) => state.applyHypotheticalBaseline);
  const runScenario = useSustainabilityStore((state) => state.runScenario);
  const runPolicyComparison = useSustainabilityStore((state) => state.runPolicyComparison);

  const activePolicyDefinition: SustainabilityPolicyDefinition | undefined = useMemo(
    () => SUSTAINABILITY_POLICY_DEFINITIONS.find((definition) => definition.id === scenarioInput.policy),
    [scenarioInput.policy],
  );

  return (
    <div className="space-y-2.5">
      <InlineNotice tone="warn">
        <span className="font-medium text-ink">Scenario inputs are not predictions.</span> The long-term model is a deterministic
        annual mean-field accounting model of region object counts. It does not propagate orbits, derive collisions from density,
        or forecast the real future orbital environment. Compare transparent metric components and assumptions rather than treating
        any single number as a universal sustainability score.
      </InlineNotice>

      <SectionCard
        title="Long-term sustainability scenario"
        subtitle="Adjust deployment, retirement, disposal, debris generation, lifetime and removal assumptions, then run the isolated accounting model."
        right={<BadgeChip tone="sim">SIMULATED</BadgeChip>}
      >
        <div className="rounded border border-line/70 bg-void/25 p-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Starting population (baseline)</div>
            <div className="flex flex-wrap gap-1">
              <button type="button" onClick={() => applyHypotheticalBaseline()} className={smallButtonClass(scenarioInput.baselineLabel === "SIMULATED HYPOTHETICAL BASELINE")}>
                Use hypothetical baseline
              </button>
              <button type="button" onClick={() => applyLoadedCatalogBaseline()} className={smallButtonClass(scenarioInput.baselineLabel === "REAL CATALOG COUNTS")}>
                Use loaded catalog counts
              </button>
            </div>
          </div>
          <div className="mt-1.5">
            <BaselineTable input={scenarioInput} />
          </div>
          <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
            {scenarioInput.baselineLabel === "REAL CATALOG COUNTS"
              ? "Counts were computed from loaded objects at the time this baseline was set. Real catalog and hypothetical/fragment objects are counted separately in the note; real catalog objects are never modified."
              : "Hypothetical baseline counts are illustrative scenario inputs created for CONFLUX experiments and the challenge, not real debris measurements."}
          </p>
        </div>

        <div className="mt-2">
          <label className="block">
            <span className="mb-0.5 block text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">Scenario name</span>
            <input
              type="text"
              value={scenarioInput.name}
              onChange={(event) => updateScenarioField("name", event.target.value)}
              className="h-7 w-full rounded border border-line bg-void/50 px-2 text-[10px] text-ink outline-none focus:border-accent/60"
            />
          </label>
        </div>

        <div className="mt-2">
          <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Policy presets (A–D)</div>
          <div className="mt-1 grid gap-1.5 sm:grid-cols-2">
            {SUSTAINABILITY_POLICY_DEFINITIONS.map((definition) => {
              const active = scenarioInput.policy === definition.id;
              return (
                <button
                  key={definition.id}
                  type="button"
                  onClick={() => applyPolicyPreset(definition.id)}
                  aria-pressed={active}
                  className={cn(
                    "cursor-pointer rounded border p-2 text-left transition-colors",
                    active
                      ? "border-accent/50 bg-accent/[0.08]"
                      : "border-line/60 bg-void/20 hover:border-line-strong",
                  )}
                >
                  <span className="block text-[10px] font-medium text-ink">{definition.label}</span>
                  <span className="mt-0.5 block text-[9px] leading-relaxed text-ink-faint">{definition.description}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
            {activePolicyDefinition !== undefined
              ? `Active preset assumptions: ${activePolicyDefinition.assumptionSummary.join(" · ")}. Editing any assumption below makes this a custom scenario.`
              : scenarioInput.policy === "custom"
                ? "Custom scenario: modify any assumption below. Policy presets apply to the current baseline and duration."
                : ""}
          </p>
        </div>

        <div className="mt-2">
          <AssumptionFields
            input={scenarioInput}
            onNumber={(field, value) => updateScenarioField(field, value)}
            onDistribution={(region, weight) => updateScenarioDistribution(region, weight)}
            onLifetime={(region, lifetimeYears) => updateScenarioLifetime(region, lifetimeYears)}
            onRemoval={(patch) => updateScenarioRemoval(patch)}
          />
        </div>

        {scenarioErrors.length > 0 ? (
          <ul className="mt-1.5 list-disc space-y-0.5 rounded border border-warn/35 bg-warn/[0.05] px-5 py-1.5 text-[9px] leading-relaxed text-warn">
            {scenarioErrors.map((error, index) => (
              <li key={index}>{error}</li>
            ))}
          </ul>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => runScenario()} className={smallButtonClass(true)}>
            <Play aria-hidden="true" className="h-3 w-3" />
            Run scenario
          </button>
          <button type="button" onClick={() => runPolicyComparison()} className={smallButtonClass()}>
            Run 4-policy comparison
          </button>
          {scenarioRun !== null ? (
            <LabelMuted className="self-center">
              Last run: {scenarioRun.scenarioName} · {scenarioRun.inputSnapshot.durationYears} years
            </LabelMuted>
          ) : null}
        </div>
        {comparisonError !== null ? (
          <p className="mt-1.5 rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] text-warn">{comparisonError}</p>
        ) : null}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <ConceptLinkButton explanationId="long-term-orbital-sustainability" />
          <ConceptLinkButton explanationId="orbital-population" />
        </div>
      </SectionCard>

      <ScenarioRunView />
      <PolicyComparisonView />
      <CleanupChallengeSection />
    </div>
  );
}
