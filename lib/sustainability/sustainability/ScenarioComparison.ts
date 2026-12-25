/**
 * Comparison of long-term sustainability scenario runs and four-policy
 * comparison. Comparisons report transparent metric components side by side;
 * no composite score is calculated.
 */

import type {
  SustainabilityComparisonResult,
  SustainabilityComparisonRow,
  SustainabilityPolicyId,
  SustainabilityRunResult,
  SustainabilityScenarioInput,
} from "@/types/sustainability";
import { SUSTAINABILITY_POLICY_DEFINITIONS, createPolicyScenarioInput } from "./SustainabilityScenario";
import { runSustainabilityScenario } from "./PopulationEvolution";
import { metricById } from "./SustainabilityMetrics";

const COMPARISON_METRIC_SPECS: readonly {
  metricId: string;
  bestIsLower: boolean;
  allowBest: boolean;
}[] = [
  { metricId: "total-objects", bestIsLower: true, allowBest: true },
  { metricId: "active-satellites", bestIsLower: true, allowBest: false },
  { metricId: "inactive-satellites", bestIsLower: true, allowBest: false },
  { metricId: "rocket-bodies", bestIsLower: true, allowBest: false },
  { metricId: "debris-population", bestIsLower: true, allowBest: true },
  { metricId: "population-growth", bestIsLower: true, allowBest: false },
  { metricId: "modeled-debris-events", bestIsLower: true, allowBest: false },
  { metricId: "cumulative-removed", bestIsLower: false, allowBest: false },
  { metricId: "cumulative-resource-units", bestIsLower: true, allowBest: true },
  { metricId: "screening-workload-pairs", bestIsLower: true, allowBest: true },
  { metricId: "region-leo-share", bestIsLower: true, allowBest: false },
  { metricId: "region-meo-share", bestIsLower: true, allowBest: false },
  { metricId: "region-geo-share", bestIsLower: true, allowBest: false },
  { metricId: "region-high-share", bestIsLower: true, allowBest: false },
];

export function compareSustainabilityRuns(runs: readonly SustainabilityRunResult[]): SustainabilityComparisonResult {
  if (runs.length === 0) {
    return {
      label: "SIMULATED",
      runs: [],
      rows: [],
      notes: ["No scenario runs are available to compare."],
      limitations: [
        "Comparisons reflect only the selected scenario inputs, baseline population and model assumptions.",
        "No composite sustainability score is calculated; metric rows are component comparisons.",
      ],
    };
  }
  const rows: SustainabilityComparisonRow[] = COMPARISON_METRIC_SPECS.map((spec) => {
    const values = runs.map((run) => {
      const metric = metricById(run.metrics, spec.metricId);
      return {
        scenarioId: run.scenarioId,
        scenarioName: run.scenarioName,
        value: metric?.value ?? null,
      };
    });
    const definition = runs[0]?.metrics.find((metric) => metric.id === spec.metricId)?.definition ?? "";
    let bestScenarioId: string | null = null;
    if (spec.allowBest) {
      const comparable = values.filter((entry) => entry.value !== null && Number.isFinite(entry.value));
      if (comparable.length > 0) {
        const sorted = [...comparable].sort((left, right) => {
          const delta = (left.value ?? 0) - (right.value ?? 0);
          return spec.bestIsLower ? delta : -delta;
        });
        bestScenarioId = sorted[0]?.scenarioId ?? null;
      }
    }
    return {
      metricId: spec.metricId,
      label: runs[0]?.metrics.find((metric) => metric.id === spec.metricId)?.label ?? spec.metricId,
      unit: runs[0]?.metrics.find((metric) => metric.id === spec.metricId)?.unit ?? "",
      values,
      bestScenarioId,
      bestIsLower: spec.bestIsLower,
      definition,
    };
  });
  return {
    label: "SIMULATED",
    runs: [...runs],
    rows,
    notes: [
      "Rows marked 'lowest' show the run with the smallest value for that metric; no overall winner or composite score is implied.",
      "All runs share the same duration and baseline population unless their inputs differ.",
    ],
    limitations: [
      "Scenario-input differences, not policy predictions, drive these differences.",
      "Metrics are modeled counts and relative resource units, not real-world forecasts or costs.",
    ],
  };
}

export interface PolicyComparisonOptions {
  baseline: SustainabilityScenarioInput["baseline"];
  baselineLabel: SustainabilityScenarioInput["baselineLabel"];
  baselineNote: string;
  durationYears?: number;
  naturalLifetimeYears?: SustainabilityScenarioInput["naturalLifetimeYears"];
}

export function runPolicyPresetComparison(options: PolicyComparisonOptions): {
  runs: SustainabilityRunResult[];
  comparison: SustainabilityComparisonResult;
  inputs: SustainabilityScenarioInput[];
} {
  const inputs = SUSTAINABILITY_POLICY_DEFINITIONS.map((definition) =>
    createPolicyScenarioInput({
      policy: definition.id,
      baseline: options.baseline,
      baselineLabel: options.baselineLabel,
      baselineNote: options.baselineNote,
      durationYears: options.durationYears,
      naturalLifetimeYears: options.naturalLifetimeYears,
    }),
  );
  const runs = inputs.map((input) => runSustainabilityScenario(input));
  return { runs, comparison: compareSustainabilityRuns(runs), inputs };
}

export function policyLabel(policy: SustainabilityPolicyId): string {
  if (policy === "custom") return "Custom scenario";
  return (
    SUSTAINABILITY_POLICY_DEFINITIONS.find((definition) => definition.id === policy)?.label ??
    policy
  );
}
