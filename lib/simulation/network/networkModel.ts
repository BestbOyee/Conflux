/**
 * Network construction, graph analysis, and Phase 3 network analytics.
 *
 * One pure function computes the network at a given simulated time:
 *   1. Evaluate every satellite-ground pair with visibility rules.
 *   2. Optionally evaluate every satellite-satellite pair (when enabled).
 *   3. Create links only for pairs whose visibility status is "visible".
 *   4. Assign simplified capacity allocations and latency estimates.
 *   5. Build the graph of all satellite/station nodes and active links.
 *   6. Derive metrics, station visible lists, and connectivity summaries.
 *
 * No React, Three.js, Zustand, or wall-clock state is used.
 */

import { evaluateSatelliteGroundVisibility, evaluateSatelliteSatelliteVisibility, isGeometricallyVisible } from "@/lib/simulation/space/visibility";
import { allocateLinkCapacities, estimateLatencyMs } from "./capacity";
import {
  CommunicationGraph,
  nodeKey,
  type ConnectedComponent,
} from "./communicationGraph";
import type { CommunicationLink, NetworkNodeRef } from "@/types/network";
import type { GroundStation, Satellite } from "@/types/space";
import type { SimulationMetrics } from "@/types/simulation";

export interface ComputeNetworkInput {
  satellites: readonly Satellite[];
  groundStations: readonly GroundStation[];
  /** Absolute simulated Unix time used for Earth rotation. Seconds. */
  unixSeconds: number;
  interSatelliteLinksEnabled: boolean;
}

export interface ComputeNetworkResult {
  links: CommunicationLink[];
  /** Station copies with refreshed `visibleSatelliteIds` and `activeLinkIds`. */
  groundStations: GroundStation[];
  metrics: SimulationMetrics;
}

function isAvailableStatus(status: GroundStation["status"]): boolean {
  return status === "operational" || status === "degraded";
}

function cloneStation(station: GroundStation): GroundStation {
  const clone: GroundStation = {
    ...station,
    visibleSatelliteIds: [],
    activeLinkIds: [],
  };
  return clone;
}

/** Build a graph with every satellite and ground station as a node and active links as edges. */
export function createCommunicationGraph(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
): CommunicationGraph {
  const graph = new CommunicationGraph();
  for (const satellite of satellites) {
    graph.addNode({
      ref: { kind: "satellite", id: satellite.id },
      operational: isAvailableStatus(satellite.status),
      label: satellite.name,
    });
  }
  for (const station of groundStations) {
    graph.addNode({
      ref: { kind: "ground-station", id: station.id },
      operational: isAvailableStatus(station.status),
      label: station.name,
    });
  }
  for (const link of links) {
    if (link.status === "active") {
      graph.addEdge(link);
    }
  }
  return graph;
}

function emptyMetrics(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
): SimulationMetrics {
  const operationalSatellites = satellites.filter((satellite) => isAvailableStatus(satellite.status)).length;
  const operationalGroundStations = groundStations.filter((station) => isAvailableStatus(station.status)).length;
  return {
    totalSatellites: satellites.length,
    totalGroundStations: groundStations.length,
    operationalSatellites,
    operationalGroundStations,
    activeLinks: 0,
    satelliteGroundLinks: 0,
    interSatelliteLinks: 0,
    connectedComponents: satellites.length + groundStations.length,
    isolatedNodes: satellites.length + groundStations.length,
    satellitesWithoutGroundConnection: satellites.length,
    reachableOperationalGroundStations: 0,
    averageSatelliteGroundVisibilityFraction: 0,
    networkDensity: 0,
    averageNodeDegree: 0,
    largestComponentSize: satellites.length + groundStations.length > 0 ? 1 : 0,
    averageLinkUtilization: 0,
  };
}

/**
 * Compute the complete network state at one simulated time.
 */
export function computeNetwork(input: ComputeNetworkInput): ComputeNetworkResult {
  const { satellites, groundStations, unixSeconds, interSatelliteLinksEnabled } = input;
  const stationCopies = new Map<string, GroundStation>();
  const nodeCapacitiesMbps = new Map<string, number>();

  for (const station of groundStations) {
    const copy = cloneStation(station);
    stationCopies.set(station.id, copy);
    nodeCapacitiesMbps.set(nodeKey({ kind: "ground-station", id: station.id }), station.communicationCapacityMbps);
  }
  for (const satellite of satellites) {
    nodeCapacitiesMbps.set(nodeKey({ kind: "satellite", id: satellite.id }), satellite.communicationCapacityMbps);
  }

  const provisionalLinks: CommunicationLink[] = [];
  let geometricallyVisiblePairs = 0;

  // Satellite-to-ground pairs.
  for (const satellite of satellites) {
    for (const station of groundStations) {
      const visibility = evaluateSatelliteGroundVisibility(satellite, station, unixSeconds);
      if (visibility.status === "invalid-position") {
        continue;
      }
      const stationCopy = stationCopies.get(station.id);
      if (stationCopy === undefined) {
        continue;
      }
      if (isGeometricallyVisible(visibility)) {
        stationCopy.visibleSatelliteIds.push(satellite.id);
        if (isAvailableStatus(satellite.status) && isAvailableStatus(station.status)) {
          geometricallyVisiblePairs += 1;
        }
      }
      if (!visibility.visible) {
        continue;
      }

      const capacityMbps = Math.min(
        satellite.communicationCapacityMbps,
        station.communicationCapacityMbps,
      );
      const link: CommunicationLink = {
        id: `link-sg-${satellite.id}-${station.id}`,
        source: { kind: "satellite", id: satellite.id },
        destination: { kind: "ground-station", id: station.id },
        type: "satellite-ground",
        status: "active",
        capacityMbps,
        utilization: 0,
        latencyMs: estimateLatencyMs(visibility.distanceMeters),
        distanceMeters: visibility.distanceMeters,
        elevationRad: visibility.elevationRad,
        allocatedDemandMbps: 0,
        remainingCapacityMbps: capacityMbps,
      };
      provisionalLinks.push(link);
      stationCopy.activeLinkIds.push(link.id);
    }
  }

  // Inter-satellite pairs, evaluated in deterministic satellite-id order.
  if (interSatelliteLinksEnabled) {
    const sortedSatellites = [...satellites].sort((left, right) => left.id.localeCompare(right.id));
    for (let firstIndex = 0; firstIndex < sortedSatellites.length; firstIndex += 1) {
      const first = sortedSatellites[firstIndex];
      if (first === undefined) {
        continue;
      }
      for (let secondIndex = firstIndex + 1; secondIndex < sortedSatellites.length; secondIndex += 1) {
        const second = sortedSatellites[secondIndex];
        if (second === undefined) {
          continue;
        }
        const visibility = evaluateSatelliteSatelliteVisibility(first, second);
        if (!visibility.visible) {
          continue;
        }
        const capacityMbps = Math.min(
          first.communicationCapacityMbps,
          second.communicationCapacityMbps,
        );
        provisionalLinks.push({
          id: `link-is-${first.id}-${second.id}`,
          source: { kind: "satellite", id: first.id },
          destination: { kind: "satellite", id: second.id },
          type: "inter-satellite",
          status: "active",
          capacityMbps,
          utilization: 0,
          latencyMs: estimateLatencyMs(visibility.distanceMeters),
          distanceMeters: visibility.distanceMeters,
          elevationRad: null,
          allocatedDemandMbps: 0,
          remainingCapacityMbps: capacityMbps,
        });
      }
    }
  }

  const allocations = allocateLinkCapacities(provisionalLinks, nodeCapacitiesMbps);
  const links = provisionalLinks.map((link) => {
    const allocation = allocations.get(link.id);
    if (allocation === undefined) {
      return link;
    }
    return {
      ...link,
      utilization: allocation.utilization,
      allocatedDemandMbps: allocation.allocatedDemandMbps,
      remainingCapacityMbps: allocation.remainingCapacityMbps,
    };
  });

  const refreshedStations = groundStations.map((station) => stationCopies.get(station.id) ?? cloneStation(station));
  const graph = createCommunicationGraph(satellites, refreshedStations, links);
  const components = graph.getConnectedComponents();
  const nodeCount = satellites.length + groundStations.length;
  const edgeCount = links.length;

  const operationalSatellites = satellites.filter((satellite) => isAvailableStatus(satellite.status));
  const operationalGroundStations = groundStations.filter((station) => isAvailableStatus(station.status));
  const operationalGroundStationIds = new Set(operationalGroundStations.map((station) => station.id));

  let satellitesWithoutGroundConnection = 0;
  const reachableOperationalStationIds = new Set<string>();
  for (const satellite of satellites) {
    const reachable = graph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => operationalGroundStationIds.has(stationId));
    if (reachable.length === 0) {
      satellitesWithoutGroundConnection += 1;
    }
    if (isAvailableStatus(satellite.status)) {
      for (const stationId of reachable) {
        reachableOperationalStationIds.add(stationId);
      }
    }
  }

  const averageLinkUtilization =
    links.length === 0
      ? 0
      : links.reduce((sum, link) => sum + link.utilization, 0) / links.length;
  const largestComponentSize = components[0]?.size ?? 0;
  const baseMetrics = emptyMetrics(satellites, groundStations);
  const visibilityDenominator = operationalSatellites.length * operationalGroundStations.length;

  const metrics: SimulationMetrics = {
    ...baseMetrics,
    totalSatellites: satellites.length,
    totalGroundStations: groundStations.length,
    operationalSatellites: operationalSatellites.length,
    operationalGroundStations: operationalGroundStations.length,
    activeLinks: links.length,
    satelliteGroundLinks: links.filter((link) => link.type === "satellite-ground").length,
    interSatelliteLinks: links.filter((link) => link.type === "inter-satellite").length,
    connectedComponents: components.length,
    isolatedNodes: components.filter((component) => component.size === 1).length,
    satellitesWithoutGroundConnection,
    reachableOperationalGroundStations: reachableOperationalStationIds.size,
    averageSatelliteGroundVisibilityFraction:
      visibilityDenominator === 0 ? 0 : geometricallyVisiblePairs / visibilityDenominator,
    networkDensity: nodeCount > 1 ? (2 * edgeCount) / (nodeCount * (nodeCount - 1)) : 0,
    averageNodeDegree: nodeCount === 0 ? 0 : (2 * edgeCount) / nodeCount,
    largestComponentSize,
    averageLinkUtilization: Number.isFinite(averageLinkUtilization) ? averageLinkUtilization : 0,
  };

  return {
    links,
    groundStations: refreshedStations,
    metrics,
  };
}

export interface NetworkGraphAnalysis {
  components: ConnectedComponent[];
  isolatedNodes: NetworkNodeRef[];
  /** Active-edge degree of each node, keyed by qualified node key. */
  degreeByNodeKey: Record<string, number>;
  /** Operational ground-station ids reachable from each satellite. */
  reachableGroundStationIdsBySatelliteId: Record<string, string[]>;
  /** Satellite ids that can reach each ground station. */
  reachableSatelliteIdsByGroundStationId: Record<string, string[]>;
}

/**
 * Derive inspectable graph structure from a state snapshot. Uses the same
 * graph builder and algorithms as the engine metrics.
 */
export function analyzeNetworkGraph(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
): NetworkGraphAnalysis {
  const graph = createCommunicationGraph(satellites, groundStations, links);
  const components = graph.getConnectedComponents();
  const isolatedNodes = components
    .filter((component) => component.size === 1)
    .flatMap((component) => component.nodes)
    .sort((left, right) => nodeKey(left).localeCompare(nodeKey(right)));

  const reachableGroundStationIdsBySatelliteId: Record<string, string[]> = {};
  for (const satellite of satellites) {
    reachableGroundStationIdsBySatelliteId[satellite.id] = graph.getReachableGroundStationIds(satellite.id);
  }
  const reachableSatelliteIdsByGroundStationId: Record<string, string[]> = {};
  for (const station of groundStations) {
    reachableSatelliteIdsByGroundStationId[station.id] = graph.getSatellitesReachingGroundStation(station.id);
  }
  const degreeByNodeKey: Record<string, number> = {};
  for (const node of graph.getNodes()) {
    degreeByNodeKey[nodeKey(node.ref)] = graph.getNodeDegree(node.ref);
  }

  return {
    components,
    isolatedNodes,
    degreeByNodeKey,
    reachableGroundStationIdsBySatelliteId,
    reachableSatelliteIdsByGroundStationId,
  };
}

export type SatelliteConnectivityStatus = "offline" | "ground-connected" | "relay-only" | "isolated";

export interface SatelliteConnectivitySummary {
  status: SatelliteConnectivityStatus;
  /** Ground stations that see this satellite geometrically and operationally. */
  visibleGroundStationIds: string[];
  /** Active links incident to this satellite. */
  activeLinkIds: string[];
  /** Satellites with an active direct inter-satellite link to this satellite. */
  connectedSatelliteIds: string[];
  /** Operational ground stations reachable through the active graph. */
  reachableOperationalGroundStationIds: string[];
}

/**
 * Connectivity summary for one satellite, used by the inspector. All graph
 * traversal happens here in the pure network module, not in components.
 */
export function getSatelliteConnectivitySummary(
  satelliteId: string,
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
): SatelliteConnectivitySummary | null {
  const satellite = satellites.find((candidate) => candidate.id === satelliteId);
  if (satellite === undefined) {
    return null;
  }
  const activeLinks = links.filter(
    (link) =>
      link.status === "active" &&
      (nodeKey(link.source) === nodeKey({ kind: "satellite", id: satelliteId }) ||
        nodeKey(link.destination) === nodeKey({ kind: "satellite", id: satelliteId })),
  );
  const activeLinkIds = activeLinks.map((link) => link.id);
  const connectedSatelliteIds = new Set<string>();
  for (const link of activeLinks) {
    if (link.type !== "inter-satellite") {
      continue;
    }
    if (link.source.id === satelliteId) {
      connectedSatelliteIds.add(link.destination.id);
    } else if (link.destination.id === satelliteId) {
      connectedSatelliteIds.add(link.source.id);
    }
  }
  const visibleGroundStationIds = groundStations
    .filter((station) => station.visibleSatelliteIds.includes(satelliteId))
    .map((station) => station.id)
    .sort();

  const graph = createCommunicationGraph(satellites, groundStations, links);
  const operationalStationIds = new Set(
    groundStations.filter((station) => isAvailableStatus(station.status)).map((station) => station.id),
  );
  const reachableOperationalGroundStationIds = graph
    .getReachableGroundStationIds(satelliteId)
    .filter((stationId) => operationalStationIds.has(stationId));

  let status: SatelliteConnectivityStatus;
  if (!isAvailableStatus(satellite.status)) {
    status = "offline";
  } else if (reachableOperationalGroundStationIds.length > 0) {
    status = "ground-connected";
  } else if (connectedSatelliteIds.size > 0) {
    status = "relay-only";
  } else {
    status = "isolated";
  }

  return {
    status,
    visibleGroundStationIds,
    activeLinkIds,
    connectedSatelliteIds: [...connectedSatelliteIds].sort(),
    reachableOperationalGroundStationIds,
  };
}
