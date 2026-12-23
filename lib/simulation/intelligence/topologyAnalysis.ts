/**
 * Network topology analysis and deterministic graph layout.
 *
 * Uses the shared CommunicationGraph for connected components, articulation
 * points, bridges, degree, and active edges. Topology-specific calculations
 * here are unweighted component diameter and average shortest-path length
 * (BFS on each component), plus a deterministic ring/cluster layout for the
 * optional SVG topology view. Layout is presentation only and never feeds
 * back into the simulation.
 */

import { isAvailableStatus } from "@/lib/simulation/analysis/resilience";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { createCommunicationGraph } from "@/lib/simulation/network/networkModel";
import type {
  CriticalInfrastructureAssessment,
  DependencyAnalysisResult,
  HypotheticalOptions,
  IntelligenceStateInput,
  TopologyAnalysisResult,
  TopologyLink,
  TopologyNode,
  TopologyPosition,
  VulnerabilityAssessment,
} from "@/types/intelligence";
import type { NetworkNodeRef } from "@/types/network";
import { analyzeDependencies } from "./dependencyAnalysis";
import { assessCriticalInfrastructure } from "./criticality";
import { assessVulnerabilities } from "./vulnerabilityAssessment";

const LAYOUT_WIDTH = 820;
const LAYOUT_HEIGHT = 560;
const PADDING = 64;

interface ComponentGraphMetrics {
  diameter: number;
  averagePathLength: number | null;
}

function componentGraphMetrics(
  componentKeys: readonly string[],
  activeLinks: readonly { source: NetworkNodeRef; destination: NetworkNodeRef }[],
): ComponentGraphMetrics {
  if (componentKeys.length <= 1) {
    return { diameter: 0, averagePathLength: componentKeys.length === 1 ? 0 : null };
  }
  const keySet = new Set(componentKeys);
  const adjacency = new Map<string, string[]>();
  for (const key of componentKeys) adjacency.set(key, []);
  for (const link of activeLinks) {
    const sourceKey = nodeKey(link.source);
    const destinationKey = nodeKey(link.destination);
    if (!keySet.has(sourceKey) || !keySet.has(destinationKey) || sourceKey === destinationKey) continue;
    adjacency.get(sourceKey)?.push(destinationKey);
    adjacency.get(destinationKey)?.push(sourceKey);
  }
  for (const [key, neighbors] of adjacency) {
    adjacency.set(key, [...new Set(neighbors)].sort());
  }
  let diameter = 0;
  let distanceSum = 0;
  let pairCount = 0;
  for (const source of [...componentKeys].sort()) {
    const distance = new Map<string, number>([[source, 0]]);
    const queue: string[] = [source];
    let head = 0;
    while (head < queue.length) {
      const vertex = queue[head];
      head += 1;
      if (vertex === undefined) continue;
      const current = distance.get(vertex) ?? 0;
      for (const neighbor of adjacency.get(vertex) ?? []) {
        if (!distance.has(neighbor)) {
          distance.set(neighbor, current + 1);
          queue.push(neighbor);
        }
      }
    }
    for (const target of componentKeys) {
      if (target <= source) continue;
      const value = distance.get(target);
      if (value !== undefined) {
        diameter = Math.max(diameter, value);
        distanceSum += value;
        pairCount += 1;
      }
    }
  }
  return {
    diameter,
    averagePathLength: pairCount > 0 ? Math.round((distanceSum / pairCount) * 1000) / 1000 : null,
  };
}

/**
 * Deterministic topology layout: component clusters are placed on a grid, and
 * inside each cluster satellites sit on an outer ring while ground stations sit
 * on an inner ring. Sorted keys fix angular order, so identical inputs always
 * produce identical positions.
 */
export function computeTopologyLayout(
  nodes: readonly TopologyNode[],
  width = LAYOUT_WIDTH,
  height = LAYOUT_HEIGHT,
): { positions: Record<string, TopologyPosition>; width: number; height: number; deterministic: true } {
  const positions: Record<string, TopologyPosition> = {};
  const byComponent = new Map<number, TopologyNode[]>();
  for (const node of [...nodes].sort((left, right) => left.key.localeCompare(right.key))) {
    const list = byComponent.get(node.componentIndex) ?? [];
    list.push(node);
    byComponent.set(node.componentIndex, list);
  }
  const componentIds = [...byComponent.keys()].sort((left, right) => left - right);
  const clusterCount = Math.max(1, componentIds.length);
  const cols = Math.ceil(Math.sqrt(clusterCount));
  const rows = Math.ceil(clusterCount / cols);
  const cellWidth = (width - PADDING * 2) / cols;
  const cellHeight = (height - PADDING * 2) / rows;

  componentIds.forEach((componentId, index) => {
    const members = byComponent.get(componentId) ?? [];
    const col = index % cols;
    const row = Math.floor(index / cols);
    const centerX = PADDING + cellWidth * (col + 0.5);
    const centerY = PADDING + cellHeight * (row + 0.5);
    const maxRadius = Math.max(24, Math.min(cellWidth, cellHeight) * 0.42);
    const size = members.length;
    if (size === 1) {
      const only = members[0];
      if (only !== undefined) {
        positions[only.key] = { x: Math.round(centerX * 100) / 100, y: Math.round(centerY * 100) / 100 };
      }
      return;
    }
    const satellites = members.filter((member) => member.kind === "satellite");
    const stations = members.filter((member) => member.kind === "ground-station");
    const outerRadius = maxRadius;
    const innerRadius = maxRadius * 0.48;

    const place = (
      group: readonly TopologyNode[],
      radius: number,
      angleOffset: number,
    ): void => {
      if (group.length === 0) return;
      if (group.length === 1) {
        const only = group[0];
        if (only !== undefined && radius === innerRadius && satellites.length === 0) {
          positions[only.key] = {
            x: Math.round(centerX * 100) / 100,
            y: Math.round(centerY * 100) / 100,
          };
          return;
        }
      }
      group.forEach((node, nodeIndex) => {
        const angle = angleOffset + (nodeIndex / group.length) * Math.PI * 2;
        positions[node.key] = {
          x: Math.round((centerX + Math.cos(angle) * radius) * 100) / 100,
          y: Math.round((centerY + Math.sin(angle) * radius) * 100) / 100,
        };
      });
    };

    place(satellites, outerRadius, -Math.PI / 2);
    place(stations, innerRadius, -Math.PI / 2 + (satellites.length === 0 ? 0 : Math.PI / Math.max(1, stations.length)));
  });

  return { positions, width, height, deterministic: true };
}

export function analyzeTopology(
  input: IntelligenceStateInput,
  dependencies?: DependencyAnalysisResult,
  criticality?: CriticalInfrastructureAssessment,
  vulnerabilities?: VulnerabilityAssessment,
  options: HypotheticalOptions = {},
): TopologyAnalysisResult {
  const satellites = input.satellites;
  const stations = input.groundStations;
  const links = input.links;
  const deps = dependencies ?? analyzeDependencies(input, { sampleStepDeg: 30 });
  const critical = criticality ?? assessCriticalInfrastructure(input, deps, options);
  const vuln = vulnerabilities ?? assessVulnerabilities(input, deps, critical, options);
  const graph = createCommunicationGraph(satellites, stations, links);
  const activeLinks = links
    .filter((link) => link.status === "active")
    .sort((left, right) => left.id.localeCompare(right.id));
  const components = graph.getConnectedComponents().map((component, index) => ({ component, index }));
  const sortedComponents = [...components].sort(
    (left, right) =>
      right.component.size - left.component.size ||
      left.component.id.localeCompare(right.component.id),
  );
  const componentIndexByKey = new Map<string, number>();
  const criticalByKey = new Map(critical.nodes.map((entry) => [entry.key, entry]));
  const criticalLinkById = new Map(critical.links.map((entry) => [entry.linkId, entry]));
  const vulnerableNodeKeys = new Set(
    vuln.vulnerabilities.flatMap((vulnerability) => vulnerability.affectedNodeKeys),
  );
  const articulationPointKeys = new Set(graph.getArticulationPoints().map(nodeKey));
  const bridgeIds = new Set(graph.getBridges().map((link) => link.id));
  const operationalStationIds = new Set(
    stations.filter((station) => isAvailableStatus(station.status)).map((station) => station.id),
  );

  sortedComponents.forEach(({ component, index }) => {
    for (const ref of component.nodes) {
      componentIndexByKey.set(nodeKey(ref), index);
    }
  });

  const topologyNodes: TopologyNode[] = graph
    .getNodes()
    .map((node) => {
      const key = nodeKey(node.ref);
      const satellite = node.ref.kind === "satellite"
        ? satellites.find((candidate) => candidate.id === node.ref.id)
        : undefined;
      const station = node.ref.kind === "ground-station"
        ? stations.find((candidate) => candidate.id === node.ref.id)
        : undefined;
      const status = (satellite ?? station)?.status ?? "offline";
      const degree = graph.getNodeDegree(node.ref);
      const criticalEntry = criticalByKey.get(key);
      const criticalFlag =
        criticalEntry !== undefined &&
        (criticalEntry.singlePointOfFailure ||
          criticalEntry.measures.removalScore >= 0.25 ||
          articulationPointKeys.has(key));
      const groundReachable =
        node.ref.kind === "satellite"
          ? satellite !== undefined &&
            isAvailableStatus(satellite.status) &&
            graph
              .getReachableGroundStationIds(satellite.id)
              .some((stationId) => operationalStationIds.has(stationId))
          : node.operational;
      return {
        ref: { ...node.ref },
        key,
        label: node.label,
        kind: node.ref.kind,
        operational: node.operational,
        status,
        degree,
        componentIndex: componentIndexByKey.get(key) ?? 0,
        critical: criticalFlag,
        vulnerable: vulnerableNodeKeys.has(key),
        singlePointOfFailure: criticalEntry?.singlePointOfFailure ?? false,
        geographicRegion: station?.region,
        groundReachable,
      } satisfies TopologyNode;
    })
    .sort((left, right) => left.key.localeCompare(right.key));

  const topologyLinks: TopologyLink[] = links
    .map((link) => {
      const entry = criticalLinkById.get(link.id);
      return {
        linkId: link.id,
        source: { ...link.source },
        destination: { ...link.destination },
        type: link.type,
        status: link.status,
        degraded: link.degraded === true,
        temporary: link.failureKind === "temporary",
        critical:
          link.status === "active" &&
          (bridgeIds.has(link.id) || (entry !== undefined && entry.criticalityScore >= 0.25)),
        capacityMbps: link.capacityMbps,
        utilization: link.utilization,
        unservedDemandMbps: link.unservedDemandMbps,
      } satisfies TopologyLink;
    })
    .sort((left, right) => left.linkId.localeCompare(right.linkId));

  const nodeCount = topologyNodes.length;
  const edgeCount = activeLinks.length;
  const componentSummaries = sortedComponents.map(({ component }, index) => {
    const keys = component.nodes.map(nodeKey).sort();
    const keySet = new Set(keys);
    const internalActiveLinks = activeLinks.filter(
      (link) => keySet.has(nodeKey(link.source)) && keySet.has(nodeKey(link.destination)),
    );
    const metrics = componentGraphMetrics(keys, internalActiveLinks);
    const memberSatellites = satellites.filter((satellite) => keySet.has(nodeKey({ kind: "satellite", id: satellite.id })));
    const memberStations = stations.filter((station) => keySet.has(nodeKey({ kind: "ground-station", id: station.id })));
    return {
      index,
      nodeKeys: keys,
      size: component.size,
      operationalSatellites: memberSatellites.filter((satellite) => isAvailableStatus(satellite.status)).length,
      operationalGroundStations: memberStations.filter((station) => isAvailableStatus(station.status)).length,
      edgeCount: internalActiveLinks.length,
      diameter: metrics.diameter,
      averagePathLength: metrics.averagePathLength,
    };
  });
  const largestComponentSize = componentSummaries[0]?.size ?? 0;
  const largestComponentFraction = nodeCount > 0 ? largestComponentSize / nodeCount : null;
  const degreeBuckets = { degreeZero: 0, degreeOne: 0, degreeTwo: 0, degreeThreeOrMore: 0 };
  const degreeCounts: Record<string, number> = {};
  for (const node of topologyNodes) {
    degreeCounts[String(node.degree)] = (degreeCounts[String(node.degree)] ?? 0) + 1;
    if (node.degree === 0) degreeBuckets.degreeZero += 1;
    else if (node.degree === 1) degreeBuckets.degreeOne += 1;
    else if (node.degree === 2) degreeBuckets.degreeTwo += 1;
    else degreeBuckets.degreeThreeOrMore += 1;
  }
  const layout = computeTopologyLayout(topologyNodes);

  return {
    nodes: topologyNodes,
    links: topologyLinks,
    componentCount: componentSummaries.length,
    components: componentSummaries,
    largestComponentSize,
    largestComponentFraction,
    fragmentation: largestComponentFraction === null ? null : Math.round((1 - largestComponentFraction) * 1000) / 1000,
    diameter: componentSummaries.length === 1 ? (componentSummaries[0]?.diameter ?? null) : null,
    averagePathLength:
      componentSummaries.length === 1 ? (componentSummaries[0]?.averagePathLength ?? null) : null,
    networkDensity: nodeCount > 1 ? Math.round(((2 * edgeCount) / (nodeCount * (nodeCount - 1))) * 1000) / 1000 : 0,
    averageDegree: nodeCount > 0 ? Math.round(((2 * edgeCount) / nodeCount) * 1000) / 1000 : 0,
    isolatedNodeKeys: topologyNodes.filter((node) => node.degree === 0).map((node) => node.key).sort(),
    articulationPointKeys: [...articulationPointKeys].sort(),
    bridgeLinkIds: [...bridgeIds].sort(),
    redundancyDistribution: { ...degreeBuckets, degreeCounts },
    failedNodeKeys: topologyNodes.filter((node) => node.status === "offline").map((node) => node.key).sort(),
    layout,
    limitations:
      "Topology uses active links at the current simulated instant; offline nodes remain as isolated vertices. Diameter and average path length are unweighted hop counts and are reported for the whole network only when it is a single connected component; per-component values are always listed. Layout positions are deterministic presentation coordinates, not geographic or orbital positions. Critical/vulnerable flags summarize separate analysis results; they do not add new scores.",
  };
}
