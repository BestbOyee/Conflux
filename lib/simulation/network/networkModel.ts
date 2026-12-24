/**
 * Network construction, graph analysis, and network metrics.
 *
 * One pure function computes the network at a given simulated time:
 *   1. Evaluate every satellite-ground pair with visibility rules.
 *   2. Optionally evaluate every satellite-satellite pair (when enabled).
 *   3. Create active links only for pairs whose visibility status is "visible".
 *   4. Preserve manually failed links as `failed` records while their geometry
 *      still permits a link; failed links never become graph edges.
 *   5. Assign simplified capacity/demand allocations and latency estimates.
 *   6. Build the graph of all satellite/station nodes and active links.
 *   7. Derive metrics, station visible lists, and connectivity summaries.
 *
 * No React, Three.js, Zustand, or wall-clock state is used.
 */

import {
  evaluateSatelliteGroundVisibility,
  evaluateSatelliteSatelliteVisibility,
  isGeometricallyVisible,
  type VisibilityResult,
} from "@/lib/simulation/space/visibility";
import {
  allocateLinkCapacities,
  estimateLatencyMs,
  offeredDemandForLink,
  priorityDemandForLink,
  type PriorityAllocationOptions,
} from "./capacity";
import {
  getLinkDemandModifier,
  getLinkInterference,
  getSatelliteEnvironmentModifiers,
} from "@/lib/simulation/environment/effects";
import type { EnvironmentalEffect } from "@/types/environment";
import {
  CommunicationGraph,
  nodeKey,
  type ConnectedComponent,
} from "./communicationGraph";
import {
  DEMAND_PRIORITY_ORDER,
  type CommunicationLink,
  type DemandAllocationPolicy,
  type DemandPriority,
  type NetworkNodeRef,
} from "@/types/network";
import type { GroundStation, Satellite } from "@/types/space";
import type { SimulationMetrics } from "@/types/simulation";

export interface ComputeNetworkInput {
  satellites: readonly Satellite[];
  groundStations: readonly GroundStation[];
  /** Absolute simulated Unix time used for Earth rotation. Seconds. */
  unixSeconds: number;
  interSatelliteLinksEnabled: boolean;
  /** Link ids disabled by a communication-failure event. They stay unavailable. */
  failedLinkIds?: readonly string[];
  /** Explicit node demand overrides keyed by `kind:id`. Mbps. */
  demandByNodeKey?: Readonly<Record<string, number>>;
  /** Active environmental effects (space weather, interference, demand surges). */
  environmentalEffects?: readonly EnvironmentalEffect[];
  /**
   * Phase 11 operations allocation configuration. When present, per-link demand
   * is derived from node priority profiles and allocated with the selected
   * policy. When absent, the original local allocation is used unchanged.
   */
  operationsAllocation?: {
    policy: DemandAllocationPolicy;
    demandByNodeKeyByPriority: Readonly<Record<string, Partial<Record<DemandPriority, number>>>>;
  };
}

export interface ComputeNetworkResult {
  links: CommunicationLink[];
  /** Station copies with refreshed `visibleSatelliteIds` and `activeLinkIds`. */
  groundStations: GroundStation[];
  metrics: SimulationMetrics;
}

function uniqueStrings(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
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
    failedLinks: 0,
    satelliteGroundLinks: 0,
    interSatelliteLinks: 0,
    connectedComponents: satellites.length + groundStations.length,
    isolatedNodes: satellites.length + groundStations.length,
    satellitesWithoutGroundConnection: satellites.length,
    groundReachableSatellites: 0,
    reachableOperationalGroundStations: 0,
    averageSatelliteGroundVisibilityFraction: 0,
    networkDensity: 0,
    averageNodeDegree: 0,
    largestComponentSize: satellites.length + groundStations.length > 0 ? 1 : 0,
    averageLinkUtilization: 0,
    availableLinkCapacityMbps: 0,
    totalAllocatedDemandMbps: 0,
    unservedDemandMbps: 0,
    overloadedLinkCount: 0,
    overloadedNodeCount: 0,
    degradedLinks: 0,
    temporarilyUnavailableLinks: 0,
  };
}

function isGroundGeometryUsable(
  visibility: VisibilityResult,
  satellite: Satellite,
  station: GroundStation,
): boolean {
  if (visibility.status === "invalid-position") {
    return false;
  }
  if (visibility.elevationRad === null) {
    return false;
  }
  if (visibility.earthObstructed) {
    return false;
  }
  if (visibility.elevationRad < station.minimumElevationRad) {
    return false;
  }
  const maximumRangeMeters = Math.min(
    station.communicationRangeMeters,
    satellite.communicationRangeMeters,
  );
  return visibility.distanceMeters <= maximumRangeMeters;
}

function isInterSatelliteGeometryUsable(
  visibility: VisibilityResult,
  first: Satellite,
  second: Satellite,
): boolean {
  if (visibility.status === "invalid-position" || visibility.earthObstructed) {
    return false;
  }
  const maximumRangeMeters = Math.min(
    first.communicationRangeMeters,
    second.communicationRangeMeters,
  );
  return visibility.distanceMeters <= maximumRangeMeters;
}

function failedLinkFields(
  link: CommunicationLink,
  options: { temporary?: boolean; effectIds?: string[] } = {},
): CommunicationLink {
  const failed: CommunicationLink = {
    ...link,
    status: "failed",
    utilization: 0,
    offeredDemandMbps: 0,
    allocatedDemandMbps: 0,
    unservedDemandMbps: 0,
    remainingCapacityMbps: link.capacityMbps,
    failureReason: options.temporary
      ? "Temporarily unavailable due to communication interference."
      : "Interrupted by a communication-failure event.",
    failureKind: options.temporary ? "temporary" : "permanent",
  };
  if (options.effectIds !== undefined && options.effectIds.length > 0) {
    failed.effectIds = [...options.effectIds];
  }
  return failed;
}

/**
 * Compute the complete network state at one simulated time.
 */
export function computeNetwork(input: ComputeNetworkInput): ComputeNetworkResult {
  const {
    satellites,
    groundStations,
    unixSeconds,
    interSatelliteLinksEnabled,
    demandByNodeKey = {},
    environmentalEffects = [],
    operationsAllocation,
  } = input;
  const failedLinkIds = new Set(input.failedLinkIds ?? []);
  const stationCopies = new Map<string, GroundStation>();
  const nodeCapacitiesMbps = new Map<string, number>();
  const effectiveSatelliteCapacityMbps = new Map<string, number>();
  const satelliteModifierBySatelliteId = new Map<
    string,
    ReturnType<typeof getSatelliteEnvironmentModifiers>
  >();

  for (const station of groundStations) {
    const copy = cloneStation(station);
    stationCopies.set(station.id, copy);
    nodeCapacitiesMbps.set(nodeKey({ kind: "ground-station", id: station.id }), station.communicationCapacityMbps);
  }
  for (const satellite of satellites) {
    const modifier = getSatelliteEnvironmentModifiers(satellite.id, environmentalEffects);
    satelliteModifierBySatelliteId.set(satellite.id, modifier);
    const effectiveCapacity = satellite.communicationCapacityMbps * modifier.communicationCapacityMultiplier;
    effectiveSatelliteCapacityMbps.set(satellite.id, effectiveCapacity);
    nodeCapacitiesMbps.set(nodeKey({ kind: "satellite", id: satellite.id }), effectiveCapacity);
  }

  const provisionalLinks: CommunicationLink[] = [];
  let geometricallyVisiblePairs = 0;

  // Satellite-to-ground pairs.
  for (const satellite of satellites) {
    for (const station of groundStations) {
      const linkId = `link-sg-${satellite.id}-${station.id}`;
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

      const failed = failedLinkIds.has(linkId);
      const geometryUsable = isGroundGeometryUsable(visibility, satellite, station);
      const endpointsAvailable =
        isAvailableStatus(satellite.status) && isAvailableStatus(station.status);
      if (!visibility.visible && !(failed && geometryUsable && endpointsAvailable)) {
        continue;
      }

      const sourceRef = { kind: "satellite" as const, id: satellite.id };
      const destinationRef = { kind: "ground-station" as const, id: station.id };
      const interference = getLinkInterference(
        { id: linkId, source: sourceRef, destination: destinationRef },
        environmentalEffects,
        groundStations,
      );
      const nominalBaseCapacityMbps = Math.min(
        satellite.communicationCapacityMbps,
        station.communicationCapacityMbps,
      );
      const baseCapacityMbps = Math.min(
        effectiveSatelliteCapacityMbps.get(satellite.id) ?? satellite.communicationCapacityMbps,
        station.communicationCapacityMbps,
      );
      const capacityMbps = baseCapacityMbps * interference.capacityMultiplier;
      const weatherEffectIds = satelliteModifierBySatelliteId.get(satellite.id)?.effectIds ?? [];
      const effectIds = uniqueStrings([...weatherEffectIds, ...interference.effectIds]);
      const degraded = capacityMbps < nominalBaseCapacityMbps - 1e-9;
      let link: CommunicationLink = {
        id: linkId,
        source: sourceRef,
        destination: destinationRef,
        type: "satellite-ground",
        status: "active",
        capacityMbps,
        utilization: 0,
        latencyMs: estimateLatencyMs(visibility.distanceMeters),
        distanceMeters: visibility.distanceMeters,
        elevationRad: visibility.elevationRad,
        offeredDemandMbps: 0,
        allocatedDemandMbps: 0,
        unservedDemandMbps: 0,
        remainingCapacityMbps: capacityMbps,
      };
      if (degraded) link = { ...link, degraded: true };
      if (effectIds.length > 0) link = { ...link, effectIds };
      if (failed) {
        link = failedLinkFields(link);
      } else if (interference.unavailable) {
        link = failedLinkFields(link, { temporary: true, effectIds: interference.effectIds });
      } else {
        stationCopy.activeLinkIds.push(link.id);
      }
      provisionalLinks.push(link);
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
        const linkId = `link-is-${first.id}-${second.id}`;
        const visibility = evaluateSatelliteSatelliteVisibility(first, second);
        if (visibility.status === "invalid-position") {
          continue;
        }
        const failed = failedLinkIds.has(linkId);
        const geometryUsable = isInterSatelliteGeometryUsable(visibility, first, second);
        const endpointsAvailable =
          isAvailableStatus(first.status) && isAvailableStatus(second.status);
        if (!visibility.visible && !(failed && geometryUsable && endpointsAvailable)) {
          continue;
        }
        const sourceRef = { kind: "satellite" as const, id: first.id };
        const destinationRef = { kind: "satellite" as const, id: second.id };
        const interference = getLinkInterference(
          { id: linkId, source: sourceRef, destination: destinationRef },
          environmentalEffects,
          groundStations,
        );
        const nominalBaseCapacityMbps = Math.min(
          first.communicationCapacityMbps,
          second.communicationCapacityMbps,
        );
        const baseCapacityMbps = Math.min(
          effectiveSatelliteCapacityMbps.get(first.id) ?? first.communicationCapacityMbps,
          effectiveSatelliteCapacityMbps.get(second.id) ?? second.communicationCapacityMbps,
        );
        const capacityMbps = baseCapacityMbps * interference.capacityMultiplier;
        const weatherEffectIds = uniqueStrings([
          ...(satelliteModifierBySatelliteId.get(first.id)?.effectIds ?? []),
          ...(satelliteModifierBySatelliteId.get(second.id)?.effectIds ?? []),
        ]);
        const effectIds = uniqueStrings([...weatherEffectIds, ...interference.effectIds]);
        const degraded = capacityMbps < nominalBaseCapacityMbps - 1e-9;
        let link: CommunicationLink = {
          id: linkId,
          source: sourceRef,
          destination: destinationRef,
          type: "inter-satellite",
          status: "active",
          capacityMbps,
          utilization: 0,
          latencyMs: estimateLatencyMs(visibility.distanceMeters),
          distanceMeters: visibility.distanceMeters,
          elevationRad: null,
          offeredDemandMbps: 0,
          allocatedDemandMbps: 0,
          unservedDemandMbps: 0,
          remainingCapacityMbps: capacityMbps,
        };
        if (degraded) link = { ...link, degraded: true };
        if (effectIds.length > 0) link = { ...link, effectIds };
        if (failed) {
          link = failedLinkFields(link);
        } else if (interference.unavailable) {
          link = failedLinkFields(link, { temporary: true, effectIds: interference.effectIds });
        }
        provisionalLinks.push(link);
      }
    }
  }

  const activeProvisionalLinks = provisionalLinks.filter((link) => link.status === "active");
  const offeredDemandByLinkId = new Map<string, number>();
  let priorityAllocation: PriorityAllocationOptions | undefined;
  if (operationsAllocation === undefined) {
    if (environmentalEffects.length > 0) {
      for (const link of activeProvisionalLinks) {
        const modifier = getLinkDemandModifier(link, environmentalEffects, groundStations);
        if (modifier.effectIds.length > 0) {
          offeredDemandByLinkId.set(
            link.id,
            offeredDemandForLink(link, demandByNodeKey) * modifier.multiplier + modifier.addedDemandMbps,
          );
        }
      }
    }
  } else {
    const demandsByLinkId = new Map<string, Partial<Record<DemandPriority, number>>>();
    for (const link of activeProvisionalLinks) {
      let classDemands: Record<DemandPriority, number>;
      const profileDemands = priorityDemandForLink(
        link,
        operationsAllocation.demandByNodeKeyByPriority,
      );
      if (profileDemands === null) {
        classDemands = {} as Record<DemandPriority, number>;
        for (const priority of DEMAND_PRIORITY_ORDER) classDemands[priority] = 0;
        classDemands.general = offeredDemandForLink(link, demandByNodeKey);
      } else {
        classDemands = profileDemands;
      }
      if (environmentalEffects.length > 0) {
        const modifier = getLinkDemandModifier(link, environmentalEffects, groundStations);
        if (modifier.effectIds.length > 0) {
          for (const priority of DEMAND_PRIORITY_ORDER) {
            classDemands[priority] = classDemands[priority] * modifier.multiplier;
          }
          classDemands.general += modifier.addedDemandMbps;
        }
      }
      demandsByLinkId.set(link.id, classDemands);
    }
    priorityAllocation = {
      policy: operationsAllocation.policy,
      demandsByLinkId,
    };
  }
  const allocations = allocateLinkCapacities(
    activeProvisionalLinks,
    nodeCapacitiesMbps,
    demandByNodeKey,
    priorityAllocation === undefined ? offeredDemandByLinkId : undefined,
    priorityAllocation,
  );
  const links = provisionalLinks.map((link) => {
    if (link.status !== "active") {
      return link;
    }
    const allocation = allocations.get(link.id);
    if (allocation === undefined) {
      return link;
    }
    const updated: CommunicationLink = {
      ...link,
      offeredDemandMbps: allocation.offeredDemandMbps,
      utilization: allocation.utilization,
      allocatedDemandMbps: allocation.allocatedDemandMbps,
      unservedDemandMbps: allocation.unservedDemandMbps,
      remainingCapacityMbps: allocation.remainingCapacityMbps,
    };
    if (allocation.priorityAllocation !== undefined) {
      updated.priorityAllocation = allocation.priorityAllocation;
    }
    return updated;
  });

  const activeLinks = links.filter((link) => link.status === "active");
  const failedLinks = links.filter((link) => link.status === "failed");

  const refreshedStations = groundStations.map((station) => stationCopies.get(station.id) ?? cloneStation(station));
  const graph = createCommunicationGraph(satellites, refreshedStations, links);
  const components = graph.getConnectedComponents();
  const nodeCount = satellites.length + groundStations.length;
  const edgeCount = activeLinks.length;

  const operationalSatellites = satellites.filter((satellite) => isAvailableStatus(satellite.status));
  const operationalGroundStations = groundStations.filter((station) => isAvailableStatus(station.status));
  const operationalGroundStationIds = new Set(operationalGroundStations.map((station) => station.id));

  let satellitesWithoutGroundConnection = 0;
  let groundReachableSatellites = 0;
  const reachableOperationalStationIds = new Set<string>();
  for (const satellite of satellites) {
    const reachable = graph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => operationalGroundStationIds.has(stationId));
    if (reachable.length === 0) {
      satellitesWithoutGroundConnection += 1;
    }
    if (isAvailableStatus(satellite.status)) {
      if (reachable.length > 0) {
        groundReachableSatellites += 1;
      }
      for (const stationId of reachable) {
        reachableOperationalStationIds.add(stationId);
      }
    }
  }

  // Demand and overload metrics. Node demand is local per incident link.
  const offeredByNodeKey = new Map<string, number>();
  const activeIncidentCountByNodeKey = new Map<string, number>();
  for (const link of activeLinks) {
    for (const ref of [link.source, link.destination]) {
      const key = nodeKey(ref);
      offeredByNodeKey.set(key, (offeredByNodeKey.get(key) ?? 0) + link.offeredDemandMbps);
      activeIncidentCountByNodeKey.set(key, (activeIncidentCountByNodeKey.get(key) ?? 0) + 1);
    }
  }
  let unservedDemandMbps = activeLinks.reduce((sum, link) => sum + link.unservedDemandMbps, 0);
  let overloadedNodeCount = 0;
  const allNodes = [
    ...satellites.map((satellite) => ({ key: nodeKey({ kind: "satellite", id: satellite.id }), capacity: satellite.communicationCapacityMbps })),
    ...groundStations.map((station) => ({ key: nodeKey({ kind: "ground-station", id: station.id }), capacity: station.communicationCapacityMbps })),
  ];
  for (const node of allNodes) {
    const hasExplicitDemand = Object.prototype.hasOwnProperty.call(demandByNodeKey, node.key);
    const explicitDemand = hasExplicitDemand ? (demandByNodeKey[node.key] ?? 0) : undefined;
    let profileDemandTotal: number | undefined;
    if (
      operationsAllocation !== undefined &&
      Object.prototype.hasOwnProperty.call(operationsAllocation.demandByNodeKeyByPriority, node.key)
    ) {
      const profile = operationsAllocation.demandByNodeKeyByPriority[node.key];
      profileDemandTotal = DEMAND_PRIORITY_ORDER.reduce(
        (sum, priority) => sum + (profile?.[priority] ?? 0),
        0,
      );
    }
    const effectiveExplicitDemand =
      profileDemandTotal !== undefined ? profileDemandTotal : explicitDemand;
    const totalOffered = offeredByNodeKey.get(node.key) ?? 0;
    if (
      (effectiveExplicitDemand !== undefined && effectiveExplicitDemand > node.capacity + 1e-9) ||
      totalOffered > node.capacity + 1e-9
    ) {
      overloadedNodeCount += 1;
    }
    if (effectiveExplicitDemand !== undefined && (activeIncidentCountByNodeKey.get(node.key) ?? 0) === 0) {
      unservedDemandMbps += effectiveExplicitDemand;
    }
  }
  const overloadedLinkCount = activeLinks.filter(
    (link) => link.unservedDemandMbps > 1e-9 || link.offeredDemandMbps > link.capacityMbps + 1e-9,
  ).length;

  const averageLinkUtilization =
    activeLinks.length === 0
      ? 0
      : activeLinks.reduce((sum, link) => sum + link.utilization, 0) / activeLinks.length;
  const largestComponentSize = components[0]?.size ?? 0;
  const baseMetrics = emptyMetrics(satellites, groundStations);
  const visibilityDenominator = operationalSatellites.length * operationalGroundStations.length;

  const metrics: SimulationMetrics = {
    ...baseMetrics,
    totalSatellites: satellites.length,
    totalGroundStations: groundStations.length,
    operationalSatellites: operationalSatellites.length,
    operationalGroundStations: operationalGroundStations.length,
    activeLinks: activeLinks.length,
    failedLinks: failedLinks.length,
    satelliteGroundLinks: activeLinks.filter((link) => link.type === "satellite-ground").length,
    interSatelliteLinks: activeLinks.filter((link) => link.type === "inter-satellite").length,
    connectedComponents: components.length,
    isolatedNodes: components.filter((component) => component.size === 1).length,
    satellitesWithoutGroundConnection,
    groundReachableSatellites,
    reachableOperationalGroundStations: reachableOperationalStationIds.size,
    averageSatelliteGroundVisibilityFraction:
      visibilityDenominator === 0 ? 0 : geometricallyVisiblePairs / visibilityDenominator,
    networkDensity: nodeCount > 1 ? (2 * edgeCount) / (nodeCount * (nodeCount - 1)) : 0,
    averageNodeDegree: nodeCount === 0 ? 0 : (2 * edgeCount) / nodeCount,
    largestComponentSize,
    averageLinkUtilization: Number.isFinite(averageLinkUtilization) ? averageLinkUtilization : 0,
    availableLinkCapacityMbps: activeLinks.reduce((sum, link) => sum + link.capacityMbps, 0),
    totalAllocatedDemandMbps: activeLinks.reduce((sum, link) => sum + link.allocatedDemandMbps, 0),
    unservedDemandMbps,
    overloadedLinkCount,
    overloadedNodeCount,
    degradedLinks: activeLinks.filter((link) => link.degraded === true).length,
    temporarilyUnavailableLinks: failedLinks.filter((link) => link.failureKind === "temporary").length,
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
