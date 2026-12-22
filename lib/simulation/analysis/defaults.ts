/**
 * Shared resilience constants and weight helpers.
 * Pure TypeScript; no UI dependencies.
 */

import type {
  ResilienceComponentKey,
  ResilienceWeights,
} from "@/types/analysis";

/**
 * Equal default weights. Equal weighting is a neutral teaching default: it
 * avoids claiming that one dimension is universally more important. Users can
 * change weights to express different priorities.
 */
export const DEFAULT_RESILIENCE_WEIGHTS: Readonly<ResilienceWeights> = Object.freeze({
  availability: 0.25,
  connectivity: 0.25,
  coverage: 0.25,
  demandServed: 0.25,
});

export const RESILIENCE_COMPONENT_LABELS: Readonly<Record<ResilienceComponentKey, string>> = {
  availability: "Infrastructure availability",
  connectivity: "Network connectivity",
  coverage: "Geographic coverage",
  demandServed: "Demand served",
};

/**
 * Merge partial weights with the equal defaults. Provided finite weights are
 * kept as-is so validation can report an invalid sum instead of hiding it.
 */
export function resolveResilienceWeights(
  weights: Partial<ResilienceWeights> | undefined,
): ResilienceWeights {
  return {
    availability: weights?.availability ?? DEFAULT_RESILIENCE_WEIGHTS.availability,
    connectivity: weights?.connectivity ?? DEFAULT_RESILIENCE_WEIGHTS.connectivity,
    coverage: weights?.coverage ?? DEFAULT_RESILIENCE_WEIGHTS.coverage,
    demandServed: weights?.demandServed ?? DEFAULT_RESILIENCE_WEIGHTS.demandServed,
  };
}

export interface WeightValidationResult {
  valid: boolean;
  reason: string | null;
}

/** Validate finite, non-negative weights that sum to 1 within 1e-6. */
export function validateResilienceWeights(weights: ResilienceWeights): WeightValidationResult {
  const entries = [
    weights.availability,
    weights.connectivity,
    weights.coverage,
    weights.demandServed,
  ];
  if (entries.some((value) => !Number.isFinite(value) || value < 0)) {
    return {
      valid: false,
      reason: "Resilience weights must be finite and non-negative.",
    };
  }
  const sum = entries.reduce((total, value) => total + value, 0);
  if (Math.abs(sum - 1) > 1e-6) {
    return {
      valid: false,
      reason: `Resilience weights must sum to 1 (current sum ${sum.toFixed(4)}).`,
    };
  }
  return { valid: true, reason: null };
}

/**
 * Normalize arbitrary non-negative weights so they sum to 1. Used by the UI
 * when a user moves one slider and the other weights scale proportionally.
 * Falls back to equal weights when the input sum is zero.
 */
export function normalizeResilienceWeights(weights: ResilienceWeights): ResilienceWeights {
  const entries = [
    Math.max(0, Number.isFinite(weights.availability) ? weights.availability : 0),
    Math.max(0, Number.isFinite(weights.connectivity) ? weights.connectivity : 0),
    Math.max(0, Number.isFinite(weights.coverage) ? weights.coverage : 0),
    Math.max(0, Number.isFinite(weights.demandServed) ? weights.demandServed : 0),
  ];
  const sum = entries.reduce((total, value) => total + value, 0);
  if (sum <= 0) {
    return { ...DEFAULT_RESILIENCE_WEIGHTS };
  }
  return {
    availability: entries[0]! / sum,
    connectivity: entries[1]! / sum,
    coverage: entries[2]! / sum,
    demandServed: entries[3]! / sum,
  };
}
