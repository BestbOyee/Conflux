"use client";

import { useState } from "react";
import type { AgentExperimentId, AgentPolicyType, AgentType, AutonomyLevel, PolicyComparisonResult } from "@/types/agents";
import { AGENT_TYPE_DESCRIPTIONS, AGENT_TYPE_LABELS, defaultPolicyTypeForAgent } from "@/lib/agents/core/AgentCatalog";
import { POLICY_PRESET_METADATA, type PolicyPresetId } from "@/lib/agents/policies/PolicyConfiguration";
import {
  AUTONOMY_EXPERIMENTS,
  evaluateAutonomyExperiment,
  type AutonomyExperimentContext,
} from "@/lib/agents/experiments/autonomyExperiments";
import { useAutonomyStore, type AutonomyWorkspaceTab } from "@/store/autonomyStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useRealWorldStore } from "@/store/realWorldStore";
import { cn } from "@/lib/utils/cn";
import { smallButtonClass, smallInputClass } from "@/components/real-world/ui";
import {
  AGENT_TYPE_SHORT_LABELS,
  AUTONOMY_LEVEL_LABELS,
  POLICY_TYPE_LABELS,
  UTILITY_FORMULA_DISPLAY,
  UTILITY_FORMULA_LEGEND,
  formatMetric,
  formatPercent,
} from "./agentUi";

const AGENT_TYPES: readonly AgentType[] = [
  "satellite-operations",
  "ground-station-operations",
  "network-coordination",
  "mission-management",
  "sustainability-monitoring",
  "infrastructure-recovery",
];
const POLICY_TYPES: readonly AgentPolicyType[] = ["rule-based", "priority-based", "utility-based", "cooperative"];

const EXPERIMENT_TAB: Record<AgentExperimentId, AutonomyWorkspaceTab> = {
  "aut-autonomous-constellation": "configuration",
  "aut-network-under-disruption": "decisions",
  "aut-bandwidth-allocation": "laboratory",
  "aut-human-vs-autonomous": "laboratory",
};

function ComparisonTable({ title, result }: { title: string; result: PolicyComparisonResult | null }) {
  if (result === null) return null;
  const best = result.runs.reduce((winner, run) => (run.metrics.tasksCompleted > winner.metrics.tasksCompleted ? run : winner), result.runs[0]!);
  return (
    <div className="space-y-1.5 rounded border border-line bg-void/25 p-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-[10px] font-semibold text-ink">{title}</div>
        <div className="text-[8px] text-ink-faint">
          {result.scenarioName} · {result.durationSimSeconds} s · decision interval {result.decisionIntervalSeconds} s · identical initial state and events
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-left text-[9px]">
          <thead>
            <tr className="border-b border-line text-[8px] uppercase tracking-[0.05em] text-ink-faint">
              <th className="py-1 pr-2">Run</th>
              <th className="py-1 pr-2">Executed</th>
              <th className="py-1 pr-2">Tasks done / failed</th>
              <th className="py-1 pr-2">Response s</th>
              <th className="py-1 pr-2">Recovery s</th>
              <th className="py-1 pr-2">Pending approvals</th>
              <th className="py-1 pr-2">Unserved Mbps</th>
              <th className="py-1">Links</th>
            </tr>
          </thead>
          <tbody>
            {result.runs.map((run) => (
              <tr key={run.configId} className={cn("border-b border-line/50", run.configId === best.configId && "bg-accent/[0.05]")}>
                <td className="py-1 pr-2 text-ink">
                  <div className="font-medium">{run.label}</div>
                  <div className="text-[8px] text-ink-faint">
                    {POLICY_TYPE_LABELS[run.policyType]} · {AUTONOMY_LEVEL_LABELS[run.autonomyLevel].split(" — ")[0]} {run.cooperative ? "· cooperative" : ""}
                  </div>
                </td>
                <td className="py-1 pr-2 font-mono text-ink">{run.metrics.actionsExecuted}</td>
                <td className="py-1 pr-2 font-mono text-ink">
                  {run.metrics.tasksCompleted} / {run.metrics.tasksFailed}
                </td>
                <td className="py-1 pr-2 font-mono text-ink">{formatMetric(run.metrics.averageResponseTimeSeconds)}</td>
                <td className="py-1 pr-2 font-mono text-ink">{formatMetric(run.metrics.averageRecoveryTimeSeconds)}</td>
                <td className="py-1 pr-2 font-mono text-ink">{run.pendingApprovals}</td>
                <td className="py-1 pr-2 font-mono text-ink">{formatMetric(run.finalUnservedDemandMbps)}</td>
                <td className="py-1 font-mono text-ink">{run.finalActiveLinks}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-[8px] leading-relaxed text-ink-faint">
        Best completed-task run: {best.label}. Metrics come from actual decisions and state in each isolated simulation. Pending approvals are not auto-approved because no human is present in an automated comparison run.
      </div>
      <details>
        <summary className="cursor-pointer text-[9px] font-medium text-ink-muted">Event sequence and limitations</summary>
        <ul className="mt-1 list-disc pl-4 text-[8px] leading-relaxed text-ink-faint">
          {result.eventSequence.map((event, index) => (
            <li key={`${title}-event-${index}`}>
              T+{event.atSimSeconds} s: {event.description}
            </li>
          ))}
          {result.limitations.map((limitation, index) => (
            <li key={`${title}-limit-${index}`}>{limitation}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function ExperimentCard({ experimentId, context }: { experimentId: AgentExperimentId; context: AutonomyExperimentContext }) {
  const experiment = AUTONOMY_EXPERIMENTS.find((entry) => entry.id === experimentId);
  const applyExperimentSetup = useAutonomyStore((state) => state.applyExperimentSetup);
  const setActiveTab = useAutonomyStore((state) => state.setActiveTab);
  const selectAgent = useAutonomyStore((state) => state.selectAgent);
  const snapshot = useAutonomyStore((state) => state.snapshot);
  if (experiment === undefined) return null;
  const progress = evaluateAutonomyExperiment(experimentId, context);
  const percent = Math.round((progress.completedCount / Math.max(1, progress.totalCount)) * 100);
  return (
    <div className={cn("rounded border p-2", progress.completed ? "border-signal/45 bg-signal/[0.04]" : "border-line bg-void/25")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold text-ink">{experiment.title}</div>
          <div className="text-[8px] text-ink-faint">
            {experiment.difficulty} · about {experiment.estimatedMinutes} min · {progress.completedCount}/{progress.totalCount} criteria complete
          </div>
        </div>
        <span className={cn("rounded border px-1.5 py-0.5 text-[8px] font-medium", progress.completed ? "border-signal/45 text-signal" : "border-line text-ink-muted")}>
          {progress.completed ? "✓ Complete" : `${percent}%`}
        </span>
      </div>
      <p className="mt-1 text-[9px] leading-relaxed text-ink-muted">{experiment.shortDescription}</p>
      <div className="mt-1.5 flex flex-wrap gap-1">
        <button type="button" onClick={() => applyExperimentSetup(experimentId)} className={smallButtonClass(true)}>
          {experiment.setupAction}
        </button>
        <button type="button" onClick={() => setActiveTab(EXPERIMENT_TAB[experimentId])} className={smallButtonClass()}>
          Open related area
        </button>
        {snapshot !== null && snapshot.agents[0] !== undefined ? (
          <button type="button" onClick={() => { selectAgent(snapshot.agents[0]!.id); setActiveTab("decisions"); }} className={smallButtonClass()}>
            Inspect agent decision
          </button>
        ) : null}
      </div>
      <details className="mt-1.5">
        <summary className="cursor-pointer text-[9px] font-medium text-ink-muted">Learning objectives, steps, and completion criteria</summary>
        <div className="mt-1 space-y-1.5 text-[8px] leading-relaxed text-ink-faint">
          <div>
            <div className="font-semibold uppercase tracking-[0.06em] text-ink-muted">Learning objectives</div>
            <ul className="list-disc pl-4">
              {experiment.learningObjectives.map((objective) => (
                <li key={objective}>{objective}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="font-semibold uppercase tracking-[0.06em] text-ink-muted">Steps</div>
            <ol className="list-decimal pl-4">
              {experiment.instructions.map((instruction) => (
                <li key={instruction}>{instruction}</li>
              ))}
            </ol>
          </div>
          <div>
            <div className="font-semibold uppercase tracking-[0.06em] text-ink-muted">Completion criteria from actual state</div>
            <ul className="space-y-0.5">
              {progress.criteria.map((criterion) => (
                <li key={criterion.id} className={criterion.complete ? "text-signal" : "text-ink-faint"}>
                  <span aria-hidden="true">{criterion.complete ? "✓" : "○"}</span> {criterion.label}: {criterion.detail}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-ink-muted">{experiment.explanation}</p>
        </div>
      </details>
    </div>
  );
}

export function AutonomyLaboratoryPanel() {
  const snapshot = useAutonomyStore((state) => state.snapshot);
  const activity = useAutonomyStore((state) => state.activity);
  const policyComparison = useAutonomyStore((state) => state.policyComparison);
  const strategyComparison = useAutonomyStore((state) => state.strategyComparison);
  const demandSurgeApplied = useAutonomyStore((state) => state.demandSurgeApplied);
  const createAgent = useAutonomyStore((state) => state.createAgent);
  const initializeTwinRuntime = useAutonomyStore((state) => state.initializeTwinRuntime);
  const stepTwinExperiment = useAutonomyStore((state) => state.stepTwinExperiment);
  const runPolicyComparison = useAutonomyStore((state) => state.runPolicyComparison);
  const runStrategyComparison = useAutonomyStore((state) => state.runStrategyComparison);
  const resetActivity = useAutonomyStore((state) => state.resetActivity);
  const openTutorial = useAutonomyStore((state) => state.openTutorial);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const operationsActive = useSimulationStore((state) => state.simulationState.operations !== null && state.simulationState.operations !== undefined);
  const twinSnapshot = useRealWorldStore((state) => state.twinSnapshot);

  const [name, setName] = useState("Custom operations agent");
  const [type, setType] = useState<AgentType>("satellite-operations");
  const [assignmentId, setAssignmentId] = useState<string>("");
  const [policyType, setPolicyType] = useState<AgentPolicyType>("utility-based");
  const [preset, setPreset] = useState<PolicyPresetId>("balanced");
  const [autonomyLevel, setAutonomyLevel] = useState<AutonomyLevel>(3);
  const [objectiveLabel, setObjectiveLabel] = useState("Maintain assigned infrastructure");
  const [objectiveDescription, setObjectiveDescription] = useState("Monitor assigned infrastructure and recommend or execute bounded actions that preserve service.");
  const [peers, setPeers] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  if (snapshot === null) return <p className="text-[10px] text-ink-muted">Initializing agent runtime…</p>;

  const assignmentOptions =
    type === "satellite-operations"
      ? satellites.map((satellite) => ({ id: satellite.id, label: satellite.name }))
      : type === "ground-station-operations"
        ? groundStations.map((station) => ({ id: station.id, label: station.name }))
        : [];
  const context: AutonomyExperimentContext = {
    activity,
    snapshot,
    policyComparison,
    strategyComparison,
    operationsActive,
    demandSurgeApplied,
  };
  const selectedAssignment =
    assignmentId.length > 0 && assignmentOptions.some((option) => option.id === assignmentId)
      ? assignmentId
      : (assignmentOptions[0]?.id ?? "");

  const submitAgent = (): void => {
    if (name.trim().length === 0) {
      setFormError("Agent name is required.");
      return;
    }
    if (assignmentOptions.length > 0 && selectedAssignment.length === 0) {
      setFormError("This agent type requires an existing infrastructure assignment.");
      return;
    }
    const result = createAgent({
      name: name.trim(),
      type,
      assignmentId: assignmentOptions.length > 0 ? selectedAssignment : null,
      policyType,
      policyPreset: preset,
      autonomyLevel,
      objectiveLabel: objectiveLabel.trim(),
      objectiveDescription: objectiveDescription.trim(),
      communicationPeers: peers,
    });
    if (result.ok) {
      setFormError(null);
      setPeers([]);
    } else {
      setFormError(result.reason ?? "Agent could not be created.");
    }
  };

  return (
    <div className="space-y-3">
      <section className="rounded border border-line bg-void/25 p-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[11px] font-semibold text-ink">Guided autonomous systems tutorial</h3>
            <p className="text-[9px] text-ink-faint">Create an agent, assign infrastructure, set autonomy, inspect a decision, approve or reject, and evaluate the outcome.</p>
          </div>
          <button type="button" onClick={openTutorial} className={smallButtonClass(true)}>
            Open tutorial
          </button>
        </div>
      </section>

      <section className="rounded border border-line bg-void/25 p-2">
        <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Create an autonomous agent</div>
        <p className="mb-1.5 text-[8px] leading-relaxed text-ink-faint">
          Agents are deterministic simulated entities. They do not represent real spacecraft autonomy. Each agent type has fixed capabilities and operates through the existing simulation engine and authorization rules.
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="col-span-2 block">
            <span className="text-[9px] text-ink-faint">Agent name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} className={cn(smallInputClass(), "mt-0.5")} />
          </label>
          <label className="block">
            <span className="text-[9px] text-ink-faint">Agent type</span>
            <select
              value={type}
              onChange={(event) => {
                const nextType = event.target.value as AgentType;
                setType(nextType);
                setPolicyType(defaultPolicyTypeForAgent(nextType));
                setAssignmentId("");
                setPeers([]);
              }}
              className={cn(smallInputClass(), "mt-0.5")}
            >
              {AGENT_TYPES.map((entry) => (
                <option key={entry} value={entry}>
                  {AGENT_TYPE_LABELS[entry]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[9px] text-ink-faint">Decision policy</span>
            <select value={policyType} onChange={(event) => setPolicyType(event.target.value as AgentPolicyType)} className={cn(smallInputClass(), "mt-0.5")}>
              {POLICY_TYPES.map((entry) => (
                <option key={entry} value={entry}>
                  {POLICY_TYPE_LABELS[entry]}
                </option>
              ))}
            </select>
          </label>
          {assignmentOptions.length > 0 ? (
            <label className="col-span-2 block">
              <span className="text-[9px] text-ink-faint">Assign infrastructure</span>
              <select value={selectedAssignment} onChange={(event) => setAssignmentId(event.target.value)} className={cn(smallInputClass(), "mt-0.5")}>
                {assignmentOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="col-span-2 rounded border border-line/70 bg-abyss/30 px-2 py-1.5 text-[9px] text-ink-faint">
              {type === "network-coordination" || type === "mission-management" || type === "sustainability-monitoring" || type === "infrastructure-recovery"
                ? AGENT_TYPE_DESCRIPTIONS[type]
                : "Select an asset type to assign infrastructure."}
            </div>
          )}
          <label className="block">
            <span className="text-[9px] text-ink-faint">Policy preset</span>
            <select value={preset} onChange={(event) => setPreset(event.target.value as PolicyPresetId)} className={cn(smallInputClass(), "mt-0.5")}>
              {POLICY_PRESET_METADATA.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[9px] text-ink-faint">Autonomy level</span>
            <select value={autonomyLevel} onChange={(event) => setAutonomyLevel(Number(event.target.value) as AutonomyLevel)} className={cn(smallInputClass(), "mt-0.5")}>
              {([1, 2, 3, 4] as const).map((level) => (
                <option key={level} value={level}>
                  {AUTONOMY_LEVEL_LABELS[level]}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 block">
            <span className="text-[9px] text-ink-faint">Objective label</span>
            <input value={objectiveLabel} onChange={(event) => setObjectiveLabel(event.target.value)} className={cn(smallInputClass(), "mt-0.5")} />
          </label>
          <label className="col-span-2 block">
            <span className="text-[9px] text-ink-faint">Objective description</span>
            <textarea
              value={objectiveDescription}
              onChange={(event) => setObjectiveDescription(event.target.value)}
              rows={2}
              className="mt-0.5 w-full rounded border border-line bg-void/50 px-2 py-1.5 text-[10px] text-ink outline-none focus:border-accent/60"
            />
          </label>
        </div>
        <details className="mt-1.5">
          <summary className="cursor-pointer text-[9px] font-medium text-ink-muted">Communication peer relationships ({peers.length} selected)</summary>
          <div className="mt-1 max-h-28 space-y-1 overflow-y-auto rounded border border-line bg-abyss/30 p-1.5">
            {snapshot.agents.map((agent) => (
              <label key={agent.id} className="flex cursor-pointer items-center gap-1.5 text-[9px] text-ink-muted">
                <input
                  type="checkbox"
                  checked={peers.includes(agent.id)}
                  onChange={() => setPeers((current) => (current.includes(agent.id) ? current.filter((entry) => entry !== agent.id) : [...current, agent.id]))}
                  className="h-3.5 w-3.5 accent-accent"
                />
                <span className="truncate">{agent.name}</span>
                <span className="ml-auto shrink-0 text-[8px] text-ink-faint">{AGENT_TYPE_SHORT_LABELS[agent.type]}</span>
              </label>
            ))}
          </div>
        </details>
        {formError !== null ? <p className="mt-1 text-[9px] text-danger">{formError}</p> : null}
        <button type="button" onClick={submitAgent} className={cn(smallButtonClass(true), "mt-1.5")}>
          Create agent
        </button>
      </section>

      <section className="rounded border border-line bg-void/25 p-2">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[11px] font-semibold text-ink">Isolated Digital Twin multi-agent experiment</h3>
            <p className="text-[8px] leading-relaxed text-ink-faint">
              Agents initialize from the loaded isolated twin snapshot. Real catalog records are never modified. Agent assumptions stay separate from sourced data, and demand or allocation actions are rejected because Digital Twin Mode does not expose those controls.
            </p>
          </div>
          <span className="rounded border border-signal/40 px-1.5 py-0.5 text-[8px] text-signal">ISOLATED · SIMULATED</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" onClick={initializeTwinRuntime} className={smallButtonClass(snapshot.mode === "isolated-digital-twin")}>
            Initialize from loaded twin
          </button>
          {snapshot.mode === "isolated-digital-twin" ? (
            <button type="button" onClick={stepTwinExperiment} className={smallButtonClass(true)}>
              Step twin and run agent cycle
            </button>
          ) : null}
        </div>
        <div className="mt-1 text-[8px] text-ink-faint">
          {twinSnapshot === null
            ? "No Digital Twin is loaded. Open Real-World Space and load a Digital Twin first."
            : `Loaded twin: ${twinSnapshot.name} · isolated simulation time T+${twinSnapshot.simulationTimeSeconds} s · ${twinSnapshot.state.satellites.length} twin satellites`}
          {snapshot.mode === "isolated-digital-twin" ? " · Agents are currently attached to the isolated twin." : ""}
        </div>
      </section>

      <section className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold text-ink">Policy and strategy comparison</h3>
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={runPolicyComparison} className={smallButtonClass()}>
              Run policy comparison
            </button>
            <button type="button" onClick={runStrategyComparison} className={smallButtonClass()}>
              Run autonomy strategy comparison
            </button>
          </div>
        </div>
        <div className="rounded border border-line bg-void/25 p-2 text-[8px] leading-relaxed text-ink-faint">
          <div className="font-mono text-[10px] text-ink">{UTILITY_FORMULA_DISPLAY}</div>
          <div>{UTILITY_FORMULA_LEGEND}</div>
          <div className="mt-0.5">
            Each comparison creates fresh isolated simulations with identical scenario initial state, fixed one-second steps, the same deterministic event sequence, and the same decision interval. Runs never change the active simulation, saved designs, or Digital Twin state. Pending human approvals remain pending because no human is present in an automated run.
          </div>
        </div>
        <ComparisonTable title="Policy comparison under identical conditions" result={policyComparison} />
        <ComparisonTable title="Human versus autonomous control strategies" result={strategyComparison} />
        {policyComparison === null && strategyComparison === null ? (
          <p className="text-[9px] text-ink-faint">
            Run a comparison to evaluate resource efficiency, mission continuity, resilience, cooperative behavior, and the four autonomy strategies using actual isolated decisions.
          </p>
        ) : null}
      </section>

      <section className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold text-ink">Guided experiments</h3>
          <button type="button" onClick={resetActivity} className={smallButtonClass()}>
            Reset experiment progress
          </button>
        </div>
        {AUTONOMY_EXPERIMENTS.map((experiment) => (
          <ExperimentCard key={experiment.id} experimentId={experiment.id} context={context} />
        ))}
      </section>

      <section className="rounded border border-line bg-void/25 p-2 text-[8px] leading-relaxed text-ink-faint">
        <div className="text-[9px] font-semibold text-ink-muted">Evaluation metrics from actual runtime behavior</div>
        <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5">
          <span>Mission completion rate: <span className="font-mono text-ink">{formatPercent(snapshot.metrics.missionCompletionRate)}</span></span>
          <span>Tasks completed / failed: <span className="font-mono text-ink">{snapshot.metrics.tasksCompleted} / {snapshot.metrics.tasksFailed}</span></span>
          <span>Average response time: <span className="font-mono text-ink">{formatMetric(snapshot.metrics.averageResponseTimeSeconds)} s</span></span>
          <span>Average recovery time: <span className="font-mono text-ink">{formatMetric(snapshot.metrics.averageRecoveryTimeSeconds)} s</span></span>
          <span>Resource consumption: <span className="font-mono text-ink">{formatMetric(snapshot.metrics.resourceUnitsUsed)} units</span></span>
          <span>Coordination overhead: <span className="font-mono text-ink">{formatMetric(snapshot.metrics.coordinationOverhead)}</span></span>
          <span>Communication failures: <span className="font-mono text-ink">{snapshot.metrics.communicationFailures}</span></span>
          <span>Unauthorized attempts: <span className="font-mono text-ink">{snapshot.metrics.unauthorizedActionAttempts}</span></span>
          <span>Human interventions recorded: <span className="font-mono text-ink">{formatMetric(snapshot.metrics.humanInterventions)}</span></span>
          <span>Actions executed / rejected: <span className="font-mono text-ink">{snapshot.metrics.actionsExecuted} / {snapshot.metrics.actionsRejected}</span></span>
        </div>
      </section>
    </div>
  );
}
