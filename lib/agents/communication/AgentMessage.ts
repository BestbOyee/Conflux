/**
 * Typed agent message construction and presentation metadata.
 */

import type {
  AgentMessage,
  AgentMessagePriority,
  AgentMessageType,
} from "@/types/agents";
import type { NetworkNodeRef } from "@/types/network";

export const AGENT_MESSAGE_TYPE_LABELS: Record<AgentMessageType, string> = {
  STATUS_UPDATE: "Status update",
  RESOURCE_REQUEST: "Resource request",
  RESOURCE_ALLOCATION: "Resource allocation",
  FAILURE_ALERT: "Failure alert",
  MAINTENANCE_REQUEST: "Maintenance request",
  MISSION_ASSIGNMENT: "Mission assignment",
  ROUTE_REQUEST: "Route request",
  ROUTE_UPDATE: "Route update",
  RECOVERY_REQUEST: "Recovery request",
  TASK_COMPLETED: "Task completed",
  COORDINATION_PROPOSAL: "Coordination proposal",
};

export const AGENT_MESSAGE_PRIORITY_ORDER: readonly AgentMessagePriority[] = [
  "critical",
  "high",
  "normal",
  "low",
];

export function messagePriorityRank(priority: AgentMessagePriority): number {
  return 4 - AGENT_MESSAGE_PRIORITY_ORDER.indexOf(priority);
}

export function createAgentMessage(input: {
  id: string;
  senderAgentId: string;
  recipientAgentIds: string[];
  type: AgentMessageType;
  atSimSeconds: number;
  priority: AgentMessagePriority;
  payload: Record<string, unknown>;
  requiredCapacityMbps?: number;
}): AgentMessage {
  const recipients = [...new Set(input.recipientAgentIds)].sort((left, right) => left.localeCompare(right));
  if (recipients.length === 0) throw new RangeError("Agent message requires at least one recipient.");
  if (input.id.trim().length === 0) throw new RangeError("Agent message id is required.");
  const requiredCapacity = input.requiredCapacityMbps ?? 0.05;
  if (!Number.isFinite(requiredCapacity) || requiredCapacity < 0) {
    throw new RangeError("Message required capacity must be non-negative.");
  }
  return {
    id: input.id,
    senderAgentId: input.senderAgentId,
    recipientAgentIds: recipients,
    type: input.type,
    atSimSeconds: input.atSimSeconds,
    priority: input.priority,
    payload: { ...input.payload },
    requiredCapacityMbps: requiredCapacity,
    deliveryStatus: "queued",
    deliveryAtSimSeconds: null,
    deliveredAtSimSeconds: null,
    failureReason: null,
    routeNodeIds: [],
    routeLinkIds: [],
  };
}

export function nodeAnchorKey(node: NetworkNodeRef): string {
  return `${node.kind}:${node.id}`;
}
