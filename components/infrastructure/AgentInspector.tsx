"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bot, Pause, Play, TriangleAlert } from "lucide-react";
import {
  AGENT_TASK_STATE_LABELS,
  AUTONOMY_LEVEL_LABELS,
  LIFECYCLE_COLORS,
  LIFECYCLE_GLYPHS,
  NATURAL_LIFECYCLE_LABELS,
  POLICY_TYPE_LABELS,
  agentAssignmentLabel,
  formatMetric,
  formatSimTime,
} from "@/components/autonomy/agentUi";
import { AGENT_TYPE_LABELS } from "@/lib/agents/core/AgentCatalog";
import { Collapsible } from "@/components/ui/Collapsible";
import { environmentHref } from "@/lib/navigation/environments";
import { cn } from "@/lib/utils/cn";
import { useAutonomyStore } from "@/store/autonomyStore";
import { useInterfaceStore } from "@/store/interfaceStore";

function LifecycleBadge({ state }: { state: keyof typeof NATURAL_LIFECYCLE_LABELS }) {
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

function DataRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{term}</dt>
      <dd className="text-right font-mono text-[10px] text-ink-muted">{value}</dd>
    </div>
  );
}

/**
 * Contextual autonomous-agent inspector for the Simulation environment.
 * Reads the existing autonomy runtime snapshot and invokes the same actions as
 * the Autonomous Systems workspace. When the runtime has not been initialized,
 * the user can initialize it in place or open Autonomous Systems.
 */
export function AgentInspector({ forceList = false }: { forceList?: boolean } = {}) {
  const router = useRouter();
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const selectedAgentId = useInterfaceStore((state) => state.selectedAgentId);
  const selectAgent = useInterfaceStore((state) => state.selectAgent);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const initializeRuntime = useAutonomyStore((state) => state.initializeRuntime);
  const setAgentPaused = useAutonomyStore((state) => state.setAgentPaused);
  const setAutonomyTab = useAutonomyStore((state) => state.setActiveTab);
  const selectAutonomyAgent = useAutonomyStore((state) => state.selectAgent);

  const agent = snapshot?.agents.find((entry) => entry.id === selectedAgentId) ?? null;

  useEffect(() => {
    if (selectedAgentId !== null) selectAutonomyAgent(selectedAgentId);
  }, [selectedAgentId, selectAutonomyAgent]);

  if (snapshot === null) {
    return (
      <div className="mt-2 rounded-md border border-dashed border-line px-3 py-3">
        <p className="text-[10px] leading-relaxed text-ink-faint">
          Autonomous agents are not active for this simulation yet. Initialize them to assign agents to
          the modelled satellites and ground stations, or configure them in Autonomous Systems.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => initializeRuntime()}
            className="cf-btn cf-btn-primary h-7 text-[10px]"
          >
            Initialize agents
          </button>
          <Link href={environmentHref("intelligence", "autonomy")} className="cf-btn h-7 text-[10px]">
            Open Autonomous Systems
          </Link>
        </div>
      </div>
    );
  }

  const selectAndClear = (id: string | null): void => {
    selectEntity(null);
    selectAgent(id);
    if (id !== null) selectAutonomyAgent(id);
  };

  if (agent === null || forceList) {
    const sorted = [...snapshot.agents].sort((left, right) => left.id.localeCompare(right.id));
    return (
      <div className="mt-2 space-y-1.5">
        <p className="text-[9px] leading-relaxed text-ink-faint">
          {sorted.length} {sorted.length === 1 ? "agent" : "agents"} active · sim {formatSimTime(snapshot.simTimeSeconds)}.
          Select an agent to inspect its assignment, policy, relationships, and recent decisions.
        </p>
        <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
          {sorted.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={entry.id === selectedAgentId}
              onClick={() => selectAndClear(entry.id)}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded border px-2 py-1.5 text-left transition-colors",
                entry.id === selectedAgentId
                  ? "border-accent/50 bg-accent/[0.08]"
                  : "border-line/70 bg-panel/30 hover:border-line-strong hover:bg-white/[0.03]",
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-[10px] font-medium text-ink">{entry.name}</span>
                <span className="mt-0.5 block truncate text-[9px] text-ink-faint">
                  {AGENT_TYPE_LABELS[entry.type]} · {agentAssignmentLabel(entry)}
                </span>
              </span>
              <LifecycleBadge state={entry.lifecycleState} />
            </button>
          ))}
        </div>
      </div>
    );
  }

  const task = snapshot.tasks.find((entry) => entry.id === agent.currentTaskId) ?? null;
  const assignedTasks = snapshot.tasks.filter((entry) => entry.assignedAgentId === agent.id);
  const recentDecisions = [...snapshot.decisions]
    .filter((decision) => decision.agentId === agent.id)
    .reverse()
    .slice(0, 3);
  const pendingApprovals = snapshot.approvals.filter(
    (approval) => approval.agentId === agent.id && approval.status === "pending",
  );
  const peers = agent.communicationPeers
    .map((id) => snapshot.agents.find((entry) => entry.id === id))
    .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);
  const focusAssignment = (): void => {
    if (agent.assignment.id === null) return;
    if (agent.assignment.kind === "satellite") {
      selectEntity({ kind: "satellite", id: agent.assignment.id });
    } else if (agent.assignment.kind === "ground-station") {
      selectEntity({ kind: "ground-station", id: agent.assignment.id });
    }
  };

  const openAutonomy = (tab: "network" | "decisions" | "missions"): void => {
    selectAutonomyAgent(agent.id);
    setAutonomyTab(tab);
    router.push(environmentHref("intelligence", "autonomy"));
  };

  return (
    <div className="mt-2 space-y-3" data-tutorial-id="agent-inspector">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className="truncate text-[12px] font-semibold text-ink">{agent.name}</h4>
            <LifecycleBadge state={agent.lifecycleState} />
            {agent.paused ? (
              <span className="rounded border border-warn/45 px-1 py-0.5 text-[8px] text-warn">Paused</span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[9px] text-ink-faint">
            {AGENT_TYPE_LABELS[agent.type]} · {agentAssignmentLabel(agent)}
          </p>
          <p className="mt-0.5 text-[9px] leading-relaxed text-ink-muted">{agent.stateReason}</p>
        </div>
        <button
          type="button"
          onClick={() => selectEntity(null)}
          className="shrink-0 cursor-pointer text-[10px] text-accent transition-colors hover:text-accent-strong"
        >
          Clear
        </button>
      </div>

      <section aria-label="Agent overview">
        <h5 className="text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Overview</h5>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[9px]">
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Autonomy</div>
            <div className="mt-0.5 text-[10px] font-medium text-ink">
              {AUTONOMY_LEVEL_LABELS[agent.autonomyLevel]}
            </div>
          </div>
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Current task</div>
            <div className="mt-0.5 truncate text-[10px] font-medium text-ink">
              {task === null ? "None" : task.name}
            </div>
            {task !== null ? (
              <div className="mt-0.5 text-[8px] text-ink-faint">{AGENT_TASK_STATE_LABELS[task.status]}</div>
            ) : null}
          </div>
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Decisions</div>
            <div className="mt-0.5 font-mono text-[10px] text-ink">{agent.performance.decisionsMade}</div>
          </div>
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Actions executed</div>
            <div className="mt-0.5 font-mono text-[10px] text-ink">
              {agent.performance.actionsExecuted}
              <span className="text-ink-faint"> · {agent.performance.actionsFailed} failed</span>
            </div>
          </div>
        </div>
        {pendingApprovals.length > 0 ? (
          <div className="mt-2 flex items-start gap-1.5 rounded border border-warn/35 bg-warn/[0.06] px-2 py-1.5 text-[9px] text-warn">
            <TriangleAlert aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
            <span>
              {pendingApprovals.length} pending human {pendingApprovals.length === 1 ? "approval" : "approvals"}.
              Resolve them in Autonomous Systems → Decisions.
            </span>
          </div>
        ) : null}
      </section>

      <Collapsible
        title="Technical details"
        description="Policy, constraints, capabilities, and state"
        className="border-t border-line/70 pt-2"
      >
        <dl className="mt-2 space-y-1.5 text-[10px]">
          <DataRow term="Agent ID" value={agent.id} />
          <DataRow term="Policy" value={POLICY_TYPE_LABELS[agent.policy.type]} />
          <DataRow term="Last decision" value={formatSimTime(agent.lastDecisionAtSimSeconds)} />
          <DataRow term="Last action" value={formatSimTime(agent.lastActionAtSimSeconds)} />
          <DataRow term="Max actions / cycle" value={String(agent.constraints.maxActionsPerCycle)} />
          <DataRow term="Resource budget" value={`${formatMetric(agent.constraints.resourceBudgetUnits, 1)} units`} />
          <DataRow
            term="Capabilities"
            value={agent.capabilities.length === 0 ? "None" : agent.capabilities.join(", ")}
          />
        </dl>
        {agent.objectives.length > 0 ? (
          <div className="mt-2">
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Objectives</div>
            <ul className="mt-1 space-y-0.5 text-[9px] leading-relaxed text-ink-muted">
              {agent.objectives.map((objective) => (
                <li key={objective.id}>· {objective.label}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </Collapsible>

      <Collapsible
        title="Relationships"
        description="Assignment, peers, tasks, and recent decisions"
        className="border-t border-line/70 pt-2"
      >
        <div className="mt-2 space-y-2 text-[10px]">
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Assigned infrastructure</div>
            {agent.assignment.id === null ? (
              <p className="mt-1 text-[9px] text-ink-muted">{agentAssignmentLabel(agent)}</p>
            ) : agent.assignment.kind === "satellite" || agent.assignment.kind === "ground-station" ? (
              <button
                type="button"
                onClick={focusAssignment}
                className="mt-1 inline-flex cursor-pointer items-center text-[10px] text-accent-strong hover:text-accent"
              >
                Inspect {agent.assignment.kind} {agent.assignment.id}
              </button>
            ) : (
              <p className="mt-1 font-mono text-[9px] text-ink-muted">
                {agent.assignment.kind} · {agent.assignment.id}
              </p>
            )}
          </div>
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Communication peers</div>
            {peers.length === 0 ? (
              <p className="mt-1 text-[9px] text-ink-faint">No configured peers.</p>
            ) : (
              <div className="mt-1 flex flex-wrap gap-1">
                {peers.map((peer) => (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => selectAndClear(peer.id)}
                    className="rounded border border-line px-1.5 py-0.5 text-[9px] text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
                  >
                    {peer.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Assigned tasks</div>
            {assignedTasks.length === 0 ? (
              <p className="mt-1 text-[9px] text-ink-faint">No tasks assigned.</p>
            ) : (
              <ul className="mt-1 space-y-0.5 text-[9px] text-ink-muted">
                {assignedTasks.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{entry.name}</span>
                    <span className="shrink-0 text-[8px] text-ink-faint">
                      {AGENT_TASK_STATE_LABELS[entry.status]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Recent decisions</div>
            {recentDecisions.length === 0 ? (
              <p className="mt-1 text-[9px] text-ink-faint">No decisions recorded yet.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-[9px] leading-relaxed text-ink-muted">
                {recentDecisions.map((decision) => (
                  <li key={decision.id}>
                    <span className="font-mono text-ink-faint">{formatSimTime(decision.atSimSeconds)}</span>{" "}
                    {decision.selectedAction === null ? "No action" : decision.selectedAction.actionType} ·{" "}
                    {decision.status}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Collapsible>

      <div className="flex flex-wrap gap-1.5 border-t border-line/70 pt-2.5">
        <button
          type="button"
          onClick={() => setAgentPaused(agent.id, !agent.paused)}
          className={cn("cf-btn h-7 text-[10px]", agent.paused && "cf-btn-primary")}
        >
          {agent.paused ? (
            <Play aria-hidden="true" className="h-3 w-3" />
          ) : (
            <Pause aria-hidden="true" className="h-3 w-3" />
          )}
          {agent.paused ? "Resume agent" : "Pause agent"}
        </button>
        <button type="button" onClick={() => openAutonomy("decisions")} className="cf-btn h-7 text-[10px]">
          <Bot aria-hidden="true" className="h-3 w-3" />
          Inspect decisions
        </button>
        <button type="button" onClick={() => openAutonomy("network")} className="cf-btn h-7 text-[10px]">
          Open Autonomous Systems
        </button>
      </div>
    </div>
  );
}
