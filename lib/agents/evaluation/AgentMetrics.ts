/**
 * Runtime summary and evaluation metrics derived only from actual agent
 * decisions, messages, tasks, approvals, and audit records.
 */

import type {
  Agent,
  AgentDecision,
  AgentMessage,
  AgentRuntimeMetrics,
  AgentRuntimeSummary,
  AgentTask,
  ApprovalRequest,
  HumanAuditEntry,
} from "@/types/agents";

export function summarizeAgentRuntime(args: {
  agents: readonly Agent[];
  tasks: readonly AgentTask[];
  decisions: readonly AgentDecision[];
  messages: readonly AgentMessage[];
  approvals: readonly ApprovalRequest[];
}): AgentRuntimeSummary {
  const { agents, tasks, decisions, messages, approvals } = args;
  const normalStates = new Set(["idle", "observing", "evaluating", "recovering"]);
  const total = agents.length;
  const completedTasks = tasks.filter((task) => task.status === "completed").length;
  return {
    totalAgents: total,
    normalAgents: agents.filter((agent) => normalStates.has(agent.lifecycleState) && !agent.paused).length,
    handlingTaskAgents: agents.filter((agent) => agent.currentTaskId !== null || agent.lifecycleState === "executing").length,
    awaitingCoordinationAgents: agents.filter((agent) => agent.lifecycleState === "coordinating" || agent.lifecycleState === "waiting").length,
    awaitingApprovalAgents: agents.filter((agent) => agent.lifecycleState === "awaiting-approval").length,
    degradedAgents: agents.filter((agent) => agent.lifecycleState === "degraded").length,
    failedAgents: agents.filter((agent) => agent.lifecycleState === "failed").length,
    blockedAgents: agents.filter((agent) => agent.lifecycleState === "blocked").length,
    pausedAgents: agents.filter((agent) => agent.paused).length,
    tasksTotal: tasks.length,
    tasksCompleted: completedTasks,
    tasksInProgress: tasks.filter((task) => task.status === "assigned" || task.status === "in-progress").length,
    tasksFailed: tasks.filter((task) => task.status === "failed").length,
    missionCompletionFraction: tasks.length === 0 ? 0 : completedTasks / tasks.length,
    pendingApprovals: approvals.filter((approval) => approval.status === "pending").length,
    decisionsRecorded: decisions.length,
    messagesDelivered: messages.filter((message) => message.deliveryStatus === "delivered").length,
    messagesFailed: messages.filter((message) => message.deliveryStatus === "failed").length,
    coordinationOverhead: messages.length,
  };
}

export function computeAgentRuntimeMetrics(args: {
  agents: readonly Agent[];
  tasks: readonly AgentTask[];
  decisions: readonly AgentDecision[];
  messages: readonly AgentMessage[];
  auditLog: readonly HumanAuditEntry[];
}): AgentRuntimeMetrics {
  const { agents, tasks, decisions, messages, auditLog } = args;
  const resolved = decisions.filter((decision) => decision.resolvedAtSimSeconds !== null);
  const responseTotal = resolved.reduce(
    (sum, decision) => sum + Math.max(0, (decision.resolvedAtSimSeconds as number) - decision.atSimSeconds),
    0,
  );
  const recoveryDecisions = decisions.filter(
    (decision) =>
      decision.status === "executed" &&
      decision.resolvedAtSimSeconds !== null &&
      decision.selectedAction !== null &&
      ["recover-satellite", "recover-ground-station", "recover-link"].includes(decision.selectedAction.actionType),
  );
  const recoveryTotal = recoveryDecisions.reduce(
    (sum, decision) => sum + Math.max(0, (decision.resolvedAtSimSeconds as number) - decision.atSimSeconds),
    0,
  );
  const executed = decisions.filter((decision) => decision.status === "executed");
  const resourceUnitsUsed = executed.reduce((sum, decision) => sum + (decision.selectedAction?.resourceCostUnits ?? 0), 0);
  const completedTasks = tasks.filter((task) => task.status === "completed").length;
  const failedTasks = tasks.filter((task) => task.status === "failed").length;
  const messagesDelivered = messages.filter((message) => message.deliveryStatus === "delivered").length;
  const communicationFailures = messages.filter((message) => message.deliveryStatus === "failed").length;
  const unauthorizedActionAttempts = agents.reduce(
    (sum, agent) => sum + agent.performance.unauthorizedAttempts,
    0,
  );
  const actionsRejected = decisions.filter((decision) => decision.status === "rejected").length;
  return {
    tasksCompleted: completedTasks,
    tasksFailed: failedTasks,
    missionCompletionRate: tasks.length === 0 ? 0 : completedTasks / tasks.length,
    averageResponseTimeSeconds: resolved.length === 0 ? null : responseTotal / resolved.length,
    averageRecoveryTimeSeconds: recoveryDecisions.length === 0 ? null : recoveryTotal / recoveryDecisions.length,
    resourceUnitsUsed,
    actionsExecuted: executed.length,
    actionsRejected,
    coordinationOverhead: messages.length,
    messagesDelivered,
    communicationFailures,
    unauthorizedActionAttempts,
    humanInterventions: auditLog.length,
  };
}

export function countAgentCoordinationLinks(agents: readonly Agent[]): Array<{ from: string; to: string }> {
  const ids = new Set(agents.map((agent) => agent.id));
  const pairs: Array<{ from: string; to: string }> = [];
  for (const agent of [...agents].sort((left, right) => left.id.localeCompare(right.id))) {
    for (const peer of [...agent.communicationPeers].sort((left, right) => left.localeCompare(right))) {
      if (!ids.has(peer) || peer === agent.id) continue;
      pairs.push({ from: agent.id, to: peer });
    }
  }
  return pairs;
}
