/**
 * Priority-based policy: choose the feasible action with the highest
 * configured action priority rank and message priority. Ties resolve by
 * deterministic action order and target key.
 */

import type { AgentDecisionCandidate, AgentPolicyConfig } from "@/types/agents";
import { computeUtility } from "./UtilityPolicy";

export function priorityRankFor(actionType: string, policy: AgentPolicyConfig): number {
  const index = policy.actionPriority.indexOf(actionType as never);
  if (index < 0) return 0;
  return policy.actionPriority.length - index;
}

export function priorityScoreFor(candidate: AgentDecisionCandidate, policy: AgentPolicyConfig): number {
  return candidate.priority * 10 + priorityRankFor(candidate.actionType, policy);
}

export function selectPriorityBased(
  candidates: AgentDecisionCandidate[],
  policy: AgentPolicyConfig,
): { selected: AgentDecisionCandidate | null; method: string; reason: string } {
  const feasible = candidates.filter((candidate) => candidate.feasible);
  if (feasible.length === 0) {
    return { selected: null, method: "Priority ranking", reason: "No feasible action was available." };
  }
  const sorted = [...feasible].sort(
    (left, right) =>
      priorityScoreFor(right, policy) - priorityScoreFor(left, policy) ||
      left.actionType.localeCompare(right.actionType) ||
      left.targetKey.localeCompare(right.targetKey),
  );
  const selected = sorted[0] as AgentDecisionCandidate;
  return {
    selected,
    method: "Priority ranking",
    reason: `Selected ${selected.label} because its priority score ${priorityScoreFor(selected, policy)} was highest among feasible candidates. Action ranking position ${priorityRankFor(selected.actionType, policy)} of ${policy.actionPriority.length}; message priority value ${selected.priority}.`,
  };
}

export function priorityUtilityValue(candidate: AgentDecisionCandidate, policy: AgentPolicyConfig): number {
  return computeUtility(candidate, policy.weights);
}
