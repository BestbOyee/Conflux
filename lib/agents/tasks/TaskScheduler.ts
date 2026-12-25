/**
 * Deterministic task scheduling and assignment proposals.
 */

import type {
  Agent,
  AgentObservation,
  AgentTask,
} from "@/types/agents";
import { findDeterministicRoute, type PendingRouteState } from "@/lib/agents/communication/MessageRouter";

export interface TaskAssignmentProposal {
  taskId: string;
  agentId: string;
  missionAgentId: string;
  priority: number;
}

export function planTaskAssignments(args: {
  tasks: readonly AgentTask[];
  agents: readonly Agent[];
  observation: AgentObservation;
  pending: PendingRouteState;
  missionAgentId: string | null;
}): TaskAssignmentProposal[] {
  if (args.missionAgentId === null) return [];
  const missionAgent = args.agents.find((agent) => agent.id === args.missionAgentId);
  if (missionAgent === undefined) return [];
  const workload = new Map<string, number>();
  for (const task of args.tasks) {
    if (task.assignedAgentId !== null && (task.status === "assigned" || task.status === "in-progress")) {
      workload.set(task.assignedAgentId, (workload.get(task.assignedAgentId) ?? 0) + 1);
    }
  }
  const availableTasks = args.tasks
    .filter((task) => task.status === "available" && task.assignedAgentId === null)
    .sort((left, right) => right.priority - left.priority || left.startAtSimSeconds - right.startAtSimSeconds || left.id.localeCompare(right.id));
  const proposals: TaskAssignmentProposal[] = [];
  const reservedAgents = new Set<string>();
  for (const task of availableTasks) {
    const candidates = args.agents
      .filter(
        (agent) =>
          !reservedAgents.has(agent.id) &&
          !agent.paused &&
          agent.currentTaskId === null &&
          agent.lifecycleState !== "failed" &&
          agent.lifecycleState !== "degraded" &&
          task.requiredCapabilities.every((capability) => agent.capabilities.includes(capability)),
      )
      .sort(
        (left, right) =>
          (workload.get(left.id) ?? 0) - (workload.get(right.id) ?? 0) ||
          assignmentAffinity(task, left) - assignmentAffinity(task, right) ||
          left.id.localeCompare(right.id),
      );
    const chosen = candidates.find((agent) => {
      const route = findDeterministicRoute({
        fromAgent: missionAgent,
        toAgent: agent,
        observation: args.observation,
        reservedByLink: new Map(),
        requiredCapacityMbps: 0.05,
      });
      return route.ok;
    });
    if (chosen === undefined) continue;
    reservedAgents.add(chosen.id);
    proposals.push({
      taskId: task.id,
      agentId: chosen.id,
      missionAgentId: missionAgent.id,
      priority: task.priority,
    });
  }
  return proposals;
}

function assignmentAffinity(task: AgentTask, agent: Agent): number {
  if (task.requiredCapabilities.includes("monitor-sustainability") && agent.type === "sustainability-monitoring") return 0;
  if (task.requiredCapabilities.includes("recover-infrastructure") && agent.type === "infrastructure-recovery") return 0;
  if (task.requiredCapabilities.includes("detect-overload") && agent.type === "ground-station-operations") return 0;
  if (task.requiredCapabilities.includes("monitor-network") && agent.type === "network-coordination") return 0;
  if (task.requiredCapabilities.includes("monitor-power") && agent.type === "satellite-operations") return 0;
  return 10;
}
