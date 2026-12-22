import { describe, expect, it } from "vitest";
import {
  CRITICALITY_FORMULA,
  analyzeBottlenecks,
} from "@/lib/simulation/analysis/bottlenecks";
import { CommunicationGraph, nodeKey } from "@/lib/simulation/network/communicationGraph";
import { nodeKey as keyOf } from "@/lib/simulation/network/communicationGraph";
import { buildOverheadSatelliteEngine, stateOf } from "./phase4Fixtures";
import { makeOverheadConfiguration } from "./phase5Fixtures";
import { evaluateConfigurationAt } from "@/lib/simulation/analysis/evaluation";

function addTestEdge(
  graph: CommunicationGraph,
  id: string,
  source: { kind: "satellite" | "ground-station"; id: string },
  destination: { kind: "satellite" | "ground-station"; id: string },
): void {
  graph.addEdge({
    id,
    source,
    destination,
    type: source.kind === "satellite" && destination.kind === "satellite" ? "inter-satellite" : "satellite-ground",
    status: "active",
    capacityMbps: 800,
    utilization: 0,
    latencyMs: null,
    distanceMeters: 1_000,
    elevationRad: null,
    offeredDemandMbps: 0,
    allocatedDemandMbps: 0,
    unservedDemandMbps: 0,
    remainingCapacityMbps: 800,
  });
}

describe("articulation-point detection", () => {
  it("finds nodes whose removal increases the number of connected components", () => {
    const graph = new CommunicationGraph();
    const a = { kind: "satellite" as const, id: "a" };
    const b = { kind: "satellite" as const, id: "b" };
    const c = { kind: "ground-station" as const, id: "c" };
    const d = { kind: "satellite" as const, id: "d" };
    for (const ref of [a, b, c, d]) {
      graph.addNode({ ref, operational: true, label: ref.id });
    }
    // Chain a - b - c with an extra leaf d attached to c.
    addTestEdge(graph, "e1", a, b);
    addTestEdge(graph, "e2", b, c);
    addTestEdge(graph, "e3", c, d);
    const points = graph.getArticulationPoints().map(nodeKey);
    expect(points).toEqual(["ground-station:c", "satellite:b"]);
  });

  it("returns no articulation points for a triangle", () => {
    const graph = new CommunicationGraph();
    const refs = [
      { kind: "satellite" as const, id: "a" },
      { kind: "satellite" as const, id: "b" },
      { kind: "satellite" as const, id: "c" },
    ];
    for (const ref of refs) {
      graph.addNode({ ref, operational: true, label: ref.id });
    }
    addTestEdge(graph, "e1", refs[0]!, refs[1]!);
    addTestEdge(graph, "e2", refs[1]!, refs[2]!);
    addTestEdge(graph, "e3", refs[2]!, refs[0]!);
    expect(graph.getArticulationPoints()).toEqual([]);
  });
});

describe("hypothetical node removal and criticality ranking", () => {
  it("does not mutate the active simulation state or its links", () => {
    const config = makeOverheadConfiguration();
    const sample = evaluateConfigurationAt(config, 0);
    const state = sample.state;
    const snapshot = JSON.stringify(state);
    const result = analyzeBottlenecks(state);
    expect(JSON.stringify(state)).toBe(snapshot);
    expect(result.ranking.length).toBeGreaterThan(0);
    expect(state.links.every((link) => link.status === "active")).toBe(true);
  });

  it("measures changes and exposes the transparent criticality formula", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const state = stateOf(engine);
    const result = analyzeBottlenecks(state);
    const top = result.ranking[0]!;
    expect(result.thresholds.criticalityFormula).toBe(CRITICALITY_FORMULA);
    const expected =
      0.4 * top.components.groundAccessLoss +
      0.25 * top.components.largestComponentLoss +
      0.2 * top.components.demandThroughputLoss +
      0.15 * top.components.articulationContribution;
    expect(top.criticalityScore).toBeCloseTo(expected, 8);
    expect(top.removal.groundReachableSatellitesBefore).toBe(1);
    expect(top.removal.allocatedDemandBeforeMbps).toBeGreaterThan(0);
    expect(top.components.groundAccessLoss).toBeGreaterThan(0);
    expect(result.ranking.map((entry) => entry.rank)).toEqual(
      result.ranking.map((_, index) => index + 1),
    );
    for (let index = 1; index < result.ranking.length; index += 1) {
      expect(result.ranking[index - 1]!.criticalityScore).toBeGreaterThanOrEqual(
        result.ranking[index]!.criticalityScore,
      );
    }
  });

  it("reports articulation points from the active state graph", () => {
    const config = makeOverheadConfiguration();
    const sample = evaluateConfigurationAt(config, 0);
    const result = analyzeBottlenecks(sample.state);
    const graph = new CommunicationGraph();
    for (const satellite of sample.state.satellites) {
      graph.addNode({ ref: { kind: "satellite", id: satellite.id }, operational: true, label: satellite.name });
    }
    for (const station of sample.state.groundStations) {
      graph.addNode({ ref: { kind: "ground-station", id: station.id }, operational: true, label: station.name });
    }
    expect(result.articulationPointKeys).toEqual(
      graph.getArticulationPoints().map(keyOf).sort(),
    );
  });
});

describe("capacity bottleneck detection", () => {
  it("identifies overloaded links, high-utilization stations, and constrained satellites", () => {
    const config = makeOverheadConfiguration({
      demandByNodeKey: { "satellite:sat-one": 2_000 },
    });
    const sample = evaluateConfigurationAt(config, 0);
    const result = analyzeBottlenecks(sample.state);
    expect(result.capacity.overloadedLinks).toHaveLength(1);
    expect(result.capacity.overloadedLinks[0]!.unservedDemandMbps).toBe(1_200);
    expect(result.capacity.highUtilizationStations).toHaveLength(1);
    expect(result.capacity.highUtilizationStations[0]!.stationId).toBe("gs-one");
    expect(result.capacity.constrainedSatellites).toHaveLength(1);
    expect(result.capacity.constrainedSatellites[0]!.satelliteId).toBe("sat-one");
    expect(result.capacity.constrainedSatellites[0]!.unservedDemandMbps).toBe(1_200);
  });

  it("identifies links approaching capacity without marking them overloaded", () => {
    const config = makeOverheadConfiguration({
      demandByNodeKey: { "satellite:sat-one": 700 },
    });
    const sample = evaluateConfigurationAt(config, 0);
    const result = analyzeBottlenecks(sample.state);
    expect(result.capacity.overloadedLinks).toHaveLength(0);
    expect(result.capacity.nearCapacityLinks).toHaveLength(1);
    expect(result.capacity.nearCapacityLinks[0]!.utilization).toBeGreaterThanOrEqual(0.75);
  });
});
