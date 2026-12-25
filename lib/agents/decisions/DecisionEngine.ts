/**
 * Deterministic decision engine: generate candidates, validate constraints,
 * score them under the agent policy, choose an action, and compute centralized
 * authorization. Action execution is deliberately separate and happens in the
 * runtime after conflict resolution and authorization.
 */

import type {
  ActionRisk,
  Agent,
  AgentCandidateAction,
  AgentDecision,
  AgentDecisionCandidate,
  AgentEnvironmentEstimate,
  AgentObservation,
  AgentTask,
  AutonomyLevel,
} from "@/types/agents";
import { generateCandidateActions, validateCandidateForAgent } from "./CandidateAction";
import { computeUtility, utilityExplanation, utilitySelectionScore } from "./UtilityPolicy";
import { selectRuleBased } from "./RuleBasedPolicy";
import { priorityScoreFor, selectPriorityBased } from "./PriorityPolicy";
import { cooperativeBonusFor } from "./CooperativePolicy";
import { sharedNeedBoostFor } from "@/lib/agents/coordination/SharedObjectives";
import {
  observationSummaryForAgent,
  relevantObservationsForAgent,
} from "@/lib/agents/observation/StateEstimator";
import {
  ACTION_METADATA,
  evaluateActionAuthorization,
  type AuthorizationResult,
} from "@/lib/agents/authorization/ActionAuthorization";

export interface EvaluateDecisionInput {
  agent: Agent;
  agents: readonly Agent[];
  observation: AgentObservation;
  estimate: AgentEnvironmentEstimate;
  tasks: readonly AgentTask[];
  incomingMessageTypes: readonly string[];
  decisionId: string;
  atSimSeconds: number;
  approvalRequirements: Partial<Record<ActionRisk, boolean>>;
  autonomyEnabled: boolean;
  autonomyLevelOverride?: AutonomyLevel;
}

function buildCandidate(
  base: AgentCandidateAction,
  args: EvaluateDecisionInput,
): AgentDecisionCandidate {
  const validation = validateCandidateForAgent({
    agent: args.agent,
    candidate: base,
    observation: args.observation,
    agents: args.agents,
    tasks: args.tasks,
  });
  const policy = args.agent.policy;
  const sharedBoost = sharedNeedBoostFor(base, args.observation);
  const bonus =
    policy.type === "cooperative"
      ? cooperativeBonusFor(base, policy, args.incomingMessageTypes, sharedBoost)
      : 0;
  const utility = computeUtility(base, policy.weights);
  const candidate: AgentDecisionCandidate = {
    ...base,
    constraints: validation.constraints,
    feasible: validation.feasible,
    infeasibleReason: validation.reason,
    utility,
    cooperativeBonus: bonus,
    selectionScore: 0,
    scoreExplanation: "",
  };
  if (policy.type === "utility-based" || policy.type === "cooperative") {
    candidate.selectionScore = utilitySelectionScore(base, policy, bonus);
    candidate.scoreExplanation = utilityExplanation(base, policy, bonus);
  } else if (policy.type === "priority-based") {
    candidate.selectionScore = priorityScoreFor(candidate, policy);
    candidate.scoreExplanation = `priority score = ${candidate.selectionScore.toFixed(2)}; utility for inspection = ${utility.toFixed(4)}`;
  } else {
    const ruleRank = policy.ruleOrder.indexOf(base.actionType);
    candidate.selectionScore = ruleRank < 0 ? -1 : policy.ruleOrder.length - ruleRank;
    candidate.scoreExplanation = `rule order rank = ${ruleRank < 0 ? "not listed" : ruleRank + 1}; utility for inspection = ${utility.toFixed(4)}`;
  }
  return candidate;
}

function decisionTriggerFor(candidate: AgentCandidateAction): string {
  const id = candidate.targetId ?? "unknown target";
  switch (candidate.actionType) {
    case "recover-satellite":
      return `Satellite ${id} is offline in the current simulation observation.`;
    case "recover-ground-station":
      return `Ground station ${id} is offline in the current simulation observation.`;
    case "recover-link":
      return `Communication link ${id} is manually failed in the current simulation observation.`;
    case "reduce-nonessential-demand":
      return `Ground station ${id} has overload or unserved demand above the policy threshold.`;
    case "request-resources":
      return `Resource pressure detected for ${id} under the current policy.`;
    case "request-recovery":
      return `Observed infrastructure condition requires recovery support for ${id}.`;
    case "report-status":
      return "Periodic or condition-triggered status reporting under the current policy.";
    default:
      return `Observed condition: ${candidate.expectedResult}`;
  }
}

function inActionCooldown(agent: Agent, candidate: AgentCandidateAction, atSimSeconds: number): boolean {
  if (agent.internalState.lastExecutedActionType === null) return false;
  if (agent.internalState.lastExecutedActionType !== candidate.actionType) return false;
  if (agent.internalState.lastExecutedTargetKey !== candidate.targetKey) return false;
  return atSimSeconds < agent.actionCooldownUntilSimSeconds;
}

export function evaluateAgentDecision(input: EvaluateDecisionInput): AgentDecision | null {
  const { agent, observation, estimate, atSimSeconds } = input;
  const generated = generateCandidateActions({
    agent,
    agents: input.agents,
    observation,
    estimate,
    tasks: input.tasks,
  });
  if (generated.length === 0) return null;
  const candidates = generated
    .map((candidate) => buildCandidate(candidate, input))
    .sort((left, right) => left.actionType.localeCompare(right.actionType) || left.targetKey.localeCompare(right.targetKey));

  const eligible = candidates.filter((candidate) => !inActionCooldown(agent, candidate, atSimSeconds));
  // If every candidate is cooling down, skip recording a new decision.
  if (eligible.length === 0) return null;

  let method = "";
  let reason = "";
  let selected: AgentDecisionCandidate | null = null;

  if (agent.policy.type === "rule-based") {
    const selection = selectRuleBased(eligible, agent.policy);
    selected = selection.selected;
    method = selection.method;
    reason = selection.reason;
  } else if (agent.policy.type === "priority-based") {
    const selection = selectPriorityBased(eligible, agent.policy);
    selected = selection.selected;
    method = selection.method;
    reason = selection.reason;
  } else {
    // Utility and cooperative policies select the highest selection score.
    const feasible = eligible.filter((candidate) => candidate.feasible);
    if (feasible.length === 0) {
      selected = null;
      method = agent.policy.type === "cooperative" ? "Cooperative utility" : "Utility";
      reason = "No feasible candidate action was available after constraint validation.";
    } else {
      const sorted = [...eligible].sort(
        (left, right) =>
          right.selectionScore - left.selectionScore ||
          left.actionType.localeCompare(right.actionType) ||
          left.targetKey.localeCompare(right.targetKey),
      );
      selected = sorted.find((candidate) => candidate.feasible) ?? null;
      method = agent.policy.type === "cooperative" ? "Cooperative utility" : "Utility";
      reason =
        selected === null
          ? "No feasible candidate action was available."
          : `${agent.policy.type === "cooperative" ? "Cooperative utility" : "Utility"} selected ${selected.label} with selection score ${selected.selectionScore.toFixed(4)}. ${selected.scoreExplanation}`;
    }
  }

  if (selected === null) {
    // All candidates were infeasible. Record an honest blocked decision.
    const infeasible = eligible[0] ?? candidates[0];
    return {
      id: input.decisionId,
      agentId: agent.id,
      atSimSeconds,
      policyType: agent.policy.type,
      policyId: agent.policy.id,
      trigger: "Triggered conditions under current policy",
      observationSummary: observationSummaryForAgent(agent, estimate, observation),
      observationsUsed: relevantObservationsForAgent(agent, estimate, observation),
      candidateActions: candidates,
      selectedAction: null,
      selectionMethod: method || "Deterministic candidate validation",
      selectionReason: reason || "No feasible action.",
      constraintsConsidered: [
        ...(infeasible?.constraints ?? []),
        "Capabilities, resource budget, autonomy level, and authorization checks filtered the candidate set.",
      ],
      expectedResult: "No action. Agent remains blocked or waiting.",
      actualResult: null,
      status: "held",
      authorization: null,
      executionEventId: null,
      resolvedAtSimSeconds: null,
      resolvedBy: "none",
      humanNote: null,
      conflictResolution: null,
      adaptationNote: null,
    };
  }

  // If rule/priority selection chose an infeasible candidate (should not happen),
  // fall back to first feasible candidate deterministically.
  if (!selected.feasible) {
    const fallback = candidates.find((candidate) => candidate.feasible) ?? null;
    if (fallback === null) {
      selected = null;
      reason = "All triggered candidates failed constraint validation.";
    } else {
      selected = fallback;
      reason = `Selected ${fallback.label} after the preferred candidate failed constraint validation.`;
    }
  }

  const at = input.autonomyLevelOverride ?? agent.autonomyLevel;
  const selection = selected;
  let authorization: AuthorizationResult | null = null;
  if (selection !== null) {
    authorization = evaluateActionAuthorization({
      level: at,
      risk: selection.risk,
      autonomyEnabled: input.autonomyEnabled,
      approvalRequirements: input.approvalRequirements,
      actionType: selection.actionType,
      constraintsAllowed: selection.feasible,
    });
  }

  const status: AgentDecision["status"] =
    selection === null
      ? "held"
      : authorization?.requiresApproval === true
        ? "pending-approval"
        : authorization?.allowedToExecute === true
          ? "selected"
          : "held";

  const trigger = selection === null ? "Policy evaluation" : decisionTriggerFor(selection);

  return {
    id: input.decisionId,
    agentId: agent.id,
    atSimSeconds,
    policyType: agent.policy.type,
    policyId: agent.policy.id,
    trigger,
    observationSummary: observationSummaryForAgent(agent, estimate, observation),
    observationsUsed: relevantObservationsForAgent(agent, estimate, observation),
    candidateActions: candidates,
    selectedAction: selection,
    selectionMethod: method,
    selectionReason: reason,
    constraintsConsidered:
      selection === null
        ? ["No feasible candidate action passed validation."]
        : [
            ...selection.constraints,
            `Required capability ${ACTION_METADATA[selection.actionType].requiredCapability} is available to this agent.`,
            `Illustrative resource cost ${selection.resourceCostUnits} units fits the configured budget of ${agent.constraints.resourceBudgetUnits} units.`,
            ...(authorization === null ? [] : [authorization.reason]),
          ],
    expectedResult: selection?.expectedResult ?? "No action.",
    actualResult: null,
    status,
    authorization,
    executionEventId: null,
    resolvedAtSimSeconds: null,
    resolvedBy: "none",
    humanNote: null,
    conflictResolution: null,
    adaptationNote: null,
  };
}
