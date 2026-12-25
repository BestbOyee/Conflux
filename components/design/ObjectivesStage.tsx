"use client";

import { useMemo } from "react";
import { Target } from "lucide-react";
import {
  COST_MODEL_NOTE,
  DESIGN_OBJECTIVE_DESCRIPTIONS,
  DESIGN_OBJECTIVE_FORMULAS,
  DESIGN_OBJECTIVE_LABELS,
  DESIGN_SINGLE_OBJECTIVE_IDS,
  calculateDesignCost,
  totalConfiguredCapacityMbps,
  validateDesignBeforeEvaluation,
} from "@/lib/simulation/design/designConfig";
import {
  DESIGN_OBJECTIVE_IDS,
  DESIGN_SINGLE_OBJECTIVE_LABELS,
  normalizeObjectiveWeights,
} from "@/lib/simulation/design/designObjectives";
import { COVERAGE_REGIONS, COVERAGE_REGION_IDS } from "@/lib/simulation/analysis/resilience";
import type { DesignChallengeId, EngineeringDesign } from "@/types/design";
import type { CoverageDefinition, CoverageRegionId } from "@/types/analysis";
import { DesignChallengePanel } from "./DesignChallengePanel";
import { Badge, NumberField, SectionCard, SelectField, TextField, formatCost, formatNumber } from "./ui";
import { useApplyEdit } from "./useDesignEditing";

interface ObjectivesStageProps {
  design: EngineeringDesign;
  onStartChallenge: (challengeId: DesignChallengeId) => void;
}

const WEIGHT_KEYS = [
  { key: "coverage", label: "Coverage" },
  { key: "connectivity", label: "Connectivity" },
  { key: "resilience", label: "Resilience" },
  { key: "capacity", label: "Capacity" },
  { key: "costEfficiency", label: "Cost efficiency" },
] as const;

const REGION_LABELS: Record<CoverageRegionId, string> = {
  global: "Global",
  "north-america": "North America",
  "south-america": "South America",
  europe: "Europe",
  africa: "Africa",
  asia: "Asia",
  oceania: "Oceania",
  polar: "Polar",
};

const COVERAGE_DEFINITION_OPTIONS: readonly { value: CoverageDefinition; label: string }[] = [
  { value: "operational-coverage", label: "Operational coverage (satellite overhead and operational)" },
  { value: "geometric-visibility", label: "Geometric visibility (line of sight only)" },
  { value: "ground-network-access", label: "Ground-network access (path to a station)" },
];

export function ObjectivesStage({ design, onStartChallenge }: ObjectivesStageProps) {
  const applyEdit = useApplyEdit();
  const normalized = useMemo(() => normalizeObjectiveWeights(design.objectives.weights), [design.objectives.weights]);
  const cost = calculateDesignCost(design);
  const capacity = totalConfiguredCapacityMbps(design);
  const validation = validateDesignBeforeEvaluation(design);
  const weightSum = WEIGHT_KEYS.reduce((sum, entry) => sum + design.objectives.weights[entry.key], 0);

  const setTargetRegions = (next: CoverageRegionId[]): void => {
    if (next.length === 0) return;
    const error = applyEdit((current) => ({
      ...current,
      objectives: { ...current.objectives, targetRegions: next },
    }));
    if (error !== null) return;
  };

  const toggleRegion = (region: CoverageRegionId): void => {
    const current = design.objectives.targetRegions;
    if (region === "global") {
      setTargetRegions(["global"]);
      return;
    }
    if (current.includes(region)) {
      const remaining = current.filter((entry) => entry !== region);
      setTargetRegions(remaining.length > 0 ? remaining : ["global"]);
      return;
    }
    const withoutGlobal = current.filter((entry) => entry !== "global");
    setTargetRegions([...withoutGlobal, region]);
  };

  const updateWeight = (key: keyof typeof design.objectives.weights, valuePercent: number): string | null => {
    const nextValue = valuePercent / 100;
    const nextWeights = { ...design.objectives.weights, [key]: nextValue };
    const sum = WEIGHT_KEYS.reduce((total, entry) => total + nextWeights[entry.key], 0);
    if (!Number.isFinite(sum) || sum <= 0) {
      return "At least one objective importance must be greater than zero.";
    }
    return applyEdit((current) => ({
      ...current,
      objectives: { ...current.objectives, weights: nextWeights },
    }));
  };

  return (
    <div className="space-y-3">
      <SectionCard
        title="Design overview"
        description="Start with a name and one primary engineering objective. Advanced controls stay collapsed until you need them."
        explainId="design-overview"
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <TextField
            label="Design name"
            value={design.name}
            onChange={(value) => {
              const error = applyEdit((current) => ({ ...current, name: value }));
              if (error !== null) return;
            }}
            maxLength={120}
            help="Names identify saved designs and reports; renaming is a draft change until you save."
          />
          <SelectField
            label="Primary engineering objective"
            value={design.objectives.primary}
            options={DESIGN_OBJECTIVE_IDS.map((id) => ({ value: id, label: DESIGN_OBJECTIVE_LABELS[id] }))}
            onChange={(value) => {
              const error = applyEdit((current) => ({
                ...current,
                objectives: {
                  ...current.objectives,
                  primary: value as EngineeringDesign["objectives"]["primary"],
                },
              }));
              if (error !== null) return;
            }}
            help={DESIGN_OBJECTIVE_DESCRIPTIONS[design.objectives.primary]}
          />
        </div>
        <div className="mt-2">
          <TextField
            label="Description (optional)"
            value={design.description}
            onChange={(value) => {
              const error = applyEdit((current) => ({ ...current, description: value }));
              if (error !== null) return;
            }}
            multiline
            maxLength={500}
          />
        </div>
        <div className="mt-2 rounded-md border border-accent/25 bg-accent/[0.045] px-2.5 py-2 text-[10px] leading-relaxed text-ink-muted" data-explain-id="design-objective-formula">
          <div className="flex items-center gap-1.5 font-medium text-accent-strong">
            <Target aria-hidden="true" className="h-3.5 w-3.5" />
            {DESIGN_OBJECTIVE_LABELS[design.objectives.primary]}
          </div>
          <p className="mt-1">{DESIGN_OBJECTIVE_DESCRIPTIONS[design.objectives.primary]}</p>
          <p className="mt-1 font-mono text-[9px] leading-relaxed text-ink-faint">{DESIGN_OBJECTIVE_FORMULAS[design.objectives.primary]}</p>
        </div>
      </SectionCard>

      <SectionCard
        title="Objectives, target regions, and importance"
        description="Select what the infrastructure should accomplish. Every objective value is reported separately; a single configuration is never presented as universally optimal."
        explainId="design-objectives"
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <div className="cf-section-label mb-1">Coverage metric</div>
            <div className="grid gap-1">
              {COVERAGE_DEFINITION_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`flex cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-[10px] ${
                    design.objectives.coverageDefinition === option.value
                      ? "border-accent/45 bg-accent/[0.07] text-ink"
                      : "border-line/70 bg-panel-inset text-ink-muted hover:border-line-strong"
                  }`}
                >
                  <input
                    type="radio"
                    name="coverage-definition"
                    checked={design.objectives.coverageDefinition === option.value}
                    onChange={() => {
                      applyEdit((current) => ({
                        ...current,
                        objectives: { ...current.objectives, coverageDefinition: option.value },
                      }));
                    }}
                    className="mt-0.5 h-3 w-3 shrink-0 cursor-pointer accent-sky-400"
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[9px] leading-snug text-ink-faint">
              The same sampled coverage grid is used; only the definition of a &ldquo;covered&rdquo; point changes. Ground-network access is stricter than operational or geometric coverage.
            </p>
          </div>
          <div>
            <div className="cf-section-label mb-1">Target regions ({design.objectives.targetRegions.length} selected)</div>
            <div className="flex flex-wrap gap-1">
              {COVERAGE_REGION_IDS.map((region) => {
                const active = design.objectives.targetRegions.includes(region);
                return (
                  <button
                    key={region}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleRegion(region)}
                    className={`inline-flex h-7 items-center rounded-md border px-2 text-[10px] transition-colors ${
                      active
                        ? "border-accent/50 bg-accent/[0.12] text-accent-strong"
                        : "border-line/70 bg-panel-inset text-ink-muted hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    {REGION_LABELS[region]}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[9px] leading-snug text-ink-faint">
              Global covers the full 30°-step grid. Selecting another region removes Global so the same grid points are not counted twice. Region bounds are simplified bounding boxes in the analysis model; see{" "}
              {design.objectives.targetRegions.map((region) => `${REGION_LABELS[region]}`).join(", ")}.
            </p>
            <details className="mt-1.5 text-[9px] text-ink-faint">
              <summary className="cursor-pointer select-none text-[9px] font-medium text-accent-strong">Region bounds used by the coverage model</summary>
              <ul className="mt-1 space-y-0.5">
                {design.objectives.targetRegions.map((region) => {
                  const bounds = COVERAGE_REGIONS[region]?.bounds;
                  return bounds !== undefined ? (
                    <li key={region} className="font-mono">
                      {REGION_LABELS[region]}: lat {bounds.minLatitudeDeg}° to {bounds.maxLatitudeDeg}°, lon {bounds.minLongitudeDeg}° to {bounds.maxLongitudeDeg}°
                    </li>
                  ) : null;
                })}
              </ul>
            </details>
          </div>
        </div>

        <div className="mt-3">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <div className="cf-section-label">Objective importance (used when Balanced design is selected)</div>
            <Badge tone={design.objectives.primary === "balanced" ? "info" : "neutral"}>
              {design.objectives.primary === "balanced" ? "Applied to balanced score" : "Stored for switching to Balanced"}
            </Badge>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {WEIGHT_KEYS.map((entry) => (
              <div key={entry.key}>
                <NumberField
                  label={entry.label}
                  unit="importance"
                  value={Math.round(design.objectives.weights[entry.key] * 10000) / 100}
                  min={0}
                  max={100}
                  step={1}
                  onCommit={(value) => updateWeight(entry.key, value)}
                  help={`Normalized: ${(normalized[entry.key] * 100).toFixed(1)}%`}
                />
              </div>
            ))}
          </div>
          <div className="mt-1.5 text-[9px] text-ink-faint">
            Raw importance sum: {formatNumber(weightSum, 2)}. Weights are normalized to 100% for the balanced score. Single-objective modes use only that objective; importance values are preserved for comparison.
          </div>
        </div>

        <details className="mt-2 text-[10px] text-ink-muted">
          <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">
            Objective definitions and tradeoffs
          </summary>
          <div className="mt-1.5 space-y-1.5">
            {DESIGN_SINGLE_OBJECTIVE_IDS.map((id) => (
              <div key={id} className="rounded border border-line/60 bg-panel-inset px-2 py-1.5">
                <div className="text-[10px] font-medium text-ink">{DESIGN_SINGLE_OBJECTIVE_LABELS[id]}</div>
                <div className="mt-0.5 text-[9px] leading-snug text-ink-muted">{DESIGN_OBJECTIVE_DESCRIPTIONS[id]}</div>
              </div>
            ))}
            <p className="text-[9px] leading-relaxed text-ink-faint">
              Tradeoffs are real: adding infrastructure can raise coverage and resilience while reducing cost efficiency; ground stations can improve ground-network access without changing overhead coverage; spreading satellites across planes can improve resilience more than adding satellites in the same plane. Evaluation reports show every objective value separately, and the balanced score is an explicit weighted teaching aid, not a universal ranking.
            </p>
          </div>
        </details>
      </SectionCard>

      <SectionCard
        title="Engineering constraints and resource budget"
        description="These values define acceptance gates and the transparent illustrative cost model. They are used exactly as entered; nothing is silently changed to satisfy them."
        explainId="design-constraints"
      >
        <div className="rounded-md border border-line/60 bg-panel-inset px-2.5 py-2 text-[9px] leading-relaxed text-ink-muted">
          {COST_MODEL_NOTE}
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <NumberField
            label="Total infrastructure budget"
            unit="relative units"
            value={design.budget.totalBudget}
            min={0}
            max={10_000_000}
            step={100}
            help="Maximum simulated cost allowed. Cost above budget is reported as a violation."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                budget: { ...current.budget, totalBudget: value },
              }))
            }
          />
          <NumberField
            label="Cost per satellite"
            unit="relative units"
            value={design.budget.satelliteCost}
            min={0}
            max={1_000_000}
            step={10}
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                budget: { ...current.budget, satelliteCost: value },
              }))
            }
          />
          <NumberField
            label="Cost per ground station"
            unit="relative units"
            value={design.budget.groundStationCost}
            min={0}
            max={1_000_000}
            step={10}
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                budget: { ...current.budget, groundStationCost: value },
              }))
            }
          />
          <NumberField
            label="Capacity upgrade cost"
            unit="units / 100 Mbps"
            value={design.budget.capacityUpgradeCostPer100Mbps}
            min={0}
            max={100_000}
            step={1}
            help="Charged on capacity above each node type's reference capacity."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                budget: { ...current.budget, capacityUpgradeCostPer100Mbps: value },
              }))
            }
          />
          <NumberField
            label="Maximum satellites"
            unit="count"
            value={design.budget.maxSatellites ?? 24}
            min={0}
            max={500}
            step={1}
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                budget: { ...current.budget, maxSatellites: Math.round(value) },
              }))
            }
          />
          <NumberField
            label="Maximum ground stations"
            unit="count"
            value={design.budget.maxGroundStations ?? 12}
            min={0}
            max={500}
            step={1}
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                budget: { ...current.budget, maxGroundStations: Math.round(value) },
              }))
            }
          />
          <NumberField
            label="Minimum geographic coverage"
            unit="%"
            value={Math.round(design.constraints.minGeographicCoverage * 10000) / 100}
            min={0}
            max={100}
            step={1}
            help="Minimum average selected-definition coverage over target regions. 0 disables this gate."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                constraints: { ...current.constraints, minGeographicCoverage: value / 100 },
              }))
            }
          />
          <NumberField
            label="Minimum network connectivity"
            unit="%"
            value={Math.round(design.constraints.minNetworkConnectivity * 10000) / 100}
            min={0}
            max={100}
            step={1}
            help="Minimum average connectivity = 0.5 × ground-connected fraction + 0.5 × largest component fraction."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                constraints: { ...current.constraints, minNetworkConnectivity: value / 100 },
              }))
            }
          />
          <NumberField
            label="Minimum resilience score"
            unit="0–100"
            value={design.constraints.minResilience}
            min={0}
            max={100}
            step={1}
            help="Minimum average baseline composite resilience score. 0 disables this gate."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                constraints: { ...current.constraints, minResilience: value },
              }))
            }
          />
          <NumberField
            label="Minimum post-disruption resilience"
            unit="0–100"
            value={design.constraints.minPerformanceAfterDisruption}
            min={0}
            max={100}
            step={1}
            help="Minimum average resilience across selected disruption tests. Requires at least one disruption test when above 0."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                constraints: { ...current.constraints, minPerformanceAfterDisruption: value },
              }))
            }
          />
          <NumberField
            label="Minimum configured capacity"
            unit="Mbps"
            value={design.constraints.minTotalCapacityMbps}
            min={0}
            max={100_000_000}
            step={100}
            help="Minimum sum of configured satellite and ground station communication capacity."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                constraints: { ...current.constraints, minTotalCapacityMbps: value },
              }))
            }
          />
          <NumberField
            label="Satellite reference capacity"
            unit="Mbps"
            value={design.budget.referenceSatelliteCapacityMbps ?? 1000}
            min={1}
            max={1_000_000}
            step={100}
            help="Capacity included in the satellite base cost; capacity above this costs the upgrade rate."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                budget: { ...current.budget, referenceSatelliteCapacityMbps: value },
              }))
            }
          />
          <NumberField
            label="Station reference capacity"
            unit="Mbps"
            value={design.budget.referenceStationCapacityMbps ?? 800}
            min={1}
            max={1_000_000}
            step={100}
            help="Capacity included in the ground station base cost; capacity above this costs the upgrade rate."
            onCommit={(value) =>
              applyEdit((current) => ({
                ...current,
                budget: { ...current.budget, referenceStationCapacityMbps: value },
              }))
            }
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line/60 bg-panel-inset px-2.5 py-2 text-[10px] text-ink-muted">
          <span>Estimated cost <strong className="font-mono text-ink">{formatCost(cost.totalCost)}</strong></span>
          <span>Remaining <strong className="font-mono text-ink">{formatCost(design.budget.totalBudget - cost.totalCost)}</strong></span>
          <span>Configured capacity <strong className="font-mono text-ink">{formatNumber(capacity.total, 0)} Mbps</strong></span>
          <span>Inventory <strong className="font-mono text-ink">{design.satellites.length} sat · {design.groundStations.length} GS</strong></span>
        </div>
        {validation.violations.length > 0 ? (
          <ul className="mt-2 list-inside list-disc space-y-0.5 rounded border border-warn/30 bg-warn/[0.06] px-2.5 py-2 text-[10px] text-warn">
            {validation.violations.map((violation) => (
              <li key={violation}>{violation}</li>
            ))}
          </ul>
        ) : null}
      </SectionCard>

      <DesignChallengePanel design={design} onStartChallenge={onStartChallenge} />
    </div>
  );
}
