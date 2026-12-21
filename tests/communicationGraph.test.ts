import { describe, expect, it } from "vitest";
import {
  CommunicationGraph,
  nodeKey,
  type CommunicationGraphNode,
} from "@/lib/simulation/network/communicationGraph";
import type { CommunicationLink, NetworkNodeRef } from "@/types/network";

function node(kind: NetworkNodeRef["kind"], id: string, operational = true): CommunicationGraphNode {
  return { ref: { kind, id }, operational, label: id.toUpperCase() };
}

function link(
  id: string,
  source: NetworkNodeRef,
  destination: NetworkNodeRef,
  latencyMs: number,
): CommunicationLink {
  return {
    id,
    source,
    destination,
    type: source.kind === "satellite" && destination.kind === "satellite" ? "inter-satellite" : "satellite-ground",
    status: "active",
    capacityMbps: 800,
    utilization: 0.15,
    latencyMs,
    distanceMeters: 500_000,
    elevationRad: null,
    offeredDemandMbps: 120,
    allocatedDemandMbps: 0,
    unservedDemandMbps: 120,
    remainingCapacityMbps: 800,
  };
}

const SAT_A: NetworkNodeRef = { kind: "satellite", id: "sat-a" };
const SAT_B: NetworkNodeRef = { kind: "satellite", id: "sat-b" };
const SAT_C: NetworkNodeRef = { kind: "satellite", id: "sat-c" };
const STATION_G: NetworkNodeRef = { kind: "ground-station", id: "gs-g" };
const STATION_H: NetworkNodeRef = { kind: "ground-station", id: "gs-h" };

function populatedGraph(): CommunicationGraph {
  const graph = new CommunicationGraph();
  graph.addNode(node("satellite", "sat-a"));
  graph.addNode(node("satellite", "sat-b"));
  graph.addNode(node("satellite", "sat-c"));
  graph.addNode(node("ground-station", "gs-g"));
  graph.addNode(node("ground-station", "gs-h"));
  graph.addEdge(link("link-a-g", SAT_A, STATION_G, 10));
  graph.addEdge(link("link-a-b", SAT_A, SAT_B, 20));
  graph.addEdge(link("link-b-g", SAT_B, STATION_G, 30));
  return graph;
}

describe("communication graph operations", () => {
  it("adds, finds, and removes nodes, and removes incident edges", () => {
    const graph = populatedGraph();
    expect(graph.nodeCount).toBe(5);
    expect(graph.edgeCount).toBe(3);
    expect(nodeKey(SAT_A)).toBe("satellite:sat-a");
    expect(graph.getNode(SAT_A)?.label).toBe("SAT-A");
    expect(graph.findNodeById("gs-g", "ground-station")?.ref).toEqual(STATION_G);
    expect(graph.findNodeById("sheet", "ground-station")).toBeUndefined();
    expect(graph.hasNode(STATION_H)).toBe(true);

    // Duplicate nodes are ignored.
    expect(graph.addNode(node("satellite", "sat-a"))).toBe(false);
    expect(graph.nodeCount).toBe(5);

    // Removing a node also removes all incident edges.
    expect(graph.removeNode(STATION_G)).toBe(true);
    expect(graph.hasNode(STATION_G)).toBe(false);
    expect(graph.getEdge("link-a-g")).toBeUndefined();
    expect(graph.getEdge("link-b-g")).toBeUndefined();
    expect(graph.getEdge("link-a-b")).toBeDefined();
    expect(graph.edgeCount).toBe(1);
    expect(graph.removeNode(STATION_G)).toBe(false);
  });

  it("adds and removes edges, validating unique ids and existing endpoints", () => {
    const graph = populatedGraph();
    expect(graph.addEdge(link("link-a-g", SAT_A, STATION_G, 10))).toBe(false);
    expect(graph.addEdge(link("link-x", SAT_A, STATION_H, 10))).toBe(true);
    expect(graph.getEdge("link-x")?.status).toBe("active");

    const missingEndpoint: NetworkNodeRef = { kind: "ground-station", id: "missing" };
    expect(graph.addEdge(link("link-missing", SAT_A, missingEndpoint, 10))).toBe(false);
    expect(graph.addEdge(link("link-self", SAT_A, SAT_A, 10))).toBe(false);

    expect(graph.removeEdge("link-a-b")).toBe(true);
    expect(graph.getEdge("link-a-b")).toBeUndefined();
    expect(graph.removeEdge("link-a-b")).toBe(false);
    expect(graph.getNeighbors(SAT_A)).toEqual([STATION_G, STATION_H]);
  });

  it("answers neighbor and degree queries deterministically", () => {
    const graph = populatedGraph();
    expect(graph.getNeighbors(SAT_A)).toEqual([STATION_G, SAT_B]);
    expect(graph.getNeighborKeys(SAT_B)).toEqual(["ground-station:gs-g", "satellite:sat-a"]);
    expect(graph.getNodeDegree(SAT_A)).toBe(2);
    expect(graph.getNodeDegree(SAT_C)).toBe(0);
    expect(graph.getNeighbors({ kind: "satellite", id: "missing" })).toEqual([]);
    expect(graph.hasEdgeBetween(SAT_A, STATION_G)).toBe(true);
    expect(graph.hasEdgeBetween(STATION_G, SAT_B)).toBe(true);
    expect(graph.hasEdgeBetween(SAT_A, STATION_H)).toBe(false);
  });

  it("computes connected components and isolated nodes", () => {
    const graph = populatedGraph();
    const components = graph.getConnectedComponents();
    expect(components).toHaveLength(3);
    expect(components[0]?.size).toBe(3);
    expect(components[0]?.nodes).toEqual([
      { kind: "ground-station", id: "gs-g" },
      { kind: "satellite", id: "sat-a" },
      { kind: "satellite", id: "sat-b" },
    ]);
    expect(components[1]).toMatchObject({ size: 1, nodes: [{ kind: "ground-station", id: "gs-h" }] });
    expect(components[2]).toMatchObject({ size: 1, nodes: [{ kind: "satellite", id: "sat-c" }] });

    graph.removeEdge("link-a-b");
    graph.removeEdge("link-b-g");
    const afterRemoval = graph.getConnectedComponents();
    // sat-a + gs-g remain connected; sat-b, sat-c, and gs-h are isolated.
    expect(afterRemoval.map((component) => component.size)).toEqual([2, 1, 1, 1]);
    expect(graph.getNodeDegree(SAT_B)).toBe(0);
  });

  it("checks reachability, reachable stations, and satellites reaching a station", () => {
    const graph = populatedGraph();
    graph.addEdge(link("link-b-c", SAT_B, SAT_C, 5));
    expect(graph.areConnected(SAT_C, STATION_G)).toBe(true);
    expect(graph.areConnected(SAT_C, STATION_H)).toBe(false);
    expect(graph.areConnected(SAT_C, { kind: "satellite", id: "missing" })).toBe(false);
    expect(graph.areConnected(SAT_A, SAT_A)).toBe(true);

    expect(graph.getReachableGroundStationIds("sat-c")).toEqual(["gs-g"]);
    expect(graph.getSatellitesReachingGroundStation("gs-g")).toEqual(["sat-a", "sat-b", "sat-c"]);
    expect(graph.getReachableGroundStationIds("sat-a")).toEqual(["gs-g"]);
    expect(graph.getReachableNodes(SAT_C)).toHaveLength(4); // includes itself

    graph.removeEdge("link-b-g");
    // sat-c still reaches gs-g through sat-b -> sat-a -> gs-g.
    expect(graph.getReachableGroundStationIds("sat-c")).toEqual(["gs-g"]);
    expect(graph.getSatellitesReachingGroundStation("gs-g")).toEqual(["sat-a", "sat-b", "sat-c"]);

    graph.removeEdge("link-a-g");
    // No station edge remains: the satellite component has no ground access.
    expect(graph.getReachableGroundStationIds("sat-c")).toEqual([]);
    expect(graph.getSatellitesReachingGroundStation("gs-g")).toEqual([]);
    expect(graph.areConnected(SAT_C, STATION_G)).toBe(false);
    expect(graph.getReachableNodes({ kind: "satellite", id: "missing" })).toEqual([]);
  });

  it("finds latency-weighted shortest paths and updates after edge removal", () => {
    const graph = new CommunicationGraph();
    graph.addNode(node("satellite", "sat-a"));
    graph.addNode(node("satellite", "sat-b"));
    graph.addNode(node("satellite", "sat-c"));
    graph.addNode(node("ground-station", "gs-g"));
    graph.addEdge(link("link-a-b", SAT_A, SAT_B, 10));
    graph.addEdge(link("link-b-c", SAT_B, SAT_C, 10));
    graph.addEdge(link("link-c-g", SAT_C, STATION_G, 10));
    // Direct alternative is slower than the relay route.
    graph.addEdge(link("link-a-g", SAT_A, STATION_G, 100));

    const shortest = graph.shortestPath(SAT_A, STATION_G);
    expect(shortest).not.toBeNull();
    expect(shortest?.totalLatencyMs).toBe(30);
    expect(shortest?.linkIds).toEqual(["link-a-b", "link-b-c", "link-c-g"]);
    expect(shortest?.nodes).toEqual([SAT_A, SAT_B, SAT_C, STATION_G]);

    // Same-node path is the empty path.
    expect(graph.shortestPath(SAT_A, SAT_A)).toEqual({
      nodes: [SAT_A],
      linkIds: [],
      totalLatencyMs: 0,
    });
    expect(graph.shortestPath(SAT_A, STATION_H)).toBeNull();

    // Removing the fast relay link forces the slower direct path.
    graph.removeEdge("link-b-c");
    const rerouted = graph.shortestPath(SAT_A, STATION_G);
    expect(rerouted?.totalLatencyMs).toBe(100);
    expect(rerouted?.linkIds).toEqual(["link-a-g"]);

    graph.removeEdge("link-a-g");
    expect(graph.shortestPath(SAT_A, STATION_G)).toBeNull();
  });

  it("handles an empty graph and a single isolated node", () => {
    const empty = new CommunicationGraph();
    expect(empty.getConnectedComponents()).toEqual([]);
    expect(empty.getReachableGroundStationIds("x")).toEqual([]);
    expect(empty.shortestPath(SAT_A, SAT_B)).toBeNull();

    empty.addNode(node("satellite", "solo", false));
    const components = empty.getConnectedComponents();
    expect(components).toHaveLength(1);
    expect(components[0]?.size).toBe(1);
    expect(empty.getNode(SAT_C)).toBeUndefined();
  });
});
