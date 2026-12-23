/**
 * Deterministic, explainable recommendation engine.
 *
 * Recommendations are generated from vulnerability, criticality, and
 * dependency findings. Every recommendation with a modeled action is evaluated
 * in an isolated copy of the current simulation state with the same
 * `computeNetwork` + `calculateResilienceAssessmentAt` pipeline as stress
 * testing. "Tested improvement" is reported only when the isolated comparison
 * shows an actual metric improvement; otherwise the result is marked
 * "tested-no-improvement". Suggestions that cannot be modeled with the current
 * action set are explicitly marked "untested" and never claim an improvement.
 *
 * No generative AI or random selection is used. Ordering is deterministic:
 * tested improvements first (largest resilience/served-demand gain), then
 * tested-no-improvement candidates, then untested suggestions, with id as the
 * stable tie-breaker.
 */

import { createConfiguredGroundStation } from "@/lib/simulation/space/groundStations";
import { createConfiguredSatellite } from "@/lib/simulation/space/satellites";
import { createCoverageSamplePoints, isAvailableStatus } from "@/lib/simulation/analysis/resilience";
import { DEFAULT_INFRASTRUCTURE_BUDGET } from "@/lib/simulation/analysis/configuration";
import { eciToGeodetic } from "@/lib/simulation/space/coordinateTransforms";
import { propagateOrbit } from "@/lib/simulation/space/orbitalMechanics";
import { evaluateGeodeticPointVisibility } from "@/lib/simulation/space/visibility";
import type { CoverageRegionId } from "@/types/analysis";
import type {
  CriticalInfrastructureAssessment,
  DependencyAnalysisResult,
  HypotheticalOptions,
  HypotheticalStateEvaluation,
  InfrastructureRecommendation,
  IntelligenceStateInput,
  RecommendationAction,
  RecommendationEngineResult,
  RecommendationTestResult,
  VulnerabilityAssessment,
} from "@/types/intelligence";
import type { GroundStation, Satellite, SatelliteDefinition } from "@/types/space";
import { assessCriticalInfrastructure } from "./criticality";
import { analyzeDependencies } from "./dependencyAnalysis";
import { evaluateDraft, evaluateHypotheticalState, cloneHypotheticalDraft, runtimeSatelliteFromDefinition } from "./hypothetical";
import { assessVulnerabilities } from "./vulnerabilityAssessment";

const F = 1e-6;
const DEFAULT_MAX_RECOMMENDATIONS = 6;
const DEFAULT_COVERAGE_FALLBACK_CAPACITY_MBPS = 800;
const DEFAULT_STATION_RANGE_METERS = 2_600_000;
const MIN_ELEVATION_DEG = 10;

const REGION_LABELS: Readonly<Record<CoverageRegionId, string>> = {
  global: "Global",
  "north-america": "North America",
  "south-america": "South America",
  europe: "Europe",
  africa: "Africa",
  asia: "Asia",
  oceania: "Oceania",
  polar: "Polar regions",
};

const REGION_CENTERS: Readonly<Record<Exclude<CoverageRegionId, "global">, { latitudeDeg: number; longitudeDeg: number }>> = {
  "north-america": { latitudeDeg: 45, longitudeDeg: -110 },
  "south-america": { latitudeDeg: -20, longitudeDeg: -58 },
  europe: { latitudeDeg: 54, longitudeDeg: 15 },
  africa: { latitudeDeg: 0, longitudeDeg: 18 },
  asia: { latitudeDeg: 40, longitudeDeg: 98 },
  oceania: { latitudeDeg: -25, longitudeDeg: 145 },
  polar: { latitudeDeg: 78, longitudeDeg: 0 },
};

interface Candidate {
  id: string;
  title: string;
  problem: string;
  evidence: string[];
  proposedIntervention: string;
  tradeoffs: string[];
  cost: InfrastructureRecommendation["estimatedCost"];
  action: RecommendationAction | null;
  category: InfrastructureRecommendation["category"];
  untestedReason?: string;
  /** Optional untested orbital suggestion. */
  untestedExpectedImprovement?: string;
}

function nearest(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function absUnixSeconds(input: IntelligenceStateInput): number {
  return (input.epochUnixSeconds ?? 0) + (input.simulationTimeSeconds ?? 0);
}

function uniqueId(base: string, existing: ReadonlySet<string>): string {
  if (!existing.has(base)) return base;
  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

function summaryOf(evaluation: HypotheticalStateEvaluation): RecommendationTestResult["baseline"] {
  return {
    resilienceScore: evaluation.resilience.score,
    servedDemandMbps: nearest(evaluation.metrics.totalAllocatedDemandMbps),
    unservedDemandMbps: nearest(evaluation.metrics.unservedDemandMbps),
    groundReachableSatellites: evaluation.metrics.groundReachableSatellites,
    activeLinks: evaluation.metrics.activeLinks,
    operationalCoverage: evaluation.resilience.coverage.global.operationalCoverageFraction,
    groundNetworkAccessCoverage: evaluation.resilience.coverage.global.groundNetworkAccessFraction,
    connectedComponents: evaluation.metrics.connectedComponents,
  };
}

function deltaOptional(after: number | null, before: number | null): number | null {
  if (after === null || before === null) return null;
  return nearest(after - before);
}

function buildTestResult(
  baseline: HypotheticalStateEvaluation,
  after: HypotheticalStateEvaluation,
): RecommendationTestResult {
  const base = summaryOf(baseline);
  const aft = summaryOf(after);
  const delta = {
    resilienceScore: deltaOptional(aft.resilienceScore, base.resilienceScore),
    servedDemandMbps: nearest(aft.servedDemandMbps - base.servedDemandMbps),
    unservedDemandMbps: nearest(aft.unservedDemandMbps - base.unservedDemandMbps),
    groundReachableSatellites: nearest(aft.groundReachableSatellites - base.groundReachableSatellites),
    activeLinks: nearest(aft.activeLinks - base.activeLinks),
    operationalCoverage: deltaOptional(aft.operationalCoverage, base.operationalCoverage),
    groundNetworkAccessCoverage: deltaOptional(
      aft.groundNetworkAccessCoverage,
      base.groundNetworkAccessCoverage,
    ),
    connectedComponents: nearest(aft.connectedComponents - base.connectedComponents),
  };
  const improvementSignals: string[] = [];
  if (delta.resilienceScore !== null && delta.resilienceScore > 0.001) {
    improvementSignals.push(`composite resilience score +${delta.resilienceScore.toFixed(2)}`);
  }
  if (delta.servedDemandMbps > 0.001) {
    improvementSignals.push(`served demand +${delta.servedDemandMbps.toFixed(1)} Mbps`);
  }
  if (delta.unservedDemandMbps < -0.001) {
    improvementSignals.push(`unserved demand ${delta.unservedDemandMbps.toFixed(1)} Mbps`);
  }
  if (delta.groundReachableSatellites > 0.001) {
    improvementSignals.push(`ground-reachable satellites +${delta.groundReachableSatellites.toFixed(0)}`);
  }
  if (delta.operationalCoverage !== null && delta.operationalCoverage > 0.001) {
    improvementSignals.push(`operational coverage +${(delta.operationalCoverage * 100).toFixed(1)} percentage points`);
  }
  if (delta.groundNetworkAccessCoverage !== null && delta.groundNetworkAccessCoverage > 0.001) {
    improvementSignals.push(
      `ground-network coverage +${(delta.groundNetworkAccessCoverage * 100).toFixed(1)} percentage points`,
    );
  }
  if (delta.connectedComponents < -0.001) {
    improvementSignals.push(`connected components ${delta.connectedComponents.toFixed(0)}`);
  }
  if (delta.activeLinks > 0.001) {
    improvementSignals.push(`active links +${delta.activeLinks.toFixed(0)}`);
  }
  const improved = improvementSignals.length > 0;
  const reason = improved
    ? `Isolated test at T+${baseline.simulatedTimeSeconds.toFixed(1)}s measured: ${improvementSignals.join("; ")}. Other metrics may have changed; see the comparison table.`
    : `No tested metric improved in the isolated recalculation at T+${baseline.simulatedTimeSeconds.toFixed(1)}s (resilience Δ${delta.resilienceScore === null ? "n/a" : delta.resilienceScore.toFixed(2)}, served demand Δ${delta.servedDemandMbps.toFixed(1)} Mbps, unserved demand Δ${delta.unservedDemandMbps.toFixed(1)} Mbps, ground-network coverage Δ${delta.groundNetworkAccessCoverage === null ? "n/a" : `${(delta.groundNetworkAccessCoverage * 100).toFixed(1)} pp`}). This intervention is not claimed to improve the modeled system.`;
  return {
    tested: true,
    testedAtSimSeconds: baseline.simulatedTimeSeconds,
    baseline: base,
    after: aft,
    delta,
    improved,
    reason,
  };
}

/**
 * Test an explicit recommendation action in an isolated copy of the state.
 * Exported so tests and UI can evaluate actions directly.
 */
export function evaluateRecommendationAction(
  input: IntelligenceStateInput,
  action: RecommendationAction,
  options: HypotheticalOptions & { baseline?: HypotheticalStateEvaluation } = {},
): RecommendationTestResult {
  const baseline = options.baseline ?? evaluateHypotheticalState(input, options);
  const draft = cloneHypotheticalDraft(input);
  let applicable = true;
  if (action.kind === "add-ground-station") {
    const exists = draft.groundStations.some((station) => station.id === action.station.id);
    if (exists) {
      applicable = false;
    } else {
      draft.groundStations.push({
        ...action.station,
        visibleSatelliteIds: [],
        activeLinkIds: [],
        status: "operational",
      });
    }
  } else if (action.kind === "add-satellite") {
    const exists = draft.satellites.some((satellite) => satellite.id === action.satellite.id);
    if (exists) {
      applicable = false;
    } else {
      const runtime = runtimeSatelliteFromDefinition(action.satellite, absUnixSeconds(input));
      draft.satellites.push(runtime);
    }
  } else if (action.kind === "increase-capacity") {
    let found = false;
    if (action.node.kind === "satellite") {
      draft.satellites = draft.satellites.map((satellite) => {
        if (satellite.id !== action.node.id) return satellite;
        found = true;
        return { ...satellite, communicationCapacityMbps: action.newCapacityMbps };
      });
    } else {
      draft.groundStations = draft.groundStations.map((station) => {
        if (station.id !== action.node.id) return station;
        found = true;
        return { ...station, communicationCapacityMbps: action.newCapacityMbps };
      });
    }
    if (!found || action.newCapacityMbps <= 0 || action.addedCapacityMbps <= 0) {
      applicable = false;
    }
  } else {
    const exists =
      action.node.kind === "satellite"
        ? draft.satellites.some((satellite) => satellite.id === action.node.id)
        : draft.groundStations.some((station) => station.id === action.node.id);
    if (!exists || action.newDemandMbps < 0) {
      applicable = false;
    } else {
      draft.demandByNodeKey[`${action.node.kind}:${action.node.id}`] = action.newDemandMbps;
    }
  }
  if (!applicable) {
    return {
      tested: false,
      testedAtSimSeconds: baseline.simulatedTimeSeconds,
      baseline: summaryOf(baseline),
      after: summaryOf(baseline),
      delta: {
        resilienceScore: 0,
        servedDemandMbps: 0,
        unservedDemandMbps: 0,
        groundReachableSatellites: 0,
        activeLinks: 0,
        operationalCoverage: 0,
        groundNetworkAccessCoverage: 0,
        connectedComponents: 0,
      },
      improved: false,
      reason: "The action could not be applied to a unique existing target, so no isolated comparison was run.",
    };
  }
  const after = evaluateDraft(input, draft, options);
  return buildTestResult(baseline, after);
}

function findCoverageSite(
  input: IntelligenceStateInput,
  region: Exclude<CoverageRegionId, "global">,
  unixSeconds: number,
): { latitudeRad: number; longitudeRad: number } {
  const points = createCoverageSamplePoints({ region, samplingStepDeg: 30 });
  const minimumElevationRad = (MIN_ELEVATION_DEG * Math.PI) / 180;
  let best: { latitudeRad: number; longitudeRad: number; elevationRad: number; pointId: string } | null = null;
  for (const point of points) {
    const geodetic = {
      latitudeRad: point.latitudeRad,
      longitudeRad: point.longitudeRad,
      altitudeMeters: 0,
    };
    for (const satellite of input.satellites) {
      if (!isAvailableStatus(satellite.status)) continue;
      const visibility = evaluateGeodeticPointVisibility(
        geodetic,
        satellite.positionEciMeters,
        unixSeconds,
        minimumElevationRad,
      );
      if (!visibility.visible || visibility.elevationRad === null) continue;
      if (
        best === null ||
        visibility.elevationRad > best.elevationRad + F ||
        (Math.abs(visibility.elevationRad - best.elevationRad) <= F && point.id < best.pointId)
      ) {
        best = {
          latitudeRad: point.latitudeRad,
          longitudeRad: point.longitudeRad,
          elevationRad: visibility.elevationRad,
          pointId: point.id,
        };
      }
    }
  }
  if (best !== null) {
    return { latitudeRad: best.latitudeRad, longitudeRad: best.longitudeRad };
  }
  const center = REGION_CENTERS[region];
  return {
    latitudeRad: (center.latitudeDeg * Math.PI) / 180,
    longitudeRad: (center.longitudeDeg * Math.PI) / 180,
  };
}

function stationSiteFromSatellites(
  input: IntelligenceStateInput,
  affectedNodeKeys: readonly string[],
  unixSeconds: number,
): { latitudeRad: number; longitudeRad: number; sourceSatelliteId: string | null } {
  const satelliteIds = affectedNodeKeys
    .filter((key) => key.startsWith("satellite:"))
    .map((key) => key.slice("satellite:".length))
    .sort();
  for (const satelliteId of satelliteIds) {
    const satellite = input.satellites.find(
      (candidate) => candidate.id === satelliteId && isAvailableStatus(candidate.status),
    );
    if (satellite === undefined) continue;
    const propagated = propagateOrbit(satellite.orbit, unixSeconds);
    const geodetic = eciToGeodetic(propagated.positionEciMeters, unixSeconds);
    return { latitudeRad: geodetic.latitudeRad, longitudeRad: geodetic.longitudeRad, sourceSatelliteId: satelliteId };
  }
  return { latitudeRad: 0, longitudeRad: 0, sourceSatelliteId: null };
}

function capacityIncreaseForLink(
  input: IntelligenceStateInput,
  linkId: string,
): { node: RecommendationAction & { kind: "increase-capacity" } } | null {
  const link = input.links.find((candidate) => candidate.id === linkId && candidate.status === "active");
  if (link === undefined) return null;
  const endpoints = [link.source, link.destination].map((ref) => {
    if (ref.kind === "satellite") {
      const satellite = input.satellites.find((candidate) => candidate.id === ref.id);
      return { ref, name: satellite?.name ?? ref.id, capacity: satellite?.communicationCapacityMbps ?? 0 };
    }
    const station = input.groundStations.find((candidate) => candidate.id === ref.id);
    return { ref, name: station?.name ?? ref.id, capacity: station?.communicationCapacityMbps ?? 0 };
  });
  endpoints.sort(
    (left, right) =>
      left.capacity - right.capacity ||
      (left.ref.kind + left.ref.id).localeCompare(right.ref.kind + right.ref.id),
  );
  const target = endpoints[0];
  if (target === undefined) return null;
  const desiredAdded =
    link.unservedDemandMbps > F
      ? Math.max(100, Math.ceil((link.unservedDemandMbps * 1.25) / 100) * 100)
      : Math.max(100, Math.ceil((target.capacity * 0.25) / 100) * 100);
  return {
    node: {
      kind: "increase-capacity",
      node: target.ref,
      addedCapacityMbps: desiredAdded,
      newCapacityMbps: target.capacity + desiredAdded,
    },
  };
}

function buildCandidates(
  input: IntelligenceStateInput,
  dependencies: DependencyAnalysisResult,
  criticality: CriticalInfrastructureAssessment,
  vulnerabilities: VulnerabilityAssessment,
): Candidate[] {
  const candidates: Candidate[] = [];
  const seenSignatures = new Set<string>();
  const existingStationIds = new Set(input.groundStations.map((station) => station.id));
  const existingSatelliteIds = new Set(input.satellites.map((satellite) => satellite.id));
  const unixSeconds = absUnixSeconds(input);
  const budget = DEFAULT_INFRASTRUCTURE_BUDGET;
  const typicalStationCapacity = Math.max(
    DEFAULT_COVERAGE_FALLBACK_CAPACITY_MBPS,
    ...input.groundStations.filter((station) => isAvailableStatus(station.status)).map((station) => station.communicationCapacityMbps),
  );
  const typicalStationRange = Math.max(
    DEFAULT_STATION_RANGE_METERS,
    ...input.groundStations.map((station) => station.communicationRangeMeters),
  );

  const addCandidate = (candidate: Candidate): void => {
    const signature = `${candidate.action?.kind ?? "untested"}:${JSON.stringify(candidate.action ?? candidate.id)}`;
    if (seenSignatures.has(signature)) return;
    seenSignatures.add(signature);
    candidates.push(candidate);
  };

  const makeGroundStation = (
    idBase: string,
    name: string,
    latitudeRad: number,
    longitudeRad: number,
    region: string | undefined,
  ): GroundStation => {
    const id = uniqueId(idBase, existingStationIds);
    existingStationIds.add(id);
    return createConfiguredGroundStation(id, {
      name,
      latitudeRad,
      longitudeRad,
      altitudeMeters: 0,
      minimumElevationRad: (MIN_ELEVATION_DEG * Math.PI) / 180,
      communicationRangeMeters: typicalStationRange,
      communicationCapacityMbps: typicalStationCapacity,
      ...(region !== undefined ? { region } : {}),
    });
  };

  // 1. Capacity bottlenecks: capacity increase + demand reduction.
  const capacityVulns = vulnerabilities.vulnerabilities.filter((vuln) => vuln.category === "capacity");
  for (const vuln of capacityVulns.slice(0, 2)) {
    const linkId = vuln.affectedLinkIds[0];
    if (linkId === undefined) continue;
    const capacityCandidate = capacityIncreaseForLink(input, linkId);
    if (capacityCandidate !== null) {
      const { node, addedCapacityMbps, newCapacityMbps } = capacityCandidate.node;
      const targetName =
        node.kind === "satellite"
          ? input.satellites.find((satellite) => satellite.id === node.id)?.name ?? node.id
          : input.groundStations.find((station) => station.id === node.id)?.name ?? node.id;
      const modeledCost = nearest((addedCapacityMbps / 100) * budget.capacityUpgradeCostPer100Mbps, 2);
      addCandidate({
        id: `rec-capacity-${linkId}`,
        title: `Increase communication capacity at ${targetName}`,
        problem: vuln.name,
        evidence: vuln.evidence.slice(0, 3),
        proposedIntervention: `Increase the modeled communication capacity of ${targetName} (${node.kind}) by ${addedCapacityMbps} Mbps, from ${(newCapacityMbps - addedCapacityMbps).toFixed(0)} to ${newCapacityMbps.toFixed(0)} Mbps.`,
        tradeoffs: [
          `Estimated modeled cost: ${modeledCost} simulated relative cost units (${budget.capacityUpgradeCostPer100Mbps} per 100 Mbps in the Phase 5 budget model).`,
          "A link is limited by its smaller endpoint capacity. If the other endpoint is lower, raising this endpoint alone may not relieve the bottleneck; the isolated test checks the real result.",
        ],
        cost: {
          modeled: true,
          amount: modeledCost,
          unit: "simulated relative units",
          note: "Estimated with DEFAULT_INFRASTRUCTURE_BUDGET capacityUpgradeCostPer100Mbps; not a real price.",
        },
        action: { kind: "increase-capacity", node, addedCapacityMbps, newCapacityMbps },
        category: "capacity",
      });
    }
    const link = input.links.find((candidate) => candidate.id === linkId);
    if (link !== undefined) {
      const endpoints = [link.source, link.destination];
      const targetRef = endpoints[0];
      if (targetRef !== undefined) {
        const targetName =
          targetRef.kind === "satellite"
            ? input.satellites.find((satellite) => satellite.id === targetRef.id)?.name ?? targetRef.id
            : input.groundStations.find((station) => station.id === targetRef.id)?.name ?? targetRef.id;
        const currentDemand =
          input.demandByNodeKey?.[`${targetRef.kind}:${targetRef.id}`] ?? Math.max(link.offeredDemandMbps, 0);
        const newDemand = Math.max(0, Math.round(currentDemand * 0.75 * 10) / 10);
        addCandidate({
          id: `rec-demand-${linkId}-${targetRef.kind}-${targetRef.id}`,
          title: `Reduce modeled demand at ${targetName}`,
          problem: vuln.name,
          evidence: vuln.evidence.slice(0, 3),
          proposedIntervention: `Set an explicit modeled demand override at ${targetName} (${targetRef.kind}) from ${currentDemand.toFixed(1)} to ${newDemand.toFixed(1)} Mbps (25% reduction at this node).`,
          tradeoffs: [
            "This is a demand-management action, not new infrastructure; it reduces offered load at the node but cannot create connectivity or coverage.",
            "No deployment cost is modeled for demand management (0 simulated relative cost units).",
          ],
          cost: {
            modeled: true,
            amount: 0,
            unit: "simulated relative units",
            note: "Demand-management action; no capital cost is modeled.",
          },
          action: { kind: "reduce-demand", node: targetRef, newDemandMbps: newDemand },
          category: "capacity",
        });
      }
    }
  }

  // 2. Coverage weaknesses: add a ground station at a measured worst-covered point.
  for (const vuln of vulnerabilities.vulnerabilities.filter((entry) => entry.category === "geographic-coverage").slice(0, 2)) {
    const region = vuln.affectedRegions[0];
    if (region === undefined || region === "global") continue;
    const site = findCoverageSite(input, region, unixSeconds);
    const label = REGION_LABELS[region] ?? region;
    const station = makeGroundStation(
      `rec-gs-${region}`,
      `Proposed ${label} station`,
      site.latitudeRad,
      site.longitudeRad,
      label,
    );
    addCandidate({
      id: `rec-coverage-${region}`,
      title: `Add a ground station in ${label}`,
      problem: vuln.name,
      evidence: vuln.evidence.slice(0, 3),
      proposedIntervention: `Add simulated station "${station.name}" at ${(site.latitudeRad * 180 / Math.PI).toFixed(1)}°, ${(site.longitudeRad * 180 / Math.PI).toFixed(1)}° — the sampled point in ${label} with the highest-elevation operational satellite among currently uncovered sample points. Capacity ${station.communicationCapacityMbps} Mbps, minimum elevation ${MIN_ELEVATION_DEG}°.`,
      tradeoffs: [
        `Estimated modeled cost: ${budget.groundStationCost} simulated relative cost units (ground station).`,
        "A station only helps when operational satellites pass above its elevation mask and within range. Coverage at other sample points, other times, and actual ground access still need checking.",
        "The candidate site is an analytical sampling location, not a real site recommendation.",
      ],
      cost: {
        modeled: true,
        amount: budget.groundStationCost,
        unit: "simulated relative units",
        note: "Estimated with DEFAULT_INFRASTRUCTURE_BUDGET groundStationCost; not a real construction price.",
      },
      action: { kind: "add-ground-station", station },
      category: "geographic-coverage",
    });
    // Also emit an explicitly untested orbital-design suggestion for the same gap.
    addCandidate({
      id: `rec-orbit-untested-${region}`,
      title: `Consider revising orbital distribution over ${label}`,
      problem: vuln.name,
      evidence: vuln.evidence.slice(0, 2),
      proposedIntervention: `Evaluate an orbital-plane or phasing change to increase operational satellite pass time over ${label}. This is a design direction only; no specific orbit change is proposed or tested here.`,
      tradeoffs: [
        "Orbital changes affect coverage and passes everywhere, not just this region, and need a separate orbital analysis.",
        "Not tested in the isolated simulation; no improvement is claimed.",
      ],
      cost: {
        modeled: false,
        amount: null,
        unit: null,
        note: "Orbital redesign cost is not modeled by the current recommendation action set.",
      },
      action: null,
      category: "geographic-coverage",
      untestedReason: "No deterministic tested orbital-change action is implemented in this recommendation engine.",
      untestedExpectedImprovement: "Untested suggestion: a different orbital distribution could increase pass time over the region, but no improvement is claimed without a simulation test.",
    });
  }

  // 3. Ground-station dependence / insufficient redundancy / isolation / limited routes:
  //    add a ground station under a currently affected operational satellite.
  const stationCategories = new Set([
    "ground-station-dependence",
    "communication-redundancy",
    "isolation",
    "limited-alternative-routes",
  ]);
  const stationVulns = vulnerabilities.vulnerabilities
    .filter((vuln) => stationCategories.has(vuln.category))
    .sort((left, right) => left.id.localeCompare(right.id));
  for (const vuln of stationVulns.slice(0, 3)) {
    const site = stationSiteFromSatellites(input, vuln.affectedNodeKeys, unixSeconds);
    if (site.sourceSatelliteId === null) continue;
    const sourceName = input.satellites.find((satellite) => satellite.id === site.sourceSatelliteId)?.name ?? site.sourceSatelliteId;
    const station = makeGroundStation(
      "rec-gs-relay",
      `Proposed relay station near ${sourceName} footprint`,
      site.latitudeRad,
      site.longitudeRad,
      "Supplemental site",
    );
    addCandidate({
      id: `rec-ground-access-${vuln.id}`,
      title: `Add a ground station under ${sourceName}'s footprint`,
      problem: vuln.name,
      evidence: vuln.evidence.slice(0, 3),
      proposedIntervention: `Add simulated station "${station.name}" at the sub-satellite point of ${sourceName} (${(site.latitudeRad * 180 / Math.PI).toFixed(1)}°, ${(site.longitudeRad * 180 / Math.PI).toFixed(1)}°) to provide an additional modeled ground path while that satellite is visible. Capacity ${station.communicationCapacityMbps} Mbps.`,
      tradeoffs: [
        `Estimated modeled cost: ${budget.groundStationCost} simulated relative cost units (ground station).`,
        "This is an instantaneous snapshot test. The site is chosen under one satellite's current footprint, so it may help only that pass and may do nothing for other satellites or later times.",
        "Adding a station does not remove existing station dependence unless another route exists at the tested instant; the isolated test reports the actual result.",
      ],
      cost: {
        modeled: true,
        amount: budget.groundStationCost,
        unit: "simulated relative units",
        note: "Estimated with DEFAULT_INFRASTRUCTURE_BUDGET groundStationCost; not a real construction price.",
      },
      action: { kind: "add-ground-station", station },
      category: vuln.category,
    });
  }

  // 4. Critical/bridge/SPOF satellites: add a backup satellite in a modeled orbit.
  const satelliteCritical = criticality.nodes.find(
    (entry) =>
      entry.kind === "satellite" &&
      entry.operational &&
      (entry.singlePointOfFailure || entry.measures.removalScore >= 0.25),
  );
  const bridgeLink = criticality.links.find((entry) => entry.isBridge);
  const backupSource = satelliteCritical !== undefined
    ? input.satellites.find((satellite) => satellite.id === satelliteCritical.ref.id)
    : bridgeLink !== undefined
      ? input.satellites.find(
          (satellite) =>
            satellite.id === (bridgeLink.source.kind === "satellite" ? bridgeLink.source.id : bridgeLink.destination.id),
        )
      : undefined;
  if (backupSource !== undefined) {
    const newId = uniqueId("rec-sat-relay", existingSatelliteIds);
    existingSatelliteIds.add(newId);
    const definition: SatelliteDefinition = createConfiguredSatellite(newId, {
      name: `Proposed backup satellite for ${backupSource.name}`,
      category: backupSource.category,
      orbit: { ...backupSource.orbit },
      communicationRangeMeters: backupSource.communicationRangeMeters,
      communicationCapacityMbps: backupSource.communicationCapacityMbps,
      powerCapacityWh: backupSource.powerCapacityWh,
      powerConsumptionRateWatts: backupSource.powerConsumptionRateWatts,
      powerGenerationRateWatts: backupSource.powerGenerationRateWatts,
      operationalPowerThresholdWh: backupSource.operationalPowerThresholdWh,
    });
    const problem =
      bridgeLink !== undefined
        ? `Critical bridge link: ${bridgeLink.label}`
        : satelliteCritical !== undefined
          ? `Critical satellite: ${satelliteCritical.name}`
          : `Critical infrastructure: ${backupSource.name}`;
    const evidence =
      bridgeLink !== undefined
        ? bridgeLink.explanation.slice(0, 3)
        : satelliteCritical !== undefined
          ? satelliteCritical.explanation.slice(0, 3)
          : ["Criticality analysis identified this orbit's satellite as a high-consequence component."];
    addCandidate({
      id: `rec-satellite-${newId}`,
      title: `Add a backup satellite in ${backupSource.name}'s orbit`,
      problem,
      evidence,
      proposedIntervention: `Add simulated satellite "${definition.name}" in the same modeled orbital elements as ${backupSource.name} to duplicate that orbital slot's connectivity and capacity.`,
      tradeoffs: [
        `Estimated modeled cost: ${budget.satelliteCost} simulated relative cost units (satellite).`,
        "Duplicating an orbit does not create a new geometric path for disconnected regions; the isolated test checks whether this snapshot's connectivity or served demand actually improves.",
        "This is a backup-in-same-orbit action, not a general constellation redesign.",
      ],
      cost: {
        modeled: true,
        amount: budget.satelliteCost,
        unit: "simulated relative units",
        note: "Estimated with DEFAULT_INFRASTRUCTURE_BUDGET satelliteCost; not a real launch or manufacturing price.",
      },
      action: { kind: "add-satellite", satellite: definition },
      category: "criticality",
    });
  }

  // 5. Resource reserve vulnerability: untested power upgrade suggestion.
  const powerVuln = vulnerabilities.vulnerabilities.find((vuln) => vuln.category === "resource-reserves");
  if (powerVuln !== undefined) {
    addCandidate({
      id: "rec-power-reserves-untested",
      title: "Increase power generation or battery capacity for low-reserve satellites",
      problem: powerVuln.name,
      evidence: powerVuln.evidence.slice(0, 3),
      proposedIntervention:
        "Increase power generation, battery capacity, or reduce consumption for the affected satellites in the infrastructure controls. This recommendation does not choose specific numeric power upgrades and is not tested.",
      tradeoffs: [
        "Power upgrades affect mass, cost, and thermal design; those tradeoffs are not modeled here.",
        "Not tested in the isolated simulation; no improvement is claimed. Use the infrastructure editor and re-run a power scenario after editing.",
      ],
      cost: {
        modeled: false,
        amount: null,
        unit: null,
        note: "Power-hardware costs are not part of the modeled recommendation action set.",
      },
      action: null,
      category: "resource-reserves",
      untestedReason: "Power-hardware changes are not implemented as deterministic tested actions in this engine.",
      untestedExpectedImprovement: "Untested suggestion: more generation or storage could raise the power margin, but no improvement is claimed without an isolated test.",
    });
  }

  return candidates;
}

export function generateRecommendations(
  input: IntelligenceStateInput,
  dependencies?: DependencyAnalysisResult,
  criticality?: CriticalInfrastructureAssessment,
  vulnerabilities?: VulnerabilityAssessment,
  options: HypotheticalOptions & { maxRecommendations?: number; baseline?: HypotheticalStateEvaluation } = {},
): RecommendationEngineResult {
  const deps = dependencies ?? analyzeDependencies(input, { sampleStepDeg: 30 });
  const critical = criticality ?? assessCriticalInfrastructure(input, deps, options);
  const vuln = vulnerabilities ?? assessVulnerabilities(input, deps, critical, options);
  const maxRecommendations = Math.max(
    1,
    Math.min(12, Math.floor(options.maxRecommendations ?? DEFAULT_MAX_RECOMMENDATIONS)),
  );
  const candidates = buildCandidates(input, deps, critical, vuln);
  const testedCandidates = candidates.filter((candidate) => candidate.action !== null);
  const untestedCandidates = candidates.filter((candidate) => candidate.action === null);
  const baseline = options.baseline ?? evaluateHypotheticalState(input, options);
  const hypotheticalOptions: HypotheticalOptions = {
    interSatelliteLinksEnabled: options.interSatelliteLinksEnabled,
    coverageStepDeg: options.coverageStepDeg,
    coverageMinimumElevationDeg: options.coverageMinimumElevationDeg,
  };

  const recommendations: InfrastructureRecommendation[] = [];
  for (const candidate of testedCandidates.slice(0, maxRecommendations)) {
    const testResult =
      candidate.action === null
        ? null
        : evaluateRecommendationAction(input, candidate.action, {
            ...hypotheticalOptions,
            baseline,
          });
    const tested = testResult !== null && testResult.tested;
    const improved = testResult?.improved === true;
    recommendations.push({
      id: candidate.id,
      title: candidate.title,
      problem: candidate.problem,
      evidence: candidate.evidence,
      proposedIntervention: candidate.proposedIntervention,
      expectedImprovement:
        testResult === null
          ? "Not tested; no improvement is claimed."
          : tested
            ? testResult.reason ?? "Tested in an isolated copy; see the comparison result."
            : "Not tested; no improvement is claimed.",
      tradeoffs: candidate.tradeoffs,
      estimatedCost: candidate.cost,
      action: candidate.action,
      tested,
      status: !tested ? "untested" : improved ? "tested-improvement" : "tested-no-improvement",
      testResult,
      category: candidate.category,
    });
  }
  // Include untested suggestions (at most two) so tested and untested are clearly distinguished.
  for (const candidate of untestedCandidates.slice(0, 2)) {
    recommendations.push({
      id: candidate.id,
      title: candidate.title,
      problem: candidate.problem,
      evidence: candidate.evidence,
      proposedIntervention: candidate.proposedIntervention,
      expectedImprovement:
        candidate.untestedExpectedImprovement ??
        "Untested suggestion; no improvement is claimed without a simulation test.",
      tradeoffs: candidate.tradeoffs,
      estimatedCost: candidate.cost,
      action: null,
      tested: false,
      status: "untested",
      testResult: null,
      category: candidate.category,
    });
  }

  const statusOrder = { "tested-improvement": 0, "tested-no-improvement": 1, untested: 2 } as const;
  recommendations.sort((left, right) => {
    const statusDiff = statusOrder[left.status] - statusOrder[right.status];
    if (statusDiff !== 0) return statusDiff;
    const leftGain = left.testResult?.delta.resilienceScore ?? 0;
    const rightGain = right.testResult?.delta.resilienceScore ?? 0;
    const gainDiff = rightGain - leftGain;
    if (Math.abs(gainDiff) > F) return gainDiff;
    const servedDiff =
      (right.testResult?.delta.servedDemandMbps ?? 0) - (left.testResult?.delta.servedDemandMbps ?? 0);
    if (Math.abs(servedDiff) > F) return servedDiff;
    return left.id.localeCompare(right.id);
  });

  const testedCount = recommendations.filter((recommendation) => recommendation.tested).length;
  const untestedCount = recommendations.length - testedCount;
  return {
    recommendations,
    testedCount,
    untestedCount,
    baselineSimulatedTimeSeconds: baseline.simulatedTimeSeconds,
    limitations:
      "Each tested recommendation is evaluated only at the current simulated instant in an isolated copy with the simplified CONFLUX network/capacity/coverage models. A tested improvement is evidence for that snapshot, not a guarantee for other times, regions, or real deployments. Untested suggestions are labeled and never claim an improvement. Coverage uses the configured sampling grid. Costs are simulated relative units from the Phase 5 budget model, not prices.",
  };
}

// Re-export for convenience in tests that construct synthetic actions.
export type { Satellite };
