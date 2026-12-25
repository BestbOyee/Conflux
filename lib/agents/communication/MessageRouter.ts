/**
 * Deterministic message routing over the modeled communication network.
 *
 * Agent-to-agent messages use active links from the current simulation
 * observation. Control-side agents (network, mission, sustainability, recovery)
 * are reachable through a virtual control node connected only to operational
 * ground stations. Messages reserve a small requested capacity on each path
 * link while queued. Delivery is re-checked at delivery time; if the original
 * route vanished, the message is re-routed or fails. Duplicate ids are ignored.
 */

import type {
  Agent,
  AgentMessage,
  AgentObservation,
} from "@/types/agents";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";

export interface RouteResult {
  ok: boolean;
  pathNodeIds: string[];
  pathLinkIds: string[];
  latencySeconds: number;
  reason: string | null;
}

export interface PendingRouteState {
  routesByMessageId: Map<string, { pathLinkIds: string[]; capacityMbps: number }>;
}

export function createPendingRouteState(): PendingRouteState {
  return { routesByMessageId: new Map() };
}

export function anchorKeyForAgent(agent: Agent): string {
  if (agent.assignment.kind === "satellite" && agent.assignment.id !== null) {
    return nodeKey({ kind: "satellite", id: agent.assignment.id });
  }
  if (agent.assignment.kind === "ground-station" && agent.assignment.id !== null) {
    return nodeKey({ kind: "ground-station", id: agent.assignment.id });
  }
  return "control";
}

interface Edge {
  to: string;
  linkId: string;
  latencySeconds: number;
}

function buildAdjacency(
  observation: AgentObservation,
  reservedByLink: Map<string, number>,
  requiredCapacityMbps: number,
): Map<string, Edge[]> {
  const adjacency = new Map<string, Edge[]>();
  const add = (from: string, edge: Edge): void => {
    const list = adjacency.get(from) ?? [];
    list.push(edge);
    adjacency.set(from, list);
  };
  for (const link of observation.links) {
    if (link.status !== "active") continue;
    const reserved = reservedByLink.get(link.id) ?? 0;
    const usable = Math.max(0, link.remainingCapacityMbps - reserved);
    if (link.capacityMbps <= 0 || usable + 1e-9 < requiredCapacityMbps) continue;
    const sourceKey = nodeKey(link.source);
    const destinationKey = nodeKey(link.destination);
    const latencySeconds = link.latencyMs === null ? 0 : Math.max(0, link.latencyMs / 1_000);
    add(sourceKey, { to: destinationKey, linkId: link.id, latencySeconds });
    add(destinationKey, { to: sourceKey, linkId: link.id, latencySeconds });
  }
  // Control-side virtual edges: reachable only through operational ground stations.
  for (const station of observation.groundStations) {
    if (station.status === "offline") continue;
    const stationKey = nodeKey({ kind: "ground-station", id: station.id });
    add("control", { to: stationKey, linkId: `control-link:${station.id}`, latencySeconds: 0 });
    add(stationKey, { to: "control", linkId: `control-link:${station.id}`, latencySeconds: 0 });
  }
  for (const [node, edges] of adjacency) {
    edges.sort((left, right) => left.linkId.localeCompare(right.linkId) || left.to.localeCompare(right.to));
    adjacency.set(node, edges);
  }
  return adjacency;
}

export function findDeterministicRoute(args: {
  fromAgent: Agent;
  toAgent: Agent;
  observation: AgentObservation;
  reservedByLink: Map<string, number>;
  requiredCapacityMbps: number;
}): RouteResult {
  const start = anchorKeyForAgent(args.fromAgent);
  const goal = anchorKeyForAgent(args.toAgent);
  if (start === goal) {
    return {
      ok: true,
      pathNodeIds: [start],
      pathLinkIds: [],
      latencySeconds: 0,
      reason: null,
    };
  }
  const adjacency = buildAdjacency(args.observation, args.reservedByLink, args.requiredCapacityMbps);
  const queue: string[] = [start];
  const visited = new Set<string>([start]);
  const previous = new Map<string, { from: string; edge: Edge }>();
  while (queue.length > 0) {
    const current = queue.shift() as string;
    const edges = adjacency.get(current) ?? [];
    for (const edge of edges) {
      if (visited.has(edge.to)) continue;
      visited.add(edge.to);
      previous.set(edge.to, { from: current, edge });
      if (edge.to === goal) {
        const pathNodeIds: string[] = [goal];
        const pathLinkIds: string[] = [];
        let cursor = goal;
        let latencySeconds = 0;
        while (cursor !== start) {
          const step = previous.get(cursor);
          if (step === undefined) break;
          pathNodeIds.push(step.from);
          pathLinkIds.push(step.edge.linkId);
          latencySeconds += step.edge.latencySeconds;
          cursor = step.from;
        }
        pathNodeIds.reverse();
        pathLinkIds.reverse();
        return { ok: true, pathNodeIds, pathLinkIds, latencySeconds, reason: null };
      }
      queue.push(edge.to);
    }
  }
  const reason =
    start === "control" && goal !== "control" && args.observation.groundStations.every((station) => station.status === "offline")
      ? "No operational ground station connects the control-side agent to the network."
      : `No active communication path with at least ${args.requiredCapacityMbps.toFixed(3)} Mbps available capacity connects ${start} to ${goal}.`;
  return { ok: false, pathNodeIds: [], pathLinkIds: [], latencySeconds: 0, reason };
}

function reserveRoute(state: PendingRouteState, messageId: string, pathLinkIds: string[], capacityMbps: number): void {
  state.routesByMessageId.set(messageId, { pathLinkIds: [...pathLinkIds], capacityMbps });
}

function getReservedByLink(state: PendingRouteState): Map<string, number> {
  const reserved = new Map<string, number>();
  for (const route of state.routesByMessageId.values()) {
    for (const linkId of route.pathLinkIds) {
      reserved.set(linkId, (reserved.get(linkId) ?? 0) + route.capacityMbps);
    }
  }
  return reserved;
}

export function releaseMessageReservation(state: PendingRouteState, messageId: string): void {
  state.routesByMessageId.delete(messageId);
}

/**
 * Route and queue one new message. Deterministic ids prevent duplicate
 * processing: if a message with the same id already exists in the supplied
 * history, the existing message is returned unchanged with duplicateIgnored.
 */
export function dispatchMessage(args: {
  message: AgentMessage;
  sender: Agent;
  recipientAgents: readonly Agent[];
  observation: AgentObservation;
  pending: PendingRouteState;
  existingMessages: readonly AgentMessage[];
  hopDelaySeconds: number;
}): { message: AgentMessage; duplicateIgnored: boolean } {
  const existing = args.existingMessages.find((entry) => entry.id === args.message.id);
  if (existing !== undefined) {
    return { message: existing, duplicateIgnored: true };
  }
  if (args.recipientAgents.length === 0) {
    return {
      message: {
        ...args.message,
        deliveryStatus: "failed",
        failureReason: "Recipient agent does not exist.",
      },
      duplicateIgnored: false,
    };
  }
  const reservedByLink = getReservedByLink(args.pending);
  const combinedNodeIds = new Set<string>();
  const combinedLinkIds = new Set<string>();
  let maxLatency = 0;
  let maxHops = 0;
  for (const recipient of args.recipientAgents) {
    const route = findDeterministicRoute({
      fromAgent: args.sender,
      toAgent: recipient,
      observation: args.observation,
      reservedByLink,
      requiredCapacityMbps: args.message.requiredCapacityMbps,
    });
    if (!route.ok) {
      return {
        message: {
          ...args.message,
          deliveryStatus: "failed",
          failureReason: route.reason,
          deliveredAtSimSeconds: null,
        },
        duplicateIgnored: false,
      };
    }
    for (const nodeId of route.pathNodeIds) combinedNodeIds.add(nodeId);
    for (const linkId of route.pathLinkIds) combinedLinkIds.add(linkId);
    maxLatency = Math.max(maxLatency, route.latencySeconds);
    maxHops = Math.max(maxHops, route.pathNodeIds.length - 1);
  }
  const pathLinkIds = [...combinedLinkIds].sort((left, right) => left.localeCompare(right));
  const deliveryAt = args.message.atSimSeconds + maxLatency + maxHops * args.hopDelaySeconds;
  const queued: AgentMessage = {
    ...args.message,
    deliveryStatus: "queued",
    deliveryAtSimSeconds: deliveryAt,
    routeNodeIds: [...combinedNodeIds],
    routeLinkIds: pathLinkIds,
    failureReason: null,
  };
  reserveRoute(args.pending, queued.id, pathLinkIds, queued.requiredCapacityMbps);
  return { message: queued, duplicateIgnored: false };
}

/**
 * Deliver queued messages whose delivery time has arrived. Revalidates the
 * original route against current observation; if it vanished, tries a fresh
 * route. Failed messages release their reservation.
 */
export function deliverDueMessages(args: {
  messages: readonly AgentMessage[];
  agentsById: Map<string, Agent>;
  observation: AgentObservation;
  pending: PendingRouteState;
  hopDelaySeconds: number;
  atSimSeconds: number;
}): { messages: AgentMessage[]; deliveredIds: string[]; failedIds: string[] } {
  const deliveredIds: string[] = [];
  const failedIds: string[] = [];
  const reservedByLink = getReservedByLink(args.pending);
  const messages = args.messages.map((message) => {
    if (message.deliveryStatus !== "queued") return message;
    if (message.deliveryAtSimSeconds === null || message.deliveryAtSimSeconds > args.atSimSeconds + 1e-9) {
      return message;
    }
    const sender = args.agentsById.get(message.senderAgentId);
    const recipients = message.recipientAgentIds
      .map((id) => args.agentsById.get(id))
      .filter((agent): agent is Agent => agent !== undefined);
    if (sender === undefined || recipients.length === 0) {
      releaseMessageReservation(args.pending, message.id);
      failedIds.push(message.id);
      return {
        ...message,
        deliveryStatus: "failed" as const,
        failureReason: "Sender or recipient no longer exists.",
      };
    }
    // Check original route still has every link active with enough capacity.
    const linkById = new Map(args.observation.links.map((link) => [link.id, link]));
    const originalStillValid = message.routeLinkIds.every((linkId) => {
      if (linkId.startsWith("control-link:")) {
        const stationId = linkId.slice("control-link:".length);
        const station = args.observation.groundStations.find((entry) => entry.id === stationId);
        return station !== undefined && station.status !== "offline";
      }
      const link = linkById.get(linkId);
      if (link === undefined || link.status !== "active") return false;
      const reservedOther = (reservedByLink.get(linkId) ?? 0) - message.requiredCapacityMbps;
      const usable = Math.max(0, link.remainingCapacityMbps - Math.max(0, reservedOther));
      return usable + 1e-9 >= message.requiredCapacityMbps;
    });
    // Trust the original route only when no links are involved (same anchor) or
    // when every recipient is still reachable. For simplicity, revalidate with
    // deterministic routing from sender to each recipient using fresh state.
    const freshReserved = new Map(reservedByLink);
    let rerouted = false;
    const newLinkIds = new Set<string>();
    const newNodeIds = new Set<string>();
    let routeOk = originalStillValid;
    if (originalStillValid) {
      for (const recipient of recipients) {
        const route = findDeterministicRoute({
          fromAgent: sender,
          toAgent: recipient,
          observation: args.observation,
          reservedByLink: freshReserved,
          requiredCapacityMbps: message.requiredCapacityMbps,
        });
        if (!route.ok) {
          routeOk = false;
          break;
        }
        for (const linkId of route.pathLinkIds) newLinkIds.add(linkId);
        for (const nodeId of route.pathNodeIds) newNodeIds.add(nodeId);
        if (route.pathLinkIds.join("|") !== message.routeLinkIds.join("|")) rerouted = true;
      }
    }
    if (!routeOk) {
      releaseMessageReservation(args.pending, message.id);
      failedIds.push(message.id);
      return {
        ...message,
        deliveryStatus: "failed" as const,
        failureReason: "Communication path or capacity was not available at delivery time.",
      };
    }
    if (rerouted) {
      releaseMessageReservation(args.pending, message.id);
      reserveRoute(args.pending, message.id, [...newLinkIds].sort((left, right) => left.localeCompare(right)), message.requiredCapacityMbps);
    } else {
      releaseMessageReservation(args.pending, message.id);
    }
    deliveredIds.push(message.id);
    return {
      ...message,
      deliveryStatus: "delivered" as const,
      deliveredAtSimSeconds: args.atSimSeconds,
      routeLinkIds: rerouted ? [...newLinkIds].sort((left, right) => left.localeCompare(right)) : message.routeLinkIds,
      routeNodeIds: rerouted ? [...newNodeIds] : message.routeNodeIds,
    };
  });
  return { messages, deliveredIds, failedIds };
}

export function countReservedCapacityByLink(pending: PendingRouteState): Map<string, number> {
  return getReservedByLink(pending);
}

export { getReservedByLink as reservedCapacityByLink };
