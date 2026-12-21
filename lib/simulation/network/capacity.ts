/**
 * Simplified communication capacity model (Phase 3).
 *
 * Each link is limited by the smaller endpoint capacity. A fixed, documented
 * offered demand is assigned deterministically to each active link and is
 * further limited by remaining endpoint capacity. `utilization` is allocated
 * demand divided by link capacity. These values are model assumptions, not
 * measured bandwidth.
 *
 * Later phases can replace the fixed offered demand with explicit demand,
 * congestion, and allocation models.
 */

import { SPEED_OF_LIGHT_METERS_PER_SECOND } from "@/lib/simulation/shared/constants";
import { nodeKey } from "./communicationGraph";
import type { CommunicationLink, CommunicationLinkType } from "@/types/network";

/** Simplified offered demand per active satellite-ground link. Megabits per second. */
export const SATELLITE_GROUND_LINK_DEMAND_MBPS = 120;

/** Simplified offered demand per active inter-satellite link. Megabits per second. */
export const INTER_SATELLITE_LINK_DEMAND_MBPS = 30;

export interface CapacityAllocation {
  linkId: string;
  offeredDemandMbps: number;
  allocatedDemandMbps: number;
  /** Allocated demand divided by link capacity, in [0, 1]. */
  utilization: number;
  remainingCapacityMbps: number;
}

export function offeredDemandForLinkType(type: CommunicationLinkType): number {
  return type === "satellite-ground"
    ? SATELLITE_GROUND_LINK_DEMAND_MBPS
    : INTER_SATELLITE_LINK_DEMAND_MBPS;
}

/** One-way propagation latency at the speed of light in vacuum. Milliseconds. */
export function estimateLatencyMs(distanceMeters: number): number {
  return (distanceMeters / SPEED_OF_LIGHT_METERS_PER_SECOND) * 1_000;
}

/**
 * Allocate simplified demand to links in deterministic link-id order. Every
 * link's allocation is constrained by its own capacity and by the remaining
 * capacity of both endpoint nodes. Node capacities are keyed by qualified node
 * key (`kind:id`).
 */
export function allocateLinkCapacities(
  links: readonly CommunicationLink[],
  nodeCapacitiesMbps: ReadonlyMap<string, number>,
): Map<string, CapacityAllocation> {
  const remainingByNode = new Map<string, number>(nodeCapacitiesMbps);
  const allocations = new Map<string, CapacityAllocation>();
  const sortedLinks = [...links].sort((left, right) => left.id.localeCompare(right.id));

  for (const link of sortedLinks) {
    const sourceKey = nodeKey(link.source);
    const destinationKey = nodeKey(link.destination);
    const sourceRemaining = remainingByNode.get(sourceKey) ?? 0;
    const destinationRemaining = remainingByNode.get(destinationKey) ?? 0;
    const offeredDemandMbps = offeredDemandForLinkType(link.type);
    const allocatedDemandMbps = Math.max(
      0,
      Math.min(offeredDemandMbps, link.capacityMbps, sourceRemaining, destinationRemaining),
    );
    const utilization = link.capacityMbps > 0 ? allocatedDemandMbps / link.capacityMbps : 0;
    const remainingCapacityMbps = Math.max(0, link.capacityMbps - allocatedDemandMbps);

    remainingByNode.set(sourceKey, Math.max(0, sourceRemaining - allocatedDemandMbps));
    remainingByNode.set(destinationKey, Math.max(0, destinationRemaining - allocatedDemandMbps));
    allocations.set(link.id, {
      linkId: link.id,
      offeredDemandMbps,
      allocatedDemandMbps,
      utilization,
      remainingCapacityMbps,
    });
  }

  return allocations;
}
