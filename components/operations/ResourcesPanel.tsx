"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Gauge } from "lucide-react";
import {
  DEMAND_ALLOCATION_POLICIES,
  DEMAND_POLICY_METADATA,
  DEMAND_PRIORITY_METADATA,
  DEMAND_PRIORITY_ORDER,
} from "@/lib/operations/core/OperationsConfig";
import {
  getPriorityAllocationSummary,
  listLinkAllocationRows,
  listOverloadedLinkRows,
  priorityServedFraction,
} from "@/lib/operations/resources/CommunicationAllocator";
import { getNodeDemandView } from "@/lib/operations/resources/DemandModel";
import { buildOperationalResourceSummary } from "@/lib/operations/resources/ResourceManager";
import { cn } from "@/lib/utils/cn";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { DemandAllocationPolicy, DemandPriority, NetworkNodeRef } from "@/types/network";
import { EmptyNote, SectionCard, StatusBadge, formatMbps, formatPercent } from "./ui";

const PRIORITY_SHORT: Record<DemandPriority, string> = {
  emergency: "Emergency",
  "critical-infrastructure": "Critical",
  "navigation-timing": "Nav / timing",
  scientific: "Scientific",
  general: "General",
};

export function ResourcesPanel() {
  const state = useSimulationStore((s) => s.simulationState);
  const setAllocationPolicy = useOperationsStore((s) => s.setAllocationPolicy);
  const setDemand = useOperationsStore((s) => s.setDemand);
  const notify = useFeedbackStore((s) => s.notify);

  const operations = state.operations ?? null;
  const [policyChoice, setPolicyChoice] = useState<DemandAllocationPolicy | null>(null);
  const policyDraft = policyChoice ?? operations?.allocationPolicy ?? "priority";
  const [nodeKeyChoice, setNodeKeyChoice] = useState<string>(`ground-station:${state.groundStations[0]?.id ?? ""}`);
  const [demandDraft, setDemandDraft] = useState<{
    key: string;
    values: Record<DemandPriority, string>;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const nodeOptions = useMemo(
    () => [
      ...state.groundStations.map((station) => ({
        key: `ground-station:${station.id}`,
        label: `${station.name} (ground station)`,
        node: { kind: "ground-station" as const, id: station.id },
      })),
      ...state.satellites.map((satellite) => ({
        key: `satellite:${satellite.id}`,
        label: `${satellite.name} (satellite)`,
        node: { kind: "satellite" as const, id: satellite.id },
      })),
    ],
    [state.groundStations, state.satellites],
  );

  const selectedNodeRef: NetworkNodeRef = useMemo(() => {
    const [kind, ...rest] = nodeKeyChoice.split(":");
    return kind === "satellite"
      ? { kind: "satellite", id: rest.join(":") }
      : { kind: "ground-station", id: rest.join(":") };
  }, [nodeKeyChoice]);

  const nodeDemand = useMemo(() => getNodeDemandView(state, selectedNodeRef), [state, selectedNodeRef]);
  const draftValues: Record<DemandPriority, string> =
    demandDraft !== null && demandDraft.key === nodeDemand.key
      ? demandDraft.values
      : (Object.fromEntries(
          DEMAND_PRIORITY_ORDER.map((priority) => [
            priority,
            String(Math.round(nodeDemand.byPriority[priority] ?? 0)),
          ]),
        ) as Record<DemandPriority, string>);
  const updateDraft = (priority: DemandPriority, value: string): void => {
    setDemandDraft({ key: nodeDemand.key, values: { ...draftValues, [priority]: value } });
  };

  const prioritySummary = useMemo(() => getPriorityAllocationSummary(state), [state]);
  const linkRows = useMemo(() => listLinkAllocationRows(state), [state]);
  const overloadedRows = useMemo(() => listOverloadedLinkRows(state), [state]);
  const resourceSummary = useMemo(() => buildOperationalResourceSummary(state), [state]);

  const applyPolicy = (): void => {
    const result = setAllocationPolicy(policyDraft);
    if (!result.accepted) {
      setFeedback({ ok: false, message: result.reason ?? "Allocation policy could not be changed." });
      notify({ kind: "warning", message: "Policy change rejected", detail: result.reason });
      return;
    }
    setPolicyChoice(null);
    setFeedback({
      ok: true,
      message: `Allocation policy set to ${DEMAND_POLICY_METADATA[policyDraft].label}. The network recalculated immediately.`,
    });
    notify({ kind: "info", message: "Allocation policy changed", detail: DEMAND_POLICY_METADATA[policyDraft].label });
  };

  const saveDemand = (): void => {
    let saved = 0;
    let lastReason: string | undefined;
    for (const priority of DEMAND_PRIORITY_ORDER) {
      const value = Number(draftValues[priority]);
      if (!Number.isFinite(value) || value < 0) {
        setFeedback({ ok: false, message: `${PRIORITY_SHORT[priority]} demand must be zero or greater.` });
        return;
      }
      const current = nodeDemand.byPriority[priority] ?? 0;
      if (Math.abs(current - value) > 1e-9 || !nodeDemand.hasExplicitProfile) {
        const result = setDemand(selectedNodeRef, priority, value);
        if (!result.accepted) {
          lastReason = result.reason;
          break;
        }
        saved += 1;
      }
    }
    if (lastReason !== undefined) {
      setFeedback({ ok: false, message: lastReason });
      notify({ kind: "warning", message: "Demand change rejected", detail: lastReason });
      return;
    }
    setFeedback({
      ok: true,
      message:
        saved > 0
          ? `Saved demand profile for ${nodeDemand.name}. The network recalculated with the new offered demand.`
          : "Demand values unchanged.",
    });
    notify({ kind: "info", message: "Demand profile updated", detail: nodeDemand.name });
  };

  return (
    <div className="flex flex-col gap-3">
      <SectionCard title="Allocation policy" subtitle="Deterministic priority traffic allocation over the real network graph.">
        <div className="grid gap-1.5">
          {DEMAND_ALLOCATION_POLICIES.map((policy) => {
            const selected = policyDraft === policy;
            return (
              <label
                key={policy}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2 text-[10px]",
                  selected ? "border-accent/50 bg-accent/[0.06]" : "border-line bg-void/25",
                )}
              >
                <input
                  type="radio"
                  name="allocation-policy"
                  className="mt-0.5"
                  checked={selected}
                  onChange={() => setPolicyChoice(policy)}
                />
                <span>
                  <span className="block font-medium text-ink">{DEMAND_POLICY_METADATA[policy].label}</span>
                  <span className="mt-0.5 block leading-relaxed text-ink-muted">
                    {DEMAND_POLICY_METADATA[policy].description}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={applyPolicy} className="cf-btn cf-btn-primary h-8 text-[11px]">
            Apply policy & recalculate
          </button>
          <span className="text-[9px] text-ink-faint">
            Current: <span className="text-ink-muted">{operations?.allocationPolicy ?? "none"}</span>
            {operations?.allocationPolicy === policyDraft ? " (unchanged)" : " → selected"}
          </span>
        </div>
        {feedback !== null ? (
          <p
            className={cn(
              "mt-2 rounded-md border px-2.5 py-2 text-[10px]",
              feedback.ok ? "border-signal/35 bg-signal/[0.06] text-ink-muted" : "border-danger/35 bg-danger/[0.06] text-ink-muted",
            )}
          >
            {feedback.message}
          </p>
        ) : null}
      </SectionCard>

      <SectionCard
        title="Priority service summary"
        subtitle="Served and unserved demand by priority class across active links at the current simulated time."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[26rem] text-left text-[10px]">
            <thead className="text-[9px] uppercase tracking-[0.08em] text-ink-faint">
              <tr>
                <th className="pb-1 pr-2">Priority</th>
                <th className="pb-1 pr-2">Served</th>
                <th className="pb-1 pr-2">Unserved</th>
                <th className="pb-1">Served fraction</th>
              </tr>
            </thead>
            <tbody>
              {DEMAND_PRIORITY_ORDER.map((priority) => (
                <tr key={priority} className="border-t border-line/70">
                  <td className="py-1.5 pr-2 text-ink">
                    {DEMAND_PRIORITY_METADATA[priority].shortLabel}
                    <span className="ml-1 font-mono text-[9px] text-ink-faint">#{DEMAND_PRIORITY_METADATA[priority].rank}</span>
                  </td>
                  <td className="py-1.5 pr-2 font-mono tabular-nums text-ink">
                    {formatMbps(prioritySummary.servedByPriorityMbps[priority] ?? 0)}
                  </td>
                  <td className="py-1.5 pr-2 font-mono tabular-nums text-ink">
                    {formatMbps(prioritySummary.unservedByPriorityMbps[priority] ?? 0)}
                  </td>
                  <td className="py-1.5 font-mono tabular-nums text-ink">
                    {formatPercent(priorityServedFraction(prioritySummary, priority))}
                  </td>
                </tr>
              ))}
              <tr className="border-t border-line text-ink">
                <td className="py-1.5 pr-2 font-medium">Total</td>
                <td className="py-1.5 pr-2 font-mono tabular-nums">{formatMbps(prioritySummary.servedTotalMbps)}</td>
                <td className="py-1.5 pr-2 font-mono tabular-nums">{formatMbps(prioritySummary.unservedTotalMbps)}</td>
                <td className="py-1.5 font-mono tabular-nums">{formatPercent(prioritySummary.servedFraction)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
          Demand is offered per active link from endpoint profiles (largest profile per class). Demand on nodes with no
          active links counts as unserved. Shared node capacity is enforced per node and allocation order is
          deterministic. Capacity units: megabits per second (Mbps).
        </p>
      </SectionCard>

      <SectionCard
        title="Overloaded links"
        subtitle="Active links with offered demand above capacity or unserved demand at the current simulated time."
        right={<span className="cf-badge">{overloadedRows.length} overloaded</span>}
      >
        {overloadedRows.length === 0 ? (
          <EmptyNote>
            No active link is overloaded at the current simulated time. {linkRows.length} active link(s) are within
            capacity. Continue to monitor as demand, visibility, or capacity changes.
          </EmptyNote>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {overloadedRows.map((row) => (
              <li key={row.linkId} className="rounded-md border border-warn/35 bg-warn/[0.04] px-2.5 py-2 text-[10px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 text-warn" />
                  <span className="font-medium text-ink">
                    {row.sourceLabel} ↔ {row.destinationLabel}
                  </span>
                  <span className="cf-badge cf-badge-degraded">overloaded</span>
                  <span className="ml-auto font-mono text-[9px] tabular-nums text-ink-faint">{row.linkId}</span>
                </div>
                <p className="mt-1 text-ink-muted">
                  Offered {formatMbps(row.offeredDemandMbps)} · allocated {formatMbps(row.allocatedDemandMbps)} · capacity{" "}
                  {formatMbps(row.capacityMbps)} · unserved {formatMbps(row.unservedDemandMbps)} · utilization{" "}
                  {formatPercent(row.utilization)}
                </p>
                {row.priorityAllocation !== null ? (
                  <p className="mt-1 text-[9px] text-ink-faint">
                    Priority allocation:{" "}
                    {DEMAND_PRIORITY_ORDER.map((priority) => {
                      const entry = row.priorityAllocation?.[priority];
                      return entry !== undefined
                        ? `${PRIORITY_SHORT[priority]} ${entry.allocatedDemandMbps.toFixed(0)}/${entry.offeredDemandMbps.toFixed(0)}`
                        : null;
                    })
                      .filter((line): line is string => line !== null)
                      .join(" · ")}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Demand profile editor" subtitle="Set offered demand per node and priority class. Changes affect the real network immediately.">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[10px] text-ink-muted">
            Network node
            <select
              value={nodeKeyChoice}
              onChange={(event) => setNodeKeyChoice(event.target.value)}
              className="cf-input h-8 w-full text-[11px]"
            >
              {nodeOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="rounded border border-line/70 bg-void/20 px-2 py-1.5 text-[10px]">
            <div className="text-ink-faint">Profile status</div>
            <div className="text-ink">
              {nodeDemand.hasExplicitProfile
                ? "Explicit profile: missing classes count as 0."
                : "No explicit profile: general falls back to Phase 4 default demand; other classes are 0."}
            </div>
            <div className="mt-0.5 text-[9px] text-ink-faint">
              Current total: {formatMbps(nodeDemand.totalMbps)} across all classes.
            </div>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {DEMAND_PRIORITY_ORDER.map((priority) => (
            <label key={priority} className="flex flex-col gap-1 text-[10px] text-ink-muted">
              {PRIORITY_SHORT[priority]} (Mbps)
              <input
                type="number"
                min={0}
                step={10}
                value={draftValues[priority]}
                onChange={(event) => updateDraft(priority, event.target.value)}
                className="cf-input h-8 w-full text-[11px]"
              />
            </label>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={saveDemand} className="cf-btn cf-btn-primary h-8 text-[11px]">
            <Gauge aria-hidden="true" className="h-3.5 w-3.5" />
            Save demand profile
          </button>
          <span className="text-[9px] text-ink-faint">
            Values are validated by the engine (0 to 1,000,000 Mbps); the network recalculates deterministically.
          </span>
        </div>
      </SectionCard>

      <SectionCard title="Active link allocation" subtitle="Real per-link capacity, demand, utilization, and unserved demand.">
        {linkRows.length === 0 ? (
          <EmptyNote>No active communication links at the current simulated time.</EmptyNote>
        ) : (
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[34rem] text-left text-[10px]">
              <thead className="sticky top-0 bg-panel text-[9px] uppercase tracking-[0.08em] text-ink-faint">
                <tr>
                  <th className="py-1 pr-2">Link</th>
                  <th className="py-1 pr-2">Type</th>
                  <th className="py-1 pr-2">Offered</th>
                  <th className="py-1 pr-2">Allocated</th>
                  <th className="py-1 pr-2">Capacity</th>
                  <th className="py-1 pr-2">Unserved</th>
                  <th className="py-1">Utilization</th>
                </tr>
              </thead>
              <tbody>
                {linkRows.map((row) => (
                  <tr key={row.linkId} className={cn("border-t border-line/70", row.overloaded && "bg-warn/[0.04]")}>
                    <td className="py-1 pr-2">
                      <span className="block text-ink">{row.sourceLabel} ↔ {row.destinationLabel}</span>
                      <span className="block font-mono text-[9px] text-ink-faint">{row.linkId}</span>
                    </td>
                    <td className="py-1 pr-2 text-ink-muted">{row.type === "inter-satellite" ? "ISL" : "sat-ground"}</td>
                    <td className="py-1 pr-2 font-mono tabular-nums text-ink">{row.offeredDemandMbps.toFixed(0)}</td>
                    <td className="py-1 pr-2 font-mono tabular-nums text-ink">{row.allocatedDemandMbps.toFixed(0)}</td>
                    <td className="py-1 pr-2 font-mono tabular-nums text-ink">{row.capacityMbps.toFixed(0)}</td>
                    <td className="py-1 pr-2 font-mono tabular-nums text-ink">{row.unservedDemandMbps.toFixed(0)}</td>
                    <td className="py-1 font-mono tabular-nums text-ink">{formatPercent(row.utilization, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-1.5 text-[9px] text-ink-faint">
          Columns in Mbps; utilization is allocated demand divided by link capacity. Rows sorted by unserved demand, then
          utilization, then id.
        </p>
      </SectionCard>

      <SectionCard title="Operational resource budget & tradeoffs" subtitle="Transparent categories. Values are illustrative relative units or model units, not procurement cost.">
        <div className="grid gap-1.5 sm:grid-cols-2">
          {resourceSummary.categories.map((category) => (
            <div key={category.id} className="rounded-md border border-line/70 bg-void/20 px-2.5 py-2 text-[10px]">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium text-ink">{category.label}</span>
                <StatusBadge status={category.id === "budget" && operations !== null && operations.budget.spentUnits >= operations.budget.totalUnits ? "failed" : "active"} />
              </div>
              <div className="mt-0.5 font-mono text-[10px] tabular-nums text-accent-strong">{category.value}</div>
              <p className="mt-1 leading-relaxed text-ink-muted">{category.detail}</p>
              <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">{category.assumption}</p>
            </div>
          ))}
        </div>
        <details className="mt-2 text-[10px]">
          <summary className="cursor-pointer text-ink-muted hover:text-ink">Units, cost rules, and assumptions</summary>
          <ul className="mt-1 list-disc pl-4 text-[9px] leading-relaxed text-ink-faint">
            {resourceSummary.unitNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
            <li>
              Budget costs: maintenance {resourceSummary.costs.maintenancePerStartedHourUnits} units per started hour
              (minimum 1); repositioning {resourceSummary.costs.repositioningUnits} units; upgrade{" "}
              {resourceSummary.costs.upgradePerMbpsUnits} units per Mbps; max concurrent maintenance{" "}
              {resourceSummary.costs.maxConcurrentMaintenance}.
            </li>
          </ul>
        </details>
      </SectionCard>
    </div>
  );
}
