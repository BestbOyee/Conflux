/**
 * Agent task validation, assignment, dependency enforcement, and completion
 * evaluation from actual observation/runtime evidence.
 */

import type {
  Agent,
  AgentMessage,
  AgentObservation,
  AgentTask,
  AgentTaskCondition,
} from "@/types/agents";

const ALLOWED_TASK_STATUS_TRANSITIONS: Readonly<Record<AgentTask["status"], readonly AgentTask["status"][]>> = {
  pending: ["available", "blocked", "cancelled", "failed"],
  available: ["assigned", "blocked", "pending", "cancelled", "failed", "completed"],
  assigned: ["in-progress", "available", "blocked", "completed", "failed", "cancelled"],
  "in-progress": ["available", "blocked", "completed", "failed", "cancelled"],
  blocked: ["available", "pending", "cancelled", "failed"],
  completed: [],
  failed: [],
  cancelled: [],
};

export function canTransitionTask(from: AgentTask["status"], to: AgentTask["status"]): boolean {
  return from === to || ALLOWED_TASK_STATUS_TRANSITIONS[from].includes(to);
}

export function transitionTask(task: AgentTask, to: AgentTask["status"], reason: string, atSimSeconds: number): AgentTask {
  if (!canTransitionTask(task.status, to)) {
    throw new RangeError(`Invalid task transition for ${task.id}: ${task.status} -> ${to}.`);
  }
  if (task.status === to) return { ...task, statusReason: reason };
  return {
    ...task,
    status: to,
    statusReason: reason,
    assignedAgentId: to === "available" || to === "blocked" || to === "pending" ? null : task.assignedAgentId,
    completedAtSimSeconds:
      to === "completed" || to === "failed" || to === "cancelled" ? atSimSeconds : task.completedAtSimSeconds,
  };
}

export interface CreateAgentTaskInput {
  id: string;
  name: string;
  description: string;
  requiredCapabilities: AgentTask["requiredCapabilities"];
  priority: number;
  startAtSimSeconds: number;
  deadlineSimSeconds: number | null;
  dependencies: string[];
  resourceRequirementUnits: number;
  completionConditions: AgentTaskCondition[];
  failureConditions?: AgentTaskCondition[];
  atSimSeconds: number;
}

export function createAgentTask(input: CreateAgentTaskInput): AgentTask {
  if (input.id.trim().length === 0) throw new RangeError("Task id is required.");
  if (input.name.trim().length === 0) throw new RangeError("Task name is required.");
  if (!Number.isInteger(input.priority) || input.priority < 1 || input.priority > 5) {
    throw new RangeError("Task priority must be an integer between 1 and 5.");
  }
  if (!Number.isFinite(input.startAtSimSeconds)) throw new RangeError("Task start time must be finite.");
  if (input.deadlineSimSeconds !== null && (!Number.isFinite(input.deadlineSimSeconds) || input.deadlineSimSeconds <= input.startAtSimSeconds)) {
    throw new RangeError("Task deadline must be after its start time.");
  }
  if (!Number.isFinite(input.resourceRequirementUnits) || input.resourceRequirementUnits < 0) {
    throw new RangeError("Task resource requirement must be non-negative.");
  }
  if (input.completionConditions.length === 0) {
    throw new RangeError("Task requires at least one completion condition.");
  }
  return {
    id: input.id,
    name: input.name,
    description: input.description,
    requiredCapabilities: [...new Set(input.requiredCapabilities)],
    priority: input.priority,
    status: "pending",
    assignedAgentId: null,
    startAtSimSeconds: input.startAtSimSeconds,
    deadlineSimSeconds: input.deadlineSimSeconds,
    dependencies: [...new Set(input.dependencies)],
    resourceRequirementUnits: input.resourceRequirementUnits,
    completionConditions: input.completionConditions.map((condition) => ({ ...condition })),
    failureConditions: (input.failureConditions ?? []).map((condition) => ({ ...condition })),
    statusReason: "Created pending dependency and start checks.",
    progress: 0,
    executionResult: null,
    createdAtSimSeconds: input.atSimSeconds,
    completedAtSimSeconds: null,
    completionMessageSent: false,
  };
}

export interface TaskEvaluationContext {
  observation: AgentObservation;
  agents: readonly Agent[];
  tasks: readonly AgentTask[];
  decisions: readonly import("@/types/agents").AgentDecision[];
  messages: readonly AgentMessage[];
}

export function evaluateTaskCondition(
  condition: AgentTaskCondition,
  context: TaskEvaluationContext,
  task: AgentTask,
): boolean {
  const now = context.observation.simTimeSeconds;
  switch (condition.kind) {
    case "manual":
      return task.progress >= 1;
    case "agent-completed-cycle": {
      const agentId = condition.agentId ?? task.assignedAgentId;
      const agent = context.agents.find((entry) => entry.id === agentId);
      if (agent === undefined) return false;
      const requiredCycles = condition.threshold ?? 1;
      return agent.internalState.cyclesRun >= requiredCycles;
    }
    case "power-fraction-above": {
      const threshold = condition.threshold ?? 0.35;
      if (condition.targetId !== undefined) {
        const satellite = context.observation.satellites.find((entry) => entry.id === condition.targetId);
        return satellite !== undefined && satellite.status !== "offline" && satellite.powerFraction >= threshold;
      }
      const satellites = context.observation.satellites;
      return satellites.length > 0 && satellites.every((satellite) => satellite.status !== "offline" && satellite.powerFraction >= threshold);
    }
    case "unserved-demand-below":
      return context.observation.connectivity.unservedDemandMbps <= (condition.threshold ?? 50);
    case "all-satellites-operational":
      return (
        context.observation.connectivity.totalSatellites > 0 &&
        context.observation.connectivity.operationalSatellites === context.observation.connectivity.totalSatellites
      );
    case "all-stations-operational":
      return (
        context.observation.connectivity.totalGroundStations > 0 &&
        context.observation.connectivity.operationalGroundStations === context.observation.connectivity.totalGroundStations
      );
    case "decision-executed": {
      const decision = condition.decisionId
        ? context.decisions.find((entry) => entry.id === condition.decisionId)
        : [...context.decisions]
            .reverse()
            .find((entry) => entry.agentId === (condition.agentId ?? task.assignedAgentId) && entry.status === "executed");
      if (decision === undefined) return false;
      if (condition.actionType !== undefined && decision.selectedAction?.actionType !== condition.actionType) return false;
      return decision.status === "executed" && decision.atSimSeconds <= now;
    }
    case "message-delivered": {
      const message = condition.messageId
        ? context.messages.find((entry) => entry.id === condition.messageId)
        : context.messages.find((entry) => entry.deliveryStatus === "delivered" && entry.senderAgentId === (condition.agentId ?? task.assignedAgentId));
      return message !== undefined && message.deliveryStatus === "delivered";
    }
  }
}

export function completionConditionsMet(task: AgentTask, context: TaskEvaluationContext): boolean {
  return task.completionConditions.every((condition) => evaluateTaskCondition(condition, context, task));
}

export function failureConditionsMet(task: AgentTask, context: TaskEvaluationContext): boolean {
  return task.failureConditions.some((condition) => evaluateTaskCondition(condition, context, task));
}

/** Assign a task to an agent only when capability and availability checks pass. */
export function assignTask(
  task: AgentTask,
  agent: Agent,
  atSimSeconds: number,
): { task: AgentTask; assigned: boolean; reason: string | null } {
  if (task.status !== "available") {
    return { task, assigned: false, reason: `Task ${task.id} is ${task.status}, not available.` };
  }
  if (agent.paused) return { task, assigned: false, reason: `Agent ${agent.id} is paused.` };
  if (agent.lifecycleState === "failed" || agent.lifecycleState === "degraded") {
    return { task, assigned: false, reason: `Agent ${agent.id} is not available for assignment.` };
  }
  const missing = task.requiredCapabilities.filter((capability) => !agent.capabilities.includes(capability));
  if (missing.length > 0) {
    return { task, assigned: false, reason: `Agent ${agent.id} lacks required capabilities: ${missing.join(", ")}.` };
  }
  if (agent.currentTaskId !== null) {
    return { task, assigned: false, reason: `Agent ${agent.id} already has an active task.` };
  }
  const updated = transitionTask(task, "assigned", `Assigned to ${agent.name}.`, atSimSeconds);
  return { task: { ...updated, assignedAgentId: agent.id }, assigned: true, reason: null };
}

export function unassignTask(task: AgentTask, atSimSeconds: number, reason: string): AgentTask {
  if (task.status !== "assigned" && task.status !== "in-progress") return task;
  return transitionTask(task, "available", reason, atSimSeconds);
}

export function refreshTaskStates(
  tasks: readonly AgentTask[],
  context: TaskEvaluationContext,
): AgentTask[] {
  const now = context.observation.simTimeSeconds;
  // Iterate in dependency order; repeat until stable so a completed dependency
  // makes a waiting task available in the same cycle.
  let working = tasks.map((task) => ({ ...task, dependencies: [...task.dependencies], completionConditions: [...task.completionConditions], failureConditions: [...task.failureConditions] }));
  for (let pass = 0; pass < working.length + 1; pass += 1) {
    const snapshot = working.map((task) => ({ ...task }));
    let changed = false;
    working = working.map((task) => {
      if (task.status === "completed" || task.status === "failed" || task.status === "cancelled") return task;
      const deps = task.dependencies.map((id) => snapshot.find((entry) => entry.id === id));
      const depsComplete = deps.every((dep) => dep !== undefined && dep.status === "completed");
      const blockers = deps
        .map((dep, index) => (dep === undefined ? `${task.dependencies[index]} missing` : dep.status === "completed" ? null : `${dep.id} is ${dep.status}`))
        .filter((entry): entry is string => entry !== null);

      // Completion and failure conditions evaluate from actual state.
      const completion = completionConditionsMet(task, context);
      const failure = failureConditionsMet(task, context);
      const overdue = task.deadlineSimSeconds !== null && now > task.deadlineSimSeconds;
      let next = task;
      if ((task.status === "assigned" || task.status === "in-progress" || task.status === "available") && completion && depsComplete) {
        next = {
          ...task,
          status: "completed",
          statusReason: "Completion conditions satisfied by actual simulation state.",
          progress: 1,
          executionResult: "Task completed from measured conditions.",
          completedAtSimSeconds: now,
        };
      } else if (failure || (overdue && task.status !== "pending" && task.status !== "blocked")) {
        next = {
          ...task,
          status: "failed",
          statusReason: failure ? "Failure condition met by actual simulation state." : "Deadline passed before completion.",
          executionResult: failure ? "Task failed its configured failure condition." : "Task missed its simulation deadline.",
          completedAtSimSeconds: now,
        };
      } else if (!depsComplete) {
        if (task.status !== "blocked" && canTransitionTask(task.status, "blocked")) {
          next = transitionTask(task, "blocked", `Blocked by dependencies: ${blockers.join(", ")}.`, now);
          next = { ...next, assignedAgentId: task.status === "assigned" || task.status === "in-progress" ? task.assignedAgentId : null };
        }
      } else if (task.status === "blocked" || task.status === "pending") {
        if (now + 1e-9 >= task.startAtSimSeconds && depsComplete && canTransitionTask(task.status, "available")) {
          next = transitionTask(task, "available", "Dependencies and start conditions satisfied.", now);
        }
      } else if (task.status === "assigned" && task.assignedAgentId !== null) {
        const assignedAgent = context.agents.find((entry) => entry.id === task.assignedAgentId);
        if (assignedAgent === undefined || assignedAgent.lifecycleState === "failed") {
          next = transitionTask(task, "available", "Assigned agent is no longer available.", now);
        } else if (assignedAgent.currentTaskId === task.id) {
          // Task is in progress while the assigned agent owns it.
          if (canTransitionTask(task.status, "in-progress")) {
            next = transitionTask(task, "in-progress", `In progress with ${assignedAgent.name}.`, now);
          }
        }
      }
      if (next.status !== task.status || next.statusReason !== task.statusReason) changed = true;
      return next;
    });
    if (!changed) break;
  }
  return working;
}

export function evaluateTaskSetCompletion(tasks: readonly AgentTask[]): {
  completed: number;
  failed: number;
  total: number;
  fraction: number;
} {
  const total = tasks.length;
  const completed = tasks.filter((task) => task.status === "completed").length;
  const failed = tasks.filter((task) => task.status === "failed").length;
  return { completed, failed, total, fraction: total === 0 ? 0 : completed / total };
}

export function cancelTask(task: AgentTask, atSimSeconds: number, reason: string): AgentTask {
  return transitionTask(task, "cancelled", reason, atSimSeconds);
}
