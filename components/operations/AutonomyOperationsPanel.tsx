"use client";

import Link from "next/link";
import { Bot, ArrowRight } from "lucide-react";
import { useAutonomyStore } from "@/store/autonomyStore";
import { PendingApprovalsPanel } from "@/components/autonomy/MissionCoordinationPanel";
import { AGENT_TYPE_SHORT_LABELS, LIFECYCLE_GLYPHS, LIFECYCLE_COLORS, NATURAL_LIFECYCLE_LABELS, formatSimTime } from "@/components/autonomy/agentUi";
import { EmptyNote, InlineNotice, SectionCard, simClock } from "./ui";

/**
 * Operations Control integration. Displays actual runtime agents that respond
 * to scheduled operations events through the existing operations controls;
 * manual operations controls remain unchanged.
 */
export function AutonomyOperationsPanel() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const initializeRuntime = useAutonomyStore((state) => state.initializeRuntime);
  const pauseAll = useAutonomyStore((state) => state.pauseAll);
  const resumeAll = useAutonomyStore((state) => state.resumeAll);
  const setAutonomyEnabled = useAutonomyStore((state) => state.setAutonomyEnabled);
  const pending = snapshot?.summary.pendingApprovals ?? 0;
  if (snapshot === null) {
    return (
      <SectionCard title="Autonomous operations" subtitle="Agents observe operations events and can act through the existing operations and simulation controls.">
        <EmptyNote>No agent runtime is initialized for the active scenario yet.</EmptyNote>
        <button type="button" onClick={() => initializeRuntime()} className="cf-btn cf-btn-primary mt-2 h-8 text-[10px]">
          <Bot aria-hidden="true" className="h-3.5 w-3.5" /> Initialize agents
        </button>
      </SectionCard>
    );
  }
  const relevantDecisions = snapshot.decisions
    .filter((decision) => {
      const agent = snapshot.agents.find((entry) => entry.id === decision.agentId);
      return agent !== undefined && ["network-coordination", "mission-management", "ground-station-operations", "infrastructure-recovery"].includes(agent.type);
    })
    .slice(-8)
    .reverse();
  return (
    <div className="space-y-2.5">
      <SectionCard
        title="Autonomous operations"
        subtitle="Agents observe scheduled operations events, demand changes, outages, and maintenance windows. Approved actions use the existing operations and simulation controls."
        right={
          <Link href="/autonomy" className="cf-btn h-7 text-[8px]">
            Open workspace <ArrowRight aria-hidden="true" className="h-3 w-3" />
          </Link>
        }
      >
        <InlineNotice tone="info">
          Manual operations controls remain available. Agents never bypass authorization: restricted and restricted-class actions always need approval and unsupported actions never execute. Pending approvals: {pending}.
        </InlineNotice>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[9px] text-ink-muted">
          <span>Autonomy {snapshot.autonomyEnabled ? "enabled" : "disabled"} · {snapshot.pausedAll ? "all agents paused" : "agents active"} · last cycle {snapshot.lastCycleAtSimSeconds === null ? "—" : simClock(snapshot.lastCycleAtSimSeconds)}</span>
          <button type="button" onClick={() => (snapshot.pausedAll ? resumeAll() : pauseAll())} className="cf-btn h-6 text-[8px]">
            {snapshot.pausedAll ? "Resume agents" : "Pause agents"}
          </button>
          <button type="button" onClick={() => setAutonomyEnabled(!snapshot.autonomyEnabled)} className="cf-btn h-6 text-[8px]">
            {snapshot.autonomyEnabled ? "Disable autonomy" : "Enable autonomy"}
          </button>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[9px] sm:grid-cols-4">
          <div className="rounded border border-line bg-void/25 px-2 py-1.5">
            <div className="text-[8px] uppercase text-ink-faint">Agents</div>
            <div className="font-mono text-[13px] text-ink">{snapshot.summary.totalAgents}</div>
          </div>
          <div className="rounded border border-line bg-void/25 px-2 py-1.5">
            <div className="text-[8px] uppercase text-ink-faint">Handling task</div>
            <div className="font-mono text-[13px] text-ink">{snapshot.summary.handlingTaskAgents}</div>
          </div>
          <div className="rounded border border-line bg-void/25 px-2 py-1.5">
            <div className="text-[8px] uppercase text-ink-faint">Awaiting approval</div>
            <div className="font-mono text-[13px] text-warn">{snapshot.summary.awaitingApprovalAgents}</div>
          </div>
          <div className="rounded border border-line bg-void/25 px-2 py-1.5">
            <div className="text-[8px] uppercase text-ink-faint">Degraded / failed</div>
            <div className="font-mono text-[13px] text-ink">{snapshot.summary.degradedAgents + snapshot.summary.failedAgents}</div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Pending operational approvals" subtitle="Human decisions required before high-impact or restricted actions can execute.">
        <PendingApprovalsPanel />
      </SectionCard>

      <SectionCard title="Assigned operational agents" subtitle="Agent state and current task from the shared Phase 14 runtime.">
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {snapshot.agents.map((agent) => (
            <div key={agent.id} className="flex items-start justify-between gap-2 rounded border border-line bg-void/25 px-2 py-1.5">
              <div className="min-w-0">
                <div className="truncate text-[10px] font-medium text-ink">{agent.name}</div>
                <div className="text-[8px] text-ink-faint">
                  {AGENT_TYPE_SHORT_LABELS[agent.type]} · L{agent.autonomyLevel} · {agent.currentTaskId === null ? "no task" : agent.currentTaskId}
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-[8px]" style={{ color: LIFECYCLE_COLORS[agent.lifecycleState] }}>
                <span aria-hidden="true">{LIFECYCLE_GLYPHS[agent.lifecycleState]}</span>
                {NATURAL_LIFECYCLE_LABELS[agent.lifecycleState]}
              </span>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="Recent operations decisions" subtitle="Actions recorded by operations-facing agents; inspect full reasoning in Decision Analysis.">
        {relevantDecisions.length === 0 ? (
          <EmptyNote>No operations decisions recorded yet. Start the simulation or schedule an operations event so agents can observe and respond.</EmptyNote>
        ) : (
          <div className="space-y-1">
            {relevantDecisions.map((decision) => {
              const agent = snapshot.agents.find((entry) => entry.id === decision.agentId);
              return (
                <div key={decision.id} className="rounded border border-line bg-void/25 px-2 py-1.5 text-[9px]">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-medium text-ink">{decision.selectedAction?.label ?? "No action selected"}</span>
                    <span className="font-mono text-[8px] text-ink-faint">{formatSimTime(decision.atSimSeconds)} · {decision.status}</span>
                  </div>
                  <div className="mt-0.5 text-[8px] text-ink-faint">{agent?.name ?? decision.agentId} · {decision.trigger}</div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
