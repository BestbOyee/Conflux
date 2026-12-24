/**
 * Priority demand profile read helpers. Demand is expressed in Mbps per node
 * key (`kind:id`) and priority class; missing profiles fall back to the
 * existing Phase 4 per-link default demand for the general class.
 */

import { DEMAND_PRIORITY_ORDER, DEMAND_PRIORITY_METADATA } from "@/lib/operations/core/OperationsConfig";
import { getCurrentPriorityDemand } from "@/lib/operations/decision-support/InterventionEvaluator";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import type { DemandPriority, NetworkNodeRef } from "@/types/network";
import type { SimulationState } from "@/types/simulation";

export interface NodeDemandProfileView {
  node: NetworkNodeRef;
  name: string;
  key: string;
  hasExplicitProfile: boolean;
  byPriority: Record<DemandPriority, number>;
  totalMbps: number;
}

/** Current demand by priority for one node, including Phase 4 fallback for general. */
export function getNodeDemandView(state: SimulationState, node: NetworkNodeRef): NodeDemandProfileView {
  const key = nodeKey(node);
  const name =
    node.kind === "satellite"
      ? state.satellites.find((satellite) => satellite.id === node.id)?.name ?? node.id
      : state.groundStations.find((station) => station.id === node.id)?.name ?? node.id;
  const profile = state.operations?.demandByNodeKeyByPriority[key];
  const byPriority = {} as Record<DemandPriority, number>;
  let totalMbps = 0;
  for (const priority of DEMAND_PRIORITY_ORDER) {
    const value =
      profile !== undefined
        ? profile[priority] ?? 0
        : getCurrentPriorityDemand(state, node, priority);
    byPriority[priority] = value;
    totalMbps += value;
  }
  return {
    node,
    name,
    key,
    hasExplicitProfile: profile !== undefined,
    byPriority,
    totalMbps,
  };
}

/** All satellite and ground-station demand profiles, sorted deterministically. */
export function listNodeDemandViews(state: SimulationState): NodeDemandProfileView[] {
  const nodes: NetworkNodeRef[] = [
    ...state.groundStations
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((station) => ({ kind: "ground-station" as const, id: station.id })),
    ...state.satellites
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((satellite) => ({ kind: "satellite" as const, id: satellite.id })),
  ];
  return nodes.map((node) => getNodeDemandView(state, node));
}

export function summaryTextForPriority(priority: DemandPriority): string {
  const metadata = DEMAND_PRIORITY_METADATA[priority];
  return `${metadata.label} — ${metadata.description}`;
}
