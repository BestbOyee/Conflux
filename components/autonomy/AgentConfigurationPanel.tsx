"use client";

import { useState } from "react";
import type { ActionRisk, Agent, AgentCapability, AgentPolicyType, AgentRuntimeSnapshot, AutonomyLevel } from "@/types/agents";
import { AGENT_TYPE_LABELS } from "@/lib/agents/core/AgentCatalog";
import { POLICY_PRESET_METADATA, type PolicyPresetId } from "@/lib/agents/policies/PolicyConfiguration";
import { useAutonomyStore } from "@/store/autonomyStore";
import { cn } from "@/lib/utils/cn";
import { smallButtonClass, smallInputClass } from "@/components/real-world/ui";
import {
  AGENT_TASK_STATE_LABELS,
  AUTONOMY_LEVEL_DESCRIPTIONS,
  AUTONOMY_LEVEL_LABELS,
  POLICY_TYPE_LABELS,
  UTILITY_FORMULA_DISPLAY,
  UTILITY_FORMULA_LEGEND,
  formatMetric,
  formatSimTime,
} from "./agentUi";

const POLICY_TYPES: readonly AgentPolicyType[] = ["rule-based", "priority-based", "utility-based", "cooperative"];
const CAPABILITY_LABELS: Record<AgentCapability, string> = {
  "monitor-power": "Monitor power",
  "monitor-capacity": "Monitor capacity",
  "monitor-status": "Monitor status",
  "prioritize-demand": "Prioritize demand",
  "request-maintenance": "Request maintenance",
  "recommend-adjustment": "Recommend adjustment",
  "monitor-station": "Monitor station",
  "track-connections": "Track connections",
  "detect-overload": "Detect overload",
  "allocate-resources": "Allocate resources",
  "monitor-network": "Monitor network",
  "reroute-traffic": "Reroute traffic",
  "coordinate-recovery": "Coordinate recovery",
  "manage-missions": "Manage missions",
  "assign-tasks": "Assign tasks",
  "monitor-sustainability": "Monitor sustainability",
  "recommend-sustainability": "Recommend sustainability",
  "recover-infrastructure": "Recover infrastructure",
};

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="text-[9px] font-medium uppercase tracking-[0.06em] text-ink-faint">{children}</span>;
}

export function AgentConfigurationPanel() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const selectedAgentId = useAutonomyStore((state) => state.selectedAgentId);
  const selectAgent = useAutonomyStore((state) => state.selectAgent);
  const agent = snapshot?.agents.find((entry) => entry.id === selectedAgentId) ?? null;
  if (snapshot === null) {
    return <p className="text-[10px] text-ink-muted">Initializing agent runtime…</p>;
  }
  if (agent === null) {
    return (
      <div className="space-y-2 text-[10px] text-ink-muted">
        <p>Select an agent to configure its objectives, policy, constraints, autonomy, and communication peers.</p>
        <div className="flex flex-wrap gap-1">
          {snapshot.agents.slice(0, 12).map((entry) => (
            <button key={entry.id} type="button" onClick={() => selectAgent(entry.id)} className={smallButtonClass()}>
              {entry.name}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return <AgentConfigurationForm key={agent.id} snapshot={snapshot} agent={agent} />;
}

function AgentConfigurationForm({ snapshot, agent }: { snapshot: AgentRuntimeSnapshot; agent: Agent }) {
  const updatePolicy = useAutonomyStore((state) => state.updatePolicy);
  const updateConstraints = useAutonomyStore((state) => state.updateConstraints);
  const updateObjectives = useAutonomyStore((state) => state.updateObjectives);
  const updatePeers = useAutonomyStore((state) => state.updatePeers);
  const updateAutonomyLevel = useAutonomyStore((state) => state.updateAutonomyLevel);
  const setApprovalRequirement = useAutonomyStore((state) => state.setApprovalRequirement);
  const resetAdaptation = useAutonomyStore((state) => state.resetAdaptation);
  const setAgentPaused = useAutonomyStore((state) => state.setAgentPaused);

  const [policyType, setPolicyType] = useState<AgentPolicyType>(agent.policy.type);
  const [preset, setPreset] = useState<PolicyPresetId>("balanced");
  const [weights, setWeights] = useState({ ...agent.policy.weights });
  const [thresholds, setThresholds] = useState({ ...agent.policy.thresholds });
  const [riskTolerance, setRiskTolerance] = useState(agent.policy.riskTolerance);
  const [cooperationWeight, setCooperationWeight] = useState(agent.policy.cooperationWeight);
  const [adaptationEnabled, setAdaptationEnabled] = useState(agent.policy.adaptationEnabled);
  const [objectiveLabel, setObjectiveLabel] = useState(agent.objectives[0]?.label ?? "");
  const [objectiveDescription, setObjectiveDescription] = useState(agent.objectives[0]?.description ?? "");
  const [maxActionsPerCycle, setMaxActionsPerCycle] = useState(agent.constraints.maxActionsPerCycle);
  const [allowDemandShedding, setAllowDemandShedding] = useState(agent.constraints.allowDemandShedding);
  const [allowRecoveryActions, setAllowRecoveryActions] = useState(agent.constraints.allowRecoveryActions);
  const [resourceBudgetUnits, setResourceBudgetUnits] = useState(agent.constraints.resourceBudgetUnits);
  const [resourceCostPerAction, setResourceCostPerAction] = useState(agent.constraints.resourceCostPerAction);
  const [peers, setPeers] = useState<string[]>([...agent.communicationPeers]);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const otherAgents = snapshot.agents.filter((entry) => entry.id !== agent.id);
  const togglePeer = (peerId: string): void => {
    setPeers((current) => (current.includes(peerId) ? current.filter((entry) => entry !== peerId) : [...current, peerId]));
  };
  const riskRows: Array<{ risk: ActionRisk; label: string }> = [
    { risk: "low", label: "Low risk" },
    { risk: "moderate", label: "Moderate risk" },
    { risk: "high", label: "High impact" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-[12px] font-semibold text-ink">{agent.name}</h3>
          <p className="text-[9px] text-ink-faint">
            {AGENT_TYPE_LABELS[agent.type]} · {agent.assignment.kind}
            {agent.assignment.id !== null ? ` ${agent.assignment.id}` : ""} · created {formatSimTime(agent.createdAtSimSeconds)}
          </p>
        </div>
        <button type="button" onClick={() => setAgentPaused(agent.id, !agent.paused)} className={smallButtonClass(agent.paused)}>
          {agent.paused ? "Resume agent" : "Pause agent"}
        </button>
      </div>

      <section className="rounded border border-line bg-void/25 p-2">
        <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Autonomy level and human oversight</div>
        <label className="block">
          <FieldLabel>Agent autonomy level</FieldLabel>
          <select
            value={agent.autonomyLevel}
            onChange={(event) => updateAutonomyLevel(agent.id, Number(event.target.value) as AutonomyLevel)}
            className={cn(smallInputClass(), "mt-1")}
          >
            {([1, 2, 3, 4] as const).map((level) => (
              <option key={level} value={level}>
                {AUTONOMY_LEVEL_LABELS[level]}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-1 text-[9px] leading-relaxed text-ink-muted">{AUTONOMY_LEVEL_DESCRIPTIONS[agent.autonomyLevel]}</p>
        <div className="mt-2 space-y-1 border-t border-line pt-2">
          <div className="text-[9px] text-ink-faint">Configured approval requirements for all agents. Restricted actions always require approval and cannot be disabled.</div>
          {riskRows.map((row) => {
            const required = snapshot.approvalRequirements[row.risk] === true;
            return (
              <label key={row.risk} className="flex cursor-pointer items-center justify-between gap-2 text-[10px] text-ink-muted">
                <span>{row.label}</span>
                <input
                  type="checkbox"
                  checked={required}
                  onChange={(event) => setApprovalRequirement(row.risk, event.target.checked)}
                  className="h-3.5 w-3.5 accent-accent"
                />
              </label>
            );
          })}
          <div className="flex justify-between text-[10px] text-ink-faint">
            <span>Restricted</span>
            <span>Always approval · unsupported actions never execute</span>
          </div>
        </div>
      </section>

      <section className="rounded border border-line bg-void/25 p-2">
        <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Objective</div>
        <label className="block">
          <FieldLabel>Objective label</FieldLabel>
          <input value={objectiveLabel} onChange={(event) => setObjectiveLabel(event.target.value)} className={cn(smallInputClass(), "mt-1")} />
        </label>
        <label className="mt-1.5 block">
          <FieldLabel>Objective description</FieldLabel>
          <textarea
            value={objectiveDescription}
            onChange={(event) => setObjectiveDescription(event.target.value)}
            rows={2}
            className="mt-1 w-full rounded border border-line bg-void/50 px-2 py-1.5 text-[10px] text-ink outline-none focus:border-accent/60"
          />
        </label>
        <button
          type="button"
          onClick={() => updateObjectives(agent.id, objectiveLabel, objectiveDescription)}
          className={cn(smallButtonClass(), "mt-1.5")}
        >
          Save objective
        </button>
      </section>

      <section className="rounded border border-line bg-void/25 p-2">
        <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Decision policy</div>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="block">
            <FieldLabel>Policy type</FieldLabel>
            <select
              value={policyType}
              onChange={(event) => setPolicyType(event.target.value as AgentPolicyType)}
              className={cn(smallInputClass(), "mt-1")}
            >
              {POLICY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {POLICY_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <FieldLabel>Preset weights</FieldLabel>
            <select
              value={preset}
              onChange={(event) => setPreset(event.target.value as PolicyPresetId)}
              className={cn(smallInputClass(), "mt-1")}
            >
              {POLICY_PRESET_METADATA.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-2 rounded border border-line/70 bg-abyss/40 p-1.5 text-[9px] leading-relaxed text-ink-muted">
          <div className="font-mono text-[10px] text-ink">{UTILITY_FORMULA_DISPLAY}</div>
          <div>{UTILITY_FORMULA_LEGEND}</div>
          <div className="mt-0.5 text-ink-faint">
            Rule-based uses ordered rules and thresholds. Priority-based ranks feasible actions. Cooperative adds a bounded shared-objective bonus of {formatMetric(agent.policy.cooperationWeight)} when messages and shared tasks support it. All policies use normalized scores from 0 to 1.
          </div>
        </div>
        <button type="button" onClick={() => setAdvancedOpen((value) => !value)} className={cn(smallButtonClass(), "mt-1.5")}>
          {advancedOpen ? "Hide advanced weights and thresholds" : "Show advanced weights and thresholds"}
        </button>
        {advancedOpen ? (
          <div className="mt-2 space-y-2 border-t border-line pt-2">
            <div className="grid grid-cols-2 gap-1.5">
              {(["performance", "resilience", "communication", "resourceCost"] as const).map((key) => (
                <label key={key} className="block">
                  <FieldLabel>{key === "resourceCost" ? "Cost weight w₄" : key === "performance" ? "Performance weight w₁" : key === "resilience" ? "Resilience weight w₂" : "Communication weight w₃"}</FieldLabel>
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={weights[key]}
                    onChange={(event) => setWeights((current) => ({ ...current, [key]: Number(event.target.value) }))}
                    className={cn(smallInputClass(), "mt-1 font-mono")}
                  />
                </label>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block">
                <FieldLabel>Low power threshold</FieldLabel>
                <input type="number" min={0.05} max={0.9} step={0.05} value={thresholds.lowPowerFraction} onChange={(event) => setThresholds((current) => ({ ...current, lowPowerFraction: Number(event.target.value) }))} className={cn(smallInputClass(), "mt-1 font-mono")} />
              </label>
              <label className="block">
                <FieldLabel>Overload utilization threshold</FieldLabel>
                <input type="number" min={0.1} max={0.99} step={0.05} value={thresholds.highOverloadUtilization} onChange={(event) => setThresholds((current) => ({ ...current, highOverloadUtilization: Number(event.target.value) }))} className={cn(smallInputClass(), "mt-1 font-mono")} />
              </label>
              <label className="block">
                <FieldLabel>Unserved demand threshold Mbps</FieldLabel>
                <input type="number" min={0} step={10} value={thresholds.unservedDemandThresholdMbps} onChange={(event) => setThresholds((current) => ({ ...current, unservedDemandThresholdMbps: Number(event.target.value) }))} className={cn(smallInputClass(), "mt-1 font-mono")} />
              </label>
              <label className="block">
                <FieldLabel>Orbital object threshold</FieldLabel>
                <input type="number" min={0} step={10} value={thresholds.orbitalObjectThreshold} onChange={(event) => setThresholds((current) => ({ ...current, orbitalObjectThreshold: Number(event.target.value) }))} className={cn(smallInputClass(), "mt-1 font-mono")} />
              </label>
              <label className="block">
                <FieldLabel>Risk tolerance 0 to 1</FieldLabel>
                <input type="number" min={0} max={1} step={0.05} value={riskTolerance} onChange={(event) => setRiskTolerance(Number(event.target.value))} className={cn(smallInputClass(), "mt-1 font-mono")} />
              </label>
              <label className="block">
                <FieldLabel>Cooperation weight</FieldLabel>
                <input type="number" min={0} max={1} step={0.05} value={cooperationWeight} onChange={(event) => setCooperationWeight(Number(event.target.value))} className={cn(smallInputClass(), "mt-1 font-mono")} />
              </label>
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[10px] text-ink-muted">
              <span>Bounded deterministic policy adaptation</span>
              <input type="checkbox" checked={adaptationEnabled} onChange={(event) => setAdaptationEnabled(event.target.checked)} className="h-3.5 w-3.5 accent-accent" />
            </label>
            <p className="text-[8px] leading-relaxed text-ink-faint">
              Adaptation only adjusts weights and risk tolerance toward the configured baseline within bounds. It never changes allowed actions, capabilities, autonomy level, or authorization rules and can be reset at any time.
            </p>
            {agent.policy.adaptationSteps > 0 || snapshot.adaptationLog.length > 0 ? (
              <button type="button" onClick={() => resetAdaptation(agent.id)} className={smallButtonClass()}>
                Reset adaptation to baseline
              </button>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          onClick={() =>
            updatePolicy(agent.id, {
              type: policyType,
              preset,
              weights,
              thresholds,
              riskTolerance,
              cooperationWeight,
              adaptationEnabled,
            })
          }
          className={cn(smallButtonClass(true), "mt-1.5")}
        >
          Apply policy configuration
        </button>
      </section>

      <section className="rounded border border-line bg-void/25 p-2">
        <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Operating constraints</div>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="block">
            <FieldLabel>Max actions per cycle</FieldLabel>
            <input type="number" min={1} max={3} step={1} value={maxActionsPerCycle} onChange={(event) => setMaxActionsPerCycle(Number(event.target.value))} className={cn(smallInputClass(), "mt-1 font-mono")} />
          </label>
          <label className="block">
            <FieldLabel>Resource budget units</FieldLabel>
            <input type="number" min={0} step={10} value={resourceBudgetUnits} onChange={(event) => setResourceBudgetUnits(Number(event.target.value))} className={cn(smallInputClass(), "mt-1 font-mono")} />
          </label>
          <label className="block">
            <FieldLabel>Cost per action units</FieldLabel>
            <input type="number" min={0} step={0.5} value={resourceCostPerAction} onChange={(event) => setResourceCostPerAction(Number(event.target.value))} className={cn(smallInputClass(), "mt-1 font-mono")} />
          </label>
          <div className="flex flex-col justify-end gap-1 text-[9px] text-ink-muted">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={allowDemandShedding} onChange={(event) => setAllowDemandShedding(event.target.checked)} className="h-3.5 w-3.5 accent-accent" />
              Allow demand shedding
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={allowRecoveryActions} onChange={(event) => setAllowRecoveryActions(event.target.checked)} className="h-3.5 w-3.5 accent-accent" />
              Allow recovery actions
            </label>
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            updateConstraints(agent.id, {
              maxActionsPerCycle,
              allowDemandShedding,
              allowRecoveryActions,
              resourceBudgetUnits,
              resourceCostPerAction,
            })
          }
          className={cn(smallButtonClass(), "mt-1.5")}
        >
          Save constraints
        </button>
        <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
          Capabilities are fixed by agent type and cannot be expanded by policy adaptation or by the human operator without creating a different agent type. Capabilities: {agent.capabilities.map((capability) => CAPABILITY_LABELS[capability] ?? capability).join(", ")}.
        </p>
      </section>

      <section className="rounded border border-line bg-void/25 p-2">
        <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Communication relationships</div>
        <p className="mb-1 text-[8px] leading-relaxed text-ink-faint">
          Peers are the agents this agent may coordinate with. Actual messages still travel over modeled
          communication paths, consume reserved link capacity, and fail when no path exists.
        </p>
        <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
          {otherAgents.map((peer) => (
            <label key={peer.id} className="flex cursor-pointer items-center gap-1.5 text-[9px] text-ink-muted">
              <input type="checkbox" checked={peers.includes(peer.id)} onChange={() => togglePeer(peer.id)} className="h-3.5 w-3.5 accent-accent" />
              <span className="truncate">{peer.name}</span>
              <span className="ml-auto shrink-0 text-[8px] text-ink-faint">{AGENT_TASK_STATE_LABELS[(snapshot.tasks.find((task) => task.assignedAgentId === peer.id)?.status ?? "pending") as keyof typeof AGENT_TASK_STATE_LABELS]}</span>
            </label>
          ))}
        </div>
        <button type="button" onClick={() => updatePeers(agent.id, peers)} className={cn(smallButtonClass(), "mt-1.5")}>
          Save communication peers
        </button>
      </section>
    </div>
  );
}
