/**
 * Critical infrastructure identification.
 *
 * This module deliberately exposes every measure before the composite:
 * degree, Brandes betweenness, articulation-point membership, dependent node
 * count, reachable ground stations, alternative route availability, geographic
 * service sample points, capacity/utilization, single-node removal impact, and
 * bridge membership for links.
 *
 * Composite criticality scores are CONFLUX analytical rankings, not standards:
 *
 *   node = 0.35 * removalConsequence + 0.15 * betweenness + 0.15 * dependents
 *        + 0.10 * degree + 0.10 * serviceImportance + 0.15 * lackOfAlternatives
 *
 *   removalConsequence = 0.40 * groundReachableLossFraction
 *                      + 0.25 * largestComponentLossFraction
 *                      + 0.20 * allocatedDemandLossFraction
 *                      + 0.15 * articulationIndicator
 *
 *   link = 0.40 * groundReachableLossFraction
 *        + 0.25 * largestComponentLossFraction
 *        + 0.20 * allocatedDemandLossFraction
 *        + 0.15 * bridgeIndicator
 *
 * Every term is normalized from 0 to 1. Missing/undefined fractions are 0 with an
 * explanation in the entry. The removal consequences are computed by removing
 * the node or failing the link in an isolated network recalculation, never in
 * the active simulation.
 */

import { isAvailableStatus } from "@/lib/simulation/analysis/resilience";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { createCommunicationGraph } from "@/lib/simulation/network/networkModel";
import type { NodeRemovalImpactMetrics } from "@/types/analysis";
import type {
  CriticalInfrastructureAssessment,
  DependencyAnalysisResult,
  HypotheticalOptions,
  IntelligenceStateInput,
  LinkCriticalityEntry,
  NodeCriticalityEntry,
} from "@/types/intelligence";
import type { CommunicationLink, NetworkNodeRef } from "@/types/network";
import type { GroundStation, Satellite } from "@/types/space";
import { analyzeDependencies, NEAR_CAPACITY_UTILIZATION } from "./dependencyAnalysis";
import {
  cloneHypotheticalDraft,
  computeHypotheticalNetwork,
  type HypotheticalDraft,
} from "./hypothetical";

const F = 1e-6;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function fractionLoss(before: number, after: number): number {
  if (before <= F) return 0;
  return clamp01((before - after) / before);
}

function nearest(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0;
}

interface GroundAccessSummary {
  groundReachableSatellites: number;
  reachableBySatelliteId: Map<string, string[]>;
}

function summarizeGroundAccess(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
): GroundAccessSummary {
  const graph = createCommunicationGraph(satellites, groundStations, links);
  const operationalStationIds = new Set(
    groundStations.filter((station) => isAvailableStatus(station.status)).map((station) => station.id),
  );
  const reachableBySatelliteId = new Map<string, string[]>();
  let groundReachableSatellites = 0;
  for (const satellite of satellites) {
    if (!isAvailableStatus(satellite.status)) {
      reachableBySatelliteId.set(satellite.id, []);
      continue;
    }
    const reachable = graph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => operationalStationIds.has(stationId))
      .sort();
    reachableBySatelliteId.set(satellite.id, reachable);
    if (reachable.length > 0) groundReachableSatellites += 1;
  }
  return { groundReachableSatellites, reachableBySatelliteId };
}

function nodeLabel(
  ref: NetworkNodeRef,
  satellites: readonly Satellite[],
  stations: readonly GroundStation[],
): string {
  return ref.kind === "satellite"
    ? satellites.find((satellite) => satellite.id === ref.id)?.name ?? ref.id
    : stations.find((station) => station.id === ref.id)?.name ?? ref.id;
}

export function assessCriticalInfrastructure(
  input: IntelligenceStateInput,
  dependencies?: DependencyAnalysisResult,
  options: HypotheticalOptions = {},
): CriticalInfrastructureAssessment {
  const dependencyAnalysis =
    dependencies ?? analyzeDependencies(input, { sampleStepDeg: 30 });
  const baseDraft = cloneHypotheticalDraft(input);
  const baseline = computeHypotheticalNetwork(input, baseDraft, options);
  const baselineLinks = baseline.links;
  const baselineMetrics = baseline.metrics;
  const baselineGraph = createCommunicationGraph(baseline.satellites, baseline.groundStations, baselineLinks);
  const baselineAccess = summarizeGroundAccess(baseline.satellites, baseline.groundStations, baselineLinks);
  const totalNodes = baseline.satellites.length + baseline.groundStations.length;
  const betweennessRaw = baselineGraph.getBetweennessCentrality();
  const articulationPointKeys = new Set(baselineGraph.getArticulationPoints().map(nodeKey));
  const bridgeIds = new Set(baselineGraph.getBridges().map((link) => link.id));
  const maxServicePoints = Math.max(
    1,
    ...Object.values(dependencyAnalysis.nodeProfiles).map((profile) => profile.geographicServicePointCount),
  );
  const maxBetweenness = totalNodes > 2 ? ((totalNodes - 1) * (totalNodes - 2)) / 2 : 0;

  const nodeEntries: NodeCriticalityEntry[] = [];
  const allRefs: NetworkNodeRef[] = [
    ...baseline.satellites.map((satellite) => ({ kind: "satellite" as const, id: satellite.id })),
    ...baseline.groundStations.map((station) => ({ kind: "ground-station" as const, id: station.id })),
  ].sort((left, right) => nodeKey(left).localeCompare(nodeKey(right)));

  for (const ref of allRefs) {
    const key = nodeKey(ref);
    const profile = dependencyAnalysis.nodeProfiles[key];
    const satellite = ref.kind === "satellite"
      ? baseline.satellites.find((candidate) => candidate.id === ref.id)
      : undefined;
    const station = ref.kind === "ground-station"
      ? baseline.groundStations.find((candidate) => candidate.id === ref.id)
      : undefined;
    const present = satellite !== undefined || station !== undefined;
    const operational = satellite !== undefined
      ? isAvailableStatus(satellite.status)
      : station !== undefined
        ? isAvailableStatus(station.status)
        : false;
    const name = satellite?.name ?? station?.name ?? ref.id;
    const degree = present ? baselineGraph.getNodeDegree(ref) : 0;
    const normalizedDegree = totalNodes > 1 ? clamp01(degree / (totalNodes - 1)) : 0;
    const rawBetweenness = betweennessRaw[key] ?? 0;
    const normalizedBetweenness = maxBetweenness > F ? clamp01(rawBetweenness / maxBetweenness) : 0;
    const articulationPoint = articulationPointKeys.has(key);
    const dependentNodeKeys = profile?.dependentNodeKeys ?? [];
    const normalizedDependents = totalNodes > 1 ? clamp01(dependentNodeKeys.length / Math.max(1, totalNodes - 1)) : 0;

    // Isolated operational removal calculation.
    let removalImpact: NodeRemovalImpactMetrics | null = null;
    const draft: HypotheticalDraft = {
      satellites: baseDraft.satellites.filter((candidate) => !(ref.kind === "satellite" && candidate.id === ref.id)),
      groundStations: baseDraft.groundStations.filter((candidate) => !(ref.kind === "ground-station" && candidate.id === ref.id)),
      failedLinkIds: [...baseDraft.failedLinkIds],
      demandByNodeKey: { ...baseDraft.demandByNodeKey },
      environmentalEffects: baseDraft.environmentalEffects,
    };
    if (present) {
      const after = computeHypotheticalNetwork(input, draft, options);
      const afterGraph = createCommunicationGraph(after.satellites, after.groundStations, after.links);
      const afterAccess = summarizeGroundAccess(after.satellites, after.groundStations, after.links);
      const newlyIsolatedNodeKeys = afterGraph
        .getNodes()
        .map((node) => nodeKey(node.ref))
        .filter((nodeKeyValue) => {
          if (nodeKeyValue === key) return false;
          const beforeNode = baselineGraph.getNode({
            kind: nodeKeyValue.startsWith("satellite:") ? "satellite" : "ground-station",
            id: nodeKeyValue.slice(nodeKeyValue.indexOf(":") + 1),
          });
          const afterNode = afterGraph.getNode({
            kind: nodeKeyValue.startsWith("satellite:") ? "satellite" : "ground-station",
            id: nodeKeyValue.slice(nodeKeyValue.indexOf(":") + 1),
          });
          if (beforeNode === undefined || afterNode === undefined) return false;
          return baselineGraph.getNodeDegree(beforeNode.ref) > 0 && afterGraph.getNodeDegree(afterNode.ref) === 0;
        })
        .sort();
      const satellitesLosingGroundAccessIds = after.satellites
        .filter((candidate) => isAvailableStatus(candidate.status))
        .filter((candidate) => {
          const before = baselineAccess.reachableBySatelliteId.get(candidate.id) ?? [];
          const afterReachable = afterAccess.reachableBySatelliteId.get(candidate.id) ?? [];
          return before.length > 0 && afterReachable.length === 0;
        })
        .map((candidate) => candidate.id)
        .sort();
      removalImpact = {
        ref,
        name,
        operational,
        articulationPoint,
        groundReachableSatellitesBefore: baselineMetrics.groundReachableSatellites,
        groundReachableSatellitesAfter: after.metrics.groundReachableSatellites,
        groundReachableLossFraction: fractionLoss(
          baselineMetrics.groundReachableSatellites,
          after.metrics.groundReachableSatellites,
        ),
        largestComponentBefore: baselineMetrics.largestComponentSize,
        largestComponentAfter: after.metrics.largestComponentSize,
        largestComponentLossFraction: fractionLoss(
          baselineMetrics.largestComponentSize,
          after.metrics.largestComponentSize,
        ),
        allocatedDemandBeforeMbps: baselineMetrics.totalAllocatedDemandMbps,
        allocatedDemandAfterMbps: after.metrics.totalAllocatedDemandMbps,
        allocatedDemandLossFraction: fractionLoss(
          baselineMetrics.totalAllocatedDemandMbps,
          after.metrics.totalAllocatedDemandMbps,
        ),
        unservedDemandIncreaseMbps: Math.max(
          0,
          after.metrics.unservedDemandMbps - baselineMetrics.unservedDemandMbps,
        ),
        newlyIsolatedNodeKeys,
        satellitesLosingGroundAccessIds,
      };
    }

    const removalConsequence = removalImpact === null
      ? 0
      : clamp01(
          0.4 * removalImpact.groundReachableLossFraction +
            0.25 * removalImpact.largestComponentLossFraction +
            0.2 * removalImpact.allocatedDemandLossFraction +
            0.15 * (articulationPoint ? 1 : 0),
        );
    const servicePointCount = profile?.geographicServicePointCount ?? 0;
    const serviceImportance = clamp01(servicePointCount / maxServicePoints);
    const groundAccessRoutes =
      ref.kind === "satellite"
        ? ((baselineAccess.reachableBySatelliteId.get(ref.id) ?? []).length)
        : (profile?.operationalDependencies.filter((dep) => dep.isOnlyRoute).length ?? 0);
    const lackOfAlternatives =
      !operational || groundAccessRoutes === 0
        ? 0
        : ref.kind === "satellite"
          ? (baselineAccess.reachableBySatelliteId.get(ref.id)?.length ?? 0) === 1
            ? 1
            : 0
          : (profile?.operationalDependencies.some((dep) => dep.isOnlyRoute) ?? false)
            ? 1
            : 0;
    const criticalityScore = nearest(
      0.35 * removalConsequence +
        0.15 * normalizedBetweenness +
        0.15 * normalizedDependents +
        0.1 * normalizedDegree +
        0.1 * serviceImportance +
        0.15 * lackOfAlternatives,
    );

    const capacityMbps =
      ref.kind === "satellite"
        ? (satellite?.communicationCapacityMbps ?? 0)
        : (station?.communicationCapacityMbps ?? 0);
    const incidentLinks = baselineLinks.filter(
      (link) =>
        link.status === "active" &&
        (nodeKey(link.source) === key || nodeKey(link.destination) === key),
    );
    const utilization =
      capacityMbps > F
        ? incidentLinks.reduce((sum, link) => sum + link.offeredDemandMbps, 0) / capacityMbps
        : null;
    const singlePointOfFailure = operational && (articulationPoint || dependentNodeKeys.length > 0);

    const explanation: string[] = [];
    const vulnerabilities: string[] = [];
    if (!operational) {
      explanation.push("This infrastructure component is offline in the current state; its criticality score reflects no usable capacity.");
    }
    if (removalImpact !== null) {
      explanation.push(
        `Removal leaves ${removalImpact.groundReachableSatellitesAfter} of ${removalImpact.groundReachableSatellitesBefore} ground-reachable satellite(s) reachable, a loss of ${(removalImpact.groundReachableLossFraction * 100).toFixed(0)}%.`,
      );
      if (removalImpact.largestComponentLossFraction > F) {
        explanation.push(
          `Largest connected component changes from ${removalImpact.largestComponentBefore} to ${removalImpact.largestComponentAfter} node(s).`,
        );
      }
      if (removalImpact.unservedDemandIncreaseMbps > F) {
        explanation.push(
          `Unserved demand increases by ${removalImpact.unservedDemandIncreaseMbps.toFixed(1)} Mbps in the isolated recalculation.`,
        );
      }
      if (removalImpact.newlyIsolatedNodeKeys.length > 0) {
        explanation.push(`Newly isolated node(s): ${removalImpact.newlyIsolatedNodeKeys.join(", ")}.`);
      }
    }
    if (articulationPoint) {
      explanation.push("Removing this node increases the number of connected components of the active graph (articulation point).");
      vulnerabilities.push("articulation-point");
    }
    if (dependentNodeKeys.length > 0) {
      explanation.push(`${dependentNodeKeys.length} operational satellite(s) lose all modeled ground access when it is removed.`);
      vulnerabilities.push("single-point-of-failure");
    }
    if (lackOfAlternatives >= 1 && operational) {
      explanation.push(
        ref.kind === "satellite"
          ? "This satellite has exactly one reachable operational ground station; there is no alternative ground route."
          : "At least one operational satellite reaches the network only through this station.",
      );
      vulnerabilities.push("no-alternative-ground-route");
    }
    if (normalizedBetweenness > 0) {
      explanation.push(
        `Betweenness ${rawBetweenness.toFixed(2)} raw shortest paths pass through this node (normalized ${normalizedBetweenness.toFixed(2)} on a 0–1 scale).`,
      );
    }
    if (servicePointCount > 0) {
      explanation.push(
        `Serves or relays service for ${servicePointCount} sampled geographic point(s) across ${profile?.geographicRegionsServed.length ?? 0} named region(s).`,
      );
    }
    if (profile?.sharedBottleneckLinkIds.length) {
      explanation.push(`Associated with shared capacity bottleneck link(s): ${profile.sharedBottleneckLinkIds.join(", ")}.`);
      vulnerabilities.push("shared-capacity-bottleneck");
    }
    if (utilization !== null && utilization >= NEAR_CAPACITY_UTILIZATION - F) {
      explanation.push(`Incident active links offer ${(utilization * 100).toFixed(0)}% of this node's modeled capacity.`);
    }
    if (explanation.length === 0) {
      explanation.push("No removal consequence, articulation role, or unique dependency was identified for this component at this instant.");
    }

    nodeEntries.push({
      ref,
      key,
      name,
      kind: ref.kind,
      operational,
      rank: 0,
      criticalityScore,
      measures: {
        degree,
        normalizedDegree: nearest(normalizedDegree),
        betweenness: nearest(rawBetweenness),
        normalizedBetweenness: nearest(normalizedBetweenness),
        articulationPoint,
        dependentNodeCount: dependentNodeKeys.length,
        normalizedDependents: nearest(normalizedDependents),
        reachableGroundStations: groundAccessRoutes,
        alternativeRouteCount: Math.max(
          0,
          ref.kind === "satellite" ? groundAccessRoutes - 1 : (profile?.operationalDependencies.filter((dep) => !dep.isOnlyRoute).length ?? 0),
        ),
        geographicServicePointCount: servicePointCount,
        normalizedServiceImportance: nearest(serviceImportance),
        capacityMbps,
        utilization: utilization === null ? null : Math.round(utilization * 1000) / 1000,
        removalImpact,
        removalScore: nearest(removalConsequence),
      },
      components: {
        removalConsequence: nearest(removalConsequence),
        betweenness: nearest(normalizedBetweenness),
        dependents: nearest(normalizedDependents),
        degree: nearest(normalizedDegree),
        serviceImportance: nearest(serviceImportance),
        lackOfAlternatives: nearest(clamp01(lackOfAlternatives)),
      },
      singlePointOfFailure,
      explanation,
      vulnerabilities: [...new Set(vulnerabilities)].sort(),
    });
  }

  nodeEntries.sort(
    (left, right) =>
      right.criticalityScore - left.criticalityScore ||
      left.key.localeCompare(right.key),
  );
  nodeEntries.forEach((entry, index) => {
    entry.rank = index + 1;
  });

  // Link criticality.
  const linkEntries: LinkCriticalityEntry[] = [];
  const activeLinks = baselineLinks
    .filter((link) => link.status === "active")
    .sort((left, right) => left.id.localeCompare(right.id));
  for (const link of activeLinks) {
    const draft: HypotheticalDraft = {
      satellites: baseDraft.satellites,
      groundStations: baseDraft.groundStations,
      failedLinkIds: [...new Set([...baseDraft.failedLinkIds, link.id])].sort(),
      demandByNodeKey: { ...baseDraft.demandByNodeKey },
      environmentalEffects: baseDraft.environmentalEffects,
    };
    const after = computeHypotheticalNetwork(input, draft, options);
    const afterGraph = createCommunicationGraph(after.satellites, after.groundStations, after.links);
    const afterAccess = summarizeGroundAccess(after.satellites, after.groundStations, after.links);
    const newlyIsolatedNodeKeys = afterGraph
      .getNodes()
      .map((node) => nodeKey(node.ref))
      .filter((nodeKeyValue) => {
        const kind = nodeKeyValue.startsWith("satellite:") ? ("satellite" as const) : ("ground-station" as const);
        const id = nodeKeyValue.slice(nodeKeyValue.indexOf(":") + 1);
        const beforeNode = baselineGraph.getNode({ kind, id });
        const afterNode = afterGraph.getNode({ kind, id });
        if (beforeNode === undefined || afterNode === undefined) return false;
        return baselineGraph.getNodeDegree(beforeNode.ref) > 0 && afterGraph.getNodeDegree(afterNode.ref) === 0;
      })
      .sort();
    const satellitesLosingGroundAccessIds = after.satellites
      .filter((satellite) => isAvailableStatus(satellite.status))
      .filter((satellite) => {
        const before = baselineAccess.reachableBySatelliteId.get(satellite.id) ?? [];
        const afterReachable = afterAccess.reachableBySatelliteId.get(satellite.id) ?? [];
        return before.length > 0 && afterReachable.length === 0;
      })
      .map((satellite) => satellite.id)
      .sort();
    const isBridge = bridgeIds.has(link.id);
    const groundLoss = fractionLoss(
      baselineMetrics.groundReachableSatellites,
      after.metrics.groundReachableSatellites,
    );
    const largestLoss = fractionLoss(
      baselineMetrics.largestComponentSize,
      after.metrics.largestComponentSize,
    );
    const demandLoss = fractionLoss(
      baselineMetrics.totalAllocatedDemandMbps,
      after.metrics.totalAllocatedDemandMbps,
    );
    const criticalityScore = nearest(
      0.4 * groundLoss + 0.25 * largestLoss + 0.2 * demandLoss + 0.15 * (isBridge ? 1 : 0),
    );
    const explanation: string[] = [];
    explanation.push(
      isBridge
        ? "Bridge: removing this link increases the number of connected components."
        : "Removing this link does not increase the number of connected components (not a bridge).",
    );
    explanation.push(
      `Isolated link failure leaves ${after.metrics.groundReachableSatellites} of ${baselineMetrics.groundReachableSatellites} ground-reachable satellite(s) reachable; largest component ${after.metrics.largestComponentSize} of ${baselineMetrics.largestComponentSize} node(s); allocated demand ${after.metrics.totalAllocatedDemandMbps.toFixed(1)} vs ${baselineMetrics.totalAllocatedDemandMbps.toFixed(1)} Mbps.`,
    );
    if (newlyIsolatedNodeKeys.length > 0) {
      explanation.push(`Newly isolated node(s): ${newlyIsolatedNodeKeys.join(", ")}.`);
    }
    if (link.status === "active" && (link.utilization >= NEAR_CAPACITY_UTILIZATION - F || link.unservedDemandMbps > F)) {
      explanation.push(
        `Currently ${(link.utilization * 100).toFixed(0)}% utilized with ${link.unservedDemandMbps.toFixed(1)} Mbps unserved demand.`,
      );
    }
    linkEntries.push({
      linkId: link.id,
      label: `${nodeLabel(link.source, baseline.satellites, baseline.groundStations)} ↔ ${nodeLabel(link.destination, baseline.satellites, baseline.groundStations)}`,
      type: link.type,
      source: link.source,
      destination: link.destination,
      status: link.status,
      degraded: link.degraded === true,
      capacityMbps: link.capacityMbps,
      utilization: link.utilization,
      unservedDemandMbps: link.unservedDemandMbps,
      isBridge,
      removal: {
        groundReachableLossFraction: nearest(groundLoss),
        largestComponentLossFraction: nearest(largestLoss),
        allocatedDemandLossFraction: nearest(demandLoss),
        unservedDemandIncreaseMbps: Math.max(
          0,
          after.metrics.unservedDemandMbps - baselineMetrics.unservedDemandMbps,
        ),
        newlyIsolatedNodeKeys,
        satellitesLosingGroundAccessIds,
      },
      criticalityScore,
      rank: 0,
      explanation,
    });
  }
  linkEntries.sort(
    (left, right) =>
      right.criticalityScore - left.criticalityScore || left.linkId.localeCompare(right.linkId),
  );
  linkEntries.forEach((entry, index) => {
    entry.rank = index + 1;
  });

  const singlePointOfFailureNodeKeys = nodeEntries
    .filter((entry) => entry.singlePointOfFailure)
    .map((entry) => entry.key)
    .sort();
  const singlePointOfFailureLinkIds = linkEntries
    .filter((entry) => entry.isBridge)
    .map((entry) => entry.linkId)
    .sort();

  return {
    nodes: nodeEntries,
    links: linkEntries,
    articulationPointKeys: [...articulationPointKeys].sort(),
    bridgeLinkIds: [...bridgeIds].sort(),
    singlePointOfFailureNodeKeys,
    singlePointOfFailureLinkIds,
    formula:
      "Node criticality = 0.35 × removalConsequence + 0.15 × normalizedBetweenness + 0.15 × normalizedDependents + 0.10 × normalizedDegree + 0.10 × normalizedServiceImportance + 0.15 × lackOfAlternatives. removalConsequence = 0.40 × groundAccessLoss + 0.25 × largestComponentLoss + 0.20 × demandThroughputLoss + 0.15 × articulationIndicator. Link criticality = 0.40 × groundAccessLoss + 0.25 × largestComponentLoss + 0.20 × demandThroughputLoss + 0.15 × bridgeIndicator. All components range from 0 to 1; nodes with no measurable base have 0 for that component.",
    normalization:
      "Degree is divided by N − 1. Brandes betweenness, undirected and raw, is divided by the number of unordered node pairs, which is half of N − 1 × N − 2, for N greater than 2. Dependents are divided by N − 1. Service importance is divided by the largest service-point count among present nodes. Removal-loss fractions use the baseline total as denominator and are clamped between 0 and 1. N is the number of present nodes: satellites plus ground stations.",
    limitations:
      "Scores are rankings from the simplified CONFLUX model at one simulated instant, not real-world engineering importance. Removal is evaluated on the current active-link graph with visibility recomputed at the same time; it does not model cascading power loss, repair time, or future orbital motion. A structural articulation point can have zero score contribution if removing it removes no operational ground access. Weights are transparent but chosen for this model, not empirically calibrated.",
  };
}
