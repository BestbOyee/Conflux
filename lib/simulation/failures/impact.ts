/**
 * Disruption consequence and impact analysis (Phase 4).
 *
 * Consequences come from comparing the active graph before and after an
 * accepted event. They describe lost connectivity, isolation, component splits,
 * and unserved demand. A disconnected node is NOT marked physically failed.
 *
 * All functions are pure: they read simulation snapshots and never mutate
 * state or create events.
 */

import { nodeKey, type CommunicationGraph } from "@/lib/simulation/network/communicationGraph";
import { createCommunicationGraph } from "@/lib/simulation/network/networkModel";
import type { CommunicationLink, NetworkNodeRef } from "@/types/network";
import type { GroundStation, Satellite } from "@/types/space";
import type {
  DisruptionConsequence,
  SimulationMetrics,
  SimulationState,
} from "@/types/simulation";

type NetworkSnapshot = Pick<
  SimulationState,
  "satellites" | "groundStations" | "links" | "metrics"
>;

function isAvailableStatus(status: Satellite["status"]): boolean {
  return status === "operational" || status === "degraded";
}

function activeLinks(links: readonly CommunicationLink[]): CommunicationLink[] {
  return links.filter((link) => link.status === "active");
}

function activeLinkIds(links: readonly CommunicationLink[]): Set<string> {
  return new Set(activeLinks(links).map((link) => link.id));
}

function incidentNodeKeys(link: CommunicationLink): [string, string] {
  return [nodeKey(link.source), nodeKey(link.destination)];
}

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

/** Active link ids present before an event and no longer active after it. */
export function findLostActiveLinkIds(
  before: NetworkSnapshot,
  after: NetworkSnapshot,
): string[] {
  const afterIds = activeLinkIds(after.links);
  return activeLinks(before.links)
    .filter((link) => !afterIds.has(link.id))
    .map((link) => link.id)
    .sort();
}

export interface ConsequenceEvaluationOptions {
  causeEventId: string;
  /** Short phrase placed in explanations, for example "Ground station Tokyo disabled". */
  causeSummary: string;
}

export interface ConsequenceEvaluation {
  consequences: DisruptionConsequence[];
  affectedNodeKeys: string[];
  lostActiveLinkIds: string[];
}

/**
 * Evaluate indirect consequences of an event by comparing network snapshots.
 * Directly failed entities are excluded from "remains operational" statements.
 */
export function evaluateDisruptionConsequences(
  before: NetworkSnapshot,
  after: NetworkSnapshot,
  options: ConsequenceEvaluationOptions,
): ConsequenceEvaluation {
  const beforeGraph = createCommunicationGraph(before.satellites, before.groundStations, before.links);
  const afterGraph = createCommunicationGraph(after.satellites, after.groundStations, after.links);
  const consequences: DisruptionConsequence[] = [];
  const affectedNodeKeys: string[] = [];
  let sequence = 0;

  const nextId = (): string => {
    sequence += 1;
    return `${options.causeEventId}:c${sequence}`;
  };
  const beforeOperationalStationIds = new Set(
    before.groundStations.filter((s) => isAvailableStatus(s.status)).map((s) => s.id),
  );
  const afterOperationalStationIds = new Set(
    after.groundStations.filter((s) => isAvailableStatus(s.status)).map((s) => s.id),
  );

  // Satellites that stay operational may lose their ground path or all links.
  for (const satellite of after.satellites) {
    if (!isAvailableStatus(satellite.status)) {
      continue;
    }
    const beforeSatellite = before.satellites.find((entry) => entry.id === satellite.id);
    if (beforeSatellite === undefined) {
      continue;
    }
    const ref: NetworkNodeRef = { kind: "satellite", id: satellite.id };
    const key = nodeKey(ref);
    const degreeBefore = beforeGraph.getNodeDegree(ref);
    const degreeAfter = afterGraph.getNodeDegree(ref);
    const reachableBefore = beforeGraph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => beforeOperationalStationIds.has(stationId));
    const reachableAfter = afterGraph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => afterOperationalStationIds.has(stationId));

    if (reachableBefore.length > 0 && reachableAfter.length === 0) {
      consequences.push({
        id: nextId(),
        causeEventId: options.causeEventId,
        kind: "satellite-lost-ground-access",
        targetKind: "satellite",
        targetId: satellite.id,
        description: `Satellite ${satellite.name} remains operational but lost its path to any operational ground station after ${options.causeSummary}.`,
      });
      affectedNodeKeys.push(key);
    }

    if (degreeBefore > 0 && degreeAfter === 0) {
      consequences.push({
        id: nextId(),
        causeEventId: options.causeEventId,
        kind: "satellite-disconnected",
        targetKind: "satellite",
        targetId: satellite.id,
        description: `Satellite ${satellite.name} remains operational but has no active links after ${options.causeSummary}.`,
      });
      affectedNodeKeys.push(key);
    }
  }

  // Operational ground stations that stay online may lose all satellite access.
  for (const station of after.groundStations) {
    if (!isAvailableStatus(station.status)) {
      continue;
    }
    const beforeStation = before.groundStations.find((entry) => entry.id === station.id);
    if (beforeStation === undefined) {
      continue;
    }
    const ref: NetworkNodeRef = { kind: "ground-station", id: station.id };
    const key = nodeKey(ref);
    const degreeBefore = beforeGraph.getNodeDegree(ref);
    const degreeAfter = afterGraph.getNodeDegree(ref);
    const satellitesBefore = beforeGraph.getSatellitesReachingGroundStation(station.id);
    const satellitesAfter = afterGraph.getSatellitesReachingGroundStation(station.id);

    if (satellitesBefore.length > 0 && satellitesAfter.length === 0) {
      consequences.push({
        id: nextId(),
        causeEventId: options.causeEventId,
        kind: "ground-station-unreachable",
        targetKind: "ground-station",
        targetId: station.id,
        description: `Ground station ${station.name} remains operational but no satellite can reach it after ${options.causeSummary}.`,
      });
      affectedNodeKeys.push(key);
    }
    if (degreeBefore > 0 && degreeAfter === 0) {
      consequences.push({
        id: nextId(),
        causeEventId: options.causeEventId,
        kind: "node-isolated",
        targetKind: "ground-station",
        targetId: station.id,
        description: `Ground station ${station.name} remains operational but has no active links after ${options.causeSummary}.`,
      });
      affectedNodeKeys.push(key);
    }
  }

  if (before.metrics !== null && after.metrics !== null) {
    if (after.metrics.connectedComponents > before.metrics.connectedComponents) {
      consequences.push({
        id: nextId(),
        causeEventId: options.causeEventId,
        kind: "component-split",
        targetKind: "network",
        targetId: "network",
        description: `Connected components increased from ${before.metrics.connectedComponents} to ${after.metrics.connectedComponents} after ${options.causeSummary}.`,
      });
    }
    if (
      after.metrics.unservedDemandMbps > before.metrics.unservedDemandMbps + 1e-9
    ) {
      consequences.push({
        id: nextId(),
        causeEventId: options.causeEventId,
        kind: "unserved-demand",
        targetKind: "network",
        targetId: "network",
        description: `Unserved demand increased from ${before.metrics.unservedDemandMbps.toFixed(1)} to ${after.metrics.unservedDemandMbps.toFixed(1)} Mbps after ${options.causeSummary}.`,
      });
    }
  }

  return {
    consequences,
    affectedNodeKeys: uniqueSorted(affectedNodeKeys),
    lostActiveLinkIds: findLostActiveLinkIds(before, after),
  };
}

/** Affected node keys for a direct failure or link change, used for highlighting. */
export function getLinkEndpointNodeKeys(link: CommunicationLink): string[] {
  return uniqueSorted(incidentNodeKeys(link));
}

export interface NodeRemovalSummary {
  connectedComponents: number;
  isolatedNodes: number;
  largestComponentSize: number;
  groundReachableSatellites: number;
  satellitesWithoutGroundAccess: number;
}

export interface NodeRemovalImpact {
  ref: NetworkNodeRef;
  currentlyPresent: boolean;
  baseline: NodeRemovalSummary;
  withoutNode: NodeRemovalSummary;
  /** Nodes that would have at least one active link now but none without the node. */
  newlyIsolatedNodeKeys: string[];
  /** Operational satellites that would lose all ground paths without the node. */
  satellitesLosingGroundAccessIds: string[];
}

function summarizeGraph(
  graph: CommunicationGraph,
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
): NodeRemovalSummary {
  const components = graph.getConnectedComponents();
  const operationalStationIds = new Set(
    groundStations.filter((s) => isAvailableStatus(s.status)).map((s) => s.id),
  );
  let groundReachableSatellites = 0;
  let satellitesWithoutGroundAccess = 0;
  for (const satellite of satellites) {
    if (!isAvailableStatus(satellite.status)) {
      continue;
    }
    const reachableStations = graph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => operationalStationIds.has(stationId));
    if (reachableStations.length > 0) {
      groundReachableSatellites += 1;
    } else {
      satellitesWithoutGroundAccess += 1;
    }
  }
  return {
    connectedComponents: components.length,
    isolatedNodes: components.filter((component) => component.size === 1).length,
    largestComponentSize: components[0]?.size ?? 0,
    groundReachableSatellites,
    satellitesWithoutGroundAccess,
  };
}

/**
 * Hypothetical single-node removal. This never mutates the simulation state
 * and never records an event; it is a structural "what if" calculation.
 */
export function analyzeNodeRemovalImpact(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
  ref: NetworkNodeRef,
): NodeRemovalImpact {
  const key = nodeKey(ref);
  const baselineGraph = createCommunicationGraph(satellites, groundStations, links);
  const filteredSatellites =
    ref.kind === "satellite" ? satellites.filter((satellite) => satellite.id !== ref.id) : satellites;
  const filteredStations =
    ref.kind === "ground-station"
      ? groundStations.filter((station) => station.id !== ref.id)
      : groundStations;
  const filteredLinks = links.filter(
    (link) => nodeKey(link.source) !== key && nodeKey(link.destination) !== key,
  );
  const withoutGraph = createCommunicationGraph(filteredSatellites, filteredStations, filteredLinks);

  const baseline = summarizeGraph(baselineGraph, satellites, groundStations);
  const withoutNode = summarizeGraph(withoutGraph, filteredSatellites, filteredStations);

  const baselineOperationalStationIds = new Set(
    groundStations.filter((s) => isAvailableStatus(s.status)).map((s) => s.id),
  );
  const withoutOperationalStationIds = new Set(
    filteredStations.filter((s) => isAvailableStatus(s.status)).map((s) => s.id),
  );

  const newlyIsolatedNodeKeys: string[] = [];
  for (const node of withoutGraph.getNodes()) {
    const nodeId = nodeKey(node.ref);
    const beforeDegree = baselineGraph.getNodeDegree(node.ref);
    const afterDegree = withoutGraph.getNodeDegree(node.ref);
    if (beforeDegree > 0 && afterDegree === 0) {
      newlyIsolatedNodeKeys.push(nodeId);
    }
  }

  const satellitesLosingGroundAccessIds: string[] = [];
  for (const satellite of filteredSatellites) {
    if (!isAvailableStatus(satellite.status)) {
      continue;
    }
    const beforeReachable = baselineGraph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => baselineOperationalStationIds.has(stationId));
    const afterReachable = withoutGraph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => withoutOperationalStationIds.has(stationId));
    if (beforeReachable.length > 0 && afterReachable.length === 0) {
      satellitesLosingGroundAccessIds.push(satellite.id);
    }
  }

  return {
    ref: { ...ref },
    currentlyPresent: baselineGraph.hasNode(ref),
    baseline,
    withoutNode,
    newlyIsolatedNodeKeys: uniqueSorted(newlyIsolatedNodeKeys),
    satellitesLosingGroundAccessIds: uniqueSorted(satellitesLosingGroundAccessIds),
  };
}

/** Latest event record in chronological order, or null. */
export function getLatestEventRecord(state: SimulationState) {
  return state.eventHistory.length === 0
    ? null
    : (state.eventHistory[state.eventHistory.length - 1] ?? null);
}

/** Baseline/current comparison helper that guards against missing metrics. */
export function hasBaselineComparison(
  baseline: SimulationMetrics | null,
  current: SimulationMetrics | null,
): baseline is SimulationMetrics {
  return baseline !== null && current !== null;
}
