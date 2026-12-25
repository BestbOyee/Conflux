/**
 * Simplified communication capacity and demand model.
 *
 * Phase 4 base behavior
 * ---------------------
 * Each active link is limited by the smaller endpoint capacity. Without an
 * explicit node demand override, a satellite-ground link offers 120 Mbps and
 * an inter-satellite link offers 30 Mbps. `DEMAND_CHANGED` stores an explicit
 * demand value for a node (keyed by `kind:id`); an active link incident to one
 * or more explicit-demand nodes offers the largest explicit endpoint demand
 * instead of the default. Allocation runs locally on each active link in
 * deterministic link-id order, capped by link and remaining node capacity.
 *
 * Phase 11 operations extension
 * -----------------------------
 * When the operations layer is active, offered demand can be broken down by
 * priority class per node (emergency, critical infrastructure, navigation and
 * timing, scientific, general). A link incident to a node with a priority
 * profile offers the largest endpoint demand for each class. Three
 * deterministic allocation policies are supported:
 *
 * - `priority` (strict priority): classes are served globally in rank order
 *   across every active link. High-priority traffic is protected even when
 *   links share endpoint capacity.
 * - `proportional`: each link shares available capacity proportionally across
 *   the classes offered on that link.
 * - `throughput`: links are filled in deterministic link-id order, with class
 *   priority applied within each link.
 *
 * All values are model assumptions in Mbps, not measured bandwidth or a
 * radio-frequency simulation. Offered demand that cannot be allocated is
 * reported as unserved; overload never automatically fails endpoints.
 */

import { SPEED_OF_LIGHT_METERS_PER_SECOND } from "@/lib/simulation/shared/constants";
import { nodeKey } from "./communicationGraph";
import {
  DEMAND_PRIORITY_ORDER,
  type CommunicationLink,
  type CommunicationLinkType,
  type DemandAllocationPolicy,
  type DemandPriority,
  type PriorityClassAllocation,
} from "@/types/network";

/** Simplified default offered demand per active satellite-ground link. Megabits per second. */
export const SATELLITE_GROUND_LINK_DEMAND_MBPS = 120;

/** Simplified default offered demand per active inter-satellite link. Megabits per second. */
export const INTER_SATELLITE_LINK_DEMAND_MBPS = 30;

export interface CapacityAllocation {
  linkId: string;
  offeredDemandMbps: number;
  allocatedDemandMbps: number;
  unservedDemandMbps: number;
  /** Allocated demand divided by link capacity, from 0 to 1. */
  utilization: number;
  remainingCapacityMbps: number;
  /** Phase 11 breakdown by demand priority, present only for operations allocation. */
  priorityAllocation?: Record<DemandPriority, PriorityClassAllocation>;
}

export interface PriorityAllocationOptions {
  policy: DemandAllocationPolicy;
  /** Per-link offered demand by priority class. Missing classes offer zero. Mbps. */
  demandsByLinkId: ReadonlyMap<string, Partial<Record<DemandPriority, number>>>;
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

/**
 * Per-class offered demand for one active link when node priority profiles are
 * available. If neither endpoint has an operations profile, returns null so the
 * caller can use the Phase 4 default/override demand path.
 *
 * Semantics mirror the existing local-link model: for each class a link offers
 * the largest endpoint class demand. Profile demand at a node is therefore
 * offered on every active link incident to that node, not routed end to end.
 */
export function priorityDemandForLink(
  link: Pick<CommunicationLink, "source" | "destination">,
  profiles: Readonly<Record<string, Partial<Record<DemandPriority, number>>>>,
): Record<DemandPriority, number> | null {
  const sourceKey = nodeKey(link.source);
  const destinationKey = nodeKey(link.destination);
  const sourceProfile = profiles[sourceKey];
  const destinationProfile = profiles[destinationKey];
  if (sourceProfile === undefined && destinationProfile === undefined) {
    return null;
  }
  const result = {} as Record<DemandPriority, number>;
  for (const priority of DEMAND_PRIORITY_ORDER) {
    const sourceValue = sourceProfile?.[priority] ?? 0;
    const destinationValue = destinationProfile?.[priority] ?? 0;
    result[priority] = Math.max(sourceValue, destinationValue);
  }
  return result;
}

/** One-way propagation latency at the speed of light in vacuum. Milliseconds. */
export function estimateLatencyMs(distanceMeters: number): number {
  return (distanceMeters / SPEED_OF_LIGHT_METERS_PER_SECOND) * 1_000;
}

function emptyClassAllocation(): Record<DemandPriority, PriorityClassAllocation> {
  const result = {} as Record<DemandPriority, PriorityClassAllocation>;
  for (const priority of DEMAND_PRIORITY_ORDER) {
    result[priority] = { offeredDemandMbps: 0, allocatedDemandMbps: 0, unservedDemandMbps: 0 };
  }
  return result;
}

function normalizeClassDemands(
  demands: Partial<Record<DemandPriority, number>> | undefined,
  fallbackTotal: number,
): Record<DemandPriority, number> {
  const result = {} as Record<DemandPriority, number>;
  let hasClass = false;
  for (const priority of DEMAND_PRIORITY_ORDER) {
    const raw = demands?.[priority];
    if (raw !== undefined) hasClass = true;
    result[priority] = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
  }
  if (!hasClass) {
    result.general = Math.max(0, fallbackTotal);
  }
  return result;
}

function totalOf(demands: Record<DemandPriority, number>): number {
  return DEMAND_PRIORITY_ORDER.reduce((sum, priority) => sum + demands[priority], 0);
}

/**
 * Allocate simplified demand to active links in deterministic link-id order.
 * Every link's allocation is constrained by its own capacity and by the
 * remaining capacity of both endpoint nodes. Node capacities are keyed by
 * qualified node key (`kind:id`). Failed/inactive links are not allocated.
 *
 * When `priorityAllocation` is provided, the Phase 11 priority-class policies
 * are used; otherwise the original Phase 4 behavior is preserved exactly.
 */
export function allocateLinkCapacities(
  links: readonly CommunicationLink[],
  nodeCapacitiesMbps: ReadonlyMap<string, number>,
  demandByNodeKey: Readonly<Record<string, number>> = {},
  /** Optional per-link offered demand after environmental demand modifiers. */
  offeredDemandByLinkId?: ReadonlyMap<string, number>,
  priorityAllocation?: PriorityAllocationOptions,
): Map<string, CapacityAllocation> {
  const remainingByNode = new Map<string, number>(nodeCapacitiesMbps);
  const allocations = new Map<string, CapacityAllocation>();
  const sortedLinks = [...links]
    .filter((link) => link.status === "active")
    .sort((left, right) => left.id.localeCompare(right.id));

  if (priorityAllocation === undefined) {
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

  // Phase 11 priority-class allocation.
  const policy = priorityAllocation.policy;
  const offeredByLinkId = new Map<string, Record<DemandPriority, number>>();
  const classAllocatedByLinkId = new Map<string, Record<DemandPriority, number>>();
  const linkRemainingById = new Map<string, number>();
  for (const link of sortedLinks) {
    const fallbackTotal = offeredDemandByLinkId?.has(link.id)
      ? (offeredDemandByLinkId.get(link.id) ?? 0)
      : offeredDemandForLink(link, demandByNodeKey);
    offeredByLinkId.set(
      link.id,
      normalizeClassDemands(priorityAllocation.demandsByLinkId.get(link.id), fallbackTotal),
    );
    const zero = {} as Record<DemandPriority, number>;
    for (const priority of DEMAND_PRIORITY_ORDER) zero[priority] = 0;
    classAllocatedByLinkId.set(link.id, zero);
    linkRemainingById.set(link.id, Math.max(0, link.capacityMbps));
  }

  const allocateClassOnLink = (link: CommunicationLink, priority: DemandPriority): number => {
    const linkId = link.id;
    const offered = offeredByLinkId.get(linkId)?.[priority] ?? 0;
    if (offered <= 0) return 0;
    const sourceKey = nodeKey(link.source);
    const destinationKey = nodeKey(link.destination);
    const linkRemaining = linkRemainingById.get(linkId) ?? 0;
    const sourceRemaining = remainingByNode.get(sourceKey) ?? 0;
    const destinationRemaining = remainingByNode.get(destinationKey) ?? 0;
    const allocated = Math.max(
      0,
      Math.min(offered, linkRemaining, sourceRemaining, destinationRemaining),
    );
    linkRemainingById.set(linkId, Math.max(0, linkRemaining - allocated));
    remainingByNode.set(sourceKey, Math.max(0, sourceRemaining - allocated));
    remainingByNode.set(destinationKey, Math.max(0, destinationRemaining - allocated));
    const classAllocated = classAllocatedByLinkId.get(linkId);
    if (classAllocated !== undefined) {
      classAllocated[priority] = (classAllocated[priority] ?? 0) + allocated;
    }
    return allocated;
  };

  if (policy === "priority") {
    // Global strict priority: one class at a time across every active link.
    for (const priority of DEMAND_PRIORITY_ORDER) {
      for (const link of sortedLinks) {
        allocateClassOnLink(link, priority);
      }
    }
  } else if (policy === "proportional") {
    // Per-link proportional share of available capacity.
    for (const link of sortedLinks) {
      const sourceKey = nodeKey(link.source);
      const destinationKey = nodeKey(link.destination);
      const available = Math.max(
        0,
        Math.min(
          link.capacityMbps,
          remainingByNode.get(sourceKey) ?? 0,
          remainingByNode.get(destinationKey) ?? 0,
        ),
      );
      const offered = offeredByLinkId.get(link.id);
      const totalOffered = offered === undefined ? 0 : totalOf(offered);
      const classAllocated = classAllocatedByLinkId.get(link.id);
      if (offered === undefined || classAllocated === undefined || totalOffered <= 0 || available <= 0) {
        continue;
      }
      let assigned = 0;
      let lastPriorityWithDemand: DemandPriority = "general";
      for (const priority of DEMAND_PRIORITY_ORDER) {
        if (offered[priority] <= 0) continue;
        lastPriorityWithDemand = priority;
        const share = (available * offered[priority]) / totalOffered;
        const rounded = Math.min(offered[priority], share);
        classAllocated[priority] = rounded;
        assigned += rounded;
      }
      // Give the remainder to the lowest class with offered demand so the exact
      // available capacity is allocated without inventing or losing demand.
      const remainder = Math.min(
        Math.max(0, available - assigned),
        Math.max(0, (offered[lastPriorityWithDemand] ?? 0) - (classAllocated[lastPriorityWithDemand] ?? 0)),
      );
      if (remainder > 0) {
        classAllocated[lastPriorityWithDemand] =
          (classAllocated[lastPriorityWithDemand] ?? 0) + remainder;
        assigned += remainder;
      }
      const totalAllocated = Math.max(0, Math.min(available, assigned));
      remainingByNode.set(sourceKey, Math.max(0, (remainingByNode.get(sourceKey) ?? 0) - totalAllocated));
      remainingByNode.set(
        destinationKey,
        Math.max(0, (remainingByNode.get(destinationKey) ?? 0) - totalAllocated),
      );
      linkRemainingById.set(link.id, Math.max(0, (linkRemainingById.get(link.id) ?? 0) - totalAllocated));
    }
  } else {
    // throughput: fill links in deterministic link-id order; class priority applies within each link.
    for (const link of sortedLinks) {
      for (const priority of DEMAND_PRIORITY_ORDER) {
        allocateClassOnLink(link, priority);
      }
    }
  }

  for (const link of sortedLinks) {
    const offered = offeredByLinkId.get(link.id) ?? normalizeClassDemands(undefined, 0);
    const classAllocated = classAllocatedByLinkId.get(link.id) ?? normalizeClassDemands(undefined, 0);
    const priorityAllocationResult = emptyClassAllocation();
    let offeredTotal = 0;
    let allocatedTotal = 0;
    for (const priority of DEMAND_PRIORITY_ORDER) {
      const classOffered = offered[priority] ?? 0;
      const classAllocatedValue = Math.min(classOffered, classAllocated[priority] ?? 0);
      priorityAllocationResult[priority] = {
        offeredDemandMbps: classOffered,
        allocatedDemandMbps: classAllocatedValue,
        unservedDemandMbps: Math.max(0, classOffered - classAllocatedValue),
      };
      offeredTotal += classOffered;
      allocatedTotal += classAllocatedValue;
    }
    const unservedTotal = Math.max(0, offeredTotal - allocatedTotal);
    const utilization = link.capacityMbps > 0 ? allocatedTotal / link.capacityMbps : 0;
    allocations.set(link.id, {
      linkId: link.id,
      offeredDemandMbps: offeredTotal,
      allocatedDemandMbps: allocatedTotal,
      unservedDemandMbps: unservedTotal,
      utilization,
      remainingCapacityMbps: Math.max(0, link.capacityMbps - allocatedTotal),
      priorityAllocation: priorityAllocationResult,
    });
  }

  return allocations;
}

/** Sum per-class offered and allocated demand over a set of active links. Mbps. */
export function summarizePriorityAllocations(
  links: readonly CommunicationLink[],
): { servedByPriorityMbps: Record<DemandPriority, number>; unservedByPriorityMbps: Record<DemandPriority, number> } {
  const servedByPriorityMbps = {} as Record<DemandPriority, number>;
  const unservedByPriorityMbps = {} as Record<DemandPriority, number>;
  for (const priority of DEMAND_PRIORITY_ORDER) {
    servedByPriorityMbps[priority] = 0;
    unservedByPriorityMbps[priority] = 0;
  }
  for (const link of links) {
    if (link.status !== "active" || link.priorityAllocation === undefined) continue;
    for (const priority of DEMAND_PRIORITY_ORDER) {
      const entry = link.priorityAllocation[priority];
      if (entry === undefined) continue;
      servedByPriorityMbps[priority] += entry.allocatedDemandMbps;
      unservedByPriorityMbps[priority] += entry.unservedDemandMbps;
    }
  }
  return { servedByPriorityMbps, unservedByPriorityMbps };
}
