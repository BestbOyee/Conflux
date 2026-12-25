/**
 * Policy presets and validation for deterministic agent decision making.
 *
 * The utility policy uses the documented weighted benefit-minus-cost score
 * documented in docs/SIMULATION_MODELS.md. Weights are configurable and all
 * candidate scores are normalized to the range 0 to 1 before scoring.
 */

import type {
  AgentActionType,
  AgentPolicyConfig,
  AgentPolicyThresholds,
  AgentPolicyType,
  AgentPolicyWeights,
  AgentType,
} from "@/types/agents";

export const DEFAULT_POLICY_THRESHOLDS: AgentPolicyThresholds = Object.freeze({
  lowPowerFraction: 0.35,
  highOverloadUtilization: 0.85,
  unservedDemandThresholdMbps: 50,
  orbitalObjectThreshold: 100,
});

export const DEFAULT_POLICY_WEIGHTS: AgentPolicyWeights = Object.freeze({
  performance: 0.35,
  resilience: 0.3,
  communication: 0.25,
  resourceCost: 0.1,
});

const ACTION_PRIORITY_BY_TYPE: Record<AgentType, AgentActionType[]> = {
  "satellite-operations": [
    "request-recovery",
    "request-maintenance",
    "restore-demand",
    "reduce-nonessential-demand",
    "recommend-adjustment",
    "report-status",
  ],
  "ground-station-operations": [
    "reduce-nonessential-demand",
    "request-resources",
    "restore-demand",
    "request-maintenance",
    "report-status",
  ],
  "network-coordination": [
    "recover-link",
    "request-recovery",
    "set-allocation-policy",
    "recommend-route",
    "request-resources",
    "report-status",
  ],
  "mission-management": [
    "reassign-task",
    "request-resources",
    "recommend-adjustment",
    "report-status",
  ],
  "sustainability-monitoring": [
    "flag-sustainability-concern",
    "recommend-design-change",
    "report-status",
  ],
  "infrastructure-recovery": [
    "recover-ground-station",
    "recover-satellite",
    "recover-link",
    "request-maintenance",
    "report-status",
  ],
};

export function defaultActionPriorityForType(type: AgentType): AgentActionType[] {
  return [...ACTION_PRIORITY_BY_TYPE[type]];
}

export function createDefaultPolicy(args: {
  id: string;
  name: string;
  type: AgentPolicyType;
  agentType: AgentType;
  preset?: PolicyPresetId;
}): AgentPolicyConfig {
  const weights = weightsForPreset(args.preset ?? "balanced");
  const priority = defaultActionPriorityForType(args.agentType);
  return {
    id: args.id,
    name: args.name,
    type: args.type,
    weights: { ...weights },
    baseWeights: { ...weights },
    actionPriority: priority,
    ruleOrder: [...priority],
    thresholds: { ...DEFAULT_POLICY_THRESHOLDS },
    riskTolerance: args.preset === "resilience-first" ? 0.4 : 0.55,
    cooperationWeight: args.type === "cooperative" ? 0.25 : 0.1,
    adaptationEnabled: false,
    adaptationSteps: 0,
  };
}

export type PolicyPresetId =
  | "balanced"
  | "resource-efficiency"
  | "mission-continuity"
  | "resilience-first";

export const POLICY_PRESET_METADATA: readonly {
  id: PolicyPresetId;
  label: string;
  description: string;
  weights: AgentPolicyWeights;
}[] = [
  {
    id: "balanced",
    label: "Balanced",
    description: "Equal emphasis across mission, resilience, communication, and cost.",
    weights: { ...DEFAULT_POLICY_WEIGHTS },
  },
  {
    id: "resource-efficiency",
    label: "Resource efficiency",
    description: "Prefers low-cost reporting and demand actions and avoids expensive interventions.",
    weights: { performance: 0.25, resilience: 0.2, communication: 0.2, resourceCost: 0.35 },
  },
  {
    id: "mission-continuity",
    label: "Mission continuity",
    description: "Prioritizes service continuity and task completion.",
    weights: { performance: 0.5, resilience: 0.25, communication: 0.2, resourceCost: 0.05 },
  },
  {
    id: "resilience-first",
    label: "Resilience first",
    description: "Prioritizes recovery and restored operational infrastructure.",
    weights: { performance: 0.2, resilience: 0.5, communication: 0.2, resourceCost: 0.1 },
  },
];

export function weightsForPreset(preset: PolicyPresetId): AgentPolicyWeights {
  const found = POLICY_PRESET_METADATA.find((entry) => entry.id === preset);
  return found === undefined ? { ...DEFAULT_POLICY_WEIGHTS } : { ...found.weights };
}

export function validatePolicyWeights(weights: AgentPolicyWeights): string[] {
  const errors: string[] = [];
  for (const key of ["performance", "resilience", "communication", "resourceCost"] as const) {
    const value = weights[key];
    if (!Number.isFinite(value) || value < 0 || value > 20) {
      errors.push(`${key} weight must be finite and between 0 and 20.`);
    }
  }
  return errors;
}

export function validatePolicyThresholds(thresholds: AgentPolicyThresholds): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(thresholds.lowPowerFraction) || thresholds.lowPowerFraction < 0 || thresholds.lowPowerFraction > 1) {
    errors.push("Low power threshold must be between 0 and 1.");
  }
  if (!Number.isFinite(thresholds.highOverloadUtilization) || thresholds.highOverloadUtilization < 0 || thresholds.highOverloadUtilization > 1) {
    errors.push("Overload utilization threshold must be between 0 and 1.");
  }
  if (!Number.isFinite(thresholds.unservedDemandThresholdMbps) || thresholds.unservedDemandThresholdMbps < 0) {
    errors.push("Unserved demand threshold must be non-negative.");
  }
  if (!Number.isFinite(thresholds.orbitalObjectThreshold) || thresholds.orbitalObjectThreshold < 0) {
    errors.push("Orbital object threshold must be non-negative.");
  }
  return errors;
}

export function validatePolicyConfig(policy: AgentPolicyConfig): string[] {
  const errors = [...validatePolicyWeights(policy.weights), ...validatePolicyThresholds(policy.thresholds)];
  if (!["rule-based", "priority-based", "utility-based", "cooperative"].includes(policy.type)) {
    errors.push("Unknown policy type.");
  }
  if (!Number.isFinite(policy.riskTolerance) || policy.riskTolerance < 0 || policy.riskTolerance > 1) {
    errors.push("Risk tolerance must be between 0 and 1.");
  }
  if (!Number.isFinite(policy.cooperationWeight) || policy.cooperationWeight < 0 || policy.cooperationWeight > 1) {
    errors.push("Cooperation weight must be between 0 and 1.");
  }
  if (!Number.isInteger(policy.adaptationSteps) || policy.adaptationSteps < 0) {
    errors.push("Adaptation steps must be a non-negative integer.");
  }
  return errors;
}

export function clonePolicy(policy: AgentPolicyConfig): AgentPolicyConfig {
  return {
    ...policy,
    weights: { ...policy.weights },
    baseWeights: { ...policy.baseWeights },
    actionPriority: [...policy.actionPriority],
    ruleOrder: [...policy.ruleOrder],
    thresholds: { ...policy.thresholds },
  };
}

export function withPolicyPreset(policy: AgentPolicyConfig, preset: PolicyPresetId): AgentPolicyConfig {
  const weights = weightsForPreset(preset);
  const restored = clonePolicy(policy);
  restored.weights = { ...weights };
  restored.baseWeights = { ...weights };
  restored.adaptationSteps = 0;
  return restored;
}
