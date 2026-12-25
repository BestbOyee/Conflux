"use client";

import { useState } from "react";
import { Bot, Play } from "lucide-react";
import type { AgentPolicyType, AutonomyLevel, PolicyComparisonResult } from "@/types/agents";
import type { PolicyPresetId } from "@/lib/agents/policies/PolicyConfiguration";
import { POLICY_PRESET_METADATA } from "@/lib/agents/policies/PolicyConfiguration";
import {
  DESIGN_AUTONOMY_ASSUMPTIONS,
  runDesignAutonomyComparison,
} from "@/lib/agents/evaluation/DesignAutonomy";
import { useDesignStore } from "@/store/designStore";
import { useSimulationStore } from "@/store/simulationStore";
import { AUTONOMY_LEVEL_LABELS, POLICY_TYPE_LABELS, UTILITY_FORMULA_DISPLAY, UTILITY_FORMULA_LEGEND, formatMetric } from "@/components/autonomy/agentUi";
import { Badge, SectionCard } from "./ui";
import { cn } from "@/lib/utils/cn";

const POLICY_TYPES: readonly AgentPolicyType[] = ["rule-based", "priority-based", "utility-based", "cooperative"];

export function DesignAutonomyPanel() {
  const currentDesign = useDesignStore((state) => state.currentDesign);
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const [includeOperationalCoordination, setIncludeOperationalCoordination] = useState(true);
  const [policyType, setPolicyType] = useState<AgentPolicyType>("utility-based");
  const [policyPreset, setPolicyPreset] = useState<PolicyPresetId>("resilience-first");
  const [autonomyLevel, setAutonomyLevel] = useState<AutonomyLevel>(3);
  const [cooperative, setCooperative] = useState(true);
  const [result, setResult] = useState<PolicyComparisonResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resultDesignKey, setResultDesignKey] = useState<string>("");

  if (currentDesign === null) {
    return (
      <SectionCard title="Autonomous architecture study" description="Create or open a design draft to evaluate it with and without autonomous coordination.">
        <p className="text-[10px] text-ink-faint">No design draft is open.</p>
      </SectionCard>
    );
  }
  const designKey = `${currentDesign.id}:${currentDesign.updatedAtIso}:${currentDesign.satellites.length}:${currentDesign.groundStations.length}`;
  const isStale = result !== null && resultDesignKey !== designKey;

  const run = (): void => {
    try {
      setError(null);
      const next = runDesignAutonomyComparison({
        design: currentDesign,
        baseScenario: activeScenario,
        options: {
          policyType,
          policyPreset,
          autonomyLevel,
          cooperative,
          includeOperationalCoordination,
        },
        durationSimSeconds: 120,
      });
      setResult(next);
      setResultDesignKey(designKey);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Design autonomy comparison failed.");
    }
  };

  return (
    <SectionCard
      title="Autonomous architecture study"
      description="Evaluate how the current design draft behaves with no autonomous operational coordination compared with a configured agent architecture. Runs use isolated engines and never modify the draft, saved designs, saved reports, or the active simulation."
      explainId="design-evaluate-empty"
      actions={
        <button type="button" onClick={run} className="cf-btn cf-btn-primary h-8 text-[10px]">
          <Play aria-hidden="true" className="h-3.5 w-3.5" /> Run autonomy comparison
        </button>
      }
    >
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex items-center justify-between gap-2 rounded border border-line bg-void/25 px-2 py-1.5 text-[9px] text-ink-muted sm:col-span-2 lg:col-span-1">
          <span>Include operational coordination</span>
          <input type="checkbox" checked={includeOperationalCoordination} onChange={(event) => setIncludeOperationalCoordination(event.target.checked)} className="h-3.5 w-3.5 accent-accent" />
        </label>
        <label className="block">
          <span className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Policy type</span>
          <select value={policyType} onChange={(event) => setPolicyType(event.target.value as AgentPolicyType)} className="cf-input mt-0.5 h-7 w-full text-[9px]">
            {POLICY_TYPES.map((entry) => (
              <option key={entry} value={entry}>
                {POLICY_TYPE_LABELS[entry]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Policy focus</span>
          <select value={policyPreset} onChange={(event) => setPolicyPreset(event.target.value as PolicyPresetId)} className="cf-input mt-0.5 h-7 w-full text-[9px]">
            {POLICY_PRESET_METADATA.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Autonomy level</span>
          <select value={autonomyLevel} onChange={(event) => setAutonomyLevel(Number(event.target.value) as AutonomyLevel)} className="cf-input mt-0.5 h-7 w-full text-[9px]">
            {([1, 2, 3, 4] as const).map((level) => (
              <option key={level} value={level}>
                {AUTONOMY_LEVEL_LABELS[level]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between gap-2 rounded border border-line bg-void/25 px-2 py-1.5 text-[9px] text-ink-muted">
          <span>Cooperative policy bonus</span>
          <input type="checkbox" checked={cooperative} onChange={(event) => setCooperative(event.target.checked)} className="h-3.5 w-3.5 accent-accent" />
        </label>
      </div>

      <div className="mt-2 rounded border border-line/70 bg-abyss/30 p-2 text-[8px] leading-relaxed text-ink-faint">
        <div className="font-mono text-[10px] text-ink">{UTILITY_FORMULA_DISPLAY}</div>
        <div>{UTILITY_FORMULA_LEGEND}</div>
        <div className="mt-0.5">Evaluation uses the design draft inventory: {currentDesign.satellites.length} satellites, {currentDesign.groundStations.length} ground stations, {currentDesign.interSatelliteLinksEnabled ? "inter-satellite links enabled" : "inter-satellite links disabled"}. Model inputs are SIMULATED design definitions, not sourced records.</div>
      </div>

      {error !== null ? <p className="mt-2 text-[10px] text-danger">{error}</p> : null}

      {result !== null ? (
        <div className={cn("mt-2 space-y-1.5 rounded border p-2", isStale ? "border-warn/40 bg-warn/[0.04]" : "border-line bg-void/25")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-ink">Design autonomy comparison · {result.scenarioName}</span>
            {isStale ? <Badge tone="warn">Draft changed after this result</Badge> : <Badge tone="good">Current draft</Badge>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-[9px]">
              <thead>
                <tr className="border-b border-line text-[8px] uppercase tracking-[0.05em] text-ink-faint">
                  <th className="py-1 pr-2">Architecture</th>
                  <th className="py-1 pr-2">Executed</th>
                  <th className="py-1 pr-2">Tasks done / failed</th>
                  <th className="py-1 pr-2">Pending approvals</th>
                  <th className="py-1 pr-2">Final links</th>
                  <th className="py-1">Unserved Mbps</th>
                </tr>
              </thead>
              <tbody>
                {result.runs.map((run) => (
                  <tr key={run.configId} className="border-b border-line/50">
                    <td className="py-1 pr-2 text-ink">
                      <div className="font-medium">{run.label}</div>
                      <div className="text-[8px] text-ink-faint">
                        {POLICY_TYPE_LABELS[run.policyType]} · {AUTONOMY_LEVEL_LABELS[run.autonomyLevel].split(" — ")[0]}
                      </div>
                    </td>
                    <td className="py-1 pr-2 font-mono text-ink">{run.metrics.actionsExecuted}</td>
                    <td className="py-1 pr-2 font-mono text-ink">{run.metrics.tasksCompleted} / {run.metrics.tasksFailed}</td>
                    <td className="py-1 pr-2 font-mono text-ink">{run.pendingApprovals}</td>
                    <td className="py-1 pr-2 font-mono text-ink">{run.finalActiveLinks}</td>
                    <td className="py-1 font-mono text-ink">{formatMetric(run.finalUnservedDemandMbps)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="list-disc pl-4 text-[8px] leading-relaxed text-ink-faint">
            {DESIGN_AUTONOMY_ASSUMPTIONS.map((assumption) => (
              <li key={assumption}>{assumption}</li>
            ))}
            {result.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-1.5 text-[9px] text-ink-faint">
          <Bot aria-hidden="true" className="h-3.5 w-3.5" />
          Run the comparison to see how the same design performs with monitoring-only agents versus your selected architecture.
        </div>
      )}
    </SectionCard>
  );
}
