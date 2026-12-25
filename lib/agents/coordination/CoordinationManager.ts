/**
 * Message processing and agent state updates for coordination.
 * Delivered messages are applied once per recipient; duplicate ids and already
 * processed ids are ignored.
 */

import type { Agent, AgentMessage } from "@/types/agents";

export function applyDeliveredMessageToAgents(
  agents: readonly Agent[],
  messages: readonly AgentMessage[],
  atSimSeconds: number,
): Agent[] {
  const deliveredByRecipient = new Map<string, AgentMessage[]>();
  for (const message of messages) {
    if (message.deliveryStatus !== "delivered") continue;
    for (const recipient of message.recipientAgentIds) {
      const list = deliveredByRecipient.get(recipient) ?? [];
      list.push(message);
      deliveredByRecipient.set(recipient, list);
    }
  }
  return agents.map((agent) => {
    const incoming = deliveredByRecipient.get(agent.id) ?? [];
    const unprocessed = incoming
      .filter((message) => !agent.internalState.processedMessageIds.includes(message.id))
      .sort((left, right) => left.atSimSeconds - right.atSimSeconds || left.id.localeCompare(right.id));
    if (unprocessed.length === 0) return agent;
    const processed = [...agent.internalState.processedMessageIds, ...unprocessed.map((message) => message.id)];
    return {
      ...agent,
      internalState: {
        ...agent.internalState,
        processedMessageIds: processed,
        observationCount: agent.internalState.observationCount,
        observedAtSimSeconds: atSimSeconds,
      },
    };
  });
}

export function incomingMessageTypesForAgent(
  agent: Agent,
  messages: readonly AgentMessage[],
): string[] {
  return [
    ...new Set(
      messages
        .filter(
          (message) =>
            message.deliveryStatus === "delivered" &&
            message.recipientAgentIds.includes(agent.id) &&
            agent.internalState.processedMessageIds.includes(message.id),
        )
        .map((message) => message.type),
    ),
  ];
}

export function accountCommunicationFailures(
  agents: readonly Agent[],
  failedMessages: readonly AgentMessage[],
  atSimSeconds: number,
): Agent[] {
  if (failedMessages.length === 0) return [...agents];
  const failedByAgent = new Map<string, AgentMessage[]>();
  for (const message of failedMessages) {
    for (const agentId of [message.senderAgentId, ...message.recipientAgentIds]) {
      const list = failedByAgent.get(agentId) ?? [];
      list.push(message);
      failedByAgent.set(agentId, list);
    }
  }
  return agents.map((agent) => {
    const failed = failedByAgent.get(agent.id);
    if (failed === undefined || failed.length === 0) return agent;
    const count = failed.length;
    return {
      ...agent,
      internalState: {
        ...agent.internalState,
        communicationFailures: agent.internalState.communicationFailures + count,
        consecutiveCommunicationFailures: agent.internalState.consecutiveCommunicationFailures + count,
        lastCommunicationFailureAtSimSeconds: atSimSeconds,
      },
      performance: {
        ...agent.performance,
        messagesFailed: agent.performance.messagesFailed + count,
      },
    };
  });
}

export function accountDeliveredMessages(
  agents: readonly Agent[],
  deliveredMessages: readonly AgentMessage[],
): Agent[] {
  if (deliveredMessages.length === 0) return [...agents];
  const deliveredBySender = new Map<string, number>();
  for (const message of deliveredMessages) {
    deliveredBySender.set(message.senderAgentId, (deliveredBySender.get(message.senderAgentId) ?? 0) + 1);
  }
  return agents.map((agent) => {
    const count = deliveredBySender.get(agent.id) ?? 0;
    if (count === 0) return agent;
    return {
      ...agent,
      performance: {
        ...agent.performance,
        messagesDelivered: agent.performance.messagesDelivered + count,
      },
      internalState: {
        ...agent.internalState,
        consecutiveCommunicationFailures: 0,
      },
    };
  });
}
