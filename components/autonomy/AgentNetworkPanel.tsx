"use client";

import { useAutonomyStore } from "@/store/autonomyStore";
import { AGENT_TYPE_LABELS } from "@/lib/agents/core/AgentCatalog";
import { cn } from "@/lib/utils/cn";
import { smallButtonClass } from "@/components/real-world/ui";
import {
  AGENT_TYPE_SHORT_LABELS,
  AUTONOMY_LEVEL_SHORT_LABELS,
  LIFECYCLE_COLORS,
  LIFECYCLE_GLYPHS,
  NATURAL_LIFECYCLE_LABELS,
  POLICY_TYPE_LABELS,
  agentAssignmentLabel,
  formatMetric,
  formatPercent,
  formatSimTime,
} from "./agentUi";

export function LifecycleChip({ state }: { state: keyof typeof NATURAL_LIFECYCLE_LABELS }) {
  const color = LIFECYCLE_COLORS[state];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-medium"
      style={{ borderColor: `${color}66`, color, backgroundColor: `${color}14` }}
    >
      <span aria-hidden="true">{LIFECYCLE_GLYPHS[state]}</span>
      {NATURAL_LIFECYCLE_LABELS[state]}
    </span>
  );
}

export function AgentStatusList() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const selectedAgentId = useAutonomyStore((state) => state.selectedAgentId);
  const selectAgent = useAutonomyStore((state) => state.selectAgent);
  const setActiveTab = useAutonomyStore((state) => state.setActiveTab);
  if (snapshot === null) return null;
  const sorted = [...snapshot.agents].sort((left, right) => {
    const priority = (state: string): number =>
      state === "awaiting-approval" || state === "failed" || state === "degraded" || state === "blocked"
        ? 0
        : state === "executing" || state === "coordinating" || state === "recovering"
          ? 1
          : 2;
    return priority(left.lifecycleState) - priority(right.lifecycleState) || left.id.localeCompare(right.id);
  });
  return (
    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
      {sorted.map((agent) => {
        const active = agent.id === selectedAgentId;
        return (
          <button
            key={agent.id}
            type="button"
            onClick={() => {
              selectAgent(agent.id);
              setActiveTab("network");
            }}
            className={cn(
              "flex min-w-0 flex-col gap-1 rounded border px-2 py-1.5 text-left transition-colors",
              active ? "border-accent/55 bg-accent/[0.08]" : "border-line bg-void/30 hover:border-line-strong",
            )}
          >
            <div className="flex items-start justify-between gap-1.5">
              <span className="min-w-0 truncate text-[10px] font-medium text-ink">{agent.name}</span>
              <LifecycleChip state={agent.lifecycleState} />
            </div>
            <div className="flex flex-wrap items-center gap-1 text-[8px] text-ink-faint">
              <span>{AGENT_TYPE_SHORT_LABELS[agent.type]}</span>
              <span aria-hidden="true">·</span>
              <span>{AUTONOMY_LEVEL_SHORT_LABELS[agent.autonomyLevel]}</span>
              <span aria-hidden="true">·</span>
              <span>{POLICY_TYPE_LABELS[agent.policy.type]}</span>
              {agent.paused ? <span className="text-warn">· Paused</span> : null}
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function SelectedAgentSummary({ showActions = true }: { showActions?: boolean }) {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const selectedAgentId = useAutonomyStore((state) => state.selectedAgentId);
  const setAgentPaused = useAutonomyStore((state) => state.setAgentPaused);
  const updateAutonomyLevel = useAutonomyStore((state) => state.updateAutonomyLevel);
  const setActiveTab = useAutonomyStore((state) => state.setActiveTab);
  const agent = snapshot?.agents.find((entry) => entry.id === selectedAgentId) ?? null;
  if (snapshot === null) return null;
  if (agent === null) {
    return <p className="text-[10px] text-ink-faint">Select an agent in the 3D scene or list to inspect its behavior.</p>;
  }
  const task = snapshot.tasks.find((entry) => entry.id === agent.currentTaskId) ?? null;
  const lastDecision = [...snapshot.decisions].reverse().find((decision) => decision.agentId === agent.id) ?? null;
  const pendingForAgent = snapshot.approvals.filter((approval) => approval.agentId === agent.id && approval.status === "pending");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-[12px] font-semibold text-ink">{agent.name}</h3>
            <LifecycleChip state={agent.lifecycleState} />
            {agent.paused ? <span className="rounded border border-warn/45 px-1 py-0.5 text-[8px] text-warn">Paused</span> : null}
          </div>
          <p className="mt-0.5 text-[9px] text-ink-faint">
            {AGENT_TYPE_LABELS[agent.type]} · {agentAssignmentLabel(agent)}
          </p>
          <p className="mt-0.5 text-[9px] leading-relaxed text-ink-muted">{agent.stateReason}</p>
        </div>
        {showActions ? (
          <div className="flex shrink-0 flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setAgentPaused(agent.id, !agent.paused)}
              className={smallButtonClass(agent.paused)}
              title={agent.paused ? "Resume this agent" : "Pause this agent"}
            >
              {agent.paused ? "Resume" : "Pause"}
            </button>
            <button type="button" onClick={() => setActiveTab("decisions")} className={smallButtonClass()}>
              Decisions
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-1.5 text-[9px] sm:grid-cols-3">
        <div className="rounded border border-line bg-void/30 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Autonomy level</div>
          {showActions ? (
            <select
              value={agent.autonomyLevel}
              onChange={(event) => updateAutonomyLevel(agent.id, Number(event.target.value) as 1 | 2 | 3 | 4)}
              className="mt-1 h-6 w-full rounded border border-line bg-void/60 px-1 text-[9px] text-ink outline-none focus:border-accent/60"
              aria-label="Autonomy level"
            >
              <option value={1}>L1 Monitoring</option>
              <option value={2}>L2 Recommendation</option>
              <option value={3}>L3 Supervised</option>
              <option value={4}>L4 Constrained</option>
            </select>
          ) : (
            <div className="mt-0.5 font-medium text-ink">{AUTONOMY_LEVEL_SHORT_LABELS[agent.autonomyLevel]}</div>
          )}
        </div>
        <div className="rounded border border-line bg-void/30 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Policy</div>
          <div className="mt-0.5 font-medium text-ink">{POLICY_TYPE_LABELS[agent.policy.type]}</div>
          <div className="text-[8px] text-ink-faint">
            Risk tolerance {formatMetric(agent.policy.riskTolerance)} · adapt {agent.policy.adaptationEnabled ? "on" : "off"}
          </div>
        </div>
        <div className="rounded border border-line bg-void/30 px-2 py-1.5">
          <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Current task</div>
          <div className="mt-0.5 truncate font-medium text-ink">{task?.name ?? "None"}</div>
          <div className="text-[8px] text-ink-faint">{task?.status ?? "Awaiting assignment"}</div>
        </div>
      </div>

      <div className="rounded border border-line bg-void/25 p-2">
        <div className="text-[8px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Primary objective</div>
        <div className="mt-0.5 text-[10px] font-medium text-ink">{agent.objectives[0]?.label ?? "No objective"}</div>
        <p className="text-[9px] leading-relaxed text-ink-muted">{agent.objectives[0]?.description ?? "No objective configured."}</p>
        {agent.objectives.length > 1 ? (
          <ul className="mt-1 list-disc pl-4 text-[9px] text-ink-faint">
            {agent.objectives.slice(1).map((objective) => (
              <li key={objective.id}>
                <span className="text-ink-muted">{objective.label}:</span> {objective.description}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-1.5 text-[9px]">
        <div className="rounded border border-line bg-void/30 p-2">
          <div className="mb-1 text-[8px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Internal estimate</div>
          <div className="flex justify-between gap-2 py-0.5">
            <span className="text-ink-faint">Observations</span>
            <span className="font-mono text-ink">{agent.internalState.observationCount}</span>
          </div>
          <div className="flex justify-between gap-2 py-0.5">
            <span className="text-ink-faint">Cycles run</span>
            <span className="font-mono text-ink">{agent.internalState.cyclesRun}</span>
          </div>
          <div className="flex justify-between gap-2 py-0.5">
            <span className="text-ink-faint">Est. network availability</span>
            <span className="font-mono text-ink">{formatPercent(agent.internalState.environment?.network?.networkAvailabilityFraction ?? null)}</span>
          </div>
          <div className="flex justify-between gap-2 py-0.5">
            <span className="text-ink-faint">Last observed</span>
            <span className="font-mono text-ink">{formatSimTime(agent.internalState.observedAtSimSeconds)}</span>
          </div>
        </div>
        <div className="rounded border border-line bg-void/30 p-2">
          <div className="mb-1 text-[8px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Performance</div>
          <div className="flex justify-between gap-2 py-0.5">
            <span className="text-ink-faint">Decisions</span>
            <span className="font-mono text-ink">{agent.performance.decisionsMade}</span>
          </div>
          <div className="flex justify-between gap-2 py-0.5">
            <span className="text-ink-faint">Actions executed</span>
            <span className="font-mono text-ink">{agent.performance.actionsExecuted}</span>
          </div>
          <div className="flex justify-between gap-2 py-0.5">
            <span className="text-ink-faint">Messages sent / delivered</span>
            <span className="font-mono text-ink">
              {agent.performance.messagesSent} / {agent.performance.messagesDelivered}
            </span>
          </div>
          <div className="flex justify-between gap-2 py-0.5">
            <span className="text-ink-faint">Communication failures</span>
            <span className="font-mono text-ink">{agent.internalState.communicationFailures}</span>
          </div>
          <div className="flex justify-between gap-2 py-0.5">
            <span className="text-ink-faint">Human interventions</span>
            <span className="font-mono text-ink">{agent.performance.humanInterventions}</span>
          </div>
        </div>
      </div>

      <div className="rounded border border-line bg-void/25 p-2 text-[9px]">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-[8px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Decision history</span>
          {lastDecision !== null ? (
            <button
              type="button"
              onClick={() => {
                useAutonomyStore.getState().selectDecision(lastDecision.id);
                setActiveTab("decisions");
              }}
              className="text-[9px] text-accent hover:underline"
            >
              Inspect latest
            </button>
          ) : null}
        </div>
        {lastDecision === null ? (
          <p className="text-ink-faint">No decisions recorded yet. Start the simulation and let a decision cycle run.</p>
        ) : (
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-ink-faint">{formatSimTime(lastDecision.atSimSeconds)}</span>
              <span className="text-ink">{lastDecision.selectedAction?.label ?? "No action selected"}</span>
              <span className="rounded border border-line px-1 text-[8px] text-ink-muted">{lastDecision.status}</span>
            </div>
            <p className="mt-1 leading-relaxed text-ink-muted">{lastDecision.selectionReason}</p>
            {pendingForAgent.length > 0 ? (
              <p className="mt-1 text-warn">{pendingForAgent.length} action awaiting your approval.</p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

export function AgentNetworkPanel() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  if (snapshot === null) {
    return (
      <div className="space-y-2 text-[10px] text-ink-muted">
        <p>Initializing agent runtime for the active scenario…</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold text-ink">Assigned agents</h3>
          <span className="text-[9px] text-ink-faint">{snapshot.agents.length} agents · actual runtime state</span>
        </div>
        <AgentStatusList />
      </div>
      <div className="rounded-lg border border-line bg-panel/35 p-2.5">
        <div className="mb-2 text-[8px] font-semibold uppercase tracking-[0.12em] text-ink-faint">Agent inspector</div>
        <SelectedAgentSummary />
      </div>
    </div>
  );
}
