"use client";

import { useMemo, useState } from "react";
import type { Agent, AgentDecision } from "@/types/agents";
import { useAutonomyStore } from "@/store/autonomyStore";
import { cn } from "@/lib/utils/cn";
import { smallButtonClass, smallInputClass } from "@/components/real-world/ui";
import {
  LIFECYCLE_COLORS,
  LIFECYCLE_GLYPHS,
  NATURAL_LIFECYCLE_LABELS,
  formatMetric,
  formatSimTime,
} from "./agentUi";

function shortName(agent: Agent): string {
  const pieces = agent.name.split(" ");
  if (pieces.length <= 2) return agent.name;
  return `${pieces[0]} ${pieces[1]}`;
}

function CoordinationGraph() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const selectedAgentId = useAutonomyStore((state) => state.selectedAgentId);
  const selectAgent = useAutonomyStore((state) => state.selectAgent);
  const graph = useMemo(() => {
    if (snapshot === null) return null;
    const agents = [...snapshot.agents].sort((left, right) => left.id.localeCompare(right.id));
    const width = 420;
    const height = 320;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(125, Math.max(85, agents.length * 11));
    const positions = new Map<string, { x: number; y: number }>();
    agents.forEach((agent, index) => {
      const angle = (Math.PI * 2 * index) / Math.max(1, agents.length) - Math.PI / 2;
      positions.set(agent.id, { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
    });
    const peerEdges: Array<{ id: string; from: string; to: string }> = [];
    const seenPeers = new Set<string>();
    for (const agent of agents) {
      for (const peer of agent.communicationPeers) {
        if (!positions.has(peer)) continue;
        const key = [agent.id, peer].sort().join("|");
        if (seenPeers.has(key)) continue;
        seenPeers.add(key);
        peerEdges.push({ id: key, from: agent.id, to: peer });
      }
    }
    const messageEdges: Array<{ id: string; from: string; to: string; status: string; type: string }> = [];
    for (const message of snapshot.messages.slice(-24)) {
      if (!positions.has(message.senderAgentId)) continue;
      for (const recipientAgentId of message.recipientAgentIds) {
        if (!positions.has(recipientAgentId)) continue;
        messageEdges.push({
          id: `${message.id}:${recipientAgentId}`,
          from: message.senderAgentId,
          to: recipientAgentId,
          status: message.deliveryStatus,
          type: message.type,
        });
      }
    }
    const taskEdges: Array<{ id: string; from: string; to: string }> = [];
    const taskById = new Map(snapshot.tasks.map((task) => [task.id, task]));
    for (const task of snapshot.tasks) {
      if (task.assignedAgentId === null) continue;
      for (const dependencyId of task.dependencies) {
        const dependency = taskById.get(dependencyId);
        if (dependency?.assignedAgentId === null || dependency?.assignedAgentId === undefined) continue;
        if (dependency.assignedAgentId === task.assignedAgentId) continue;
        if (!positions.has(dependency.assignedAgentId) || !positions.has(task.assignedAgentId)) continue;
        taskEdges.push({ id: `${dependencyId}->${task.id}`, from: dependency.assignedAgentId, to: task.assignedAgentId });
      }
    }
    return { width, height, agents, positions, peerEdges, messageEdges, taskEdges };
  }, [snapshot]);
  if (graph === null) return null;
  const arrow = (from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number } => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    return { x: to.x - (dx / length) * 15, y: to.y - (dy / length) * 15 };
  };
  return (
    <div className="rounded border border-line bg-abyss/40 p-1.5">
      <svg viewBox={`0 0 ${graph.width} ${graph.height}`} className="h-auto w-full" role="img" aria-label="Coordination graph of agents, configured peers, recent messages, and task dependencies">
        <defs>
          <marker id="agent-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#22d3ee" />
          </marker>
        </defs>
        {graph.peerEdges.map((edge) => {
          const from = graph.positions.get(edge.from);
          const to = graph.positions.get(edge.to);
          if (from === undefined || to === undefined) return null;
          return <line key={`peer-${edge.id}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#64748b" strokeWidth={0.7} opacity={0.22} />;
        })}
        {graph.taskEdges.map((edge) => {
          const from = graph.positions.get(edge.from);
          const to = graph.positions.get(edge.to);
          if (from === undefined || to === undefined) return null;
          return (
            <line key={`task-${edge.id}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#fb923c" strokeWidth={1.4} strokeDasharray="5 3" opacity={0.75}>
              <title>Task dependency: {edge.id}</title>
            </line>
          );
        })}
        {graph.messageEdges.map((edge) => {
          const from = graph.positions.get(edge.from);
          const to = graph.positions.get(edge.to);
          if (from === undefined || to === undefined) return null;
          const end = arrow(from, to);
          const color = edge.status === "failed" || edge.status === "dropped" ? "#ef4444" : edge.status === "queued" ? "#facc15" : "#22d3ee";
          return (
            <line
              key={`msg-${edge.id}`}
              x1={from.x}
              y1={from.y}
              x2={end.x}
              y2={end.y}
              stroke={color}
              strokeWidth={edge.status === "queued" ? 1.8 : 1.2}
              strokeDasharray={edge.status === "queued" ? "3 2" : undefined}
              opacity={0.85}
              markerEnd="url(#agent-arrow)"
            >
              <title>{`${edge.type} · ${edge.status}`}</title>
            </line>
          );
        })}
        {graph.agents.map((agent) => {
          const pos = graph.positions.get(agent.id);
          if (pos === undefined) return null;
          const selected = agent.id === selectedAgentId;
          const color = LIFECYCLE_COLORS[agent.lifecycleState];
          const isAlert = ["awaiting-approval", "blocked", "degraded", "failed"].includes(agent.lifecycleState);
          return (
            <g
              key={agent.id}
              role="button"
              tabIndex={0}
              onClick={() => selectAgent(agent.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  selectAgent(agent.id);
                }
              }}
              className="cursor-pointer outline-none"
            >
              <title>{`${agent.name} · ${NATURAL_LIFECYCLE_LABELS[agent.lifecycleState]} · ${agent.assignment.kind}`}</title>
              {(selected || isAlert) ? <circle cx={pos.x} cy={pos.y} r={16} fill="none" stroke={selected ? "#ffffff" : color} strokeWidth={selected ? 2 : 1.2} opacity={0.9} strokeDasharray={isAlert ? "3 2" : undefined} /> : null}
              <circle cx={pos.x} cy={pos.y} r={10.5} fill="#0b1220" stroke={color} strokeWidth={1.8} />
              <text x={pos.x} y={pos.y + 3.5} textAnchor="middle" fontSize="9" fill={color} aria-hidden="true">
                {LIFECYCLE_GLYPHS[agent.lifecycleState]}
              </text>
              <text x={pos.x} y={pos.y + 23} textAnchor="middle" fontSize="7.5" fill="#cbd5e1">
                {shortName(agent)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[8px] text-ink-faint">
        <span><span className="text-ink-muted">—</span> configured peer relationship</span>
        <span className="text-cyan-300">→ delivered message</span>
        <span className="text-yellow-300">⇢ queued message</span>
        <span className="text-red-400">→ failed message</span>
        <span className="text-orange-300">⇢ task dependency</span>
      </div>
    </div>
  );
}

function DecisionDetail({ decision }: { decision: AgentDecision }) {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const approveDecision = useAutonomyStore((state) => state.approveDecision);
  const rejectDecision = useAutonomyStore((state) => state.rejectDecision);
  const overrideDecision = useAutonomyStore((state) => state.overrideDecision);
  const [note, setNote] = useState("");
  const agent = snapshot?.agents.find((entry) => entry.id === decision.agentId) ?? null;
  const approval = snapshot?.approvals.find((entry) => entry.decisionId === decision.id) ?? null;
  const pending = decision.status === "pending-approval" && approval?.status === "pending";
  const canOverride = decision.status === "selected" || decision.status === "pending-approval";
  return (
    <div className="space-y-2 rounded border border-line bg-void/25 p-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-ink">
            {decision.selectedAction?.label ?? "No action selected"}
          </div>
          <div className="text-[9px] text-ink-faint">
            {agent?.name ?? decision.agentId} · {formatSimTime(decision.atSimSeconds)} · {decision.policyType} · {decision.status}
          </div>
        </div>
        <span className="rounded border border-line px-1.5 py-0.5 text-[8px] font-mono text-ink-muted">{decision.id}</span>
      </div>

      <dl className="space-y-1 text-[9px]">
        <div>
          <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Trigger condition</dt>
          <dd className="text-ink-muted">{decision.trigger}</dd>
        </div>
        <div>
          <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Observation summary</dt>
          <dd className="text-ink-muted">{decision.observationSummary}</dd>
        </div>
        <div>
          <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Observations used</dt>
          <dd>
            <ul className="list-disc pl-4 text-ink-muted">
              {decision.observationsUsed.map((observation, index) => (
                <li key={`${decision.id}-obs-${index}`}>{observation}</li>
              ))}
            </ul>
          </dd>
        </div>
        <div>
          <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Constraints considered</dt>
          <dd>
            <ul className="list-disc pl-4 text-ink-muted">
              {decision.constraintsConsidered.map((constraint, index) => (
                <li key={`${decision.id}-constraint-${index}`}>{constraint}</li>
              ))}
            </ul>
          </dd>
        </div>
        <div>
          <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Selection method and reason</dt>
          <dd className="text-ink-muted">
            <span className="text-ink">{decision.selectionMethod}.</span> {decision.selectionReason}
          </dd>
        </div>
        {decision.conflictResolution !== null ? (
          <div>
            <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Conflict resolution</dt>
            <dd className="text-warn">{decision.conflictResolution}</dd>
          </div>
        ) : null}
        {decision.adaptationNote !== null ? (
          <div>
            <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Bounded adaptation note</dt>
            <dd className="text-ink-muted">{decision.adaptationNote}</dd>
          </div>
        ) : null}
        <div>
          <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Authorization</dt>
          <dd className="text-ink-muted">
            {decision.authorization === null
              ? "No action selected; no authorization check required."
              : `${decision.authorization.reason} Requires approval: ${decision.authorization.requiresApproval ? "yes" : "no"}. Allowed to execute: ${decision.authorization.allowedToExecute ? "yes" : "no"}.`}
          </dd>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Expected result</dt>
            <dd className="text-ink-muted">{decision.expectedResult}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase tracking-[0.06em] text-ink-faint">Actual result</dt>
            <dd className="text-ink-muted">{decision.actualResult ?? "Not measured yet."}</dd>
          </div>
        </div>
      </dl>

      <details open className="rounded border border-line/70 bg-abyss/30 p-1.5">
        <summary className="cursor-pointer text-[9px] font-semibold text-ink-muted">Candidate actions ({decision.candidateActions.length})</summary>
        <div className="mt-1 space-y-1">
          {decision.candidateActions.length === 0 ? <p className="text-[9px] text-ink-faint">No candidate actions were generated for this trigger.</p> : null}
          {decision.candidateActions.map((candidate) => (
            <div key={`${candidate.actionType}-${candidate.targetKey}`} className={cn("rounded border p-1.5 text-[9px]", candidate.feasible ? "border-line/70" : "border-danger/30 opacity-70")}>
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-medium text-ink">{candidate.label}</span>
                <span className="text-[8px] text-ink-faint">
                  {candidate.actionType} · target {candidate.targetKey} · risk {candidate.risk}
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[8px] text-ink-faint">
                P {formatMetric(candidate.scores.performance)} · R {formatMetric(candidate.scores.resilience)} · C {formatMetric(candidate.scores.communication)} · K {formatMetric(candidate.scores.resourceCost)} · utility {formatMetric(candidate.utility)} · cooperative bonus {formatMetric(candidate.cooperativeBonus)} · selection score {formatMetric(candidate.selectionScore)}
              </div>
              <p className="mt-0.5 text-ink-muted">{candidate.feasible ? candidate.scoreExplanation : `Infeasible: ${candidate.infeasibleReason ?? "constraint rejected"}`}</p>
              <p className="text-[8px] text-ink-faint">{candidate.expectedResult}</p>
            </div>
          ))}
        </div>
      </details>

      {pending || canOverride ? (
        <div className="rounded border border-warn/35 bg-warn/[0.04] p-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {pending ? (
              <>
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Optional human note"
                  className={cn(smallInputClass(), "min-w-[140px] flex-1")}
                  aria-label="Human note for decision"
                />
                <button type="button" onClick={() => approveDecision(decision.id, note.trim().length > 0 ? note.trim() : null)} className={cn(smallButtonClass(true), "border-signal/50 text-signal")}>
                  Approve and execute
                </button>
                <button type="button" onClick={() => rejectDecision(decision.id, note.trim().length > 0 ? note.trim() : null)} className={cn(smallButtonClass(), "border-danger/45 text-danger")}>
                  Reject
                </button>
              </>
            ) : null}
            {canOverride ? (
              <button type="button" onClick={() => overrideDecision(decision.id, note.trim().length > 0 ? note.trim() : "Overridden by human operator.")} className={smallButtonClass()}>
                Override decision
              </button>
            ) : null}
          </div>
          <p className="mt-1 text-[8px] text-ink-faint">
            Approving executes the selected action through existing simulation or operations controls. Rejected and overridden decisions do not execute and are recorded in the decision history.
          </p>
        </div>
      ) : null}

      {approval !== null ? (
        <div className="text-[9px] text-ink-faint">
          Approval record: {approval.status}
          {approval.resolvedAtSimSeconds !== null ? ` at ${formatSimTime(approval.resolvedAtSimSeconds)}` : ""}
          {approval.note !== null ? ` · note: ${approval.note}` : ""}
        </div>
      ) : null}
    </div>
  );
}

export function DecisionAnalysisPanel() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const selectedAgentId = useAutonomyStore((state) => state.selectedAgentId);
  const selectedDecisionId = useAutonomyStore((state) => state.selectedDecisionId);
  const selectDecision = useAutonomyStore((state) => state.selectDecision);
  const selectAgent = useAutonomyStore((state) => state.selectAgent);
  if (snapshot === null) return <p className="text-[10px] text-ink-muted">Initializing agent runtime…</p>;
  const decisions = [...snapshot.decisions].reverse();
  const visibleDecisions = selectedAgentId === null ? decisions : decisions.filter((decision) => decision.agentId === selectedAgentId);
  const selectedDecision = decisions.find((decision) => decision.id === selectedDecisionId) ?? visibleDecisions[0] ?? null;
  const selectedAgent = snapshot.agents.find((agent) => agent.id === selectedAgentId) ?? null;

  return (
    <div className="space-y-3">
      <section>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold text-ink">Decision timeline</h3>
          <div className="flex items-center gap-1.5 text-[9px] text-ink-faint">
            <span>{snapshot.decisions.length} recorded</span>
            <select
              value={selectedAgentId ?? ""}
              onChange={(event) => selectAgent(event.target.value.length === 0 ? null : event.target.value)}
              className="h-6 max-w-[150px] rounded border border-line bg-void/60 px-1 text-[9px] text-ink"
              aria-label="Filter decisions by agent"
            >
              <option value="">All agents</option>
              {snapshot.agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        {visibleDecisions.length === 0 ? (
          <p className="rounded border border-line bg-void/25 p-2 text-[10px] text-ink-faint">
            No decisions yet. Start the simulation or step the isolated twin so an agent decision cycle can run.
          </p>
        ) : (
          <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
            {visibleDecisions.map((decision) => {
              const agent = snapshot.agents.find((entry) => entry.id === decision.agentId);
              const active = selectedDecision?.id === decision.id;
              return (
                <button
                  key={decision.id}
                  type="button"
                  onClick={() => selectDecision(decision.id)}
                  className={cn(
                    "flex w-full items-start gap-2 rounded border px-2 py-1.5 text-left transition-colors",
                    active ? "border-accent/55 bg-accent/[0.08]" : "border-line bg-void/25 hover:border-line-strong",
                  )}
                >
                  <span className="mt-0.5 font-mono text-[8px] text-ink-faint">{formatSimTime(decision.atSimSeconds)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[9px] font-medium text-ink">{decision.selectedAction?.label ?? "No action"}</span>
                    <span className="block truncate text-[8px] text-ink-faint">{agent?.name ?? decision.agentId} · {decision.trigger}</span>
                  </span>
                  <span className="shrink-0 rounded border border-line px-1 text-[8px] text-ink-muted">{decision.status}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="mt-1.5 text-[8px] leading-relaxed text-ink-faint">
          Decision timeline steps recorded per decision: observation, problem detection, candidate generation, selection, authorization, execution outcome. The selected decision shows all recorded fields below.
        </div>
      </section>

      {selectedDecision !== null ? (
        <section>
          <div className="mb-1.5 text-[11px] font-semibold text-ink">Decision inspection</div>
          <DecisionDetail decision={selectedDecision} />
        </section>
      ) : null}

      <section>
        <div className="mb-1.5 text-[11px] font-semibold text-ink">Multi-agent coordination graph</div>
        <p className="mb-1.5 text-[8px] leading-relaxed text-ink-faint">
          Nodes are actual runtime agents. Edges are configured peer relationships, recent messages with their delivery state, and task dependencies assigned to agents. Click a node to select that agent.
          {selectedAgent !== null ? ` Selected: ${selectedAgent.name}.` : ""}
        </p>
        <CoordinationGraph />
      </section>

      <section className="rounded border border-line bg-void/25 p-2">
        <details>
          <summary className="cursor-pointer text-[10px] font-semibold text-ink">Human oversight audit log ({snapshot.auditLog.length})</summary>
          {snapshot.auditLog.length === 0 ? (
            <p className="mt-1 text-[9px] text-ink-faint">No human interventions recorded.</p>
          ) : (
            <ul className="mt-1 space-y-1 text-[9px] text-ink-muted">
              {[...snapshot.auditLog].reverse().map((entry) => (
                <li key={entry.id} className="rounded border border-line/60 px-1.5 py-1">
                  <span className="font-mono text-ink-faint">{formatSimTime(entry.atSimSeconds)}</span> · {entry.kind} · {entry.summary}
                </li>
              ))}
            </ul>
          )}
        </details>
        <details className="mt-1">
          <summary className="cursor-pointer text-[10px] font-semibold text-ink">Policy adaptation log ({snapshot.adaptationLog.length})</summary>
          {snapshot.adaptationLog.length === 0 ? (
            <p className="mt-1 text-[9px] text-ink-faint">No bounded adaptation changes recorded.</p>
          ) : (
            <ul className="mt-1 space-y-1 text-[9px] text-ink-muted">
              {snapshot.adaptationLog.map((entry, index) => (
                <li key={`adapt-${index}`} className="rounded border border-line/60 px-1.5 py-1">{entry}</li>
              ))}
            </ul>
          )}
        </details>
      </section>
    </div>
  );
}
