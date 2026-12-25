/**
 * Converts actual simulation state into a read-only agent observation.
 * No telemetry is invented: missing or offline values are represented
 * explicitly from the engine state.
 */

import type { AgentObservation, AgentObservationInput } from "@/types/agents";
import type { NetworkNodeRef } from "@/types/network";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";

export const OBSERVATION_OVERLOAD_UTILIZATION = 0.85;

function addAdjacency(adjacency: Map<string, Set<string>>, from: string, to: string): void {
  const current = adjacency.get(from) ?? new Set<string>();
  current.add(to);
  adjacency.set(from, current);
}

function reachableGroundNodes(groundIds: string[]): Set<string> {
  return new Set(groundIds);
}

export function observeSimulation(input: AgentObservationInput): AgentObservation {
  const state = input.state;
  const successfulEvents = state.eventHistory.slice(-20).map((event) => event.id);
  const links = state.links.map((link) => ({
    id: link.id,
    status: link.status,
    source: { ...link.source },
    destination: { ...link.destination },
    capacityMbps: link.capacityMbps,
    utilization: link.utilization,
    offeredDemandMbps: link.offeredDemandMbps,
    allocatedDemandMbps: link.allocatedDemandMbps,
    unservedDemandMbps: link.unservedDemandMbps,
    remainingCapacityMbps: link.remainingCapacityMbps,
    latencyMs: link.latencyMs,
  }));

  const activeLinks = links.filter((link) => link.status === "active");
  const operationalStations = state.groundStations.filter((station) => station.status !== "offline");
  const operationalSatellites = state.satellites.filter((satellite) => satellite.status === "operational");
  const groundStationIds = new Set(operationalStations.map((station) => `ground-station:${station.id}`));

  const adjacency = new Map<string, Set<string>>();
  for (const link of activeLinks) {
    const sourceKey = `${link.source.kind}:${link.source.id}`;
    const destinationKey = `${link.destination.kind}:${link.destination.id}`;
    addAdjacency(adjacency, sourceKey, destinationKey);
    addAdjacency(adjacency, destinationKey, sourceKey);
  }

  const groundReachable = reachableGroundNodes([...groundStationIds]);
  const visited = new Set<string>(groundReachable);
  const queue = [...groundReachable];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const next of adjacency.get(current) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }

  const disconnectedSatelliteIds = operationalSatellites
    .filter((satellite) => !visited.has(`satellite:${satellite.id}`))
    .map((satellite) => satellite.id)
    .sort((left, right) => left.localeCompare(right));

  const satellites = [...state.satellites]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((satellite) => ({
      id: satellite.id,
      name: satellite.name,
      status: satellite.status,
      powerFraction:
        satellite.powerCapacityWh > 0 ? Math.max(0, Math.min(1, satellite.currentPowerWh / satellite.powerCapacityWh)) : 0,
      currentPowerWh: satellite.currentPowerWh,
      capacityMbps: satellite.communicationCapacityMbps,
    }));

  const groundStations = [...state.groundStations]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((station) => {
      const stationKey = nodeKey({ kind: "ground-station", id: station.id });
      const incident = activeLinks.filter(
        (link) => nodeKey(link.source) === stationKey || nodeKey(link.destination) === stationKey,
      );
      const connected = new Set<string>();
      for (const link of incident) {
        if (link.source.kind === "satellite") connected.add(link.source.id);
        if (link.destination.kind === "satellite") connected.add(link.destination.id);
      }
      return {
        id: station.id,
        name: station.name,
        status: station.status,
        activeLinkIds: [...station.activeLinkIds],
        connectedSatelliteCount: connected.size,
        capacityMbps: station.communicationCapacityMbps,
        allocatedDemandMbps: incident.reduce((sum, link) => sum + link.allocatedDemandMbps, 0),
        offeredDemandMbps: incident.reduce((sum, link) => sum + link.offeredDemandMbps, 0),
        unservedDemandMbps: incident.reduce((sum, link) => sum + link.unservedDemandMbps, 0),
        overloadedLinkCount: incident.filter(
          (link) => link.utilization >= OBSERVATION_OVERLOAD_UTILIZATION || link.unservedDemandMbps > 1e-6,
        ).length,
      };
    });

  const overloadedLinkIds = activeLinks
    .filter((link) => link.utilization >= OBSERVATION_OVERLOAD_UTILIZATION || link.unservedDemandMbps > 1e-6)
    .map((link) => link.id)
    .sort((left, right) => left.localeCompare(right));

  const operationalSatelliteCount = operationalSatellites.length;
  const groundReachableOperationalCount = operationalSatellites.filter((satellite) =>
    visited.has(`satellite:${satellite.id}`),
  ).length;
  const minimumPowerFraction = satellites.reduce(
    (minimum, satellite) => Math.min(minimum, satellite.powerFraction),
    satellites.length === 0 ? 0 : 1,
  );
  const unservedDemandMbps = activeLinks.reduce((sum, link) => sum + link.unservedDemandMbps, 0);
  const offeredDemandMbps = activeLinks.reduce((sum, link) => sum + link.offeredDemandMbps, 0);
  const allocatedDemandMbps = activeLinks.reduce((sum, link) => sum + link.allocatedDemandMbps, 0);

  return {
    simTimeSeconds: state.simulationTimeSeconds,
    unixSeconds: state.epochUnixSeconds + state.simulationTimeSeconds,
    satellites,
    groundStations,
    links,
    connectivity: {
      operationalSatellites: operationalSatelliteCount,
      totalSatellites: satellites.length,
      operationalGroundStations: operationalStations.length,
      totalGroundStations: groundStations.length,
      activeLinks: activeLinks.length,
      disconnectedSatelliteIds,
      overloadedLinkIds,
      unservedDemandMbps,
      offeredDemandMbps,
      allocatedDemandMbps,
      networkAvailabilityFraction:
        operationalSatelliteCount === 0 ? 0 : groundReachableOperationalCount / operationalSatelliteCount,
      minimumPowerFraction,
    },
    demandByNodeKey: { ...state.demandByNodeKey },
    failedLinkIds: [...state.failedLinkIds].sort((left, right) => left.localeCompare(right)),
    activeDisruptionCount: state.activeDisruptions.length,
    recentEventIds: successfulEvents,
    operationsActive: state.operations !== null && state.operations !== undefined,
    allocationPolicy: state.operations?.allocationPolicy ?? null,
    sustainability: input.sustainability ?? null,
  };
}

export function observationNodeAnchor(
  agentAssignment: AgentObservationAnchorSource,
): NetworkNodeRef | null {
  if (agentAssignment.kind === "satellite" && agentAssignment.id !== null) {
    return { kind: "satellite", id: agentAssignment.id };
  }
  if (agentAssignment.kind === "ground-station" && agentAssignment.id !== null) {
    return { kind: "ground-station", id: agentAssignment.id };
  }
  return null;
}

interface AgentObservationAnchorSource {
  kind: string;
  id: string | null;
}
