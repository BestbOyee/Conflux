import { describe, expect, it } from "vitest";
import {
  DEFAULT_RESILIENCE_WEIGHTS,
  calculateBaselinePerformanceRatio,
  calculateCommunicationCapacity,
  calculateGeographicCoverage,
  calculateInfrastructureAvailability,
  calculateNetworkConnectivity,
  calculateResilienceAssessmentAt,
  createCoverageSamplePoints,
  validateResilienceWeights,
} from "@/lib/simulation/analysis/resilience";
import { evaluateConfigurationAt } from "@/lib/simulation/analysis/evaluation";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { buildOverheadSatelliteEngine, makeStation, stateOf } from "./phase4Fixtures";
import { makeOverheadConfiguration, makeVisibleConfiguration } from "./phase5Fixtures";

describe("infrastructure availability", () => {
  it("calculates separate satellite, station, and overall availability", () => {
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent({
      id: "disable-1",
      type: "SATELLITE_DISABLED",
      occurredAtSimSeconds: 0,
      source: "user",
      payload: { satelliteId: "sat-one" },
    });
    const state = stateOf(engine);
    const availability = calculateInfrastructureAvailability(
      state.satellites,
      state.groundStations,
    );
    expect(availability).toMatchObject({
      totalSatellites: 1,
      operationalSatellites: 0,
      satelliteAvailabilityFraction: 0,
      totalGroundStations: 1,
      operationalGroundStations: 1,
      groundStationAvailabilityFraction: 1,
      totalNodes: 2,
      operationalNodes: 1,
      overallAvailabilityFraction: 0.5,
    });
  });

  it("returns null fractions for empty infrastructure sets instead of zero", () => {
    expect(calculateInfrastructureAvailability([], [])).toMatchObject({
      totalSatellites: 0,
      totalGroundStations: 0,
      satelliteAvailabilityFraction: null,
      groundStationAvailabilityFraction: null,
      overallAvailabilityFraction: null,
    });
  });
});

describe("network connectivity", () => {
  it("distinguishes operational satellites from ground-connected satellites", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const state = stateOf(engine);
    expect(calculateNetworkConnectivity(state.satellites, state.groundStations, state.links)).toMatchObject({
      operationalSatellites: 1,
      groundReachableOperationalSatellites: 1,
      groundConnectedSatelliteFraction: 1,
      connectedComponents: 1,
      isolatedNodes: 0,
      largestComponentSize: 2,
    });

    engine.dispatchEvent({
      id: "disable-1",
      type: "SATELLITE_DISABLED",
      occurredAtSimSeconds: 0,
      source: "user",
      payload: { satelliteId: "sat-one" },
    });
    const after = stateOf(engine);
    expect(calculateNetworkConnectivity(after.satellites, after.groundStations, after.links)).toMatchObject({
      operationalSatellites: 0,
      groundReachableOperationalSatellites: 0,
      groundConnectedSatelliteFraction: null,
      isolatedNodes: 2,
    });
  });
});

describe("communication capacity", () => {
  it("counts node capacity once and allocates shared endpoint capacity locally", () => {
    const config = makeVisibleConfiguration({ satelliteCount: 2 });
    const sample = evaluateConfigurationAt(config, 0);
    const capacity = calculateCommunicationCapacity(
      sample.state.satellites,
      sample.state.groundStations,
      sample.state.links,
      sample.state.metrics,
    );
    // Two 1,000 Mbps satellites + one 800 Mbps station = 2,800 Mbps of node capacity.
    expect(capacity.totalTheoreticalCapacityMbps).toBe(2_800);
    expect(capacity.availableCapacityMbps).toBe(2_800);
    expect(capacity.usedCapacityMbps).toBe(240);
    expect(capacity.remainingCapacityMbps).toBe(2_560);
    expect(capacity.servedDemandFraction).toBe(1);
    expect(capacity.overloadedLinks).toBe(0);
  });

  it("reports unserved demand and served fraction when demand exceeds capacity", () => {
    const config = makeOverheadConfiguration({
      demandByNodeKey: { [nodeKey({ kind: "satellite", id: "sat-one" })]: 2_000 },
    });
    const sample = evaluateConfigurationAt(config, 0);
    const capacity = calculateCommunicationCapacity(
      sample.state.satellites,
      sample.state.groundStations,
      sample.state.links,
      sample.state.metrics,
    );
    expect(capacity.usedCapacityMbps).toBe(800);
    expect(capacity.offeredDemandMbps).toBe(2_000);
    expect(capacity.unservedDemandMbps).toBe(1_200);
    expect(capacity.servedDemandFraction).toBeCloseTo(0.4, 6);
    expect(capacity.overloadedLinks).toBe(1);
    expect(capacity.overloadedNodes).toBeGreaterThanOrEqual(1);
  });
});

describe("geographic coverage", () => {
  it("creates deterministic global sample points with poles represented once", () => {
    const points = createCoverageSamplePoints({ samplingStepDeg: 30 });
    expect(points.length).toBe(62);
    expect(new Set(points.map((point) => point.id)).size).toBe(points.length);
    expect(points.filter((point) => Math.abs(point.latitudeRad) === Math.PI / 2)).toHaveLength(2);
  });

  it("supports region and custom target area sampling", () => {
    const europe = createCoverageSamplePoints({ region: "europe", samplingStepDeg: 15 });
    expect(europe.length).toBeGreaterThan(0);
    expect(europe.every((point) => point.region === "europe")).toBe(true);
    const custom = createCoverageSamplePoints({
      customBounds: { minLatitudeDeg: 10, maxLatitudeDeg: 20, minLongitudeDeg: 100, maxLongitudeDeg: 110 },
      samplingStepDeg: 5,
    });
    expect(custom.length).toBe(9);
    expect(custom.every((point) => point.region === "custom")).toBe(true);
  });

  it("separates geometric visibility, operational coverage, and ground network access", () => {
    const config = makeOverheadConfiguration();
    const before = evaluateConfigurationAt(config, 0);
    const globalCoverage = calculateGeographicCoverage({
      satellites: before.state.satellites,
      groundStations: before.state.groundStations,
      links: before.state.links,
      unixSeconds: before.unixSeconds,
    });
    expect(globalCoverage.sampleCount).toBeGreaterThan(200);
    expect(globalCoverage.geometricCoverageFraction).toBeGreaterThan(0);
    expect(globalCoverage.operationalCoverageFraction).toBeGreaterThan(0);
    expect(globalCoverage.groundNetworkAccessFraction).toBeGreaterThan(0);
    expect(globalCoverage.groundNetworkAccessFraction!).toBeLessThanOrEqual(
      globalCoverage.operationalCoverageFraction!,
    );

    // Disabled satellite remains geometrically above some points but covers nothing operationally.
    const { engine } = buildOverheadSatelliteEngine();
    engine.dispatchEvent({
      id: "disable-1",
      type: "SATELLITE_DISABLED",
      occurredAtSimSeconds: 0,
      source: "user",
      payload: { satelliteId: "sat-one" },
    });
    const state = stateOf(engine);
    const offlineCoverage = calculateGeographicCoverage({
      satellites: state.satellites,
      groundStations: state.groundStations,
      links: state.links,
      unixSeconds: state.epochUnixSeconds,
    });
    expect(offlineCoverage.geometricCoverageFraction!).toBeGreaterThan(0);
    expect(offlineCoverage.operationalCoverageFraction).toBe(0);
    expect(offlineCoverage.groundNetworkAccessFraction).toBe(0);
  });
});

describe("composite resilience score and baseline ratio", () => {
  it("calculates the weighted score and contributions from fresh metrics", () => {
    const config = makeVisibleConfiguration({ satelliteCount: 2 });
    const sample = evaluateConfigurationAt(config, 0);
    const assessment = sample.resilience;
    expect(assessment.weightValidation.valid).toBe(true);
    expect(assessment.score).not.toBeNull();
    const expected =
      100 *
      (DEFAULT_RESILIENCE_WEIGHTS.availability * assessment.components.availability! +
        DEFAULT_RESILIENCE_WEIGHTS.connectivity * assessment.components.connectivity! +
        DEFAULT_RESILIENCE_WEIGHTS.coverage * assessment.components.coverage! +
        DEFAULT_RESILIENCE_WEIGHTS.demandServed * assessment.components.demandServed!);
    expect(assessment.score).toBeCloseTo(expected, 8);
    const contributions = assessment.contributions.reduce(
      (sum, contribution) => sum + (contribution.contributionPoints ?? 0),
      0,
    );
    expect(contributions).toBeCloseTo(expected, 8);
  });

  it("validates that weights are finite, non-negative, and sum to one", () => {
    expect(validateResilienceWeights({ availability: 0.4, connectivity: 0.3, coverage: 0.2, demandServed: 0.1 }).valid).toBe(true);
    expect(validateResilienceWeights({ availability: 0.5, connectivity: 0.5, coverage: 0.5, demandServed: 0 }).valid).toBe(false);
    expect(validateResilienceWeights({ availability: -0.1, connectivity: 0.5, coverage: 0.3, demandServed: 0.3 }).valid).toBe(false);
    const config = makeVisibleConfiguration();
    const sample = evaluateConfigurationAt(config, 0, {
      weights: { availability: 0.5, connectivity: 0.5, coverage: 0.5, demandServed: 0 },
    });
    expect(sample.resilience.weightValidation.valid).toBe(false);
    expect(sample.resilience.score).toBeNull();
  });

  it("recomputes the score when weights change", () => {
    const config = makeOverheadConfiguration();
    const sample = evaluateConfigurationAt(config, 0);
    const even = sample.resilience;
    const coverageHeavy = calculateResilienceAssessmentAt(sample.state, sample.unixSeconds, {
      weights: { availability: 0.1, connectivity: 0.1, coverage: 0.7, demandServed: 0.1 },
    });
    expect(coverageHeavy.score).not.toBeNull();
    expect(coverageHeavy.score).not.toBeCloseTo(even.score!, 5);
    expect(coverageHeavy.contributions.find((entry) => entry.key === "coverage")?.weight).toBe(0.7);
  });

  it("reports missing components instead of substituting zero", () => {
    const config = makeOverheadConfiguration({
      satellites: [],
      groundStations: [makeStation()],
    });
    const sample = evaluateConfigurationAt(config, 0);
    expect(sample.resilience.score).toBeNull();
    expect(sample.resilience.missingComponents).toContain("connectivity");
    expect(sample.resilience.missingComponents).toContain("demandServed");
    expect(sample.resilience.components.coverage).toBe(0);
  });

  it("handles zero baseline performance without dividing by zero", () => {
    expect(calculateBaselinePerformanceRatio(0, 100)).toMatchObject({
      ratio: null,
      reason: expect.stringContaining("zero"),
    });
    expect(calculateBaselinePerformanceRatio(100, 50).ratio).toBe(0.5);
  });
});
