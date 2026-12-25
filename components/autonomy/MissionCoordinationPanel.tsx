"use client";

import { useState } from "react";
import type { AgentCapability, AgentTask } from "@/types/agents";
import { AGENT_CAPABILITIES } from "@/lib/agents/core/AgentCatalog";
import { useAutonomyStore } from "@/store/autonomyStore";
import { cn } from "@/lib/utils/cn";
import { smallButtonClass, smallInputClass } from "@/components/real-world/ui";
import {
  AGENT_TASK_STATE_LABELS,
  NATURAL_LIFECYCLE_LABELS,
  formatMetric,
  formatSimTime,
} from "./agentUi";

const CAPABILITY_KEYS = [...new Set(Object.values(AGENT_CAPABILITIES).flat())] as AgentCapability[];

function capabilityLabel(capability: AgentCapability): string {
  return capability
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function PendingApprovalsPanel() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const approveDecision = useAutonomyStore((state) => state.approveDecision);
  const rejectDecision = useAutonomyStore((state) => state.rejectDecision);
  const overrideDecision = useAutonomyStore((state) => state.overrideDecision);
  const selectAgent = useAutonomyStore((state) => state.selectAgent);
  const selectDecision = useAutonomyStore((state) => state.selectDecision);
  const setActiveTab = useAutonomyStore((state) => state.setActiveTab);
  const [notes, setNotes] = useState<Record<string, string>>({});
  if (snapshot === null) return null;
  const pending = snapshot.approvals.filter((approval) => approval.status === "pending");
  if (pending.length === 0) {
    return <p className="text-[10px] text-ink-faint">No pending approvals. Agents acting automatically stay within their configured autonomy and authorization rules.</p>;
  }
  return (
    <div className="space-y-2">
      {pending.map((approval) => {
        const decision = snapshot.decisions.find((entry) => entry.id === approval.decisionId) ?? null;
        const agent = snapshot.agents.find((entry) => entry.id === approval.agentId) ?? null;
        const note = notes[approval.id] ?? "";
        return (
          <div key={approval.id} className="rounded border border-warn/40 bg-warn/[0.05] p-2">
            <div className="flex flex-wrap items-start justify-between gap-1.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-ink">{approval.actionLabel}</span>
                  <span className="rounded border border-warn/50 px-1 py-0.5 text-[8px] uppercase tracking-[0.06em] text-warn">
                    {approval.risk} risk
                  </span>
                </div>
                <div className="mt-0.5 text-[9px] text-ink-faint">
                  {agent?.name ?? approval.agentId} · {NATURAL_LIFECYCLE_LABELS[agent?.lifecycleState ?? "awaiting-approval"]} · requested {formatSimTime(approval.requestedAtSimSeconds)}
                </div>
                {decision !== null ? (
                  <p className="mt-1 text-[9px] leading-relaxed text-ink-muted">
                    Trigger: {decision.trigger}. Expected: {decision.expectedResult} Authorization: {decision.authorization?.reason ?? "No authorization record."}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (agent !== null) selectAgent(agent.id);
                  selectDecision(approval.decisionId);
                  setActiveTab("decisions");
                }}
                className={smallButtonClass()}
              >
                Inspect decision
              </button>
            </div>
            <input
              value={note}
              onChange={(event) => setNotes((current) => ({ ...current, [approval.id]: event.target.value }))}
              placeholder="Optional human note recorded in decision history"
              className={cn(smallInputClass(), "mt-1.5")}
              aria-label={`Human note for ${approval.actionLabel}`}
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => approveDecision(approval.decisionId, note.trim().length > 0 ? note.trim() : null)}
                className={cn(smallButtonClass(true), "border-signal/50 text-signal")}
              >
                Approve and execute
              </button>
              <button
                type="button"
                onClick={() => rejectDecision(approval.decisionId, note.trim().length > 0 ? note.trim() : null)}
                className={cn(smallButtonClass(), "border-danger/45 text-danger")}
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => overrideDecision(approval.decisionId, note.trim().length > 0 ? note.trim() : "Overridden by human operator.")}
                className={smallButtonClass()}
                title="Record a human override without executing the action"
              >
                Override
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TaskRow({ task, agents }: { task: AgentTask; agents: Array<{ id: string; name: string; lifecycleState: string }> }) {
  const agent = agents.find((entry) => entry.id === task.assignedAgentId) ?? null;
  return (
    <div className="rounded border border-line bg-void/25 p-2">
      <div className="flex flex-wrap items-start justify-between gap-1.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-medium text-ink">{task.name}</span>
            <span
              className={cn(
                "rounded border px-1 py-0.5 text-[8px]",
                task.status === "completed"
                  ? "border-signal/40 text-signal"
                  : task.status === "failed"
                    ? "border-danger/45 text-danger"
                    : task.status === "blocked"
                      ? "border-warn/45 text-warn"
                      : "border-line text-ink-muted",
              )}
            >
              {AGENT_TASK_STATE_LABELS[task.status]}
            </span>
          </div>
          <p className="mt-0.5 text-[9px] leading-relaxed text-ink-faint">{task.description}</p>
        </div>
        <span className="shrink-0 font-mono text-[8px] text-ink-faint">P{task.priority}</span>
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[9px]">
        <div className="flex justify-between gap-2">
          <span className="text-ink-faint">Assigned agent</span>
          <span className="truncate text-ink">{agent?.name ?? "Unassigned"}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-ink-faint">Required capability</span>
          <span className="truncate text-ink">{task.requiredCapabilities.map(capabilityLabel).join(", ")}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-ink-faint">Dependencies</span>
          <span className="truncate text-ink">{task.dependencies.length === 0 ? "None" : task.dependencies.join(", ")}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-ink-faint">Deadline</span>
          <span className="truncate font-mono text-ink">{task.deadlineSimSeconds === null ? "None" : formatSimTime(task.deadlineSimSeconds)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-ink-faint">Resources</span>
          <span className="font-mono text-ink">{formatMetric(task.resourceRequirementUnits)} units</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-ink-faint">Progress</span>
          <span className="font-mono text-ink">{Math.round(task.progress * 100)}%</span>
        </div>
      </div>
      <p className="mt-1 text-[9px] leading-relaxed text-ink-muted">{task.statusReason}</p>
      {task.executionResult !== null ? <p className="mt-0.5 rounded border border-line/70 bg-abyss/40 px-1.5 py-1 text-[9px] text-ink-muted">Result: {task.executionResult}</p> : null}
    </div>
  );
}

export function MissionCoordinationPanel() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const addTask = useAutonomyStore((state) => state.addTask);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [capability, setCapability] = useState<AgentCapability>("monitor-network");
  const [priority, setPriority] = useState(3);
  const [deadlineOffset, setDeadlineOffset] = useState("300");
  const [resourceRequirementUnits, setResourceRequirementUnits] = useState(2);
  const [dependencyTaskIds, setDependencyTaskIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  if (snapshot === null) return <p className="text-[10px] text-ink-muted">Initializing agent runtime…</p>;

  const submitTask = (): void => {
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setFormError("Task name is required.");
      return;
    }
    const parsedDeadline = deadlineOffset.trim().length === 0 ? null : Number(deadlineOffset);
    if (parsedDeadline !== null && (!Number.isFinite(parsedDeadline) || parsedDeadline <= 0)) {
      setFormError("Deadline offset must be a positive number of simulation seconds or empty.");
      return;
    }
    const result = addTask({
      name: trimmedName,
      description: description.trim(),
      capability,
      priority,
      deadlineOffsetSeconds: parsedDeadline,
      resourceRequirementUnits,
      dependencyTaskIds,
    });
    if (result.ok) {
      setName("");
      setDescription("");
      setDependencyTaskIds([]);
      setFormError(null);
    } else {
      setFormError(result.reason ?? "Task could not be created.");
    }
  };

  const pendingCount = snapshot.summary.pendingApprovals;
  return (
    <div className="space-y-3">
      <section>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold text-ink">Pending approvals</h3>
          <span className={cn("text-[9px]", pendingCount > 0 ? "text-warn" : "text-ink-faint")}>{pendingCount} awaiting human decision</span>
        </div>
        <PendingApprovalsPanel />
      </section>

      <section>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold text-ink">Mission tasks</h3>
          <span className="text-[9px] text-ink-faint">
            {snapshot.summary.tasksCompleted}/{snapshot.summary.tasksTotal} completed · {snapshot.summary.tasksFailed} failed
          </span>
        </div>
        <div className="space-y-1.5">
          {snapshot.tasks.map((task) => (
            <TaskRow key={task.id} task={task} agents={snapshot.agents} />
          ))}
        </div>
      </section>

      <section className="rounded border border-line bg-void/25 p-2">
        <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Create and assign a task</div>
        <p className="mb-1.5 text-[8px] leading-relaxed text-ink-faint">
          The task scheduler assigns this task only to an agent with the required capability and available workload. Dependencies must complete before the task becomes available. Completion is evaluated from actual state after an agent cycle.
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="col-span-2 block">
            <span className="text-[9px] text-ink-faint">Task name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Verify station demand" className={cn(smallInputClass(), "mt-0.5")} />
          </label>
          <label className="col-span-2 block">
            <span className="text-[9px] text-ink-faint">Description</span>
            <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What the task contributes to the mission" className={cn(smallInputClass(), "mt-0.5")} />
          </label>
          <label className="block">
            <span className="text-[9px] text-ink-faint">Required capability</span>
            <select value={capability} onChange={(event) => setCapability(event.target.value as AgentCapability)} className={cn(smallInputClass(), "mt-0.5")}>
              {CAPABILITY_KEYS.map((entry) => (
                <option key={entry} value={entry}>
                  {capabilityLabel(entry)}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[9px] text-ink-faint">Priority 1 to 5</span>
            <input type="number" min={1} max={5} step={1} value={priority} onChange={(event) => setPriority(Number(event.target.value))} className={cn(smallInputClass(), "mt-0.5 font-mono")} />
          </label>
          <label className="block">
            <span className="text-[9px] text-ink-faint">Deadline offset seconds</span>
            <input value={deadlineOffset} onChange={(event) => setDeadlineOffset(event.target.value)} placeholder="Empty for none" className={cn(smallInputClass(), "mt-0.5 font-mono")} />
          </label>
          <label className="block">
            <span className="text-[9px] text-ink-faint">Resource requirement units</span>
            <input type="number" min={0} step={1} value={resourceRequirementUnits} onChange={(event) => setResourceRequirementUnits(Number(event.target.value))} className={cn(smallInputClass(), "mt-0.5 font-mono")} />
          </label>
        </div>
        <div className="mt-1.5">
          <span className="text-[9px] text-ink-faint">Dependencies</span>
          <div className="mt-1 max-h-24 space-y-1 overflow-y-auto rounded border border-line bg-abyss/30 p-1.5">
            {snapshot.tasks.map((task) => (
              <label key={task.id} className="flex cursor-pointer items-center gap-1.5 text-[9px] text-ink-muted">
                <input
                  type="checkbox"
                  checked={dependencyTaskIds.includes(task.id)}
                  onChange={() =>
                    setDependencyTaskIds((current) =>
                      current.includes(task.id) ? current.filter((entry) => entry !== task.id) : [...current, task.id],
                    )
                  }
                  className="h-3.5 w-3.5 accent-accent"
                />
                <span className="truncate">{task.name}</span>
                <span className="ml-auto shrink-0 text-[8px] text-ink-faint">{AGENT_TASK_STATE_LABELS[task.status]}</span>
              </label>
            ))}
          </div>
        </div>
        {formError !== null ? <p className="mt-1 text-[9px] text-danger">{formError}</p> : null}
        <button type="button" onClick={submitTask} className={cn(smallButtonClass(true), "mt-1.5")}>
          Create task
        </button>
      </section>
    </div>
  );
}
