/**
 * Approval requests and human override audit records.
 */

import type {
  AgentDecision,
  ApprovalRequest,
  HumanAuditEntry,
} from "@/types/agents";

export function createApprovalRequest(args: {
  id: string;
  decision: AgentDecision;
  requestedAtSimSeconds: number;
}): ApprovalRequest {
  if (args.decision.selectedAction === null) {
    throw new RangeError("Cannot request approval without a selected action.");
  }
  return {
    id: args.id,
    decisionId: args.decision.id,
    agentId: args.decision.agentId,
    actionLabel: args.decision.selectedAction.label,
    actionType: args.decision.selectedAction.actionType,
    risk: args.decision.selectedAction.risk,
    requestedAtSimSeconds: args.requestedAtSimSeconds,
    status: "pending",
    resolvedAtSimSeconds: null,
    resolvedBy: null,
    note: null,
  };
}

export function createAuditEntry(args: {
  id: string;
  atSimSeconds: number;
  kind: HumanAuditEntry["kind"];
  agentId: string | null;
  decisionId: string | null;
  summary: string;
}): HumanAuditEntry {
  return { ...args };
}

export function resolveApproval(
  request: ApprovalRequest,
  resolution: "approved" | "rejected",
  atSimSeconds: number,
  note: string | null,
): ApprovalRequest {
  if (request.status !== "pending") {
    throw new RangeError(`Approval request ${request.id} was already resolved.`);
  }
  if (!Number.isFinite(atSimSeconds) || atSimSeconds < request.requestedAtSimSeconds) {
    throw new RangeError("Approval resolution time cannot be before the request time.");
  }
  return {
    ...request,
    status: resolution,
    resolvedAtSimSeconds: atSimSeconds,
    resolvedBy: "human",
    note: note === null || note.trim().length === 0 ? null : note.trim(),
  };
}
