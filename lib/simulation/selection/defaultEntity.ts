/**
 * Presentation helper for choosing a sensible initial selection in a scenario.
 * Reads the live network snapshot only; never changes simulation state.
 */

import type { CommunicationLink } from "@/types/network";
import type { EntitySelection } from "@/types/simulation";
import type { GroundStation, Satellite } from "@/types/space";

function isAvailable(status: string): boolean {
  return status === "operational" || status === "degraded";
}

/**
 * Prefer the operational satellite with the most active links (ground and
 * inter-satellite), so the inspector opens on a connected part of the network.
 * Falls back to any satellite, then a ground station, then null.
 */
export function pickDefaultEntitySelection(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
): EntitySelection | null {
  const activeLinkCountBySatellite = new Map<string, number>();
  for (const link of links) {
    if (link.status !== "active") {
      continue;
    }
    for (const endpoint of [link.source, link.destination]) {
      if (endpoint.kind === "satellite") {
        activeLinkCountBySatellite.set(
          endpoint.id,
          (activeLinkCountBySatellite.get(endpoint.id) ?? 0) + 1,
        );
      }
    }
  }

  const operationalSatellites = satellites.filter((satellite) => isAvailable(satellite.status));
  const satelliteCandidates = operationalSatellites.length > 0 ? operationalSatellites : satellites;
  if (satelliteCandidates.length > 0) {
    let best = satelliteCandidates[0]!;
    let bestLinkCount = activeLinkCountBySatellite.get(best.id) ?? 0;
    for (const candidate of satelliteCandidates.slice(1)) {
      const linkCount = activeLinkCountBySatellite.get(candidate.id) ?? 0;
      if (linkCount > bestLinkCount) {
        best = candidate;
        bestLinkCount = linkCount;
      }
    }
    return { kind: "satellite", id: best.id };
  }

  const station = groundStations.find((entry) => isAvailable(entry.status)) ?? groundStations[0];
  return station === undefined ? null : { kind: "ground-station", id: station.id };
}
