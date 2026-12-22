/**
 * Presentation helper for the "Network connectivity" visualization layer.
 * Uses the same graph traversal as network metrics; never changes state.
 */

import { analyzeNetworkGraph } from "@/lib/simulation/network/networkModel";
import type { CommunicationLink } from "@/types/network";
import type { GroundStation, Satellite } from "@/types/space";

export interface GroundConnectivityHighlight {
  satelliteIds: ReadonlySet<string>;
  groundStationIds: ReadonlySet<string>;
}

function isAvailable(status: string): boolean {
  return status === "operational" || status === "degraded";
}

/**
 * Operational satellites and ground stations that can reach at least one
 * operational ground station through the active network graph.
 */
export function getGroundConnectivityHighlight(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
): GroundConnectivityHighlight {
  const analysis = analyzeNetworkGraph(satellites, groundStations, links);
  const operationalStationIds = new Set(
    groundStations.filter((station) => isAvailable(station.status)).map((station) => station.id),
  );
  const satelliteIds = new Set<string>();
  for (const satellite of satellites) {
    if (!isAvailable(satellite.status)) continue;
    const reachable = analysis.reachableGroundStationIdsBySatelliteId[satellite.id] ?? [];
    if (reachable.some((stationId) => operationalStationIds.has(stationId))) {
      satelliteIds.add(satellite.id);
    }
  }
  const groundStationIds = new Set<string>();
  for (const station of groundStations) {
    if (!isAvailable(station.status)) continue;
    const reachable = analysis.reachableSatelliteIdsByGroundStationId[station.id] ?? [];
    if (reachable.length > 0) groundStationIds.add(station.id);
  }
  return { satelliteIds, groundStationIds };
}
