/**
 * Bounded deterministic policy adaptation.
 *
 * This is NOT machine learning. It is a documented, reversible rule that moves
 * weights a small bounded step in response to recorded outcomes. It never
 * changes capabilities, allowed actions, approval rules, or safety constraints.
 */

import type { Agent, AgentPolicyWeights } from "@/types/agents";

const STEP = 0.05;
const MIN_WEIGHT = 0;
const MAX_WEIGHT = 2;
const MIN_RISK_TOLERANCE = 0;
const MAX_RISK_TOLERANCE = 1;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function moveToward(value: number, target: number, step: number): number {
  if (value < target) return Math.min(target, value + step);
  if (value > target) return Math.max(target, value - step);
  return value;
}

export interface AdaptationOutcome {
  hadFailure: boolean;
  hadSuccess: boolean;
  communicationFailure: boolean;
  atSimSeconds: number;
}

export interface AdaptationResult {
  agent: Agent;
  changed: boolean;
  note: string | null;
}

export function adaptAgentPolicy(agent: Agent, outcome: AdaptationOutcome): AdaptationResult {
  if (!agent.policy.adaptationEnabled) return { agent, changed: false, note: null };
  if (!outcome.hadFailure && !outcome.hadSuccess && !outcome.communicationFailure) {
    return { agent, changed: false, note: null };
  }
  const policy = { ...agent.policy, weights: { ...agent.policy.weights } };
  let changed = false;
  let note: string | null = null;

  if (outcome.communicationFailure || outcome.hadFailure) {
    const previousCommunication = policy.weights.communication;
    const previousRisk = policy.riskTolerance;
    policy.weights.communication = clamp(policy.weights.communication + STEP, MIN_WEIGHT, MAX_WEIGHT);
    policy.riskTolerance = clamp(policy.riskTolerance - STEP, MIN_RISK_TOLERANCE, MAX_RISK_TOLERANCE);
    policy.adaptationSteps += 1;
    if (policy.weights.communication !== previousCommunication || policy.riskTolerance !== previousRisk) {
      changed = true;
      note = `T+${outcome.atSimSeconds.toFixed(1)} s: ${outcome.communicationFailure ? "communication failure" : "failed action"} response raised communication weight ${previousCommunication.toFixed(2)} -> ${policy.weights.communication.toFixed(2)} and lowered risk tolerance ${previousRisk.toFixed(2)} -> ${policy.riskTolerance.toFixed(2)}.`;
    }
  } else if (outcome.hadSuccess) {
    const previousWeights: AgentPolicyWeights = { ...policy.weights };
    const previousRisk = policy.riskTolerance;
    policy.weights.performance = moveToward(policy.weights.performance, policy.baseWeights.performance, STEP);
    policy.weights.resilience = moveToward(policy.weights.resilience, policy.baseWeights.resilience, STEP);
    policy.weights.communication = moveToward(policy.weights.communication, policy.baseWeights.communication, STEP);
    policy.weights.resourceCost = moveToward(policy.weights.resourceCost, policy.baseWeights.resourceCost, STEP);
    policy.riskTolerance = moveToward(policy.riskTolerance, 0.55, STEP);
    if (
      policy.weights.performance !== previousWeights.performance ||
      policy.weights.resilience !== previousWeights.resilience ||
      policy.weights.communication !== previousWeights.communication ||
      policy.weights.resourceCost !== previousWeights.resourceCost ||
      policy.riskTolerance !== previousRisk
    ) {
      policy.adaptationSteps += 1;
      changed = true;
      note = `T+${outcome.atSimSeconds.toFixed(1)} s: successful action moved policy weights one bounded step toward configured baseline weights and risk tolerance toward 0.55.`;
    }
  }

  if (!changed) return { agent, changed: false, note: null };
  return {
    agent: { ...agent, policy },
    changed: true,
    note,
  };
}

export function resetPolicyAdaptation(agent: Agent): Agent {
  return {
    ...agent,
    policy: {
      ...agent.policy,
      weights: { ...agent.policy.baseWeights },
      riskTolerance: 0.55,
      adaptationSteps: 0,
    },
  };
}
