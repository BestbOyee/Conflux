/**
 * Rule-based policy: follow the configured rule order and choose the first
 * feasible triggered action. Utility values are still reported for inspection
 * but are not used for selection.
 */

import type { AgentDecisionCandidate, AgentPolicyConfig } from "@/types/agents";
import { computeUtility } from "./UtilityPolicy";

export interface PolicySelection {
  selected: AgentDecisionCandidate | null;
  method: string;
  reason: string;
}

export function selectRuleBased(
  candidates: AgentDecisionCandidate[],
  policy: AgentPolicyConfig,
): PolicySelection {
  if (candidates.length === 0) {
    return { selected: null, method: "Rule-based rule order", reason: "No feasible action matched the agent rules." };
  }
  const sorted = [...candidates].sort((left, right) => left.actionType.localeCompare(right.actionType) || left.targetKey.localeCompare(right.targetKey));
  for (const actionType of policy.ruleOrder) {
    const match = sorted.find((candidate) => candidate.actionType === actionType && candidate.feasible);
    if (match !== undefined) {
      return {
        selected: match,
        method: "Rule-based rule order",
        reason: `The first triggered rule in the configured rule order matched ${match.label}. Rule order rank: ${policy.ruleOrder.indexOf(actionType) + 1}.`,
      };
    }
  }
  const fallback = sorted.find((candidate) => candidate.feasible) ?? null;
  return {
    selected: fallback,
    method: "Rule-based rule order",
    reason: fallback === null ? "No feasible action was available." : `No configured rule matched exactly; selected ${fallback.label} as the first feasible candidate.`,
  };
}

export function ruleUtilityValue(candidate: AgentDecisionCandidate, policy: AgentPolicyConfig): number {
  return computeUtility(candidate, policy.weights);
}
