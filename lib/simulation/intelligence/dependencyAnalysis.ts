/**
 * Infrastructure dependency analysis.
 *
 * Dependencies come from the live active-link graph built by
 * `createCommunicationGraph` and from geographic/bottleneck evidence computed
 * from the same snapshot. The model separates:
 *
 * - direct communication links (physical graph edges),
 * - operational ground-access routes (reachable ground stations through the graph),
 * - resource dependencies (shared near-capacity/overloaded bottleneck links),
 * - alternative routes (other stations reachable from the same node),
 * - geographic service dependencies (which regions and sample points a node serves).
 *
 * A communication link is not automatically treated as an operational
 * dependency: a direct satellite link may lead to no reachable ground station,
 * and a multi-hop route can create an operational dependency without a direct link.
 */

import { COVERAGE_REGIONS, COVERAGE_REGION_IDS, createCoverageSamplePoints, isAvailableStatus } from "@/lib/simulation/analysis/resilience";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { createCommunicationGraph } from "@/lib/simulation/network/networkModel";
import { evaluateGeodeticPointVisibility } from "@/lib/simulation/space/visibility";
import type { CoverageRegionId } from "@/types/analysis";
import type {
  DependencyAnalysisResult,
  DependencyEdge,
  GeographicServiceDependency as GeographicDependency,
  NodeDependencyProfile,
  OperationalDependency,
  SharedBottleneckGroup,
} from "@/types/intelligence";
import type { CommunicationLink, NetworkNodeRef } from "@/types/network";
import type { Satellite } from "@/types/space";
import type { IntelligenceStateInput } from "@/types/intelligence";

const F = 1e-6;
export const DEFAULT_DEPENDENCY_SAMPLE_STEP_DEG = 30;
export const NEAR_CAPACITY_UTILIZATION = 0.75;

export interface DependencyAnalysisOptions {
  sampleStepDeg?: number;
  minimumElevationDeg?: number;
}

/** One node's live operational ground-access baseline. */
function reachableOperationalStations(
  graph: ReturnType<typeof createCommunicationGraph>,
  satellite: Satellite,
  operationalStationIds: ReadonlySet<string>,
): string[] {
  return graph
    .getReachableGroundStationIds(satellite.id)
    .filter((stationId) => operationalStationIds.has(stationId))
    .sort();
}

export function isNearCapacityLink(link: CommunicationLink): boolean {
  return (
    link.status === "active" &&
    (link.unservedDemandMbps > F ||
      link.utilization >= NEAR_CAPACITY_UTILIZATION - F ||
      link.capacityMbps <= F)
  );
}

/**
 * Build the full typed dependency analysis for the active snapshot.
 */
export function analyzeDependencies(
  input: IntelligenceStateInput,
  options: DependencyAnalysisOptions = {},
): DependencyAnalysisResult {
  const satellites = input.satellites;
  const groundStations = input.groundStations;
  const links = input.links;
  const sampleStepDeg = Math.min(
    90,
    Math.max(5, options.sampleStepDeg ?? DEFAULT_DEPENDENCY_SAMPLE_STEP_DEG),
  );
  const minimumElevationDeg = options.minimumElevationDeg ?? 10;
  const unixSeconds = (input.epochUnixSeconds ?? 0) + (input.simulationTimeSeconds ?? 0);
  const graph = createCommunicationGraph(satellites, groundStations, links);

  const stationById = new Map(groundStations.map((station) => [station.id, station]));
  const satelliteById = new Map(satellites.map((satellite) => [satellite.id, satellite]));
  const operationalStationIds = new Set(
    groundStations.filter((station) => isAvailableStatus(station.status)).map((station) => station.id),
  );
  const operationalSatelliteIds = new Set(
    satellites.filter((satellite) => isAvailableStatus(satellite.status)).map((satellite) => satellite.id),
  );
  const activeLinks = links.filter((link) => link.status === "active").sort((left, right) => left.id.localeCompare(right.id));
  const bottleneckLinks = activeLinks.filter(isNearCapacityLink);
  const bottleneckLinkIds = new Set(bottleneckLinks.map((link) => link.id));
  const articulationPointKeys = new Set(graph.getArticulationPoints().map(nodeKey));
  const bridges = graph.getBridges();
  const bridgeLinkIds = new Set(bridges.map((link) => link.id));

  // Baseline operational ground access for every operational satellite.
  const baselineReachableBySatelliteId = new Map<string, string[]>();
  for (const satellite of satellites) {
    baselineReachableBySatelliteId.set(
      satellite.id,
      operationalSatelliteIds.has(satellite.id)
        ? reachableOperationalStations(graph, satellite, operationalStationIds)
        : [],
    );
  }

  // Nodes that lose all ground access if a given node is removed.
  const dependentsByNodeKey = new Map<string, string[]>();
  for (const node of graph.getNodes()) {
    const key = nodeKey(node.ref);
    const remainingSatellites = satellites.filter(
      (satellite) => !(node.ref.kind === "satellite" && satellite.id === node.ref.id),
    );
    const remainingStations = groundStations.filter(
      (station) => !(node.ref.kind === "ground-station" && station.id === node.ref.id),
    );
    const remainingGraph = createCommunicationGraph(remainingSatellites, remainingStations, links);
    const dependents: string[] = [];
    for (const satellite of remainingSatellites) {
      if (!operationalSatelliteIds.has(satellite.id)) continue;
      const before = baselineReachableBySatelliteId.get(satellite.id) ?? [];
      if (before.length === 0) continue;
      const after = reachableOperationalStations(remainingGraph, satellite, operationalStationIds);
      if (after.length === 0) dependents.push(nodeKey({ kind: "satellite", id: satellite.id }));
    }
    dependentsByNodeKey.set(key, dependents.sort());
  }

  // Geographic service sampling per named region.
  const geographicDependencies: GeographicDependency[] = [];
  const regionsServedByNodeKey = new Map<string, CoverageRegionId[]>();
  const servicePointCountByNodeKey = new Map<string, number>();
  const minimumElevationRad = (minimumElevationDeg * Math.PI) / 180;
  const groundReachableOperationalSatelliteIds = new Set<string>();
  for (const satellite of satellites) {
    if (!operationalSatelliteIds.has(satellite.id)) continue;
    if ((baselineReachableBySatelliteId.get(satellite.id) ?? []).length > 0) {
      groundReachableOperationalSatelliteIds.add(satellite.id);
    }
  }

  for (const regionId of COVERAGE_REGION_IDS) {
    if (regionId === "global") continue;
    const points = createCoverageSamplePoints({ region: regionId, samplingStepDeg: sampleStepDeg });
    if (points.length === 0) continue;
    const coveringSatellites = new Set<string>();
    const servingStations = new Set<string>();
    let operationalCoveredPoints = 0;
    let groundAccessPoints = 0;
    for (const point of points) {
      const geodetic = {
        latitudeRad: point.latitudeRad,
        longitudeRad: point.longitudeRad,
        altitudeMeters: 0,
      };
      let operationalCovered = false;
      let groundAccess = false;
      for (const satellite of satellites) {
        const visibility = evaluateGeodeticPointVisibility(
          geodetic,
          satellite.positionEciMeters,
          unixSeconds,
          minimumElevationRad,
        );
        if (!visibility.visible || !operationalSatelliteIds.has(satellite.id)) continue;
        operationalCovered = true;
        const satelliteRefKey = nodeKey({ kind: "satellite", id: satellite.id });
        coveringSatellites.add(satellite.id);
        servicePointCountByNodeKey.set(
          satelliteRefKey,
          (servicePointCountByNodeKey.get(satelliteRefKey) ?? 0) + 1,
        );
        const reachable = baselineReachableBySatelliteId.get(satellite.id) ?? [];
        if (reachable.length > 0) {
          groundAccess = true;
          for (const stationId of reachable) {
            servingStations.add(stationId);
            const stationKey = nodeKey({ kind: "ground-station", id: stationId });
            servicePointCountByNodeKey.set(
              stationKey,
              (servicePointCountByNodeKey.get(stationKey) ?? 0) + 1,
            );
          }
        }
      }
      if (operationalCovered) operationalCoveredPoints += 1;
      if (groundAccess) groundAccessPoints += 1;
    }
    const coveringSatelliteIds = [...coveringSatellites].sort();
    const servingStationIds = [...servingStations].sort();
    geographicDependencies.push({
      region: regionId,
      sampledPoints: points.length,
      operationalCoveredPoints,
      groundAccessPoints,
      coveringSatelliteIds,
      servingStationIds,
      groundAccessFraction: points.length === 0 ? null : groundAccessPoints / points.length,
      redundant: servingStationIds.length >= 2,
    });
    for (const satelliteId of coveringSatelliteIds) {
      const key = nodeKey({ kind: "satellite", id: satelliteId });
      regionsServedByNodeKey.set(key, [...(regionsServedByNodeKey.get(key) ?? []), regionId]);
    }
    for (const stationId of servingStationIds) {
      const key = nodeKey({ kind: "ground-station", id: stationId });
      regionsServedByNodeKey.set(key, [...(regionsServedByNodeKey.get(key) ?? []), regionId]);
    }
  }

  const edges: DependencyEdge[] = [];
  const profiles: Record<string, NodeDependencyProfile> = {};

  const bottleneckUsageForRef = (ref: NetworkNodeRef, routeLinkIds: readonly string[]): string[] => {
    const candidateIds = new Set<string>();
    for (const link of activeLinks) {
      if (nodeKey(link.source) === nodeKey(ref) || nodeKey(link.destination) === nodeKey(ref)) {
        candidateIds.add(link.id);
      }
    }
    for (const linkId of routeLinkIds) candidateIds.add(linkId);
    return [...candidateIds].filter((id) => bottleneckLinkIds.has(id)).sort();
  };

  // Satellites first (deterministic key order).
  for (const satellite of [...satellites].sort((a, b) => a.id.localeCompare(b.id))) {
    const ref: NetworkNodeRef = { kind: "satellite", id: satellite.id };
    const key = nodeKey(ref);
    const operational = operationalSatelliteIds.has(satellite.id);
    const directLinks = activeLinks.filter(
      (link) => nodeKey(link.source) === key || nodeKey(link.destination) === key,
    );
    const directLinkIds = directLinks.map((link) => link.id).sort();
    const directNeighborKeys = graph.getNeighborKeys(ref);
    const operativeStations = baselineReachableBySatelliteId.get(satellite.id) ?? [];
    const operationalDependencies: OperationalDependency[] = [];

    for (const stationId of operativeStations) {
      const stationRef: NetworkNodeRef = { kind: "ground-station", id: stationId };
      const path = graph.shortestPath(ref, stationRef);
      const routeLinkIds = path?.linkIds ?? [];
      const isOnlyRoute = operativeStations.length === 1;
      const alternativeRouteCount = Math.max(0, operativeStations.length - 1);
      operationalDependencies.push({
        target: stationRef,
        targetName: stationById.get(stationId)?.name ?? stationId,
        routeLinkIds,
        totalLatencyMs: path?.totalLatencyMs ?? null,
        isOnlyRoute,
        alternativeRouteCount,
      });
      edges.push({
        id: `dep-operational-${satellite.id}-${stationId}`,
        kind: "operational-ground-access",
        from: ref,
        to: stationRef,
        label: `${satellite.name} can reach ${stationById.get(stationId)?.name ?? stationId} through ${routeLinkIds.length} active link(s)`,
        routeLinkIds,
        sharedBottleneckLinkIds: routeLinkIds.filter((id) => bottleneckLinkIds.has(id)),
        isOnlyRoute,
        alternativeRouteCount,
        description: isOnlyRoute
          ? "Only modeled ground route for this satellite; loss of that route or station removes its operational ground access."
          : "Modeled ground route; other reachable stations provide alternative ground access.",
      });
      if (!isOnlyRoute) {
        edges.push({
          id: `dep-alternative-${satellite.id}-${stationId}`,
          kind: "alternative-route",
          from: ref,
          to: stationRef,
          label: `Alternative route from ${satellite.name} to ${stationById.get(stationId)?.name ?? stationId}`,
          routeLinkIds,
          sharedBottleneckLinkIds: routeLinkIds.filter((id) => bottleneckLinkIds.has(id)),
          isOnlyRoute: false,
          alternativeRouteCount: alternativeRouteCount - 1 >= 0 ? alternativeRouteCount : 0,
          description:
            "This route provides an alternative to another reachable station, but it may share bottleneck links with it.",
        });
      }
    }

    const routeLinkIdsAll = operationalDependencies.flatMap((dep) => dep.routeLinkIds);
    const sharedBottleneckLinkIds = bottleneckUsageForRef(ref, routeLinkIdsAll);
    const geographicRegionList = (regionsServedByNodeKey.get(key) ?? []).sort();
    const articulationPoint = articulationPointKeys.has(key);
    const dependentNodeKeys = dependentsByNodeKey.get(key) ?? [];
    profiles[key] = {
      ref,
      key,
      name: satellite.name,
      kind: "satellite",
      operational,
      directLinkIds,
      directNeighborKeys,
      operationalDependencies,
      dependentNodeKeys,
      sharedBottleneckLinkIds,
      sharedBottleneckNodeKeys: [],
      alternativeRouteCount: Math.max(0, operativeStations.length - 1),
      geographicRegionsServed: geographicRegionList,
      geographicServicePointCount: servicePointCountByNodeKey.get(key) ?? 0,
      articulationPoint,
      singlePointOfFailure: operational && (articulationPoint || dependentNodeKeys.length > 0),
    };
    for (const link of directLinks) {
      if (link.source.kind === "satellite" && link.destination.kind === "satellite") {
        // Inter-satellite direct link is added once, from the lexicographically smaller satellite id.
        const otherSatelliteId = link.source.id === satellite.id ? link.destination.id : link.source.id;
        if (satellite.id.localeCompare(otherSatelliteId) >= 0) continue;
      }
      edges.push({
        id: `dep-direct-${link.id}`,
        kind: "direct-communication",
        from: link.source,
        to: link.destination,
        label: `Active ${link.type === "inter-satellite" ? "inter-satellite" : "satellite-ground"} link ${link.id}`,
        routeLinkIds: [link.id],
        sharedBottleneckLinkIds: bottleneckLinkIds.has(link.id) ? [link.id] : [],
        isOnlyRoute: false,
        alternativeRouteCount: 0,
        description: "Direct active communication edge in the current network graph. This alone does not imply an operational ground dependency.",
      });
      if (bottleneckLinkIds.has(link.id)) {
        edges.push({
          id: `dep-bottleneck-${link.id}`,
          kind: "resource-shared-bottleneck",
          from: link.source,
          to: link.destination,
          label: `Shared capacity bottleneck ${link.id}`,
          routeLinkIds: [link.id],
          sharedBottleneckLinkIds: [link.id],
          isOnlyRoute: false,
          alternativeRouteCount: 0,
          description: `Link is at ${(link.utilization * 100).toFixed(0)}% utilization with ${link.unservedDemandMbps.toFixed(0)} Mbps unserved. Nodes using this link share its capacity limit.`,
        });
      }
    }
  }

  // Ground stations.
  for (const station of [...groundStations].sort((a, b) => a.id.localeCompare(b.id))) {
    const ref: NetworkNodeRef = { kind: "ground-station", id: station.id };
    const key = nodeKey(ref);
    const operational = operationalStationIds.has(station.id);
    const directLinks = activeLinks.filter(
      (link) => nodeKey(link.source) === key || nodeKey(link.destination) === key,
    );
    const directLinkIds = directLinks.map((link) => link.id).sort();
    const directNeighborKeys = graph.getNeighborKeys(ref);
    const operationalDeps: OperationalDependency[] = [];
    const reachingSatelliteIds = graph
      .getSatellitesReachingGroundStation(station.id)
      .filter((satelliteId) => operationalSatelliteIds.has(satelliteId))
      .sort();
    for (const satelliteId of reachingSatelliteIds) {
      const satellite = satelliteById.get(satelliteId);
      if (satellite === undefined) continue;
      const satelliteRef: NetworkNodeRef = { kind: "satellite", id: satelliteId };
      const path = graph.shortestPath(satelliteRef, ref);
      const satelliteStations = baselineReachableBySatelliteId.get(satelliteId) ?? [];
      const isOnlyRoute = satelliteStations.length === 1;
      operationalDeps.push({
        target: satelliteRef,
        targetName: satellite.name,
        routeLinkIds: path?.linkIds ?? [],
        totalLatencyMs: path?.totalLatencyMs ?? null,
        isOnlyRoute,
        alternativeRouteCount: Math.max(0, satelliteStations.length - 1),
      });
    }
    const stationBottleneckIds = bottleneckUsageForRef(
      ref,
      operationalDeps.flatMap((dep) => dep.routeLinkIds),
    );
    const dependentNodeKeys = dependentsByNodeKey.get(key) ?? [];
    const articulationPoint = articulationPointKeys.has(key);
    profiles[key] = {
      ref,
      key,
      name: station.name,
      kind: "ground-station",
      operational,
      directLinkIds,
      directNeighborKeys,
      operationalDependencies: operationalDeps,
      dependentNodeKeys,
      sharedBottleneckLinkIds: stationBottleneckIds,
      sharedBottleneckNodeKeys: [],
      alternativeRouteCount: 0,
      geographicRegionsServed: (regionsServedByNodeKey.get(key) ?? []).sort(),
      geographicServicePointCount: servicePointCountByNodeKey.get(key) ?? 0,
      articulationPoint,
      singlePointOfFailure: operational && (articulationPoint || dependentNodeKeys.length > 0),
    };
  }

  // Shared bottleneck groups: every node whose direct or route usage includes the bottleneck.
  const sharedBottleneckGroups: SharedBottleneckGroup[] = [];
  for (const link of bottleneckLinks) {
    if (bridgeLinkIds.has(link.id)) {
      // Still listed as a bottleneck group; bridge status is reported by topology/criticality.
    }
    const affectedNodeKeys: string[] = [];
    for (const profile of Object.values(profiles)) {
      const usesDirect = profile.directLinkIds.includes(link.id);
      const usesRoute = profile.operationalDependencies.some((dep) => dep.routeLinkIds.includes(link.id));
      if (usesDirect || usesRoute) affectedNodeKeys.push(profile.key);
    }
    affectedNodeKeys.sort();
    const affectedSatelliteIds = affectedNodeKeys
      .filter((key) => key.startsWith("satellite:"))
      .map((key) => key.slice("satellite:".length));
    sharedBottleneckGroups.push({
      linkId: link.id,
      label: `${link.source.kind === "satellite" ? satelliteById.get(link.source.id)?.name ?? link.source.id : stationById.get(link.source.id)?.name ?? link.source.id} ↔ ${
        link.destination.kind === "satellite"
          ? satelliteById.get(link.destination.id)?.name ?? link.destination.id
          : stationById.get(link.destination.id)?.name ?? link.destination.id
      }`,
      utilization: link.utilization,
      unservedDemandMbps: link.unservedDemandMbps,
      affectedNodeKeys,
      affectedSatelliteIds,
    });
  }
  for (const group of sharedBottleneckGroups) {
    for (const key of group.affectedNodeKeys) {
      const profile = profiles[key];
      if (profile === undefined) continue;
      profile.sharedBottleneckNodeKeys = [...new Set([...profile.sharedBottleneckNodeKeys, ...group.affectedNodeKeys])].sort();
    }
  }

  return {
    nodeProfiles: Object.fromEntries(
      Object.entries(profiles).sort(([left], [right]) => left.localeCompare(right)),
    ),
    edges: edges.sort((left, right) => left.kind.localeCompare(right.kind) || left.id.localeCompare(right.id)),
    geographicDependencies,
    sharedBottleneckGroups,
    articulationPointKeys: [...articulationPointKeys].sort(),
    sampleStepDeg,
    limitations:
      "Dependencies are derived from the active-link graph and sampled geographic grid at one simulated instant. Geographic service uses sample points, not continuous Earth coverage. Capacity bottlenecks use modeled link utilization (>=75%), unserved demand, or zero capacity; they are simplified model findings, not measured radio performance.",
  };
}

/** Re-exported coverage metadata for callers that build region selectors. */
export { COVERAGE_REGIONS };
export type { CoverageRegionId };
