import type {
  Agent,
  AgentLifecycleState,
  AgentMessageType,
  AgentPolicyType,
  AgentTaskState,
  AgentType,
  AutonomyLevel,
  PolicyComparisonRun,
} from "@/types/agents";

export const NATURAL_LIFECYCLE_LABELS: Record<AgentLifecycleState, string> = {
  idle: "Idle",
  observing: "Observing",
  evaluating: "Evaluating",
  executing: "Executing task",
  coordinating: "Coordinating",
  waiting: "Waiting",
  degraded: "Degraded",
  failed: "Failed",
  recovering: "Recovering",
  "awaiting-approval": "Awaiting approval",
  blocked: "Blocked",
};

export const LIFECYCLE_GLYPHS: Record<AgentLifecycleState, string> = {
  idle: "○",
  observing: "◎",
  evaluating: "◇",
  executing: "▶",
  coordinating: "⇄",
  waiting: "…",
  degraded: "△",
  failed: "✕",
  recovering: "↻",
  "awaiting-approval": "!",
  blocked: "⊘",
};

export const LIFECYCLE_COLORS: Record<AgentLifecycleState, string> = {
  idle: "#94a3b8",
  observing: "#38bdf8",
  evaluating: "#a78bfa",
  executing: "#34d399",
  coordinating: "#22d3ee",
  waiting: "#cbd5e1",
  degraded: "#f59e0b",
  failed: "#ef4444",
  recovering: "#60a5fa",
  "awaiting-approval": "#facc15",
  blocked: "#fb923c",
};

export const AGENT_TASK_STATE_LABELS: Record<AgentTaskState, string> = {
  pending: "Pending",
  available: "Available",
  assigned: "Assigned",
  "in-progress": "In progress",
  blocked: "Blocked",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const MESSAGE_TYPE_LABELS: Record<AgentMessageType, string> = {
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

export const AGENT_TYPE_SHORT_LABELS: Record<AgentType, string> = {
  "satellite-operations": "Satellite ops",
  "ground-station-operations": "Ground station ops",
  "network-coordination": "Network coordination",
  "mission-management": "Mission management",
  "sustainability-monitoring": "Sustainability monitoring",
  "infrastructure-recovery": "Infrastructure recovery",
};

export const POLICY_TYPE_LABELS: Record<AgentPolicyType, string> = {
  "rule-based": "Rule-based",
  "priority-based": "Priority-based",
  "utility-based": "Utility-based",
  cooperative: "Cooperative",
};

export const AUTONOMY_LEVEL_LABELS: Record<AutonomyLevel, string> = {
  1: "Level 1 — Monitoring Only",
  2: "Level 2 — Recommendation",
  3: "Level 3 — Supervised Autonomy",
  4: "Level 4 — Constrained Autonomy",
};

export const AUTONOMY_LEVEL_SHORT_LABELS: Record<AutonomyLevel, string> = {
  1: "L1 Monitoring",
  2: "L2 Recommendation",
  3: "L3 Supervised",
  4: "L4 Constrained",
};

export const AUTONOMY_LEVEL_DESCRIPTIONS: Record<AutonomyLevel, string> = {
  1: "Agents observe and report problems but cannot execute operational actions.",
  2: "Agents propose actions. A human must approve every operational action.",
  3: "Agents may execute low and moderate-risk actions automatically. High-impact and restricted actions need approval.",
  4: "Agents may execute low, moderate, and high-impact actions within configured constraints. Restricted actions always need approval and unsupported actions never execute.",
};

export function formatSimTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "—";
  const rounded = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return `T+${minutes.toString().padStart(2, "0")}:${rest.toString().padStart(2, "0")}`;
}

export function formatMetric(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? value.toString() : value.toFixed(digits);
}

export function formatPercent(fraction: number | null | undefined): string {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return "—";
  return `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
}

export function agentAssignmentLabel(agent: Agent): string {
  if (agent.assignment.id === null) {
    return agent.assignment.kind === "network"
      ? "Network-wide role"
      : agent.assignment.kind === "mission"
        ? "Mission-wide role"
        : agent.assignment.kind === "sustainability"
          ? "Orbital sustainability role"
          : "Recovery coordination role";
  }
  return `${agent.assignment.kind} ${agent.assignment.id}`;
}

/** Text formula avoids underscore, parentheses, and bracket notation per project style. */
export function utilityFormulaText(run: PolicyComparisonRun): string {
  const weights = run.metrics;
  return `Utility score U = w₁P + w₂R + w₃C − w₄K. Policy ${run.label} records ${weights.actionsExecuted} executed actions, ${weights.tasksCompleted} completed tasks, and ${formatMetric(weights.averageResponseTimeSeconds)} s average response time.`;
}

export const UTILITY_FORMULA_DISPLAY = "U = w₁P + w₂R + w₃C − w₄K";

export const UTILITY_FORMULA_LEGEND =
  "P is normalized mission performance, R is normalized resilience contribution, C is normalized communication service, K is normalized resource cost, and w₁, w₂, w₃, w₄ are configurable nonnegative weights.";
