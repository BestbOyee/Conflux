/**
 * Combined infrastructure intelligence report.
 *
 * Computes each pure analytical module from one simulation snapshot, reusing
 * the shared dependency/criticality/vulnerability objects across modules.
 * Callers that render frequently should use getCachedIntelligenceReport so an
 * unchanged state does not recompute expensive coverage and removal tests.
 * No React, Three.js, or Zustand imports belong in this module.
 */

import { evaluateGeographicCoveragePoints } from "@/lib/simulation/analysis/resilience";
import type {
  InfrastructureIntelligenceReport,
  IntelligenceAnalysisOptions,
  IntelligenceStateInput,
} from "@/types/intelligence";
import { analyzeDependencies } from "./dependencyAnalysis";
import { assessCriticalInfrastructure } from "./criticality";
import { assessVulnerabilities } from "./vulnerabilityAssessment";
import { analyzeTopology } from "./topologyAnalysis";
import { generateRecommendations } from "./recommendations";

const DEFAULT_COVERAGE_STEP_DEG = 30;

export function computeIntelligenceReport(
  input: IntelligenceStateInput,
  options: IntelligenceAnalysisOptions = {},
): InfrastructureIntelligenceReport {
  const coverageStepDeg = options.coverageStepDeg ?? DEFAULT_COVERAGE_STEP_DEG;
  const dependencyStepDeg = options.dependencySampleStepDeg ?? coverageStepDeg;
  const absoluteUnixSeconds = (input.epochUnixSeconds ?? 0) + (input.simulationTimeSeconds ?? 0);
  const dependencies = analyzeDependencies(input, {
    sampleStepDeg: dependencyStepDeg,
    minimumElevationDeg: options.coverageMinimumElevationDeg ?? 10,
  });
  const criticality = assessCriticalInfrastructure(input, dependencies, options);
  const vulnerabilities = assessVulnerabilities(input, dependencies, criticality, options);
  const topology = analyzeTopology(input, dependencies, criticality, vulnerabilities, options);
  const recommendations =
    options.includeRecommendations === false
      ? {
          recommendations: [],
          testedCount: 0,
          untestedCount: 0,
          baselineSimulatedTimeSeconds: input.simulationTimeSeconds ?? 0,
          limitations: "Recommendation testing was disabled for this report.",
        }
      : generateRecommendations(input, dependencies, criticality, vulnerabilities, {
          interSatelliteLinksEnabled: options.interSatelliteLinksEnabled,
          coverageStepDeg,
          coverageMinimumElevationDeg: options.coverageMinimumElevationDeg,
          maxRecommendations: options.maxRecommendations,
        });

  const coveragePoints = evaluateGeographicCoveragePoints({
    satellites: input.satellites,
    groundStations: input.groundStations,
    links: input.links,
    unixSeconds: absoluteUnixSeconds,
    options: {
      samplingStepDeg: coverageStepDeg,
      minimumElevationDeg: options.coverageMinimumElevationDeg ?? 10,
    },
  });

  return {
    generatedAtSimSeconds: input.simulationTimeSeconds ?? 0,
    scenarioId: options.scenarioId ?? null,
    dependencies,
    criticality,
    vulnerabilities,
    topology,
    recommendations,
    coverageWeaknessPoints: coveragePoints.map((point) => ({
      latitudeRad: point.latitudeRad,
      longitudeRad: point.longitudeRad,
      operational: point.operational,
      groundNetworkAccess: point.groundNetworkAccess,
    })),
    limitations:
      "Infrastructure Intelligence is a deterministic analysis of the simplified CONFLUX simulation snapshot. Criticality, severity, and recommendations are model findings, not real-world engineering predictions. Network geometry is evaluated at the current simulated instant; coverage uses a sampled grid; stress and recommendation tests use isolated copies and do not mutate the active simulation.",
  };
}

/**
 * Lightweight fingerprint of the state fields that affect the report. Rounded
 * satellite ECI coordinates (100 m) avoid recomputation when a render only
 * changes presentation state, while still recomputing when geometry or
 * operational inputs change.
 */
export function intelligenceCacheKey(
  input: IntelligenceStateInput,
  options: IntelligenceAnalysisOptions = {},
): string {
  const satellites = [...input.satellites]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((satellite) =>
      [
        satellite.id,
        satellite.status,
        satellite.currentPowerWh.toFixed(1),
        satellite.communicationCapacityMbps,
        satellite.orbit.semiMajorAxisMeters,
        satellite.orbit.inclinationRad.toFixed(5),
        satellite.positionEciMeters.x.toFixed(0),
        satellite.positionEciMeters.y.toFixed(0),
        satellite.positionEciMeters.z.toFixed(0),
      ].join(":"),
    )
    .join("|");
  const stations = [...input.groundStations]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((station) =>
      [
        station.id,
        station.status,
        station.latitudeRad.toFixed(6),
        station.longitudeRad.toFixed(6),
        station.communicationCapacityMbps,
        station.minimumElevationRad.toFixed(5),
        station.communicationRangeMeters,
        station.region ?? "",
      ].join(":"),
    )
    .join("|");
  const failures = [...(input.failedLinkIds ?? [])].sort().join(",");
  const demand = Object.entries(input.demandByNodeKey ?? {})
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join(",");
  const effects = (input.environmentalEffects ?? [])
    .map((effect) => JSON.stringify(effect))
    .sort()
    .join(";");
  const linkStates = [...(input.links ?? [])]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((link) => `${link.id}:${link.status}:${link.capacityMbps}:${link.unservedDemandMbps}`)
    .join("|");
  return [
    `t=${input.simulationTimeSeconds ?? 0}`,
    `e=${input.epochUnixSeconds ?? 0}`,
    `sat=${satellites}`,
    `gs=${stations}`,
    `fail=${failures}`,
    `dem=${demand}`,
    `fx=${effects}`,
    `lnk=${linkStates}`,
    `cov=${options.coverageStepDeg ?? DEFAULT_COVERAGE_STEP_DEG}`,
    `dep=${options.dependencySampleStepDeg ?? options.coverageStepDeg ?? DEFAULT_COVERAGE_STEP_DEG}`,
    `isl=${options.interSatelliteLinksEnabled ?? "infer"}`,
    `rec=${options.includeRecommendations !== false}:${options.maxRecommendations ?? 6}`,
    `sc=${options.scenarioId ?? ""}`,
  ].join("\u0001");
}

const CACHE_LIMIT = 4;
const reportCache = new Map<string, InfrastructureIntelligenceReport>();

/** Cached report for unchanged analytical inputs. Oldest entries are evicted. */
export function getCachedIntelligenceReport(
  input: IntelligenceStateInput,
  options: IntelligenceAnalysisOptions = {},
): InfrastructureIntelligenceReport {
  const key = intelligenceCacheKey(input, options);
  const cached = reportCache.get(key);
  if (cached !== undefined) {
    reportCache.delete(key);
    reportCache.set(key, cached);
    return cached;
  }
  const report = computeIntelligenceReport(input, options);
  reportCache.set(key, report);
  while (reportCache.size > CACHE_LIMIT) {
    const oldestKey = reportCache.keys().next().value;
    if (oldestKey === undefined) break;
    reportCache.delete(oldestKey);
  }
  return report;
}

export function clearIntelligenceCache(): void {
  reportCache.clear();
}
