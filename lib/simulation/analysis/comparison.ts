/**
 * Immutable scenario comparison (Phase 5).
 *
 * Both configurations are evaluated with the same absolute simulation times
 * (a shared epoch plus the same observation sample times). The same weights,
 * coverage options, and disruption test specifications are used for both.
 */

import {
  calculateInfrastructureCost,
  cloneInfrastructureConfiguration,
} from "@/lib/simulation/analysis/configuration";
import { evaluateConfigurationAtTimes } from "@/lib/simulation/analysis/evaluation";
import { runDisruptionTest } from "@/lib/simulation/analysis/disruptionTesting";
import { createDefaultDisruptionTests } from "@/lib/simulation/analysis/disruptionTesting";
import type {
  ComparisonMetricKey,
  ComparisonRow,
  ConfigurationDifference,
  DisruptionTestResult,
  DisruptionTestSpec,
  InfrastructureConfiguration,
  ResilienceAssessment,
  ResilienceWeights,
  ScenarioComparisonResult,
} from "@/types/analysis";
import type { CoverageOptions } from "@/types/analysis";
import type { GroundStation, SatelliteDefinition } from "@/types/space";
import { resolveResilienceWeights } from "@/lib/simulation/analysis/defaults";

export interface ScenarioComparisonOptions {
  /** Shared absolute epoch used for both configurations. */
  commonEpochUnixSeconds?: number;
  evaluationTimesSeconds?: number[];
  weights?: ResilienceWeights;
  coverage?: CoverageOptions;
  disruptionTests?: DisruptionTestSpec[];
}

function average(values: (number | null)[]): number | null {
  const valid = values.filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
  return valid.length === 0
    ? null
    : valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function withCommonEpoch(
  config: InfrastructureConfiguration,
  epochUnixSeconds: number,
): InfrastructureConfiguration {
  return cloneInfrastructureConfiguration({
    ...config,
    epochUnixSeconds,
  });
}

function satelliteFingerprint(satellite: SatelliteDefinition): string {
  const orbit = satellite.orbit;
  return JSON.stringify([
    orbit.semiMajorAxisMeters,
    orbit.eccentricity,
    orbit.inclinationRad,
    orbit.raanRad,
    orbit.argumentOfPeriapsisRad,
    orbit.meanAnomalyAtEpochRad,
    orbit.epochUnixSeconds,
    satellite.communicationRangeMeters,
    satellite.communicationCapacityMbps,
    satellite.powerCapacityWh,
    satellite.powerConsumptionRateWatts,
    satellite.powerGenerationRateWatts,
    satellite.operationalPowerThresholdWh,
    satellite.category,
    satellite.name,
  ]);
}

function stationFingerprint(station: GroundStation): string {
  return JSON.stringify([
    station.name,
    station.latitudeRad,
    station.longitudeRad,
    station.altitudeMeters,
    station.minimumElevationRad,
    station.communicationRangeMeters,
    station.communicationCapacityMbps,
    station.status,
    station.region ?? null,
    station.country ?? null,
  ]);
}

function computeDifferences(
  a: InfrastructureConfiguration,
  b: InfrastructureConfiguration,
): ConfigurationDifference {
  const aSatellites = new Map(a.satellites.map((satellite) => [satellite.id, satellite]));
  const bSatellites = new Map(b.satellites.map((satellite) => [satellite.id, satellite]));
  const addedSatelliteIds: string[] = [];
  const removedSatelliteIds: string[] = [];
  const changedSatelliteIds: string[] = [];
  for (const id of [...new Set([...aSatellites.keys(), ...bSatellites.keys()])].sort()) {
    const left = aSatellites.get(id);
    const right = bSatellites.get(id);
    if (left === undefined && right !== undefined) addedSatelliteIds.push(id);
    else if (left !== undefined && right === undefined) removedSatelliteIds.push(id);
    else if (
      left !== undefined &&
      right !== undefined &&
      satelliteFingerprint(left) !== satelliteFingerprint(right)
    ) {
      changedSatelliteIds.push(id);
    }
  }

  const aStations = new Map(a.groundStations.map((station) => [station.id, station]));
  const bStations = new Map(b.groundStations.map((station) => [station.id, station]));
  const addedGroundStationIds: string[] = [];
  const removedGroundStationIds: string[] = [];
  const changedGroundStationIds: string[] = [];
  for (const id of [...new Set([...aStations.keys(), ...bStations.keys()])].sort()) {
    const left = aStations.get(id);
    const right = bStations.get(id);
    if (left === undefined && right !== undefined) addedGroundStationIds.push(id);
    else if (left !== undefined && right === undefined) removedGroundStationIds.push(id);
    else if (
      left !== undefined &&
      right !== undefined &&
      stationFingerprint(left) !== stationFingerprint(right)
    ) {
      changedGroundStationIds.push(id);
    }
  }

  const demandKeys = [
    ...new Set([...Object.keys(a.demandByNodeKey), ...Object.keys(b.demandByNodeKey)]),
  ].sort();
  const demandChanges = demandKeys
    .map((nodeKey) => {
      const aValue = Object.prototype.hasOwnProperty.call(a.demandByNodeKey, nodeKey)
        ? (a.demandByNodeKey[nodeKey] ?? null)
        : null;
      const bValue = Object.prototype.hasOwnProperty.call(b.demandByNodeKey, nodeKey)
        ? (b.demandByNodeKey[nodeKey] ?? null)
        : null;
      return { nodeKey, a: aValue, b: bValue };
    })
    .filter((change) => change.a !== change.b);

  const capacityChanges: { nodeKey: string; a: number; b: number }[] = [];
  for (const satellite of a.satellites) {
    const other = bSatellites.get(satellite.id);
    if (
      other !== undefined &&
      other.communicationCapacityMbps !== satellite.communicationCapacityMbps
    ) {
      capacityChanges.push({
        nodeKey: `satellite:${satellite.id}`,
        a: satellite.communicationCapacityMbps,
        b: other.communicationCapacityMbps,
      });
    }
  }
  for (const station of a.groundStations) {
    const other = bStations.get(station.id);
    if (
      other !== undefined &&
      other.communicationCapacityMbps !== station.communicationCapacityMbps
    ) {
      capacityChanges.push({
        nodeKey: `ground-station:${station.id}`,
        a: station.communicationCapacityMbps,
        b: other.communicationCapacityMbps,
      });
    }
  }
  capacityChanges.sort((left, right) => left.nodeKey.localeCompare(right.nodeKey));

  return {
    addedSatelliteIds,
    removedSatelliteIds,
    changedSatelliteIds,
    addedGroundStationIds,
    removedGroundStationIds,
    changedGroundStationIds,
    demandChanges,
    capacityChanges,
    totalCostDelta:
      calculateInfrastructureCost(b).totalCost - calculateInfrastructureCost(a).totalCost,
  };
}

interface DimensionAverages {
  operationalCoverage: number | null;
  groundConnectedSatelliteFraction: number | null;
  activeLinks: number | null;
  connectedComponents: number | null;
  availableCapacityMbps: number | null;
  allocatedDemandMbps: number | null;
  unservedDemandMbps: number | null;
  resilienceScore: number | null;
}

function dimensionAverages(assessments: readonly ResilienceAssessment[]): DimensionAverages {
  return {
    operationalCoverage: average(
      assessments.map(
        (assessment) => assessment.coverage.selected.selectedCoverageFraction,
      ),
    ),
    groundConnectedSatelliteFraction: average(
      assessments.map(
        (assessment) => assessment.connectivity.groundConnectedSatelliteFraction,
      ),
    ),
    activeLinks: average(
      assessments.map((assessment) => assessment.networkMetrics.activeLinks),
    ),
    connectedComponents: average(
      assessments.map((assessment) => assessment.networkMetrics.connectedComponents),
    ),
    availableCapacityMbps: average(
      assessments.map((assessment) => assessment.capacity.availableCapacityMbps),
    ),
    allocatedDemandMbps: average(
      assessments.map((assessment) => assessment.capacity.usedCapacityMbps),
    ),
    unservedDemandMbps: average(
      assessments.map((assessment) => assessment.capacity.unservedDemandMbps),
    ),
    resilienceScore: average(assessments.map((assessment) => assessment.score)),
  };
}

function makeRow(
  key: ComparisonMetricKey,
  label: string,
  unit: ComparisonRow["unit"],
  direction: ComparisonRow["direction"],
  a: number | null,
  b: number | null,
): ComparisonRow {
  return {
    key,
    label,
    unit,
    direction,
    a,
    b,
    delta: a === null || b === null ? null : b - a,
  };
}

function averageAfterDisruption(results: readonly DisruptionTestResult[]): number | null {
  const scores = results
    .filter((result) => result.supported)
    .map((result) => result.after?.score ?? null)
    .filter((score): score is number => score !== null && Number.isFinite(score));
  return average(scores);
}

/**
 * Compare two immutable configurations under the same absolute epoch, sample
 * times, weights, coverage settings, and disruption test specifications.
 */
export function compareConfigurations(
  configurationA: InfrastructureConfiguration,
  configurationB: InfrastructureConfiguration,
  options: ScenarioComparisonOptions = {},
): ScenarioComparisonResult {
  const commonEpoch =
    options.commonEpochUnixSeconds ??
    configurationA.epochUnixSeconds ??
    configurationB.epochUnixSeconds;
  const a = withCommonEpoch(configurationA, commonEpoch);
  const b = withCommonEpoch(configurationB, commonEpoch);
  const times = (options.evaluationTimesSeconds ?? [0, 1_800, 3_600]).filter(
    (time) => Number.isFinite(time) && time >= 0,
  );
  const safeTimes = times.length > 0 ? [...new Set(times)].sort((x, y) => x - y) : [0];
  const weights = resolveResilienceWeights(options.weights);
  const resilienceOptions = { weights, coverage: options.coverage };

  const evaluatedA = evaluateConfigurationAtTimes(a, safeTimes, resilienceOptions);
  const evaluatedB = evaluateConfigurationAtTimes(b, safeTimes, resilienceOptions);
  const assessmentsA = evaluatedA.map((sample) => sample.resilience);
  const assessmentsB = evaluatedB.map((sample) => sample.resilience);
  const dimensionsA = dimensionAverages(assessmentsA);
  const dimensionsB = dimensionAverages(assessmentsB);
  const costA = calculateInfrastructureCost(a);
  const costB = calculateInfrastructureCost(b);
  const disruptionTests =
    options.disruptionTests ?? createDefaultDisruptionTests().slice(0, 3);
  const disruptionResults = disruptionTests.map((test) => {
    const resultA = runDisruptionTest(a, test, { ...resilienceOptions, startTimeSeconds: 0 });
    const resultB = runDisruptionTest(b, test, { ...resilienceOptions, startTimeSeconds: 0 });
    return { test, a: resultA, b: resultB };
  });
  const avgAfterA = averageAfterDisruption(disruptionResults.map((result) => result.a));
  const avgAfterB = averageAfterDisruption(disruptionResults.map((result) => result.b));

  const rows: ComparisonRow[] = [
    makeRow("totalSatellites", "Satellites", "count", "neutral", a.satellites.length, b.satellites.length),
    makeRow("totalGroundStations", "Ground stations", "count", "neutral", a.groundStations.length, b.groundStations.length),
    makeRow("totalCost", "Simulated total cost", "cost", "higher-worse", costA.totalCost, costB.totalCost),
    makeRow("operationalCoverage", "Average geographic coverage", "fraction", "higher-better", dimensionsA.operationalCoverage, dimensionsB.operationalCoverage),
    makeRow("groundConnectedSatelliteFraction", "Average ground-connected satellites", "fraction", "higher-better", dimensionsA.groundConnectedSatelliteFraction, dimensionsB.groundConnectedSatelliteFraction),
    makeRow("activeLinks", "Average active links", "count", "higher-better", dimensionsA.activeLinks, dimensionsB.activeLinks),
    makeRow("connectedComponents", "Average connected components", "count", "higher-worse", dimensionsA.connectedComponents, dimensionsB.connectedComponents),
    makeRow("availableCapacityMbps", "Average available capacity", "Mbps", "higher-better", dimensionsA.availableCapacityMbps, dimensionsB.availableCapacityMbps),
    makeRow("allocatedDemandMbps", "Average served demand", "Mbps", "higher-better", dimensionsA.allocatedDemandMbps, dimensionsB.allocatedDemandMbps),
    makeRow("unservedDemandMbps", "Average unserved demand", "Mbps", "higher-worse", dimensionsA.unservedDemandMbps, dimensionsB.unservedDemandMbps),
    makeRow("resilienceScore", "Average resilience score", "score", "higher-better", dimensionsA.resilienceScore, dimensionsB.resilienceScore),
    makeRow("averageAfterDisruptionScore", "Average post-disruption score", "score", "higher-better", avgAfterA, avgAfterB),
  ];

  const sameEpoch = configurationA.epochUnixSeconds === configurationB.epochUnixSeconds;
  const sampleSeries = evaluatedA.map((sampleA, index) => {
    const sampleB = evaluatedB[index];
    return {
      timeSeconds: sampleA.simulationTimeSeconds,
      a: sampleA.resilience,
      b: sampleB?.resilience ?? sampleA.resilience,
    };
  });

  return {
    a,
    b,
    evaluationTimesSeconds: safeTimes,
    equivalentConditions: {
      epochUnixSeconds: commonEpoch,
      sameEpoch,
      sameTimes: true,
      sampleCount: safeTimes.length,
    },
    rows,
    differences: computeDifferences(a, b),
    sampleSeries,
    disruptionResults,
    averageAfterDisruption: { a: avgAfterA, b: avgAfterB },
  };
}
