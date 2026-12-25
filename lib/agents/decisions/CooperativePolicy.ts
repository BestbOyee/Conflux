/**
 * Cooperative policy: utility selection plus an explicit shared-objective
 * bonus for actions that respond to coordination messages. The bonus is
 * derived from actual delivered message types and observed network need.
 */

import type {
  AgentActionType,
  AgentCandidateAction,
  AgentPolicyConfig,
} from "@/types/agents";

const MESSAGE_TO_ACTION_RELEVANCE: Record<string, AgentActionType[]> = {
  RESOURCE_REQUEST: ["reduce-nonessential-demand", "set-allocation-policy", "request-resources", "restore-demand"],
  ROUTE_REQUEST: ["recommend-route", "request-recovery", "recover-link"],
  RECOVERY_REQUEST: ["recover-satellite", "recover-ground-station", "recover-link", "request-recovery"],
  FAILURE_ALERT: ["recover-satellite", "recover-ground-station", "recover-link", "request-recovery", "flag-warning"],
  MAINTENANCE_REQUEST: ["schedule-maintenance", "request-maintenance"],
  MISSION_ASSIGNMENT: ["report-status", "request-resources", "reassign-task"],
  COORDINATION_PROPOSAL: ["flag-sustainability-concern", "recommend-design-change", "recommend-adjustment"],
  STATUS_UPDATE: ["report-status", "flag-warning", "request-resources"],
  RESOURCE_ALLOCATION: ["set-allocation-policy", "reduce-nonessential-demand", "restore-demand"],
  ROUTE_UPDATE: ["recommend-route"],
  TASK_COMPLETED: ["report-status"],
};

export function cooperativeBonusFor(
  candidate: AgentCandidateAction,
  policy: AgentPolicyConfig,
  incomingMessageTypes: readonly string[],
  sharedNeedBoost = 0,
): number {
  let matchingMessages = 0;
  for (const messageType of incomingMessageTypes) {
    const relevant = MESSAGE_TO_ACTION_RELEVANCE[messageType] ?? [];
    if (relevant.includes(candidate.actionType)) matchingMessages += 1;
  }
  const messageBonus = incomingMessageTypes.length === 0 ? 0 : Math.min(1, matchingMessages / incomingMessageTypes.length);
  return policy.cooperationWeight * (0.7 * messageBonus + 0.3 * sharedNeedBoost);
}

export { MESSAGE_TO_ACTION_RELEVANCE };
