/**
 * Time-varying communication graph utilities.
 *
 * The graph is independent of React, Three.js, and Zustand. Nodes are
 * satellites and ground stations; edges are active communication links. This
 * module provides the reusable data structure and graph algorithms. Network
 * construction from visibility lives in `networkModel.ts`.
 */

import type { CommunicationLink, NetworkNodeRef, NodeKind } from "@/types/network";

/** Stable, kind-qualified key so satellite and station ids cannot collide. */
export function nodeKey(ref: NetworkNodeRef): string {
  return `${ref.kind}:${ref.id}`;
}

export interface CommunicationGraphNode {
  ref: NetworkNodeRef;
  /** True when the node is operational or degraded. Offline nodes stay as isolated vertices. */
  operational: boolean;
  label: string;
}

export interface ConnectedComponent {
  /** Key of the first node in deterministic order. */
  id: string;
  nodes: NetworkNodeRef[];
  size: number;
}

export interface ShortestPath {
  nodes: NetworkNodeRef[];
  linkIds: string[];
  /** Sum of link latency estimates along the path. Milliseconds. */
  totalLatencyMs: number;
}

export class CommunicationGraph {
  private readonly nodesByKey = new Map<string, CommunicationGraphNode>();
  private readonly edgesById = new Map<string, CommunicationLink>();
  private readonly edgeIdsByNodeKey = new Map<string, Set<string>>();

  get nodeCount(): number {
    return this.nodesByKey.size;
  }

  get edgeCount(): number {
    return this.edgesById.size;
  }

  addNode(node: CommunicationGraphNode): boolean {
    const key = nodeKey(node.ref);
    if (this.nodesByKey.has(key)) {
      return false;
    }
    this.nodesByKey.set(key, {
      ref: { ...node.ref },
      operational: node.operational,
      label: node.label,
    });
    this.edgeIdsByNodeKey.set(key, new Set());
    return true;
  }

  removeNode(ref: NetworkNodeRef): boolean {
    const key = nodeKey(ref);
    if (!this.nodesByKey.has(key)) {
      return false;
    }
    const incident = this.edgeIdsByNodeKey.get(key);
    if (incident !== undefined) {
      for (const edgeId of [...incident]) {
        this.removeEdge(edgeId);
      }
    }
    this.edgeIdsByNodeKey.delete(key);
    this.nodesByKey.delete(key);
    return true;
  }

  hasNode(ref: NetworkNodeRef): boolean {
    return this.nodesByKey.has(nodeKey(ref));
  }

  getNode(ref: NetworkNodeRef): CommunicationGraphNode | undefined {
    return this.nodesByKey.get(nodeKey(ref));
  }

  /** Find a node by its raw id, optionally restricted to one node kind. */
  findNodeById(id: string, kind?: NodeKind): CommunicationGraphNode | undefined {
    for (const node of this.nodesByKey.values()) {
      if (node.ref.id === id && (kind === undefined || node.ref.kind === kind)) {
        return node;
      }
    }
    return undefined;
  }

  getNodes(): CommunicationGraphNode[] {
    return [...this.nodesByKey.values()];
  }

  getEdges(): CommunicationLink[] {
    return [...this.edgesById.values()];
  }

  getEdge(linkId: string): CommunicationLink | undefined {
    return this.edgesById.get(linkId);
  }

  addEdge(link: CommunicationLink): boolean {
    if (this.edgesById.has(link.id)) {
      return false;
    }
    const sourceKey = nodeKey(link.source);
    const destinationKey = nodeKey(link.destination);
    if (!this.nodesByKey.has(sourceKey) || !this.nodesByKey.has(destinationKey)) {
      return false;
    }
    if (sourceKey === destinationKey) {
      return false;
    }
    this.edgesById.set(link.id, link);
    this.edgeIdsByNodeKey.get(sourceKey)?.add(link.id);
    this.edgeIdsByNodeKey.get(destinationKey)?.add(link.id);
    return true;
  }

  removeEdge(linkId: string): boolean {
    const link = this.edgesById.get(linkId);
    if (link === undefined) {
      return false;
    }
    const sourceKey = nodeKey(link.source);
    const destinationKey = nodeKey(link.destination);
    this.edgesById.delete(linkId);
    this.edgeIdsByNodeKey.get(sourceKey)?.delete(linkId);
    this.edgeIdsByNodeKey.get(destinationKey)?.delete(linkId);
    return true;
  }

  getNeighbors(ref: NetworkNodeRef): NetworkNodeRef[] {
    const key = nodeKey(ref);
    if (!this.nodesByKey.has(key)) {
      return [];
    }
    const neighborKeys = new Set<string>();
    for (const edgeId of this.edgeIdsByNodeKey.get(key) ?? []) {
      const edge = this.edgesById.get(edgeId);
      if (edge === undefined) {
        continue;
      }
      const sourceKey = nodeKey(edge.source);
      const destinationKey = nodeKey(edge.destination);
      const otherKey = sourceKey === key ? destinationKey : sourceKey;
      if (otherKey !== key) {
        neighborKeys.add(otherKey);
      }
    }
    const neighbors: NetworkNodeRef[] = [];
    for (const neighborKey of [...neighborKeys].sort()) {
      const node = this.nodesByKey.get(neighborKey);
      if (node !== undefined) {
        neighbors.push({ ...node.ref });
      }
    }
    return neighbors;
  }

  hasEdgeBetween(a: NetworkNodeRef, b: NetworkNodeRef): boolean {
    const keyA = nodeKey(a);
    const keyB = nodeKey(b);
    for (const edgeId of this.edgeIdsByNodeKey.get(keyA) ?? []) {
      const edge = this.edgesById.get(edgeId);
      if (edge === undefined) {
        continue;
      }
      const sourceKey = nodeKey(edge.source);
      const destinationKey = nodeKey(edge.destination);
      if ((sourceKey === keyA && destinationKey === keyB) || (sourceKey === keyB && destinationKey === keyA)) {
        return true;
      }
    }
    return false;
  }

  getNeighborKeys(ref: NetworkNodeRef): string[] {
    return this.getNeighbors(ref).map(nodeKey);
  }

  getNodeDegree(ref: NetworkNodeRef): number {
    return this.getNeighbors(ref).length;
  }

  /**
   * Connected components over all graph nodes, including isolated nodes.
   * Breadth-first search; ordering is deterministic (size descending, then
   * first node key).
   */
  getConnectedComponents(): ConnectedComponent[] {
    const visited = new Set<string>();
    const components: ConnectedComponent[] = [];
    const sortedKeys = [...this.nodesByKey.keys()].sort();

    for (const startKey of sortedKeys) {
      if (visited.has(startKey)) {
        continue;
      }
      const queue: string[] = [startKey];
      visited.add(startKey);
      const memberKeys: string[] = [];
      let cursor = 0;
      while (cursor < queue.length) {
        const currentKey = queue[cursor];
        cursor += 1;
        if (currentKey === undefined) {
          continue;
        }
        memberKeys.push(currentKey);
        const neighborKeys = new Set<string>();
        for (const edgeId of this.edgeIdsByNodeKey.get(currentKey) ?? []) {
          const edge = this.edgesById.get(edgeId);
          if (edge === undefined) {
            continue;
          }
          const sourceKey = nodeKey(edge.source);
          const destinationKey = nodeKey(edge.destination);
          const otherKey: string = sourceKey === currentKey ? destinationKey : sourceKey;
          if (otherKey !== currentKey) {
            neighborKeys.add(otherKey);
          }
        }
        for (const neighborKey of [...neighborKeys].sort()) {
          if (!visited.has(neighborKey)) {
            visited.add(neighborKey);
            queue.push(neighborKey);
          }
        }
      }
      memberKeys.sort();
      const nodes = memberKeys
        .map((key) => this.nodesByKey.get(key)?.ref)
        .filter((ref): ref is NetworkNodeRef => ref !== undefined)
        .map((ref) => ({ ...ref }));
      components.push({
        id: memberKeys[0] ?? startKey,
        nodes,
        size: nodes.length,
      });
    }

    components.sort((left, right) => right.size - left.size || left.id.localeCompare(right.id));
    return components;
  }

  /** All nodes reachable from `source`, including the source itself when present. */
  getReachableNodes(source: NetworkNodeRef): NetworkNodeRef[] {
    const sourceKey = nodeKey(source);
    if (!this.nodesByKey.has(sourceKey)) {
      return [];
    }
    const visited = new Set<string>([sourceKey]);
    const queue: string[] = [sourceKey];
    let cursor = 0;
    while (cursor < queue.length) {
      const currentKey = queue[cursor];
      cursor += 1;
      if (currentKey === undefined) {
        continue;
      }
      for (const edgeId of this.edgeIdsByNodeKey.get(currentKey) ?? []) {
        const edge = this.edgesById.get(edgeId);
        if (edge === undefined) {
          continue;
        }
        const sourceNodeKey = nodeKey(edge.source);
        const destinationNodeKey = nodeKey(edge.destination);
        const otherKey = sourceNodeKey === currentKey ? destinationNodeKey : sourceNodeKey;
        if (!visited.has(otherKey)) {
          visited.add(otherKey);
          queue.push(otherKey);
        }
      }
    }
    return [...visited]
      .sort()
      .map((key) => this.nodesByKey.get(key)?.ref)
      .filter((ref): ref is NetworkNodeRef => ref !== undefined)
      .map((ref) => ({ ...ref }));
  }

  areConnected(a: NetworkNodeRef, b: NetworkNodeRef): boolean {
    const keyA = nodeKey(a);
    const keyB = nodeKey(b);
    if (!this.nodesByKey.has(keyA) || !this.nodesByKey.has(keyB)) {
      return false;
    }
    if (keyA === keyB) {
      return true;
    }
    return this.getReachableNodes(a).some((ref) => nodeKey(ref) === keyB);
  }

  /** Ids of ground stations reachable from a satellite through active links. */
  getReachableGroundStationIds(satelliteId: string): string[] {
    return this.getReachableNodes({ kind: "satellite", id: satelliteId })
      .filter((ref) => ref.kind === "ground-station")
      .map((ref) => ref.id)
      .sort();
  }

  /** Ids of satellites that can reach a ground station through active links. */
  getSatellitesReachingGroundStation(stationId: string): string[] {
    return this.getReachableNodes({ kind: "ground-station", id: stationId })
      .filter((ref) => ref.kind === "satellite")
      .map((ref) => ref.id)
      .sort();
  }

  /**
   * Articulation points of the active graph using Tarjan's depth-first
   * algorithm. A node is an articulation point when removing it increases the
   * number of connected components. Deterministic traversal uses sorted keys.
   */
  getArticulationPoints(): NetworkNodeRef[] {
    const adjacency = new Map<string, string[]>();
    for (const key of this.nodesByKey.keys()) {
      adjacency.set(key, []);
    }
    for (const edge of this.edgesById.values()) {
      const sourceKey = nodeKey(edge.source);
      const destinationKey = nodeKey(edge.destination);
      if (sourceKey === destinationKey) {
        continue;
      }
      adjacency.get(sourceKey)?.push(destinationKey);
      adjacency.get(destinationKey)?.push(sourceKey);
    }
    for (const [key, neighbors] of adjacency) {
      adjacency.set(key, [...new Set(neighbors)].sort());
    }

    const discovery = new Map<string, number>();
    const low = new Map<string, number>();
    const parent = new Map<string, string | null>();
    const articulation = new Set<string>();
    let time = 0;

    const visit = (node: string): void => {
      time += 1;
      discovery.set(node, time);
      low.set(node, time);
      let children = 0;
      for (const neighbor of adjacency.get(node) ?? []) {
        if (!discovery.has(neighbor)) {
          children += 1;
          parent.set(neighbor, node);
          visit(neighbor);
          low.set(node, Math.min(low.get(node) ?? time, low.get(neighbor) ?? time));
          const parentOfNode = parent.get(node) ?? null;
          if (
            parentOfNode === null &&
            children > 1
          ) {
            articulation.add(node);
          }
          if (
            parentOfNode !== null &&
            (low.get(neighbor) ?? time) >= (discovery.get(node) ?? time)
          ) {
            articulation.add(node);
          }
        } else if (neighbor !== parent.get(node)) {
          low.set(
            node,
            Math.min(low.get(node) ?? time, discovery.get(neighbor) ?? time),
          );
        }
      }
    };

    for (const key of [...this.nodesByKey.keys()].sort()) {
      if (!discovery.has(key)) {
        parent.set(key, null);
        visit(key);
      }
    }

    return [...articulation]
      .sort()
      .map((key) => this.nodesByKey.get(key)?.ref)
      .filter((ref): ref is NetworkNodeRef => ref !== undefined)
      .map((ref) => ({ ...ref }));
  }

  /**
   * Bridges (cut edges) of the undirected active graph using Tarjan's
   * low-link algorithm. Removing a bridge increases the number of connected
   * components. Deterministic result order: source key, destination key, link id.
   */
  getBridges(): CommunicationLink[] {
    const adjacency = new Map<string, { neighbor: string; linkId: string }[]>();
    for (const key of this.nodesByKey.keys()) {
      adjacency.set(key, []);
    }
    const sortedEdges = [...this.edgesById.values()].sort((left, right) => left.id.localeCompare(right.id));
    for (const edge of sortedEdges) {
      const sourceKey = nodeKey(edge.source);
      const destinationKey = nodeKey(edge.destination);
      if (sourceKey === destinationKey) {
        continue;
      }
      adjacency.get(sourceKey)?.push({ neighbor: destinationKey, linkId: edge.id });
      adjacency.get(destinationKey)?.push({ neighbor: sourceKey, linkId: edge.id });
    }
    for (const [key, neighbors] of adjacency) {
      adjacency.set(
        key,
        [...neighbors].sort((left, right) => left.neighbor.localeCompare(right.neighbor) || left.linkId.localeCompare(right.linkId)),
      );
    }

    const discovery = new Map<string, number>();
    const low = new Map<string, number>();
    const bridgeIds = new Set<string>();
    let time = 0;

    const visit = (node: string, parentLinkId: string | null): void => {
      time += 1;
      discovery.set(node, time);
      low.set(node, time);
      for (const { neighbor, linkId } of adjacency.get(node) ?? []) {
        if (linkId === parentLinkId) {
          continue;
        }
        if (!discovery.has(neighbor)) {
          visit(neighbor, linkId);
          low.set(node, Math.min(low.get(node) ?? time, low.get(neighbor) ?? time));
          if ((low.get(neighbor) ?? time) > (discovery.get(node) ?? time)) {
            bridgeIds.add(linkId);
          }
        } else {
          low.set(node, Math.min(low.get(node) ?? time, discovery.get(neighbor) ?? time));
        }
      }
    };

    for (const key of [...this.nodesByKey.keys()].sort()) {
      if (!discovery.has(key)) {
        visit(key, null);
      }
    }
    return [...bridgeIds]
      .sort()
      .map((linkId) => this.edgesById.get(linkId))
      .filter((link): link is CommunicationLink => link !== undefined);
  }

  /**
   * Unweighted betweenness centrality using Brandes' algorithm.
   * For an undirected graph each unordered pair contributes once (sum is
   * divided by two). Disconnected pairs do not contribute. Raw values are
   * returned; callers normalize explicitly.
   */
  getBetweennessCentrality(): Record<string, number> {
    const adjacency = new Map<string, string[]>();
    for (const key of this.nodesByKey.keys()) {
      adjacency.set(key, []);
    }
    for (const edge of this.edgesById.values()) {
      const sourceKey = nodeKey(edge.source);
      const destinationKey = nodeKey(edge.destination);
      if (sourceKey === destinationKey) {
        continue;
      }
      adjacency.get(sourceKey)?.push(destinationKey);
      adjacency.get(destinationKey)?.push(sourceKey);
    }
    for (const [key, neighbors] of adjacency) {
      adjacency.set(key, [...new Set(neighbors)].sort());
    }

    const keys = [...this.nodesByKey.keys()].sort();
    const centrality = new Map<string, number>();
    for (const key of keys) {
      centrality.set(key, 0);
    }

    for (const source of keys) {
      const stack: string[] = [];
      const predecessors = new Map<string, string[]>();
      for (const key of keys) {
        predecessors.set(key, []);
      }
      const sigma = new Map<string, number>();
      const distance = new Map<string, number>();
      for (const key of keys) {
        sigma.set(key, 0);
        distance.set(key, -1);
      }
      sigma.set(source, 1);
      distance.set(source, 0);
      const queue: string[] = [source];
      let head = 0;
      while (head < queue.length) {
        const vertex = queue[head];
        head += 1;
        if (vertex === undefined) continue;
        stack.push(vertex);
        for (const neighbor of adjacency.get(vertex) ?? []) {
          if ((distance.get(neighbor) ?? -1) < 0) {
            queue.push(neighbor);
            distance.set(neighbor, (distance.get(vertex) ?? 0) + 1);
          }
          if ((distance.get(neighbor) ?? -1) === (distance.get(vertex) ?? 0) + 1) {
            sigma.set(neighbor, (sigma.get(neighbor) ?? 0) + (sigma.get(vertex) ?? 1));
            predecessors.get(neighbor)?.push(vertex);
          }
        }
      }
      const dependency = new Map<string, number>();
      for (const key of keys) {
        dependency.set(key, 0);
      }
      while (stack.length > 0) {
        const vertex = stack.pop();
        if (vertex === undefined) continue;
        const sigmaVertex = sigma.get(vertex) ?? 0;
        if (sigmaVertex > 0) {
          for (const predecessor of predecessors.get(vertex) ?? []) {
            const contribution =
              ((sigma.get(predecessor) ?? 1) / sigmaVertex) * (1 + (dependency.get(vertex) ?? 0));
            dependency.set(predecessor, (dependency.get(predecessor) ?? 0) + contribution);
          }
        }
        if (vertex !== source) {
          centrality.set(vertex, (centrality.get(vertex) ?? 0) + (dependency.get(vertex) ?? 0));
        }
      }
    }

    const result: Record<string, number> = {};
    for (const key of keys) {
      result[key] = (centrality.get(key) ?? 0) / 2;
    }
    return result;
  }

  /**
   * Dijkstra shortest path weighted by link latency (milliseconds). A link with
   * null latency uses weight 1. Returns null when no path exists.
   */
  shortestPath(source: NetworkNodeRef, destination: NetworkNodeRef): ShortestPath | null {
    const sourceKey = nodeKey(source);
    const destinationKey = nodeKey(destination);
    if (!this.nodesByKey.has(sourceKey) || !this.nodesByKey.has(destinationKey)) {
      return null;
    }
    if (sourceKey === destinationKey) {
      return {
        nodes: [{ ...source }],
        linkIds: [],
        totalLatencyMs: 0,
      };
    }

    const distances = new Map<string, number>();
    const previousNode = new Map<string, string>();
    const previousEdge = new Map<string, string>();
    const settled = new Set<string>();
    distances.set(sourceKey, 0);

    for (;;) {
      let currentKey: string | null = null;
      let currentDistance = Number.POSITIVE_INFINITY;
      for (const [key, distance] of distances) {
        if (settled.has(key)) {
          continue;
        }
        if (
          distance < currentDistance ||
          (distance === currentDistance && (currentKey === null || key.localeCompare(currentKey) < 0))
        ) {
          currentKey = key;
          currentDistance = distance;
        }
      }
      if (currentKey === null) {
        break;
      }
      if (currentKey === destinationKey) {
        break;
      }
      settled.add(currentKey);

      for (const edgeId of this.edgeIdsByNodeKey.get(currentKey) ?? []) {
        const edge = this.edgesById.get(edgeId);
        if (edge === undefined) {
          continue;
        }
        const sourceNodeKey = nodeKey(edge.source);
        const destinationNodeKey = nodeKey(edge.destination);
        const neighborKey = sourceNodeKey === currentKey ? destinationNodeKey : sourceNodeKey;
        if (settled.has(neighborKey)) {
          continue;
        }
        const weight = edge.latencyMs !== null && edge.latencyMs >= 0 ? edge.latencyMs : 1;
        const candidate = currentDistance + weight;
        const known = distances.get(neighborKey);
        if (known === undefined || candidate < known) {
          distances.set(neighborKey, candidate);
          previousNode.set(neighborKey, currentKey);
          previousEdge.set(neighborKey, edgeId);
        }
      }
    }

    const totalLatencyMs = distances.get(destinationKey);
    if (totalLatencyMs === undefined) {
      return null;
    }

    const reversedNodeKeys: string[] = [destinationKey];
    const reversedEdgeIds: string[] = [];
    let cursor = destinationKey;
    while (cursor !== sourceKey) {
      const prior = previousNode.get(cursor);
      const edgeId = previousEdge.get(cursor);
      if (prior === undefined || edgeId === undefined) {
        return null;
      }
      reversedEdgeIds.push(edgeId);
      reversedNodeKeys.push(prior);
      cursor = prior;
    }

    const nodes = reversedNodeKeys
      .reverse()
      .map((key) => this.nodesByKey.get(key)?.ref)
      .filter((ref): ref is NetworkNodeRef => ref !== undefined)
      .map((ref) => ({ ...ref }));
    return {
      nodes,
      linkIds: reversedEdgeIds.reverse(),
      totalLatencyMs,
    };
  }
}
