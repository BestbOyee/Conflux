/**
 * Shared-objective signals for cooperative policy scoring. These are
 * deterministic functions of observed network conditions, not learned values.
 */

import type { AgentCandidateAction, AgentObservation } from "@/types/agents";

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function sharedNeedBoostFor(candidate: AgentCandidateAction, observation: AgentObservation): number {
  const network = observation.connectivity;
  const unservedFraction = clamp01(network.unservedDemandMbps / Math.max(network.offeredDemandMbps, 1e-9));
  const disconnectFraction =
    network.operationalSatellites === 0
      ? 0
      : clamp01(network.disconnectedSatelliteIds.length / network.operationalSatellites);
  const overloadFraction =
    network.activeLinks === 0 ? 0 : clamp01(network.overloadedLinkIds.length / network.activeLinks);
  switch (candidate.actionType) {
    case "reduce-nonessential-demand":
    case "set-allocation-policy":
    case "restore-demand":
      return Math.max(unservedFraction, overloadFraction);
    case "recover-satellite":
    case "recover-ground-station":
    case "recover-link":
    case "request-recovery":
    case "recommend-route":
      return Math.max(disconnectFraction, network.operationalGroundStations < network.totalGroundStations ? 0.4 : 0);
    case "request-resources":
      return Math.max(unservedFraction, disconnectFraction);
    case "request-maintenance":
    case "schedule-maintenance":
      return disconnectFraction;
    default:
      return 0;
  }
}

export function coordinationOverheadCount(totalMessages: number): number {
  return totalMessages;
}
