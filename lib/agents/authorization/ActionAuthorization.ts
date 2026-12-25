/**
 * Centralized action classification and autonomy/approval rules.
 *
 * Effective rules:
 * - Level 1 Monitoring Only: can report and flag problems, but cannot execute
 *   operational actions even if approved.
 * - Level 2 Recommendation: low-risk reporting is automatic; moderate, high,
 *   and restricted actions need explicit human approval.
 * - Level 3 Supervised Autonomy: low and moderate actions may run automatically;
 *   high and restricted actions need approval unless the user overrides high.
 * - Level 4 Constrained Autonomy: low, moderate, and high actions may run
 *   automatically within agent constraints unless the user requires approval;
 *   restricted actions always need approval.
 * - Disabling autonomy blocks new operational execution. This is never
 *   unrestricted autonomy: restricted actions always require approval and
 *   agent constraints still filter candidates.
 */

import type {
  ActionRisk,
  AgentActionType,
  AgentCapability,
  AgentMessagePriority,
  AgentMessageType,
  AutonomyLevel,
} from "@/types/agents";

export interface AgentActionMetadata {
  actionType: AgentActionType;
  label: string;
  description: string;
  risk: ActionRisk;
  requiredCapability: AgentCapability;
  resourceCostUnits: number;
  messageType: AgentMessageType | null;
  recipientAgentType:
    | "satellite-operations"
    | "ground-station-operations"
    | "network-coordination"
    | "mission-management"
    | "sustainability-monitoring"
    | "infrastructure-recovery"
    | null;
  priority: AgentMessagePriority | null;
  targetKind: "satellite" | "ground-station" | "link" | "network" | "task" | "message" | "sustainability";
}

export const ACTION_METADATA: Record<AgentActionType, AgentActionMetadata> = {
  "report-status": {
    actionType: "report-status",
    label: "Report status",
    description: "Record and send an observed status update. Does not change infrastructure.",
    risk: "low",
    requiredCapability: "monitor-status",
    resourceCostUnits: 1,
    messageType: "STATUS_UPDATE",
    recipientAgentType: null,
    priority: "normal",
    targetKind: "message",
  },
  "flag-warning": {
    actionType: "flag-warning",
    label: "Flag warning",
    description: "Raise an operational warning for human review. Does not change infrastructure.",
    risk: "low",
    requiredCapability: "monitor-status",
    resourceCostUnits: 1,
    messageType: "FAILURE_ALERT",
    recipientAgentType: null,
    priority: "high",
    targetKind: "message",
  },
  "recommend-adjustment": {
    actionType: "recommend-adjustment",
    label: "Recommend adjustment",
    description: "Recommend an operational or design adjustment without applying it.",
    risk: "low",
    requiredCapability: "recommend-adjustment",
    resourceCostUnits: 1,
    messageType: "COORDINATION_PROPOSAL",
    recipientAgentType: null,
    priority: "normal",
    targetKind: "message",
  },
  "reduce-nonessential-demand": {
    actionType: "reduce-nonessential-demand",
    label: "Reduce nonessential demand",
    description: "Lower the general demand class on one node through the existing demand controls.",
    risk: "moderate",
    requiredCapability: "prioritize-demand",
    resourceCostUnits: 3,
    messageType: null,
    recipientAgentType: null,
    priority: null,
    targetKind: "ground-station",
  },
  "restore-demand": {
    actionType: "restore-demand",
    label: "Restore demand",
    description: "Restore previously reduced general demand after capacity recovers.",
    risk: "moderate",
    requiredCapability: "prioritize-demand",
    resourceCostUnits: 3,
    messageType: null,
    recipientAgentType: null,
    priority: null,
    targetKind: "ground-station",
  },
  "set-allocation-policy": {
    actionType: "set-allocation-policy",
    label: "Change allocation policy",
    description: "Change the operations demand allocation policy when the operations layer is active.",
    risk: "moderate",
    requiredCapability: "allocate-resources",
    resourceCostUnits: 4,
    messageType: null,
    recipientAgentType: null,
    priority: null,
    targetKind: "network",
  },
  "request-maintenance": {
    actionType: "request-maintenance",
    label: "Request maintenance",
    description: "Send a maintenance request to the recovery agent. Scheduling uses the operations layer when active.",
    risk: "moderate",
    requiredCapability: "request-maintenance",
    resourceCostUnits: 8,
    messageType: "MAINTENANCE_REQUEST",
    recipientAgentType: "infrastructure-recovery",
    priority: "high",
    targetKind: "message",
  },
  "request-recovery": {
    actionType: "request-recovery",
    label: "Request recovery",
    description: "Send a recovery request to the recovery agent for a failed asset.",
    risk: "moderate",
    requiredCapability: "coordinate-recovery",
    resourceCostUnits: 6,
    messageType: "RECOVERY_REQUEST",
    recipientAgentType: "infrastructure-recovery",
    priority: "critical",
    targetKind: "message",
  },
  "request-resources": {
    actionType: "request-resources",
    label: "Request resources",
    description: "Ask the network coordination agent for capacity or allocation support.",
    risk: "moderate",
    requiredCapability: "coordinate-recovery",
    resourceCostUnits: 4,
    messageType: "RESOURCE_REQUEST",
    recipientAgentType: "network-coordination",
    priority: "high",
    targetKind: "message",
  },
  "schedule-maintenance": {
    actionType: "schedule-maintenance",
    label: "Schedule maintenance",
    description: "Schedule a maintenance window through Operations Control when the operations layer is active.",
    risk: "moderate",
    requiredCapability: "request-maintenance",
    resourceCostUnits: 12,
    messageType: null,
    recipientAgentType: null,
    priority: null,
    targetKind: "satellite",
  },
  "recommend-route": {
    actionType: "recommend-route",
    label: "Recommend route",
    description: "Send a route recommendation to the recovery/network agents without changing the network.",
    risk: "low",
    requiredCapability: "reroute-traffic",
    resourceCostUnits: 2,
    messageType: "ROUTE_UPDATE",
    recipientAgentType: "infrastructure-recovery",
    priority: "normal",
    targetKind: "message",
  },
  "reassign-task": {
    actionType: "reassign-task",
    label: "Reassign task",
    description: "Return a blocked or stale task to the available pool for another capable agent.",
    risk: "high",
    requiredCapability: "assign-tasks",
    resourceCostUnits: 5,
    messageType: null,
    recipientAgentType: null,
    priority: null,
    targetKind: "task",
  },
  "recover-satellite": {
    actionType: "recover-satellite",
    label: "Recover satellite",
    description: "Enable or restore power to a disabled/power-depleted satellite through existing simulation events.",
    risk: "high",
    requiredCapability: "recover-infrastructure",
    resourceCostUnits: 25,
    messageType: null,
    recipientAgentType: null,
    priority: null,
    targetKind: "satellite",
  },
  "recover-ground-station": {
    actionType: "recover-ground-station",
    label: "Restore ground station",
    description: "Return a disabled ground station to operational status through the existing simulation event.",
    risk: "high",
    requiredCapability: "recover-infrastructure",
    resourceCostUnits: 20,
    messageType: null,
    recipientAgentType: null,
    priority: null,
    targetKind: "ground-station",
  },
  "recover-link": {
    actionType: "recover-link",
    label: "Restore communication link",
    description: "Restore a manually failed communication link when geometry permits.",
    risk: "high",
    requiredCapability: "recover-infrastructure",
    resourceCostUnits: 15,
    messageType: null,
    recipientAgentType: null,
    priority: null,
    targetKind: "link",
  },
  "flag-sustainability-concern": {
    actionType: "flag-sustainability-concern",
    label: "Flag sustainability concern",
    description: "Report a modeled orbital density or screening concern. Does not claim certified collision assessment.",
    risk: "low",
    requiredCapability: "monitor-sustainability",
    resourceCostUnits: 1,
    messageType: "COORDINATION_PROPOSAL",
    recipientAgentType: "mission-management",
    priority: "normal",
    targetKind: "sustainability",
  },
  "recommend-design-change": {
    actionType: "recommend-design-change",
    label: "Recommend design review",
    description: "Recommend a hypothetical orbital design review based on observed sustainability indicators.",
    risk: "low",
    requiredCapability: "recommend-sustainability",
    resourceCostUnits: 1,
    messageType: "COORDINATION_PROPOSAL",
    recipientAgentType: "mission-management",
    priority: "low",
    targetKind: "sustainability",
  },
  "apply-orbit-adjustment": {
    actionType: "apply-orbit-adjustment",
    label: "Apply orbital adjustment",
    description: "Restricted action placeholder. Orbital maneuver execution is not performed by Phase 14 agents.",
    risk: "restricted",
    requiredCapability: "recover-infrastructure",
    resourceCostUnits: 40,
    messageType: "COORDINATION_PROPOSAL",
    recipientAgentType: "mission-management",
    priority: "critical",
    targetKind: "satellite",
  },
};

export const AUTONOMY_LEVEL_LABELS: Record<AutonomyLevel, string> = {
  1: "Level 1 — Monitoring Only",
  2: "Level 2 — Recommendation",
  3: "Level 3 — Supervised Autonomy",
  4: "Level 4 — Constrained Autonomy",
};

export const AUTONOMY_LEVEL_DESCRIPTIONS: Record<AutonomyLevel, string> = {
  1: "Agents observe and report problems but cannot execute operational actions.",
  2: "Agents propose actions. The user must approve each operational action.",
  3: "Agents automatically execute low and moderate actions. High-impact actions need approval.",
  4: "Agents execute low, moderate, and high actions inside configured constraints unless approval is required. Restricted actions always need approval.",
};

export const RISK_LABELS: Record<ActionRisk, string> = {
  low: "Low risk",
  moderate: "Moderate risk",
  high: "High impact",
  restricted: "Restricted",
};

export interface AuthorizationInput {
  level: AutonomyLevel;
  risk: ActionRisk;
  autonomyEnabled: boolean;
  approvalRequirements: Partial<Record<ActionRisk, boolean>>;
  actionType?: AgentActionType;
  constraintsAllowed?: boolean;
}

export interface AuthorizationResult {
  level: AutonomyLevel;
  risk: ActionRisk;
  requiresApproval: boolean;
  allowedToExecute: boolean;
  reason: string;
}

export function requiresHumanApproval(
  level: AutonomyLevel,
  risk: ActionRisk,
  approvalRequirements: Partial<Record<ActionRisk, boolean>>,
): boolean {
  if (risk === "restricted") return true;
  if (approvalRequirements[risk] === true) return true;
  if (level === 1) return false;
  if (risk === "low") return approvalRequirements.low === true;
  if (level === 2) return true;
  if (level === 3) return risk === "high";
  if (level === 4) return false;
  return false;
}

export function evaluateActionAuthorization(input: AuthorizationInput): AuthorizationResult {
  if (!input.autonomyEnabled) {
    return {
      level: input.level,
      risk: input.risk,
      requiresApproval: false,
      allowedToExecute: false,
      reason: "Autonomy is disabled. The action cannot execute.",
    };
  }
  if (input.constraintsAllowed === false) {
    return {
      level: input.level,
      risk: input.risk,
      requiresApproval: requiresHumanApproval(input.level, input.risk, input.approvalRequirements),
      allowedToExecute: false,
      reason: "The action violates the agent's configured constraints.",
    };
  }
  if (input.level === 1 && input.risk !== "low") {
    return {
      level: input.level,
      risk: input.risk,
      requiresApproval: false,
      allowedToExecute: false,
      reason: "Level 1 Monitoring Only cannot execute operational actions.",
    };
  }
  if (input.actionType === "apply-orbit-adjustment") {
    return {
      level: input.level,
      risk: input.risk,
      requiresApproval: true,
      allowedToExecute: false,
      reason: "Orbital maneuver execution is restricted and not supported by Phase 14 agents. Human approval cannot execute this action.",
    };
  }
  const requiresApproval = requiresHumanApproval(input.level, input.risk, input.approvalRequirements);
  if (requiresApproval) {
    return {
      level: input.level,
      risk: input.risk,
      requiresApproval: true,
      allowedToExecute: false,
      reason: `Action risk ${input.risk} requires human approval at autonomy level ${input.level} or by configured rule.`,
    };
  }
  return {
    level: input.level,
    risk: input.risk,
    requiresApproval: false,
    allowedToExecute: true,
    reason: `Action risk ${input.risk} is automatically allowed at autonomy level ${input.level} within configured constraints.`,
  };
}

export function validateApprovalRequirements(
  requirements: Partial<Record<ActionRisk, boolean>>,
): Partial<Record<ActionRisk, boolean>> {
  const sanitized: Partial<Record<ActionRisk, boolean>> = {};
  for (const risk of ["low", "moderate", "high"] as const) {
    if (typeof requirements[risk] === "boolean") sanitized[risk] = requirements[risk];
  }
  // Restricted always requires approval and is not configurable.
  return sanitized;
}
