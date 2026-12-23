/**
 * Network bottleneck and critical-infrastructure analysis (Phase 5).
 *
 * All calculations use isolated graph/network copies. They never dispatch
 * events, change link failures, or mutate the active simulation state.
 */

import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { computeNetwork, createCommunicationGraph } from "@/lib/simulation/network/networkModel";
import { analyzeNodeRemovalImpact } from "@/lib/simulation/failures/impact";
import { isAvailableStatus } from "@/lib/simulation/analysis/resilience";
import type {
  BottleneckAnalysisResult,
  CapacityBottleneckReport,
  CriticalInfrastructureEntry,
  NodeRemovalImpactMetrics,
} from "@/types/analysis";
import type { CommunicationLink, NetworkNodeRef } from "@/types/network";
import type { Satellite, GroundStation } from "@/types/space";
import type { SimulationState } from "@/types/simulation";

const F = 1e-6;
export const NEAR_CAPACITY_UTILIZATION = 0.75;
export const HIGH_STATION_UTILIZATION = 0.75;

export const CRITICALITY_FORMULA =
  "criticality = 0.40 × groundAccessLoss + 0.25 × largestComponentLoss + 0.20 × servedDemandLoss + 0.15 × articulationIndicator";

export interface BottleneckAnalysisOptions {
  /** Inter-satellite links setting used for hypothetical recomputation. */
  interSatelliteLinksEnabled?: boolean;
  /** Active link utilization at or above this value is near capacity. */
  nearCapacityUtilization?: number;
  /** Station utilization at or above this value is high. */
  highStationUtilization?: number;
}

function nodeName(
  ref: NetworkNodeRef,
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
): string {
  if (ref.kind === "satellite") {
    return satellites.find((satellite) => satellite.id === ref.id)?.name ?? ref.id;
  }
  return groundStations.find((station) => station.id === ref.id)?.name ?? ref.id;
}

function inferInterSatelliteLinksEnabled(links: readonly CommunicationLink[]): boolean {
  return links.some((link) => link.type === "inter-satellite");
}

function buildCapacityReport(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
  nearThreshold: number,
  highStationThreshold: number,
): CapacityBottleneckReport {
  const nameFor = (ref: NetworkNodeRef): string => nodeName(ref, satellites, groundStations);
  const activeLinks = links.filter((link) => link.status === "active");

  const overloadedLinks = activeLinks
    .filter(
      (link) =>
        link.unservedDemandMbps > F || link.offeredDemandMbps > link.capacityMbps + F,
    )
    .map((link) => ({
      linkId: link.id,
      label: `${nameFor(link.source)} — ${nameFor(link.destination)}`,
      utilization: link.utilization,
      offeredDemandMbps: link.offeredDemandMbps,
      allocatedDemandMbps: link.allocatedDemandMbps,
      unservedDemandMbps: link.unservedDemandMbps,
      capacityMbps: link.capacityMbps,
    }))
    .sort(
      (left, right) =>
        right.unservedDemandMbps - left.unservedDemandMbps ||
        left.linkId.localeCompare(right.linkId),
    );

  const nearCapacityLinks = activeLinks
    .filter(
      (link) =>
        link.utilization >= nearThreshold &&
        !(link.unservedDemandMbps > F || link.offeredDemandMbps > link.capacityMbps + F),
    )
    .map((link) => ({
      linkId: link.id,
      label: `${nameFor(link.source)} — ${nameFor(link.destination)}`,
      utilization: link.utilization,
      remainingCapacityMbps: link.remainingCapacityMbps,
    }))
    .sort(
      (left, right) =>
        right.utilization - left.utilization || left.linkId.localeCompare(right.linkId),
    );

  const allocationByNodeKey = new Map<string, number>();
  for (const link of activeLinks) {
    for (const ref of [link.source, link.destination]) {
      const key = nodeKey(ref);
      allocationByNodeKey.set(
        key,
        (allocationByNodeKey.get(key) ?? 0) + link.allocatedDemandMbps,
      );
    }
  }

  const highUtilizationStations = groundStations
    .filter((station) => isAvailableStatus(station.status))
    .map((station) => {
      const key = nodeKey({ kind: "ground-station", id: station.id });
      const allocatedDemandMbps = allocationByNodeKey.get(key) ?? 0;
      return {
        stationId: station.id,
        name: station.name,
        utilization:
          station.communicationCapacityMbps > 0
            ? allocatedDemandMbps / station.communicationCapacityMbps
            : 0,
        allocatedDemandMbps,
        capacityMbps: station.communicationCapacityMbps,
      };
    })
    .filter((entry) => entry.utilization >= highStationThreshold)
    .sort(
      (left, right) =>
        right.utilization - left.utilization || left.stationId.localeCompare(right.stationId),
    );

  const constrainedSatellites = satellites
    .filter((satellite) => isAvailableStatus(satellite.status))
    .map((satellite) => {
      const key = nodeKey({ kind: "satellite", id: satellite.id });
      const incidentLinks = activeLinks.filter(
        (link) => nodeKey(link.source) === key || nodeKey(link.destination) === key,
      );
      const allocatedDemandMbps = incidentLinks.reduce(
        (sum, link) => sum + link.allocatedDemandMbps,
        0,
      );
      const unservedDemandMbps = incidentLinks.reduce(
        (sum, link) => sum + link.unservedDemandMbps,
        0,
      );
      return {
        satelliteId: satellite.id,
        name: satellite.name,
        incidentLinkIds: incidentLinks.map((link) => link.id).sort(),
        unservedDemandMbps,
        allocatedDemandMbps,
        capacityMbps: satellite.communicationCapacityMbps,
        utilization:
          satellite.communicationCapacityMbps > 0
            ? allocatedDemandMbps / satellite.communicationCapacityMbps
            : 0,
      };
    })
    .filter(
      (entry) =>
        entry.unservedDemandMbps > F || entry.utilization >= nearThreshold,
    )
    .sort(
      (left, right) =>
        right.unservedDemandMbps - left.unservedDemandMbps ||
        right.utilization - left.utilization ||
        left.satelliteId.localeCompare(right.satelliteId),
    );

  return {
    overloadedLinks,
    nearCapacityLinks,
    highUtilizationStations,
    constrainedSatellites,
  };
}

/**
 * Run hypothetical single-node removal for every operational node and rank
 * infrastructure by transparent criticality components.
 */
export function analyzeBottlenecks(
  state: Pick<SimulationState, "satellites" | "groundStations" | "links" | "metrics" | "failedLinkIds" | "demandByNodeKey"> &
    Partial<
      Pick<
        SimulationState,
        "epochUnixSeconds" | "simulationTimeSeconds" | "environmentalEffects"
      >
    >,
  options: BottleneckAnalysisOptions = {},
): BottleneckAnalysisResult {
  const nearThreshold = options.nearCapacityUtilization ?? NEAR_CAPACITY_UTILIZATION;
  const highStationThreshold = options.highStationUtilization ?? HIGH_STATION_UTILIZATION;
  const interSatelliteLinksEnabled =
    options.interSatelliteLinksEnabled ?? inferInterSatelliteLinksEnabled(state.links);
  const epoch = state.epochUnixSeconds ?? 0;
  const time = state.simulationTimeSeconds ?? 0;
  const absoluteUnixSeconds = epoch + time;

  const graph = createCommunicationGraph(state.satellites, state.groundStations, state.links);
  const articulationPointKeys = new Set(
    graph.getArticulationPoints().map((ref) => nodeKey(ref)),
  );

  const baselineNetwork = computeNetwork({
    satellites: state.satellites,
    groundStations: state.groundStations,
    unixSeconds: absoluteUnixSeconds,
    interSatelliteLinksEnabled,
    failedLinkIds: state.failedLinkIds,
    demandByNodeKey: state.demandByNodeKey,
    environmentalEffects: state.environmentalEffects ?? [],
  });
  const baselineMetrics = state.metrics ?? baselineNetwork.metrics;

  const operationalRefs: NetworkNodeRef[] = [
    ...state.satellites
      .filter((satellite) => isAvailableStatus(satellite.status))
      .map((satellite) => ({ kind: "satellite" as const, id: satellite.id })),
    ...state.groundStations
      .filter((station) => isAvailableStatus(station.status))
      .map((station) => ({ kind: "ground-station" as const, id: station.id })),
  ].sort((left, right) => nodeKey(left).localeCompare(nodeKey(right)));

  const removals: NodeRemovalImpactMetrics[] = [];
  for (const ref of operationalRefs) {
    const key = nodeKey(ref);
    const filteredSatellites =
      ref.kind === "satellite"
        ? state.satellites.filter((satellite) => satellite.id !== ref.id)
        : state.satellites;
    const filteredStations =
      ref.kind === "ground-station"
        ? state.groundStations.filter((station) => station.id !== ref.id)
        : state.groundStations;
    const filteredFailedLinkIds = state.failedLinkIds.filter(
      (linkId) => !linkId.includes(`-${ref.id}-`) && !linkId.endsWith(`-${ref.id}`),
    );
    const afterNetwork = computeNetwork({
      satellites: filteredSatellites,
      groundStations: filteredStations,
      unixSeconds: absoluteUnixSeconds,
      interSatelliteLinksEnabled,
      failedLinkIds: filteredFailedLinkIds,
      demandByNodeKey: state.demandByNodeKey,
      environmentalEffects: state.environmentalEffects ?? [],
    });
    const impact = analyzeNodeRemovalImpact(
      state.satellites,
      state.groundStations,
      state.links,
      ref,
    );
    const groundBefore = impact.baseline.groundReachableSatellites;
    const groundAfter = impact.withoutNode.groundReachableSatellites;
    const largestBefore = impact.baseline.largestComponentSize;
    const largestAfter = impact.withoutNode.largestComponentSize;
    const allocatedBefore = baselineMetrics.totalAllocatedDemandMbps;
    const allocatedAfter = afterNetwork.metrics.totalAllocatedDemandMbps;

    removals.push({
      ref,
      name: nodeName(ref, state.satellites, state.groundStations),
      operational: true,
      articulationPoint: articulationPointKeys.has(key),
      groundReachableSatellitesBefore: groundBefore,
      groundReachableSatellitesAfter: groundAfter,
      groundReachableLossFraction:
        groundBefore > F ? Math.max(0, groundBefore - groundAfter) / groundBefore : 0,
      largestComponentBefore: largestBefore,
      largestComponentAfter: largestAfter,
      largestComponentLossFraction:
        largestBefore > F ? Math.max(0, largestBefore - largestAfter) / largestBefore : 0,
      allocatedDemandBeforeMbps: allocatedBefore,
      allocatedDemandAfterMbps: allocatedAfter,
      allocatedDemandLossFraction:
        allocatedBefore > F ? Math.max(0, allocatedBefore - allocatedAfter) / allocatedBefore : 0,
      unservedDemandIncreaseMbps: Math.max(
        0,
        afterNetwork.metrics.unservedDemandMbps - baselineMetrics.unservedDemandMbps,
      ),
      newlyIsolatedNodeKeys: impact.newlyIsolatedNodeKeys,
      satellitesLosingGroundAccessIds: impact.satellitesLosingGroundAccessIds,
    });
  }

  const ranked = removals
    .map((removal) => {
      const articulationContribution = removal.articulationPoint ? 1 : 0;
      const criticalityScore =
        0.4 * removal.groundReachableLossFraction +
        0.25 * removal.largestComponentLossFraction +
        0.2 * removal.allocatedDemandLossFraction +
        0.15 * articulationContribution;
      return {
        ref: removal.ref,
        name: removal.name,
        kind: removal.ref.kind,
        rank: 0,
        criticalityScore,
        components: {
          groundAccessLoss: removal.groundReachableLossFraction,
          largestComponentLoss: removal.largestComponentLossFraction,
          demandThroughputLoss: removal.allocatedDemandLossFraction,
          articulationContribution,
        },
        articulationPoint: removal.articulationPoint,
        removal,
      } satisfies CriticalInfrastructureEntry;
    })
    .sort(
      (left, right) =>
        right.criticalityScore - left.criticalityScore ||
        nodeKey(left.ref).localeCompare(nodeKey(right.ref)),
    )
    .map((entry, index) => ({ ...entry, rank: index + 1 }));

  const capacity = buildCapacityReport(
    state.satellites,
    state.groundStations,
    state.links,
    nearThreshold,
    highStationThreshold,
  );

  return {
    articulationPointKeys: [...articulationPointKeys].sort(),
    ranking: ranked,
    removals,
    capacity,
    thresholds: {
      nearCapacityUtilization: nearThreshold,
      highStationUtilization: highStationThreshold,
      criticalityFormula: CRITICALITY_FORMULA,
    },
  };
}
