/**
 * Read helpers over the actual per-link allocation results produced by the
 * network model. No second allocation algorithm lives here; the engine and
 * network model remain the single source of truth.
 */

import { summarizePriorityAllocations } from "@/lib/simulation/network/capacity";
import { DEMAND_PRIORITY_ORDER } from "@/types/network";
import type { CommunicationLink, DemandPriority, PriorityClassAllocation } from "@/types/network";
import type { SimulationState } from "@/types/simulation";

export interface LinkAllocationRow {
  linkId: string;
  type: CommunicationLink["type"];
  sourceLabel: string;
  destinationLabel: string;
  capacityMbps: number;
  offeredDemandMbps: number;
  allocatedDemandMbps: number;
  unservedDemandMbps: number;
  utilization: number;
  remainingCapacityMbps: number;
  overloaded: boolean;
  priorityAllocation: Partial<Record<DemandPriority, PriorityClassAllocation>> | null;
}

function endpointName(link: CommunicationLink, kind: "source" | "destination", state: SimulationState): string {
  const endpoint = link[kind];
  if (endpoint.kind === "satellite") {
    return state.satellites.find((satellite) => satellite.id === endpoint.id)?.name ?? endpoint.id;
  }
  return state.groundStations.find((station) => station.id === endpoint.id)?.name ?? endpoint.id;
}

/** Active link allocation rows sorted by unserved demand, then utilization, then id. */
export function listLinkAllocationRows(state: SimulationState): LinkAllocationRow[] {
  return state.links
    .filter((link) => link.status === "active")
    .slice()
    .sort(
      (left, right) =>
        right.unservedDemandMbps - left.unservedDemandMbps ||
        right.utilization - left.utilization ||
        left.id.localeCompare(right.id),
    )
    .map((link) => ({
      linkId: link.id,
      type: link.type,
      sourceLabel: endpointName(link, "source", state),
      destinationLabel: endpointName(link, "destination", state),
      capacityMbps: link.capacityMbps,
      offeredDemandMbps: link.offeredDemandMbps,
      allocatedDemandMbps: link.allocatedDemandMbps,
      unservedDemandMbps: link.unservedDemandMbps,
      utilization: link.utilization,
      remainingCapacityMbps: link.remainingCapacityMbps,
      overloaded: link.unservedDemandMbps > 1e-9 || link.offeredDemandMbps > link.capacityMbps + 1e-9,
      priorityAllocation: link.priorityAllocation ?? null,
    }));
}

export function listOverloadedLinkRows(state: SimulationState): LinkAllocationRow[] {
  return listLinkAllocationRows(state).filter((row) => row.overloaded);
}

export interface PriorityAllocationSummary {
  servedByPriorityMbps: Record<DemandPriority, number>;
  unservedByPriorityMbps: Record<DemandPriority, number>;
  servedTotalMbps: number;
  unservedTotalMbps: number;
  offeredTotalMbps: number;
  servedFraction: number;
}

export function getPriorityAllocationSummary(state: SimulationState): PriorityAllocationSummary {
  const summary = summarizePriorityAllocations(state.links);
  const served = { ...summary.servedByPriorityMbps };
  const unserved = { ...summary.unservedByPriorityMbps };
  let servedTotal = 0;
  let unservedTotal = 0;
  for (const priority of DEMAND_PRIORITY_ORDER) {
    served[priority] = served[priority] ?? 0;
    unserved[priority] = unserved[priority] ?? 0;
    servedTotal += served[priority];
    unservedTotal += unserved[priority];
  }
  const offeredTotal = servedTotal + unservedTotal;
  return {
    servedByPriorityMbps: served,
    unservedByPriorityMbps: unserved,
    servedTotalMbps: servedTotal,
    unservedTotalMbps: unservedTotal,
    offeredTotalMbps: offeredTotal,
    servedFraction: offeredTotal <= 1e-9 ? 1 : Math.max(0, Math.min(1, servedTotal / offeredTotal)),
  };
}

/** Fraction served for one priority class from the current link allocations. */
export function priorityServedFraction(summary: PriorityAllocationSummary, priority: DemandPriority): number {
  const served = summary.servedByPriorityMbps[priority] ?? 0;
  const unserved = summary.unservedByPriorityMbps[priority] ?? 0;
  const offered = served + unserved;
  if (offered <= 1e-9) return 1;
  return Math.max(0, Math.min(1, served / offered));
}
