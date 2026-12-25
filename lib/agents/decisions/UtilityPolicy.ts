/**
 * Utility-based policy scoring.
 *
 * The published utility formula is:
 *   U = w₁P + w₂R + w₃C − w₄K
 * where P is mission performance, R is resilience, C is communication service,
 * K is resource cost, and w₁ through w₄ are configurable weights.
 *
 * All four component scores are normalized to the range 0 to 1 before this
 * calculation. Mission performance, resilience, and communication are
 * benefits; resource cost is subtracted. A separate risk penalty and
 * cooperative bonus modify the selection score without changing the published
 * utility value. Scores are transparent estimates from observed conditions,
 * not learned predictions.
 */

import type {
  AgentCandidateAction,
  AgentPolicyConfig,
  AgentPolicyWeights,
} from "@/types/agents";

export function computeUtility(
  candidate: AgentCandidateAction,
  weights: AgentPolicyWeights,
): number {
  return (
    weights.performance * candidate.scores.performance +
    weights.resilience * candidate.scores.resilience +
    weights.communication * candidate.scores.communication -
    weights.resourceCost * candidate.scores.resourceCost
  );
}

export function riskPenaltyFor(candidate: AgentCandidateAction, riskTolerance: number): number {
  const tolerance = Math.max(0, Math.min(1, riskTolerance));
  const riskWeight =
    candidate.risk === "low" ? 0 : candidate.risk === "moderate" ? 0.02 : candidate.risk === "high" ? 0.08 : 0.2;
  return (1 - tolerance) * riskWeight;
}

export function utilitySelectionScore(
  candidate: AgentCandidateAction,
  policy: AgentPolicyConfig,
  cooperativeBonus = 0,
): number {
  return computeUtility(candidate, policy.weights) + cooperativeBonus - riskPenaltyFor(candidate, policy.riskTolerance);
}

export function utilityExplanation(candidate: AgentCandidateAction, policy: AgentPolicyConfig, cooperativeBonus: number): string {
  const utility = computeUtility(candidate, policy.weights);
  const penalty = riskPenaltyFor(candidate, policy.riskTolerance);
  const { performance, resilience, communication, resourceCost } = candidate.scores;
  const w = policy.weights;
  return [
    `utility = ${w.performance.toFixed(2)} × ${performance.toFixed(2)} + ${w.resilience.toFixed(2)} × ${resilience.toFixed(2)} + ${w.communication.toFixed(2)} × ${communication.toFixed(2)} − ${w.resourceCost.toFixed(2)} × ${resourceCost.toFixed(2)} = ${utility.toFixed(4)}`,
    `risk penalty = ${penalty.toFixed(4)}`,
    `cooperative bonus = ${cooperativeBonus.toFixed(4)}`,
    `selection score = ${(utility + cooperativeBonus - penalty).toFixed(4)}`,
  ].join("; ");
}
