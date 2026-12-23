/**
 * Failure propagation analysis from actual before/after calculations.
 *
 * Stages are emitted only when measured evidence supports them:
 *
 * - direct-failure: the requested removal/failure/capacity/demand change.
 * - network-disconnection: a surviving operational node loses all modeled
 *   ground access, becomes isolated, or the operational component count rises.
 * - capacity-shift: a surviving active link carries a higher modeled
 *   utilization than before (and may become overloaded).
 * - coverage-loss: measured global ground-network-access coverage declines.
 * - secondary-failure: an operational non-target node actually becomes
 *   unavailable in the after calculation. Isolated/reduced stress snapshots do
 *   not simulate time-dependent cascades, so this stage is not fabricated from
 *   disconnection or unserved demand.
 */

import { isAvailableStatus } from "@/lib/simulation/analysis/resilience";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { createCommunicationGraph } from "@/lib/simulation/network/networkModel";
import type {
  FailurePropagationChain,
  FailurePropagationStage,
  HypotheticalStateEvaluation,
} from "@/types/intelligence";
import type { CommunicationLink, NetworkNodeRef } from "@/types/network";
import type { GroundStation, Satellite } from "@/types/space";
import type { StressDraftApplication } from "./hypothetical";

const F = 1e-6;

function labelForRef(
  ref: NetworkNodeRef,
  satellites: readonly Satellite[],
  stations: readonly GroundStation[],
): string {
  return ref.kind === "satellite"
    ? satellites.find((satellite) => satellite.id === ref.id)?.name ?? ref.id
    : stations.find((station) => station.id === ref.id)?.name ?? ref.id;
}

function linkLabel(
  link: CommunicationLink,
  satellites: readonly Satellite[],
  stations: readonly GroundStation[],
): string {
  return `${labelForRef(link.source, satellites, stations)} ↔ ${labelForRef(link.destination, satellites, stations)}`;
}

function operationalReachability(
  graph: ReturnType<typeof createCommunicationGraph>,
  satellites: readonly Satellite[],
  stations: readonly GroundStation[],
): Map<string, string[]> {
  const operationalStationIds = new Set(
    stations.filter((station) => isAvailableStatus(station.status)).map((station) => station.id),
  );
  const result = new Map<string, string[]>();
  for (const satellite of satellites) {
    if (!isAvailableStatus(satellite.status)) {
      result.set(satellite.id, []);
      continue;
    }
    result.set(
      satellite.id,
      graph
        .getReachableGroundStationIds(satellite.id)
        .filter((stationId) => operationalStationIds.has(stationId))
        .sort(),
    );
  }
  return result;
}

function operationalComponentCount(
  graph: ReturnType<typeof createCommunicationGraph>,
  satellites: readonly Satellite[],
  stations: readonly GroundStation[],
): number {
  const operationalSatelliteIds = new Set(
    satellites.filter((satellite) => isAvailableStatus(satellite.status)).map((satellite) => satellite.id),
  );
  const operationalStationIds = new Set(
    stations.filter((station) => isAvailableStatus(station.status)).map((station) => station.id),
  );
  return graph.getConnectedComponents().filter((component) =>
    component.nodes.some((ref) =>
      ref.kind === "satellite" ? operationalSatelliteIds.has(ref.id) : operationalStationIds.has(ref.id),
    ),
  ).length;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function analyzeFailurePropagation(
  baseline: HypotheticalStateEvaluation,
  after: HypotheticalStateEvaluation,
  application: StressDraftApplication,
): FailurePropagationChain {
  const scenarioName = "Direct effect";
  const baseSatellites = baseline.satellites;
  const baseStations = baseline.groundStations;
  const afterSatellites = after.satellites;
  const afterStations = after.groundStations;
  const baseSatelliteById = new Map(baseSatellites.map((satellite) => [satellite.id, satellite]));
  const baseStationById = new Map(baseStations.map((station) => [station.id, station]));
  const baseGraph = createCommunicationGraph(baseSatellites, baseStations, baseline.links);
  const afterGraph = createCommunicationGraph(afterSatellites, afterStations, after.links);
  const baseReach = operationalReachability(baseGraph, baseSatellites, baseStations);
  const afterReach = operationalReachability(afterGraph, afterSatellites, afterStations);
  const directNodeKeys = new Set(application.affectedNodeKeys);
  const directLinkIds = new Set(application.affectedLinkIds);
  const baselineActiveLinks = baseline.links.filter((link) => link.status === "active");
  const isFailureChange =
    application.directChangeKind === "node-failure" || application.directChangeKind === "link-failure";
  const directLinks = isFailureChange
    ? baselineActiveLinks.filter(
        (link) =>
          directLinkIds.has(link.id) ||
          directNodeKeys.has(nodeKey(link.source)) ||
          directNodeKeys.has(nodeKey(link.destination)),
      )
    : [];

  const triggerKey = application.triggerLinkId ?? (application.triggerRef ? nodeKey(application.triggerRef) : "multiple");
  const chainId = `propagation-${application.directChangeKind}-${triggerKey}`;
  const stages: FailurePropagationStage[] = [];

  // Stage 1: direct change.
  const directEvidence: string[] = [];
  if (application.directChangeKind === "node-failure") {
    const removedNodeLabels = [...directNodeKeys]
      .sort()
      .map((key) => {
        const ref: NetworkNodeRef = {
          kind: key.startsWith("satellite:") ? "satellite" : "ground-station",
          id: key.slice(key.indexOf(":") + 1),
        };
        return `${labelForRef(ref, baseSatellites, baseStations)} (${ref.kind === "satellite" ? "satellite" : "ground station"})`;
      });
    directEvidence.push(`Directly removed infrastructure: ${removedNodeLabels.join("; ") || "none"}.`);
    directEvidence.push(
      directLinks.length > 0
        ? `Directly affected active communication links (${directLinks.length}): ${directLinks
            .slice(0, 12)
            .map((link) => `${linkLabel(link, baseSatellites, baseStations)} [${link.id}]`)
            .join("; ")}${directLinks.length > 12 ? `; and ${directLinks.length - 12} more` : ""}.`
        : "No active communication links were incident to the directly removed infrastructure.",
    );
  } else if (application.directChangeKind === "link-failure") {
    const failedLink = baseline.links.find((link) => directLinkIds.has(link.id));
    directEvidence.push(
      failedLink === undefined
        ? `Link failure requested for ${[...directLinkIds].join(", ") || "an unavailable link"}.`
        : `Directly failed link: ${linkLabel(failedLink, baseSatellites, baseStations)} (${failedLink.id}); status changes from ${failedLink.status} to failed in the isolated recalculation.`,
    );
  } else if (application.directChangeKind === "capacity-reduction") {
    directEvidence.push(
      `Modeled capacity of ${directNodeKeys.size} node(s) was reduced in the hypothetical copy.`,
      `Total active-link capacity changed from ${baseline.metrics.availableLinkCapacityMbps.toFixed(1)} to ${after.metrics.availableLinkCapacityMbps.toFixed(1)} Mbps.`,
    );
  } else {
    directEvidence.push(
      `A demand-surge effect was added to the hypothetical copy only (${application.label}).`,
      `Offered/allocated demand changed from ${baseline.metrics.totalAllocatedDemandMbps.toFixed(1)} to ${after.metrics.totalAllocatedDemandMbps.toFixed(1)} Mbps allocated; unserved demand ${baseline.metrics.unservedDemandMbps.toFixed(1)} → ${after.metrics.unservedDemandMbps.toFixed(1)} Mbps.`,
    );
  }
  stages.push({
    id: `${chainId}-direct`,
    kind: "direct-failure",
    title: isFailureChange ? `${scenarioName}: ${application.label}` : `${scenarioName}: modeled change applied`,
    supported: application.applicable,
    evidence: directEvidence,
    affectedNodeKeys: [...directNodeKeys].sort(),
    affectedLinkIds: directLinks.map((link) => link.id).sort(),
  });

  // Stage 2: newly disconnected infrastructure (not directly removed).
  const newlyGroundDisconnected: string[] = [];
  for (const satellite of baseSatellites) {
    if (!isAvailableStatus(satellite.status)) continue;
    const afterSatellite = afterSatellites.find((candidate) => candidate.id === satellite.id);
    if (afterSatellite === undefined) continue;
    // Nodes that became unavailable are genuine secondary failures (stage 5), not
    // surviving infrastructure that merely lost connectivity.
    if (!isAvailableStatus(afterSatellite.status)) continue;
    const before = baseReach.get(satellite.id) ?? [];
    const afterValue = afterReach.get(satellite.id) ?? [];
    if (before.length > 0 && afterValue.length === 0) {
      newlyGroundDisconnected.push(satellite.id);
    }
  }
  const newlyIsolatedKeys: string[] = [];
  const availableAfterKeys = new Set<string>([
    ...afterSatellites.filter((entry) => isAvailableStatus(entry.status)).map((entry) => `satellite:${entry.id}`),
    ...afterStations.filter((entry) => isAvailableStatus(entry.status)).map((entry) => `ground-station:${entry.id}`),
  ]);
  for (const node of afterGraph.getNodes()) {
    const key = nodeKey(node.ref);
    if (directNodeKeys.has(key)) continue;
    if (!availableAfterKeys.has(key)) continue;
    const beforeNode = baseGraph.getNode(node.ref);
    if (beforeNode === undefined) continue;
    if (baseGraph.getNodeDegree(node.ref) > 0 && afterGraph.getNodeDegree(node.ref) === 0) {
      newlyIsolatedKeys.push(key);
    }
  }
  newlyIsolatedKeys.sort();
  const baseOpComponents = operationalComponentCount(baseGraph, baseSatellites, baseStations);
  const afterOpComponents = operationalComponentCount(afterGraph, afterSatellites, afterStations);
  const disconnectionSupported =
    newlyGroundDisconnected.length > 0 ||
    newlyIsolatedKeys.length > 0 ||
    afterOpComponents > baseOpComponents;
  if (disconnectionSupported) {
    const evidence: string[] = [];
    if (newlyGroundDisconnected.length > 0) {
      evidence.push(
        `${newlyGroundDisconnected.length} surviving operational satellite(s) lose their last modeled path to an operational ground station: ${newlyGroundDisconnected
          .map((id) => `${baseSatelliteById.get(id)?.name ?? id}`)
          .join(", ")}.`,
      );
    }
    if (newlyIsolatedKeys.length > 0) {
      evidence.push(`Newly isolated node(s): ${newlyIsolatedKeys.join(", ")}.`);
    }
    if (afterOpComponents > baseOpComponents) {
      evidence.push(
        `Operational connected components increase from ${baseOpComponents} to ${afterOpComponents}.`,
      );
    } else {
      evidence.push(
        `Operational connected components: ${baseOpComponents} → ${afterOpComponents} (no increase; disconnection is within existing components).`,
      );
    }
    stages.push({
      id: `${chainId}-disconnection`,
      kind: "network-disconnection",
      title: "Surviving infrastructure is disconnected from ground access",
      supported: true,
      evidence,
      affectedNodeKeys: [
        ...newlyGroundDisconnected.map((id) => `satellite:${id}`),
        ...newlyIsolatedKeys,
      ].sort(),
      affectedLinkIds: [],
    });
  }

  // Stage 3: traffic shifts onto surviving links / capacity pressure.
  const baseLinkById = new Map(baseline.links.map((link) => [link.id, link]));
  const shiftedLinks: { link: CommunicationLink; before: number; after: number; newlyOverloaded: boolean }[] = [];
  for (const link of after.links) {
    if (link.status !== "active") continue;
    const beforeLink = baseLinkById.get(link.id);
    if (beforeLink === undefined || beforeLink.status !== "active") continue;
    const utilizationIncrease = link.utilization - beforeLink.utilization;
    const newlyOverloaded = link.unservedDemandMbps > F && beforeLink.unservedDemandMbps <= F;
    const newlyNearCapacity =
      link.utilization >= 0.75 - F && beforeLink.utilization < 0.75 - F;
    if (utilizationIncrease > 0.02 || newlyOverloaded || newlyNearCapacity) {
      shiftedLinks.push({
        link,
        before: beforeLink.utilization,
        after: link.utilization,
        newlyOverloaded,
      });
    }
  }
  shiftedLinks.sort(
    (left, right) =>
      right.after - right.before - (left.after - left.before) || left.link.id.localeCompare(right.link.id),
  );
  if (shiftedLinks.length > 0) {
    const overloaded = shiftedLinks.filter(
      (entry) => entry.newlyOverloaded || entry.link.utilization >= 1 - F || entry.newlyOverloaded,
    );
    const capacityEvidence: string[] = [];
    capacityEvidence.push(
      `${shiftedLinks.length} surviving active link(s) show increased modeled utilization or new capacity pressure after the change.`,
    );
    for (const entry of shiftedLinks.slice(0, 6)) {
      capacityEvidence.push(
        `${linkLabel(entry.link, baseSatellites, baseStations)} [${entry.link.id}]: utilization ${pct(entry.before)} → ${pct(entry.after)}; unserved ${entry.link.unservedDemandMbps.toFixed(1)} Mbps${
          entry.newlyOverloaded ? " (newly overloaded)" : entry.link.utilization >= 1 - F ? " (at/above capacity)" : ""
        }.`,
      );
    }
    if (shiftedLinks.length > 6) {
      capacityEvidence.push(`And ${shiftedLinks.length - 6} more affected link(s).`);
    }
    capacityEvidence.push(
      `Total unserved demand: ${baseline.metrics.unservedDemandMbps.toFixed(1)} → ${after.metrics.unservedDemandMbps.toFixed(1)} Mbps; overloaded links: ${baseline.metrics.overloadedLinkCount} → ${after.metrics.overloadedLinkCount}.`,
    );
    const affectedNodeKeySet = new Set<string>();
    for (const entry of shiftedLinks) {
      affectedNodeKeySet.add(nodeKey(entry.link.source));
      affectedNodeKeySet.add(nodeKey(entry.link.destination));
    }
    stages.push({
      id: `${chainId}-capacity`,
      kind: "capacity-shift",
      title:
        overloaded.length > 0 && after.metrics.overloadedLinkCount > baseline.metrics.overloadedLinkCount
          ? "Traffic shifts to alternative links and exceeds modeled capacity"
          : "Traffic shifts onto surviving links",
      supported: true,
      evidence: capacityEvidence,
      affectedNodeKeys: [...affectedNodeKeySet].sort(),
      affectedLinkIds: shiftedLinks.map((entry) => entry.link.id).sort(),
    });
  }

  // Stage 4: coverage loss (measured global grid, already computed for both snapshots).
  const baseCoverage = baseline.resilience.coverage.global;
  const afterCoverage = after.resilience.coverage.global;
  const baseGroundFraction = baseCoverage.groundNetworkAccessFraction;
  const afterGroundFraction = afterCoverage.groundNetworkAccessFraction;
  const baseOperationalFraction = baseCoverage.operationalCoverageFraction;
  const afterOperationalFraction = afterCoverage.operationalCoverageFraction;
  const groundDeclined =
    baseGroundFraction !== null &&
    afterGroundFraction !== null &&
    afterGroundFraction < baseGroundFraction - 0.001;
  const operationalDeclined =
    baseOperationalFraction !== null &&
    afterOperationalFraction !== null &&
    afterOperationalFraction < baseOperationalFraction - 0.001;
  if (groundDeclined || operationalDeclined) {
    const coverageEvidence: string[] = [];
    coverageEvidence.push(
      `Ground-network-access coverage: ${pct(baseGroundFraction ?? 0)} (${baseCoverage.groundNetworkAccessPoints}/${baseCoverage.sampleCount}) → ${pct(afterGroundFraction ?? 0)} (${afterCoverage.groundNetworkAccessPoints}/${afterCoverage.sampleCount}) at ${baseCoverage.minimumElevationDeg}° minimum elevation, ${baseCoverage.samplingStepDeg}° grid.`,
    );
    coverageEvidence.push(
      `Operational satellite visibility coverage: ${pct(baseOperationalFraction ?? 0)} → ${pct(afterOperationalFraction ?? 0)}.`,
    );
    stages.push({
      id: `${chainId}-coverage`,
      kind: "coverage-loss",
      title: "Geographic coverage weakens",
      supported: true,
      evidence: coverageEvidence,
      affectedNodeKeys: [],
      affectedLinkIds: [],
      affectedRegions: ["global"],
    });
  }

  // Stage 5: genuine secondary infrastructure failure (only if actual non-target nodes become unavailable).
  const secondaryFailures: string[] = [];
  for (const satellite of afterSatellites) {
    const before = baseSatelliteById.get(satellite.id);
    if (before === undefined) continue;
    if (isAvailableStatus(before.status) && !isAvailableStatus(satellite.status)) {
      secondaryFailures.push(nodeKey({ kind: "satellite", id: satellite.id }));
    }
  }
  for (const station of afterStations) {
    const before = baseStationById.get(station.id);
    if (before === undefined) continue;
    if (isAvailableStatus(before.status) && !isAvailableStatus(station.status)) {
      secondaryFailures.push(nodeKey({ kind: "ground-station", id: station.id }));
    }
  }
  if (secondaryFailures.length > 0) {
    stages.push({
      id: `${chainId}-secondary`,
      kind: "secondary-failure",
      title: "Genuine secondary infrastructure failure",
      supported: true,
      evidence: [
        `${secondaryFailures.length} non-target component(s) changed from available to offline in the after calculation.`,
        `Offline components: ${secondaryFailures.join(", ")}.`,
      ],
      affectedNodeKeys: secondaryFailures.sort(),
      affectedLinkIds: [],
    });
  }

  return {
    id: chainId,
    triggerLabel: application.label,
    triggerRef: application.triggerRef === null ? null : { ...application.triggerRef },
    triggerLinkId: application.triggerLinkId,
    stages,
    derivedFromCalculations: true,
    limitations:
      "This chain reports only stages supported by the isolated before/after recalculation. Lost links and unserved demand are classified as network disconnection or capacity shift, not as secondary node failures. The isolated snapshot does not simulate time-dependent power depletion, repair, or event-scheduled cascades; use the Scenario event history for engine-recorded cascading events. No secondary-failure stage is shown unless a non-target node actually becomes unavailable in the after state.",
  };
}
