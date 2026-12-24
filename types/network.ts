/**
 * Communication-network domain model.
 *
 * The network is a time-varying graph G(t) = (V, E(t)). Nodes are satellites
 * and ground stations. An edge exists only when the simulation's connection
 * rules are satisfied (visibility, range, elevation, link status). Visual
 * proximity alone never creates a link.
 */

export type NodeKind = "satellite" | "ground-station";

/**
 * Operational demand priority classes, highest first. Used by the Phase 11
 * operations allocation model. The order is fixed and documented in
 * `lib/operations/resources/DemandModel.ts`.
 */
export type DemandPriority =
  | "emergency"
  | "critical-infrastructure"
  | "navigation-timing"
  | "scientific"
  | "general";

/** Deterministic capacity allocation policy for operations demand profiles. */
export type DemandAllocationPolicy = "priority" | "proportional" | "throughput";

/** Fixed demand priority order, highest priority first. */
export const DEMAND_PRIORITY_ORDER: readonly DemandPriority[] = [
  "emergency",
  "critical-infrastructure",
  "navigation-timing",
  "scientific",
  "general",
];

/** Per-priority-class offered, allocated, and unserved demand on one link. Mbps. */
export interface PriorityClassAllocation {
  offeredDemandMbps: number;
  allocatedDemandMbps: number;
  unservedDemandMbps: number;
}

/** Reference to a network node without embedding the node itself. */
export interface NetworkNodeRef {
  kind: NodeKind;
  id: string;
}

export type CommunicationLinkType = "inter-satellite" | "satellite-ground";

export type LinkStatus = "active" | "inactive" | "failed";

export interface CommunicationLink {
  id: string;
  source: NetworkNodeRef;
  destination: NetworkNodeRef;
  type: CommunicationLinkType;
  status: LinkStatus;
  /** Link capacity, constrained by the smaller endpoint capacity. Megabits per second. */
  capacityMbps: number;
  /** Fraction of capacity currently in use, in [0, 1]. */
  utilization: number;
  /** One-way latency estimate when the model provides one. Milliseconds. */
  latencyMs: number | null;
  /** Straight-line distance between the endpoints at evaluation time. Meters. */
  distanceMeters: number;
  /** Satellite elevation above the station horizon for satellite-ground links; null for inter-satellite links. Radians. */
  elevationRad: number | null;
  /** Demand requested on this link after node demand overrides. Megabits per second. */
  offeredDemandMbps: number;
  /** Demand actually allocated to this link. Megabits per second. */
  allocatedDemandMbps: number;
  /** Offered demand that could not be allocated. Megabits per second. */
  unservedDemandMbps: number;
  /** Capacity not used by the current allocation. Megabits per second. */
  remainingCapacityMbps: number;
  /** Present when the link was disabled by a disruption. */
  failureReason?: string;
  /** True when an environmental effect reduced this link's effective capacity. */
  degraded?: boolean;
  /** Environmental effect ids currently affecting this link. */
  effectIds?: string[];
  /** Distinguishes a temporary environmental outage from a permanent failure. */
  failureKind?: "permanent" | "temporary";
  /**
   * Phase 11 operations allocation by demand priority class. Present only when
   * the operations layer is active for the simulation.
   */
  priorityAllocation?: Partial<Record<DemandPriority, PriorityClassAllocation>>;
}

/** Configurable network model settings for a scenario or engine. */
export interface NetworkConfiguration {
  /** When true, operational satellites may form inter-satellite links. */
  interSatelliteLinksEnabled: boolean;
  /** Simulated seconds between scheduled network graph rebuilds. */
  networkUpdateIntervalSeconds: number;
}
