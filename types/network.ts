/**
 * Communication-network domain model.
 *
 * The network is a time-varying graph G(t) = (V, E(t)). Nodes are satellites
 * and ground stations. An edge exists only when the simulation's connection
 * rules are satisfied (visibility, range, elevation, link status). Visual
 * proximity alone never creates a link.
 */

export type NodeKind = "satellite" | "ground-station";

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
  /** Link capacity. Megabits per second. */
  capacityMbps: number;
  /** Fraction of capacity currently in use, in [0, 1]. */
  utilization: number;
  /** One-way latency estimate when the model provides one. Milliseconds. */
  latencyMs: number | null;
}
