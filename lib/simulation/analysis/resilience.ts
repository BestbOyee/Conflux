/**
 * Formal resilience analysis (Phase 5).
 *
 * This module is pure TypeScript: no React, Next.js, Zustand, or Three.js.
 * It keeps four performance dimensions separate:
 *
 *   A. Infrastructure availability: operational nodes / all nodes.
 *   C. Network connectivity: share of operational satellites with an active
 *      path to an operational ground station.
 *   G. Geographic coverage: sampled Earth points covered under an explicit
 *      elevation, line-of-sight, and operational-status rule.
 *   B. Communication demand served: allocated demand / offered demand.
 *
 * Composite score (CONFLUX analytical metric, not a universal standard):
 *
 *   R = 100 × Σ wᵢ xᵢ, where xᵢ are availability, connectivity, coverage, and served demand
 *
 * All components are normalized from 0 to 1. Weights must be finite,
 * non-negative, and sum to 1 within 1e-6. If a component is not measurable the
 * score is null and the missing component is reported instead of using zero.
 */

import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { createCommunicationGraph } from "@/lib/simulation/network/networkModel";
import { evaluateGeodeticPointVisibility } from "@/lib/simulation/space/visibility";
import {
  DEFAULT_RESILIENCE_WEIGHTS,
  RESILIENCE_COMPONENT_LABELS,
  normalizeResilienceWeights,
  validateResilienceWeights,
} from "@/lib/simulation/analysis/defaults";
import type {
  BaselinePerformanceRatio,
  CommunicationCapacityMetrics,
  CoverageDefinition,
  CoverageOptions,
  CoverageRegionId,
  CoverageSamplePoint,
  GeographicBounds,
  GeographicCoverageMetrics,
  InfrastructureAvailabilityMetrics,
  NetworkConnectivityMetrics,
  ResilienceAssessment,
  ResilienceComponentContribution,
  ResilienceComponentKey,
  ResilienceWeights,
} from "@/types/analysis";
import type { CommunicationLink } from "@/types/network";
import type { GroundStation, Satellite } from "@/types/space";
import type { SimulationState } from "@/types/simulation";

const F = 1e-6;

export {
  DEFAULT_RESILIENCE_WEIGHTS,
  RESILIENCE_COMPONENT_LABELS,
  normalizeResilienceWeights,
  validateResilienceWeights,
};

export function isAvailableStatus(status: Satellite["status"]): boolean {
  return status === "operational" || status === "degraded";
}

export type ResilienceStateInput = Pick<
  SimulationState,
  "satellites" | "groundStations" | "links" | "metrics"
> &
  Partial<Pick<SimulationState, "epochUnixSeconds" | "simulationTimeSeconds">>;

interface RegionDefinition {
  bounds: GeographicBounds;
}

/** Coarse geographic regions used to select sample points. */
export const COVERAGE_REGIONS: Readonly<Record<CoverageRegionId, RegionDefinition>> = {
  global: { bounds: { minLatitudeDeg: -90, maxLatitudeDeg: 90, minLongitudeDeg: -180, maxLongitudeDeg: 180 } },
  "north-america": { bounds: { minLatitudeDeg: 15, maxLatitudeDeg: 75, minLongitudeDeg: -170, maxLongitudeDeg: -50 } },
  "south-america": { bounds: { minLatitudeDeg: -60, maxLatitudeDeg: 15, minLongitudeDeg: -85, maxLongitudeDeg: -30 } },
  europe: { bounds: { minLatitudeDeg: 35, maxLatitudeDeg: 72, minLongitudeDeg: -15, maxLongitudeDeg: 45 } },
  africa: { bounds: { minLatitudeDeg: -35, maxLatitudeDeg: 37, minLongitudeDeg: -20, maxLongitudeDeg: 55 } },
  asia: { bounds: { minLatitudeDeg: 5, maxLatitudeDeg: 75, minLongitudeDeg: 45, maxLongitudeDeg: 150 } },
  oceania: { bounds: { minLatitudeDeg: -50, maxLatitudeDeg: 0, minLongitudeDeg: 110, maxLongitudeDeg: 180 } },
  polar: { bounds: { minLatitudeDeg: 66.5, maxLatitudeDeg: 90, minLongitudeDeg: -180, maxLongitudeDeg: 180 } },
};

export const COVERAGE_REGION_IDS: readonly CoverageRegionId[] = Object.keys(
  COVERAGE_REGIONS,
) as CoverageRegionId[];

export const DEFAULT_COVERAGE_MINIMUM_ELEVATION_DEG = 10;
export const DEFAULT_COVERAGE_SAMPLING_STEP_DEG = 15;

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

export function calculateInfrastructureAvailability(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
): InfrastructureAvailabilityMetrics {
  const operationalSatellites = satellites.filter((satellite) =>
    isAvailableStatus(satellite.status),
  ).length;
  const operationalGroundStations = groundStations.filter((station) =>
    isAvailableStatus(station.status),
  ).length;
  const totalNodes = satellites.length + groundStations.length;
  const operationalNodes = operationalSatellites + operationalGroundStations;
  return {
    totalSatellites: satellites.length,
    operationalSatellites,
    satelliteAvailabilityFraction:
      satellites.length === 0 ? null : operationalSatellites / satellites.length,
    totalGroundStations: groundStations.length,
    operationalGroundStations,
    groundStationAvailabilityFraction:
      groundStations.length === 0 ? null : operationalGroundStations / groundStations.length,
    totalNodes,
    operationalNodes,
    overallAvailabilityFraction:
      totalNodes === 0 ? null : operationalNodes / totalNodes,
  };
}

// ---------------------------------------------------------------------------
// Connectivity
// ---------------------------------------------------------------------------

export function calculateNetworkConnectivity(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
): NetworkConnectivityMetrics {
  const graph = createCommunicationGraph(satellites, groundStations, links);
  const components = graph.getConnectedComponents();
  const largestComponentSize = components[0]?.size ?? 0;
  const totalNodes = satellites.length + groundStations.length;
  const isolatedNodes = components.filter((component) => component.size === 1).length;

  const operationalSatellites = satellites.filter((satellite) =>
    isAvailableStatus(satellite.status),
  );
  const operationalStationIds = new Set(
    groundStations
      .filter((station) => isAvailableStatus(station.status))
      .map((station) => station.id),
  );
  let groundReachableOperationalSatellites = 0;
  const reachableOperationalStationIds = new Set<string>();
  for (const satellite of operationalSatellites) {
    const reachable = graph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => operationalStationIds.has(stationId));
    if (reachable.length > 0) {
      groundReachableOperationalSatellites += 1;
      for (const stationId of reachable) {
        reachableOperationalStationIds.add(stationId);
      }
    }
  }

  return {
    connectedComponents: components.length,
    largestComponentSize,
    totalNodes,
    largestComponentFraction: totalNodes === 0 ? null : largestComponentSize / totalNodes,
    isolatedNodes,
    operationalSatellites: operationalSatellites.length,
    groundReachableOperationalSatellites,
    groundConnectedSatelliteFraction:
      operationalSatellites.length === 0
        ? null
        : groundReachableOperationalSatellites / operationalSatellites.length,
    operationalGroundStations: groundStations.filter((station) =>
      isAvailableStatus(station.status),
    ).length,
    reachableOperationalGroundStations: reachableOperationalStationIds.size,
    satellitesWithoutGroundConnection:
      satellites.length - groundReachableOperationalSatellites,
  };
}

// ---------------------------------------------------------------------------
// Communication capacity
// ---------------------------------------------------------------------------

/**
 * Capacity is counted by node, not by summing link capacities. That avoids
 * double-counting when several links share a constrained endpoint.
 * `usedCapacityMbps` is the engine's local link allocation total.
 */
export function calculateCommunicationCapacity(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
  links: readonly CommunicationLink[],
  metrics: SimulationState["metrics"],
): CommunicationCapacityMetrics {
  const totalTheoreticalCapacityMbps = [...satellites, ...groundStations].reduce(
    (sum, node) => sum + node.communicationCapacityMbps,
    0,
  );
  const availableCapacityMbps = [...satellites, ...groundStations].reduce(
    (sum, node) =>
      isAvailableStatus(node.status) ? sum + node.communicationCapacityMbps : sum,
    0,
  );
  const activeLinks = links.filter((link) => link.status === "active");
  const usedCapacityMbps = activeLinks.reduce(
    (sum, link) => sum + link.allocatedDemandMbps,
    0,
  );
  const unservedDemandMbps = metrics?.unservedDemandMbps ?? 0;
  const offeredDemandMbps = usedCapacityMbps + unservedDemandMbps;
  const servedDemandFraction =
    offeredDemandMbps > F ? usedCapacityMbps / offeredDemandMbps : null;
  const overloadedLinks =
    metrics?.overloadedLinkCount ??
    activeLinks.filter(
      (link) =>
        link.unservedDemandMbps > F || link.offeredDemandMbps > link.capacityMbps + F,
    ).length;
  const overloadedNodes = metrics?.overloadedNodeCount ?? 0;
  const averageLinkUtilization =
    activeLinks.length === 0
      ? 0
      : activeLinks.reduce((sum, link) => sum + link.utilization, 0) / activeLinks.length;

  return {
    totalTheoreticalCapacityMbps,
    availableCapacityMbps,
    usedCapacityMbps,
    remainingCapacityMbps: Math.max(0, availableCapacityMbps - usedCapacityMbps),
    offeredDemandMbps,
    unservedDemandMbps,
    servedDemandFraction,
    overloadedLinks,
    overloadedNodes,
    averageLinkUtilization,
  };
}

// ---------------------------------------------------------------------------
// Geographic coverage
// ---------------------------------------------------------------------------

function isInBounds(latitudeDeg: number, longitudeDeg: number, bounds: GeographicBounds): boolean {
  return (
    latitudeDeg >= bounds.minLatitudeDeg - F &&
    latitudeDeg <= bounds.maxLatitudeDeg + F &&
    longitudeDeg >= bounds.minLongitudeDeg - F &&
    longitudeDeg <= bounds.maxLongitudeDeg + F
  );
}

function pointId(latitudeDeg: number, longitudeDeg: number): string {
  return `pt-${latitudeDeg.toFixed(2)}-${longitudeDeg.toFixed(2)}`;
}

/**
 * Create deterministic geographic sample points. Global and region samples use
 * a latitude/longitude grid; poles are represented once. Custom bounds generate
 * a grid inside the target rectangle and always include at least one point.
 */
export function createCoverageSamplePoints(options: CoverageOptions = {}): CoverageSamplePoint[] {
  const step = options.samplingStepDeg ?? DEFAULT_COVERAGE_SAMPLING_STEP_DEG;
  const safeStep = Number.isFinite(step)
    ? Math.min(90, Math.max(1, step))
    : DEFAULT_COVERAGE_SAMPLING_STEP_DEG;
  const region = options.region ?? "global";
  const points: CoverageSamplePoint[] = [];

  const pushPoint = (
    latitudeDeg: number,
    longitudeDeg: number,
    label: CoverageRegionId | "custom",
  ): void => {
    const lat = Math.max(-90, Math.min(90, latitudeDeg));
    const lon = Math.max(-180, Math.min(180, longitudeDeg));
    points.push({
      id: pointId(lat, lon),
      latitudeRad: (lat * Math.PI) / 180,
      longitudeRad: (lon * Math.PI) / 180,
      region: label,
    });
  };

  if (options.customBounds !== undefined) {
    const bounds = options.customBounds;
    const minLat = Math.max(-90, Math.min(bounds.minLatitudeDeg, bounds.maxLatitudeDeg));
    const maxLat = Math.min(90, Math.max(bounds.minLatitudeDeg, bounds.maxLatitudeDeg));
    const minLon = Math.max(-180, Math.min(bounds.minLongitudeDeg, bounds.maxLongitudeDeg));
    const maxLon = Math.min(180, Math.max(bounds.minLongitudeDeg, bounds.maxLongitudeDeg));
    const latCount = Math.max(1, Math.floor((maxLat - minLat) / safeStep) + 1);
    const lonCount = Math.max(1, Math.floor((maxLon - minLon) / safeStep) + 1);
    for (let i = 0; i < latCount; i += 1) {
      const lat =
        latCount === 1 ? (minLat + maxLat) / 2 : minLat + (i * (maxLat - minLat)) / (latCount - 1);
      for (let j = 0; j < lonCount; j += 1) {
        const lon =
          lonCount === 1 ? (minLon + maxLon) / 2 : minLon + (j * (maxLon - minLon)) / (lonCount - 1);
        pushPoint(lat, lon, "custom");
      }
    }
    return points;
  }

  const bounds = COVERAGE_REGIONS[region]?.bounds ?? COVERAGE_REGIONS.global.bounds;
  for (let lat = -90; lat <= 90 + F; lat += safeStep) {
    const latitudeDeg = Math.round(lat * 1e6) / 1e6;
    if (Math.abs(Math.abs(latitudeDeg) - 90) <= F) {
      if (isInBounds(latitudeDeg, 0, bounds)) {
        pushPoint(latitudeDeg, 0, region);
      }
      continue;
    }
    for (let lon = -180; lon < 180 - F; lon += safeStep) {
      const longitudeDeg = Math.round(lon * 1e6) / 1e6;
      if (isInBounds(latitudeDeg, longitudeDeg, bounds)) {
        pushPoint(latitudeDeg, longitudeDeg, region);
      }
    }
  }
  return points;
}

export interface GeographicCoverageInput {
  satellites: readonly Satellite[];
  groundStations: readonly GroundStation[];
  links: readonly CommunicationLink[];
  unixSeconds: number;
  options?: CoverageOptions;
}

export interface CoveragePointAssessment {
  id: string;
  latitudeRad: number;
  longitudeRad: number;
  geometric: boolean;
  operational: boolean;
  groundNetworkAccess: boolean;
}

/**
 * Per-sample-point coverage results. Uses the same geometry, elevation, and
 * graph rules as calculateGeographicCoverage; used by the 3D coverage layer
 * and kept separate from aggregate scoring.
 */
export function evaluateGeographicCoveragePoints(
  input: GeographicCoverageInput,
): CoveragePointAssessment[] {
  const options = input.options ?? {};
  const minimumElevationDeg =
    options.minimumElevationDeg ?? DEFAULT_COVERAGE_MINIMUM_ELEVATION_DEG;
  const points = createCoverageSamplePoints(options);
  const minimumElevationRad = (minimumElevationDeg * Math.PI) / 180;
  const graph = createCommunicationGraph(input.satellites, input.groundStations, input.links);
  const operationalStationIds = new Set(
    input.groundStations
      .filter((station) => isAvailableStatus(station.status))
      .map((station) => station.id),
  );
  const groundReachableOperationalSatelliteIds = new Set<string>();
  for (const satellite of input.satellites) {
    if (!isAvailableStatus(satellite.status)) continue;
    const reachable = graph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => operationalStationIds.has(stationId));
    if (reachable.length > 0) groundReachableOperationalSatelliteIds.add(satellite.id);
  }
  return points.map((point) => {
    let geometric = false;
    let operational = false;
    let groundNetworkAccess = false;
    const pointGeodetic = {
      latitudeRad: point.latitudeRad,
      longitudeRad: point.longitudeRad,
      altitudeMeters: 0,
    };
    for (const satellite of input.satellites) {
      const visibility = evaluateGeodeticPointVisibility(
        pointGeodetic,
        satellite.positionEciMeters,
        input.unixSeconds,
        minimumElevationRad,
      );
      if (!visibility.visible) continue;
      geometric = true;
      if (isAvailableStatus(satellite.status)) {
        operational = true;
        if (groundReachableOperationalSatelliteIds.has(satellite.id)) {
          groundNetworkAccess = true;
        }
      }
      if (groundNetworkAccess) break;
    }
    return {
      id: point.id,
      latitudeRad: point.latitudeRad,
      longitudeRad: point.longitudeRad,
      geometric,
      operational,
      groundNetworkAccess,
    };
  });
}

/**
 * Calculate geographic coverage using explicit elevation and line-of-sight
 * geometry. Three definitions are reported separately for every sample point:
 *
 * - geometric: any satellite position above the minimum elevation with clear
 *   line of sight (offline satellites still count geometrically);
 * - operational: at least one operational satellite above the threshold;
 * - ground-network access: an operational, ground-reachable satellite is above
 *   the threshold.
 */
export function calculateGeographicCoverage(
  input: GeographicCoverageInput,
): GeographicCoverageMetrics {
  const options = input.options ?? {};
  const minimumElevationDeg =
    options.minimumElevationDeg ?? DEFAULT_COVERAGE_MINIMUM_ELEVATION_DEG;
  const samplingStepDeg = options.samplingStepDeg ?? DEFAULT_COVERAGE_SAMPLING_STEP_DEG;
  const definition: CoverageDefinition = options.definition ?? "operational-coverage";
  const region: CoverageRegionId | "custom" =
    options.customBounds !== undefined ? "custom" : (options.region ?? "global");
  const points = createCoverageSamplePoints(options);
  const minimumElevationRad = (minimumElevationDeg * Math.PI) / 180;

  const graph = createCommunicationGraph(input.satellites, input.groundStations, input.links);
  const operationalStationIds = new Set(
    input.groundStations
      .filter((station) => isAvailableStatus(station.status))
      .map((station) => station.id),
  );
  const groundReachableOperationalSatelliteIds = new Set<string>();
  for (const satellite of input.satellites) {
    if (!isAvailableStatus(satellite.status)) {
      continue;
    }
    const reachable = graph
      .getReachableGroundStationIds(satellite.id)
      .filter((stationId) => operationalStationIds.has(stationId));
    if (reachable.length > 0) {
      groundReachableOperationalSatelliteIds.add(satellite.id);
    }
  }

  let geometricCoveredPoints = 0;
  let operationalCoveredPoints = 0;
  let groundNetworkAccessPoints = 0;

  for (const point of points) {
    let geometric = false;
    let operational = false;
    let groundAccess = false;
    const pointGeodetic = {
      latitudeRad: point.latitudeRad,
      longitudeRad: point.longitudeRad,
      altitudeMeters: 0,
    };
    for (const satellite of input.satellites) {
      const visibility = evaluateGeodeticPointVisibility(
        pointGeodetic,
        satellite.positionEciMeters,
        input.unixSeconds,
        minimumElevationRad,
      );
      if (!visibility.visible) {
        continue;
      }
      geometric = true;
      if (isAvailableStatus(satellite.status)) {
        operational = true;
        if (groundReachableOperationalSatelliteIds.has(satellite.id)) {
          groundAccess = true;
        }
      }
      if (groundAccess) {
        break;
      }
    }
    if (geometric) geometricCoveredPoints += 1;
    if (operational) operationalCoveredPoints += 1;
    if (groundAccess) groundNetworkAccessPoints += 1;
  }

  const denominator = points.length;
  const geometricCoverageFraction =
    denominator === 0 ? null : geometricCoveredPoints / denominator;
  const operationalCoverageFraction =
    denominator === 0 ? null : operationalCoveredPoints / denominator;
  const groundNetworkAccessFraction =
    denominator === 0 ? null : groundNetworkAccessPoints / denominator;
  let selectedCoverageFraction: number | null;
  switch (definition) {
    case "geometric-visibility":
      selectedCoverageFraction = geometricCoverageFraction;
      break;
    case "ground-network-access":
      selectedCoverageFraction = groundNetworkAccessFraction;
      break;
    case "operational-coverage":
    default:
      selectedCoverageFraction = operationalCoverageFraction;
      break;
  }

  return {
    region,
    definition,
    sampleCount: denominator,
    minimumElevationDeg,
    samplingStepDeg,
    geometricCoveredPoints,
    operationalCoveredPoints,
    groundNetworkAccessPoints,
    geometricCoverageFraction,
    operationalCoverageFraction,
    groundNetworkAccessFraction,
    selectedCoverageFraction,
  };
}

// ---------------------------------------------------------------------------
// Composite score
// ---------------------------------------------------------------------------

function contributionFor(
  key: ResilienceComponentKey,
  value: number | null,
  weight: number,
): ResilienceComponentContribution {
  return {
    key,
    label: RESILIENCE_COMPONENT_LABELS[key],
    value,
    weight,
    weightedValue: value === null ? null : weight * value,
    contributionPoints: value === null ? null : 100 * weight * value,
  };
}

export interface ResilienceAssessmentOptions {
  weights?: ResilienceWeights;
  coverage?: CoverageOptions;
  /** Absolute simulated Unix time for coverage geometry. */
  unixSeconds?: number;
}

function assessAtUnixSeconds(
  state: ResilienceStateInput,
  unixSeconds: number,
  options: ResilienceAssessmentOptions,
): ResilienceAssessment {
  const weights = options.weights ?? DEFAULT_RESILIENCE_WEIGHTS;
  const weightValidation = validateResilienceWeights(weights);

  const availability = calculateInfrastructureAvailability(
    state.satellites,
    state.groundStations,
  );
  const connectivity = calculateNetworkConnectivity(
    state.satellites,
    state.groundStations,
    state.links,
  );
  const capacity = calculateCommunicationCapacity(
    state.satellites,
    state.groundStations,
    state.links,
    state.metrics,
  );

  const coverageOptions = options.coverage ?? {};
  const coverageGlobal = calculateGeographicCoverage({
    satellites: state.satellites,
    groundStations: state.groundStations,
    links: state.links,
    unixSeconds,
    options: {
      minimumElevationDeg: coverageOptions.minimumElevationDeg,
      samplingStepDeg: coverageOptions.samplingStepDeg,
      definition: coverageOptions.definition,
      region: "global",
    },
  });
  const coverageSelected = calculateGeographicCoverage({
    satellites: state.satellites,
    groundStations: state.groundStations,
    links: state.links,
    unixSeconds,
    options: coverageOptions,
  });

  const components: Record<ResilienceComponentKey, number | null> = {
    availability: availability.overallAvailabilityFraction,
    connectivity: connectivity.groundConnectedSatelliteFraction,
    coverage: coverageSelected.selectedCoverageFraction,
    demandServed: capacity.servedDemandFraction,
  };
  const missingComponents = (
    ["availability", "connectivity", "coverage", "demandServed"] as ResilienceComponentKey[]
  ).filter((key) => components[key] === null);

  const contributions = (
    ["availability", "connectivity", "coverage", "demandServed"] as const
  ).map((key) => contributionFor(key, components[key], weights[key]));

  const score =
    weightValidation.valid && missingComponents.length === 0
      ? 100 *
        (weights.availability * (components.availability ?? 0) +
          weights.connectivity * (components.connectivity ?? 0) +
          weights.coverage * (components.coverage ?? 0) +
          weights.demandServed * (components.demandServed ?? 0))
      : null;

  return {
    availability,
    connectivity,
    capacity,
    coverage: { global: coverageGlobal, selected: coverageSelected },
    components,
    weights,
    weightValidation,
    score,
    contributions,
    missingComponents,
    networkMetrics:
      state.metrics ?? {
        totalSatellites: state.satellites.length,
        totalGroundStations: state.groundStations.length,
        operationalSatellites: availability.operationalSatellites,
        operationalGroundStations: availability.operationalGroundStations,
        activeLinks: state.links.filter((link) => link.status === "active").length,
        failedLinks: state.links.filter((link) => link.status === "failed").length,
        satelliteGroundLinks: 0,
        interSatelliteLinks: 0,
        connectedComponents: connectivity.connectedComponents,
        isolatedNodes: connectivity.isolatedNodes,
        satellitesWithoutGroundConnection: connectivity.satellitesWithoutGroundConnection,
        groundReachableSatellites: connectivity.groundReachableOperationalSatellites,
        reachableOperationalGroundStations: connectivity.reachableOperationalGroundStations,
        averageSatelliteGroundVisibilityFraction: 0,
        networkDensity: 0,
        averageNodeDegree: 0,
        largestComponentSize: connectivity.largestComponentSize,
        averageLinkUtilization: capacity.averageLinkUtilization,
        availableLinkCapacityMbps: 0,
        totalAllocatedDemandMbps: capacity.usedCapacityMbps,
        unservedDemandMbps: capacity.unservedDemandMbps,
        overloadedLinkCount: capacity.overloadedLinks,
        overloadedNodeCount: capacity.overloadedNodes,
        degradedLinks: state.links.filter(
          (link) => link.status === "active" && link.degraded === true,
        ).length,
        temporarilyUnavailableLinks: state.links.filter(
          (link) => link.status === "failed" && link.failureKind === "temporary",
        ).length,
      },
  };
}

/**
 * Compute all resilience components from one consistent simulation snapshot.
 * The absolute time is taken from the snapshot's epoch + simulation time, or
 * from `options.unixSeconds` when the caller only has a partial snapshot.
 */
export function calculateResilienceAssessment(
  state: ResilienceStateInput,
  options: ResilienceAssessmentOptions = {},
): ResilienceAssessment {
  const unixSeconds =
    options.unixSeconds ??
    (state.epochUnixSeconds !== undefined && state.simulationTimeSeconds !== undefined
      ? state.epochUnixSeconds + state.simulationTimeSeconds
      : 0);
  return assessAtUnixSeconds(state, unixSeconds, options);
}

/** Same calculation with explicit absolute simulated Unix time. */
export function calculateResilienceAssessmentAt(
  state: ResilienceStateInput,
  unixSeconds: number,
  options: ResilienceAssessmentOptions = {},
): ResilienceAssessment {
  return assessAtUnixSeconds(state, unixSeconds, options);
}

// ---------------------------------------------------------------------------
// Baseline-relative performance
// ---------------------------------------------------------------------------

/**
 * Baseline-relative performance P = served demand after ÷ baseline served demand.
 * Served demand is allocated demand throughput in Mbps. If baseline served demand is zero the
 * ratio is undefined and returned as null with an explicit reason.
 */
export function calculateBaselinePerformanceRatio(
  baselineValueMbps: number,
  afterValueMbps: number,
): BaselinePerformanceRatio {
  const ratio = baselineValueMbps > F ? afterValueMbps / baselineValueMbps : null;
  return {
    measurement: "allocated-demand-mbps",
    baselineValueMbps,
    afterValueMbps,
    ratio,
    reason:
      baselineValueMbps > F
        ? null
        : "Baseline served throughput is zero, so the ratio is undefined.",
  };
}

export function calculateBaselinePerformanceRatioFromAssessments(
  baseline: ResilienceAssessment,
  after: ResilienceAssessment,
): BaselinePerformanceRatio {
  return calculateBaselinePerformanceRatio(
    baseline.capacity.usedCapacityMbps,
    after.capacity.usedCapacityMbps,
  );
}

/** Format a node key as a readable label when names are available. */
export function nodeLabelByKey(
  satellites: readonly Satellite[],
  groundStations: readonly GroundStation[],
): Map<string, string> {
  const names = new Map<string, string>();
  for (const satellite of satellites) {
    names.set(nodeKey({ kind: "satellite", id: satellite.id }), satellite.name);
  }
  for (const station of groundStations) {
    names.set(nodeKey({ kind: "ground-station", id: station.id }), station.name);
  }
  return names;
}
