/**
 * Engineering objective definitions, normalized weights, and transparent
 * objective scoring (Phase 9).
 *
 * No single configuration is treated as universally optimal. Every objective
 * value is reported separately; the balanced score is documented and its
 * weights are normalized from the user's importance values. Objective values
 * are computed from measured simulation results only.
 */

import {
  DESIGN_OBJECTIVE_DESCRIPTIONS,
  DESIGN_OBJECTIVE_FORMULAS,
  DESIGN_OBJECTIVE_LABELS,
  DESIGN_SINGLE_OBJECTIVE_IDS,
  calculateDesignCost,
  validateObjectiveWeights,
} from "./designConfig";
import type {
  DesignObjectiveAssessment,
  DesignObjectiveId,
  DesignObjectiveMetric,
  DesignObjectiveWeights,
  DesignSingleObjectiveId,
  DesignPerformanceSummary,
  EngineeringDesign,
} from "@/types/design";

export const DESIGN_OBJECTIVE_IDS: readonly DesignObjectiveId[] = [
  "coverage",
  "connectivity",
  "resilience",
  "capacity",
  "cost-efficiency",
  "balanced",
];

export const DESIGN_SINGLE_OBJECTIVE_LABELS: Record<DesignSingleObjectiveId, string> = {
  coverage: "Coverage",
  connectivity: "Connectivity",
  resilience: "Resilience",
  capacity: "Capacity",
  "cost-efficiency": "Cost efficiency",
};

export const DESIGN_WEIGHT_KEYS: readonly (keyof DesignObjectiveWeights)[] = [
  "coverage",
  "connectivity",
  "resilience",
  "capacity",
  "costEfficiency",
];

export function normalizeObjectiveWeights(weights: DesignObjectiveWeights): DesignObjectiveWeights {
  const safe = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);
  const coverage = safe(weights.coverage);
  const connectivity = safe(weights.connectivity);
  const resilience = safe(weights.resilience);
  const capacity = safe(weights.capacity);
  const costEfficiency = safe(weights.costEfficiency);
  const sum = coverage + connectivity + resilience + capacity + costEfficiency;
  if (sum <= 0) {
    return { coverage: 0, connectivity: 0, resilience: 0, capacity: 0, costEfficiency: 0 };
  }
  return {
    coverage: coverage / sum,
    connectivity: connectivity / sum,
    resilience: resilience / sum,
    capacity: capacity / sum,
    costEfficiency: costEfficiency / sum,
  };
}

export function formatFractionPercent(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) return "not measurable";
  return `${(value * 100).toFixed(digits)}%`;
}

export function costEfficiencyFraction(cost: number, budget: number): number {
  if (!Number.isFinite(cost) || cost < 0) return 0;
  if (!Number.isFinite(budget) || budget <= 0) return cost === 0 ? 1 : 0;
  return Math.max(0, Math.min(1, 1 - cost / budget));
}

export interface ObjectiveValueSet {
  coverage: number | null;
  connectivity: number | null;
  resilience: number | null;
  capacity: number | null;
  costEfficiency: number | null;
}

/**
 * Extract normalized objective values from measured performance data.
 * Resilience uses average post-disruption resilience when disruptions were
 * selected and measured; otherwise it uses average baseline resilience.
 */
export function objectiveValuesFromPerformance(
  design: Pick<EngineeringDesign, "disruptions" | "budget" | "satellites" | "groundStations" | "objectives">,
  performance: DesignPerformanceSummary,
): ObjectiveValueSet {
  const cost = calculateDesignCost(design);
  const usePostDisruption =
    design.disruptions.length > 0 && performance.averagePostDisruptionResilience !== null;
  const resilienceRaw = usePostDisruption
    ? performance.averagePostDisruptionResilience
    : performance.averageResilienceScore;
  return {
    coverage: performance.averageCoverage,
    connectivity: performance.averageConnectivity,
    resilience:
      resilienceRaw === null || !Number.isFinite(resilienceRaw)
        ? null
        : Math.max(0, Math.min(1, resilienceRaw / 100)),
    capacity: performance.averageServedDemandFraction,
    costEfficiency: costEfficiencyFraction(cost.totalCost, design.budget.totalBudget),
  };
}

export function objectiveValuesFromRaw(raw: {
  coverage: number | null;
  connectivity: number | null;
  postDisruptionResilience: number | null;
  baselineResilience: number | null;
  capacity: number | null;
  costEfficiency: number | null;
  hadDisruptions: boolean;
}): ObjectiveValueSet {
  const usePost = raw.hadDisruptions && raw.postDisruptionResilience !== null;
  const resilienceRaw = usePost ? raw.postDisruptionResilience : raw.baselineResilience;
  return {
    coverage: raw.coverage,
    connectivity: raw.connectivity,
    resilience:
      resilienceRaw === null || !Number.isFinite(resilienceRaw)
        ? null
        : Math.max(0, Math.min(1, resilienceRaw / 100)),
    capacity: raw.capacity,
    costEfficiency: raw.costEfficiency,
  };
}

function objectiveValueFor(
  values: ObjectiveValueSet,
  id: DesignSingleObjectiveId,
): number | null {
  switch (id) {
    case "coverage":
      return values.coverage;
    case "connectivity":
      return values.connectivity;
    case "resilience":
      return values.resilience;
    case "capacity":
      return values.capacity;
    case "cost-efficiency":
      return values.costEfficiency;
  }
}

function weightFor(weights: DesignObjectiveWeights, id: DesignSingleObjectiveId): number {
  switch (id) {
    case "coverage":
      return weights.coverage;
    case "connectivity":
      return weights.connectivity;
    case "resilience":
      return weights.resilience;
    case "capacity":
      return weights.capacity;
    case "cost-efficiency":
      return weights.costEfficiency;
  }
}

function displayObjective(id: DesignSingleObjectiveId, value: number | null, design: EngineeringDesign): string {
  if (value === null || !Number.isFinite(value)) return "not measurable";
  if (id === "cost-efficiency") {
    const cost = calculateDesignCost(design);
    return `${formatFractionPercent(value)} of budget unused (cost ${cost.totalCost.toFixed(0)} / budget ${design.budget.totalBudget.toFixed(0)})`;
  }
  return formatFractionPercent(value);
}

/**
 * Assess all objectives from measured values. The selected primary objective
 * determines the headline score; balanced uses explicit normalized weights.
 * Objective weights are validated; invalid weights produce a null score.
 */
export function assessDesignObjectives(
  design: EngineeringDesign,
  values: ObjectiveValueSet,
  options: { costNote?: string } = {},
): DesignObjectiveAssessment {
  const primary = design.objectives.primary;
  const rawWeights = design.objectives.weights;
  const normalizedWeights = normalizeObjectiveWeights(rawWeights);
  const weightViolations = validateObjectiveWeights(rawWeights);
  const isBalanced = primary === "balanced";
  const primaryKey: DesignSingleObjectiveId | null = isBalanced ? null : primary;

  const metrics: DesignObjectiveMetric[] = DESIGN_SINGLE_OBJECTIVE_IDS.map((id) => {
    const value = objectiveValueFor(values, id);
    const weight = isBalanced ? weightFor(normalizedWeights, id) : primaryKey === id ? 1 : 0;
    return {
      id,
      label: DESIGN_SINGLE_OBJECTIVE_LABELS[id],
      value,
      displayValue: displayObjective(id, value, design),
      description: DESIGN_OBJECTIVE_DESCRIPTIONS[id],
      formula: DESIGN_OBJECTIVE_FORMULAS[id],
      weight,
      usedInScore: isBalanced ? weight > 0 : primaryKey === id,
    };
  });

  let score: number | null;
  if (weightViolations.length > 0) {
    score = null;
  } else if (isBalanced) {
    const positive = metrics.filter((metric) => metric.weight > 0);
    if (positive.length === 0 || positive.some((metric) => metric.value === null)) {
      score = null;
    } else {
      score = positive.reduce((sum, metric) => sum + metric.weight * (metric.value ?? 0), 0);
    }
  } else if (primaryKey === null) {
    score = null;
  } else {
    score = objectiveValueFor(values, primaryKey);
  }

  const scoreDisplay =
    score === null
      ? "not measurable"
      : primary === "cost-efficiency"
        ? displayObjective("cost-efficiency", score, design)
        : `${(score * 100).toFixed(1)} / 100 normalized value`;

  return {
    primary,
    primaryLabel: DESIGN_OBJECTIVE_LABELS[primary],
    score,
    scoreDisplay,
    formula:
      primary === "balanced"
        ? `${DESIGN_OBJECTIVE_FORMULAS.balanced} Current normalized weights: coverage ${(normalizedWeights.coverage * 100).toFixed(1)}%, connectivity ${(normalizedWeights.connectivity * 100).toFixed(1)}%, resilience ${(normalizedWeights.resilience * 100).toFixed(1)}%, capacity ${(normalizedWeights.capacity * 100).toFixed(1)}%, cost efficiency ${(normalizedWeights.costEfficiency * 100).toFixed(1)}%.`
        : DESIGN_OBJECTIVE_FORMULAS[primary],
    weights: { ...rawWeights },
    normalizedWeights,
    metrics,
    tradeoffNotes: buildObjectiveTradeoffNotes(design, values, primary, normalizedWeights, options.costNote),
  };
}

/** Measured tradeoff comments. These describe observed results; they do not invent scores. */
export function buildObjectiveTradeoffNotes(
  design: EngineeringDesign,
  values: ObjectiveValueSet,
  primary: DesignObjectiveId,
  normalizedWeights: DesignObjectiveWeights,
  costNote?: string,
): string[] {
  const notes: string[] = [];
  notes.push(
    "No single configuration is universally optimal. Coverage, connectivity, resilience, capacity, and cost are reported separately; compare alternatives before choosing a design.",
  );
  const cost = calculateDesignCost(design);
  const budgetNote =
    costNote ??
    `Simulated cost is ${cost.totalCost.toFixed(0)} relative units (${((cost.totalCost / Math.max(1, design.budget.totalBudget)) * 100).toFixed(1)}% of the ${design.budget.totalBudget.toFixed(0)} budget).`;
  notes.push(budgetNote);

  if (values.coverage !== null && values.capacity !== null && values.coverage - values.capacity > 0.1) {
    notes.push(
      `Coverage (${formatFractionPercent(values.coverage)}) is higher than served demand (${formatFractionPercent(values.capacity)}): modeled capacity or demand allocation limits throughput even where satellites are visible.`,
    );
  }
  if (values.connectivity !== null && values.resilience !== null && values.connectivity - values.resilience > 0.1) {
    notes.push(
      `Connectivity (${formatFractionPercent(values.connectivity)}) is higher than the resilience objective (${formatFractionPercent(values.resilience)}): the design stays connected in the baseline snapshot but loses more performance under the selected disruptions.`,
    );
  }
  if (values.costEfficiency !== null && values.costEfficiency < 0.15 && cost.totalCost > 0) {
    notes.push(
      "Most of the budget is used. Additional infrastructure may improve performance but reduces cost efficiency and may violate the budget constraint.",
    );
  }
  if (values.resilience !== null && design.disruptions.length === 0) {
    notes.push(
      "The resilience objective currently uses baseline performance because no disruption tests are selected. Select disruptions to measure post-disruption performance.",
    );
  }
  if (primary === "balanced") {
    const positive = DESIGN_SINGLE_OBJECTIVE_IDS.map((id) => ({
      id,
      weight: weightFor(normalizedWeights, id),
      value: objectiveValueFor(values, id),
    })).filter((entry) => entry.weight > 0);
    if (positive.length > 0) {
      const contributions = positive
        .filter((entry) => entry.value !== null)
        .map((entry) => ({ id: entry.id, points: entry.weight * (entry.value ?? 0) }))
        .sort((left, right) => right.points - left.points || left.id.localeCompare(right.id));
      if (contributions.length > 0) {
        notes.push(
          `Balanced score contributions: ${contributions
            .map(
              (entry) =>
                `${DESIGN_SINGLE_OBJECTIVE_LABELS[entry.id]} ${(entry.points * 100).toFixed(1)}`,
            )
            .join(", ")} (out of 100).`,
        );
      }
    }
    notes.push(
      "Changing objective importance changes the balanced score. The weighted score is a teaching aid, not a universal ranking: inspect the individual objective values.",
    );
  }
  if (primary === "cost-efficiency") {
    notes.push(
      "Cost efficiency rewards using less of the budget, but a cheaper design is useful only when it still meets the performance constraints shown above.",
    );
  }
  return notes;
}

/** Objective summary values for comparison rows. */
export function objectiveMetricById(
  assessment: DesignObjectiveAssessment,
  id: DesignSingleObjectiveId,
): DesignObjectiveMetric | undefined {
  return assessment.metrics.find((metric) => metric.id === id);
}
