/**
 * Default mission tasks for the phase 14 autonomy workspace. Tasks use actual
 * capabilities and completion conditions evaluated from simulation state.
 */

import type { Agent, AgentTask } from "@/types/agents";
import { createAgentTask } from "./TaskManager";

export function createDefaultMissionTasks(agents: readonly Agent[], atSimSeconds: number): AgentTask[] {
  const ids = new Set(agents.map((agent) => agent.id));
  const tasks: AgentTask[] = [];
  const taskBase = {
    atSimSeconds,
    startAtSimSeconds: atSimSeconds,
  };
  tasks.push(
    createAgentTask({
      ...taskBase,
      id: "task-network-monitor",
      name: "Monitor network connectivity",
      description: "Observe the active network, identify disconnected infrastructure and bottlenecks, and complete one decision cycle.",
      requiredCapabilities: ["monitor-network"],
      priority: 4,
      deadlineSimSeconds: null,
      dependencies: [],
      resourceRequirementUnits: 2,
      completionConditions: [{ kind: "agent-completed-cycle", agentId: ids.has("agent-network") ? "agent-network" : undefined, threshold: 1 }],
    }),
  );
  tasks.push(
    createAgentTask({
      ...taskBase,
      id: "task-power-verify",
      name: "Verify satellite power reserves",
      description: "Observe satellite power reserves. The task completes only when every observed satellite is operational and above the configured power threshold.",
      requiredCapabilities: ["monitor-power"],
      priority: 4,
      deadlineSimSeconds: null,
      dependencies: [],
      resourceRequirementUnits: 3,
      completionConditions: [{ kind: "power-fraction-above", threshold: 0.35 }],
    }),
  );
  tasks.push(
    createAgentTask({
      ...taskBase,
      id: "task-demand-service",
      name: "Maintain ground demand service",
      description: "Observe ground station demand and complete when unserved demand is at or below 50 Mbps.",
      requiredCapabilities: ["detect-overload"],
      priority: 3,
      deadlineSimSeconds: null,
      dependencies: [],
      resourceRequirementUnits: 3,
      completionConditions: [{ kind: "unserved-demand-below", threshold: 50 }],
    }),
  );
  tasks.push(
    createAgentTask({
      ...taskBase,
      id: "task-sustainability-review",
      name: "Review orbital sustainability indicators",
      description: "Observe modeled orbital population and available conjunction screening results. This task does not authorize collision avoidance.",
      requiredCapabilities: ["monitor-sustainability"],
      priority: 2,
      deadlineSimSeconds: null,
      dependencies: [],
      resourceRequirementUnits: 2,
      completionConditions: [
        {
          kind: "agent-completed-cycle",
          agentId: ids.has("agent-sustainability") ? "agent-sustainability" : undefined,
          threshold: 1,
        },
      ],
    }),
  );
  tasks.push(
    createAgentTask({
      ...taskBase,
      id: "task-recover-assets",
      name: "Restore operational infrastructure",
      description: "After the network monitor completes, coordinate recovery until all modeled satellites and ground stations are operational.",
      requiredCapabilities: ["recover-infrastructure"],
      priority: 5,
      deadlineSimSeconds: atSimSeconds + 900,
      dependencies: ids.has("agent-network") ? ["task-network-monitor"] : [],
      resourceRequirementUnits: 8,
      completionConditions: [{ kind: "all-satellites-operational" }, { kind: "all-stations-operational" }],
    }),
  );
  return tasks;
}
