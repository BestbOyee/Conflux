/**
 * Simplified communication capacity and demand model (Phase 4).
 *
 * Each active link is limited by the smaller endpoint capacity. Without an
 * explicit node demand override, a satellite-ground link offers 120 Mbps and
 * an inter-satellite link offers 30 Mbps. `DEMAND_CHANGED` stores an explicit
 * demand value for a node (keyed by `kind:id`); an active link incident to one
 * or more explicit-demand nodes offers the largest explicit endpoint demand
 * instead of the default. This keeps allocation local to links: demand is not
 * routed across multiple paths. Demand is allocated in deterministic link-id
 * order, subject to link capacity and remaining endpoint capacity.
 *
 * `unservedDemandMbps = offered - allocated`; utilization is allocated divided
 * by link capacity. All values are model assumptions in Mbps, not measured
 * bandwidth or a radio-frequency simulation.
 */

import { SPEED_OF_LIGHT_METERS_PER_SECOND } from "@/lib/simulation/shared/constants";
import { nodeKey } from "./communicationGraph";
import type { CommunicationLink, CommunicationLinkType } from "@/types/network";

/** Simplified default offered demand per active satellite-ground link. Megabits per second. */
export const SATELLITE_GROUND_LINK_DEMAND_MBPS = 120;

/** Simplified default offered demand per active inter-satellite link. Megabits per second. */
export const INTER_SATELLITE_LINK_DEMAND_MBPS = 30;

export interface CapacityAllocation {
  linkId: string;
  offeredDemandMbps: number;
  allocatedDemandMbps: number;
  unservedDemandMbps: number;
  /** Allocated demand divided by link capacity, in [0, 1]. */
  utilization: number;
  remainingCapacityMbps: number;
}

export function offeredDemandForLinkType(type: CommunicationLinkType): number {
  return type === "satellite-ground"
    ? SATELLITE_GROUND_LINK_DEMAND_MBPS
    : INTER_SATELLITE_LINK_DEMAND_MBPS;
}

/**
 * Demand offered to a link. Explicit node demand overrides the default when
 * present on either endpoint; if both endpoints have overrides, the larger
 * value is used. An explicit zero is respected.
 */
export function offeredDemandForLink(
  link: Pick<CommunicationLink, "type" | "source" | "destination">,
  demandByNodeKey: Readonly<Record<string, number>> = {},
): number {
  const sourceKey = nodeKey(link.source);
  const destinationKey = nodeKey(link.destination);
  const sourceDemand = Object.prototype.hasOwnProperty.call(demandByNodeKey, sourceKey)
    ? demandByNodeKey[sourceKey]
    : undefined;
  const destinationDemand = Object.prototype.hasOwnProperty.call(demandByNodeKey, destinationKey)
    ? demandByNodeKey[destinationKey]
    : undefined;
  if (sourceDemand === undefined && destinationDemand === undefined) {
    return offeredDemandForLinkType(link.type);
  }
  return Math.max(sourceDemand ?? 0, destinationDemand ?? 0);
}

/** One-way propagation latency at the speed of light in vacuum. Milliseconds. */
export function estimateLatencyMs(distanceMeters: number): number {
  return (distanceMeters / SPEED_OF_LIGHT_METERS_PER_SECOND) * 1_000;
}

/**
 * Allocate simplified demand to active links in deterministic link-id order.
 * Every link's allocation is constrained by its own capacity and by the
 * remaining capacity of both endpoint nodes. Node capacities are keyed by
 * qualified node key (`kind:id`). Failed/inactive links are not allocated.
 */
export function allocateLinkCapacities(
  links: readonly CommunicationLink[],
  nodeCapacitiesMbps: ReadonlyMap<string, number>,
  demandByNodeKey: Readonly<Record<string, number>> = {},
  /** Optional per-link offered demand after environmental demand modifiers. */
  offeredDemandByLinkId?: ReadonlyMap<string, number>,
): Map<string, CapacityAllocation> {
  const remainingByNode = new Map<string, number>(nodeCapacitiesMbps);
  const allocations = new Map<string, CapacityAllocation>();
  const sortedLinks = [...links]
    .filter((link) => link.status === "active")
    .sort((left, right) => left.id.localeCompare(right.id));

  for (const link of sortedLinks) {
    const sourceKey = nodeKey(link.source);
    const destinationKey = nodeKey(link.destination);
    const sourceRemaining = remainingByNode.get(sourceKey) ?? 0;
    const destinationRemaining = remainingByNode.get(destinationKey) ?? 0;
    const offeredDemandMbps = offeredDemandByLinkId?.has(link.id)
      ? (offeredDemandByLinkId.get(link.id) ?? 0)
      : offeredDemandForLink(link, demandByNodeKey);
    const allocatedDemandMbps = Math.max(
      0,
      Math.min(offeredDemandMbps, link.capacityMbps, sourceRemaining, destinationRemaining),
    );
    const unservedDemandMbps = Math.max(0, offeredDemandMbps - allocatedDemandMbps);
    const utilization = link.capacityMbps > 0 ? allocatedDemandMbps / link.capacityMbps : 0;
    const remainingCapacityMbps = Math.max(0, link.capacityMbps - allocatedDemandMbps);

    remainingByNode.set(sourceKey, Math.max(0, sourceRemaining - allocatedDemandMbps));
    remainingByNode.set(destinationKey, Math.max(0, destinationRemaining - allocatedDemandMbps));
    allocations.set(link.id, {
      linkId: link.id,
      offeredDemandMbps,
      allocatedDemandMbps,
      unservedDemandMbps,
      utilization,
      remainingCapacityMbps,
    });
  }

  return allocations;
}
