import { describe, expect, it } from "vitest";
import { evaluateConfigurationTimeSeries } from "@/lib/simulation/analysis/evaluation";
import { makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch } from "./phase4Fixtures";
import { makeOverheadConfiguration } from "./phase5Fixtures";
import type { InfrastructureConfiguration } from "@/types/analysis";

function geostationaryConfiguration(): InfrastructureConfiguration {
  const station = makeStation({ rangeMeters: 50_000_000 });
  return makeOverheadConfiguration({
    satellites: [
      makeSatelliteDefinition("geo-sat", {
        orbitRadiusMeters: 42_164_000,
        rangeMeters: 50_000_000,
        meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station),
      }),
    ],
    groundStations: [station],
  });
}

describe("multi-time resilience evaluation", () => {
  it("samples at regular interval boundaries including the window end", () => {
    const config = makeOverheadConfiguration();
    const result = evaluateConfigurationTimeSeries(config, {
      intervalSeconds: 1_000,
      sampleIntervalSeconds: 400,
    });
    expect(result.sampleCount).toBe(4);
    expect(result.samples.map((sample) => sample.simulationTimeSeconds)).toEqual([
      0, 400, 800, 1_000,
    ]);
    expect(result.intervalSeconds).toBe(1_000);
    expect(result.sampleIntervalSeconds).toBe(400);
  });

  it("calculates average and minimum metrics from the samples", () => {
    const config = makeOverheadConfiguration();
    const result = evaluateConfigurationTimeSeries(config, {
      intervalSeconds: 1_200,
      sampleIntervalSeconds: 300,
    });
    const coverage = result.samples.map(
      (sample) => sample.resilience.coverage.selected.selectedCoverageFraction!,
    );
    const ground = result.samples.map(
      (sample) => sample.resilience.connectivity.groundConnectedSatelliteFraction,
    );
    expect(result.averageGeographicCoverage).toBeCloseTo(
      coverage.reduce((sum, value) => sum + value, 0) / coverage.length,
      10,
    );
    expect(result.minimumGeographicCoverage).toBeCloseTo(Math.min(...coverage), 10);
    expect(result.averageNetworkConnectivity).not.toBeNull();
    expect(result.minimumNetworkConnectivity).not.toBeNull();
    expect(result.minimumNetworkConnectivity!).toBeLessThanOrEqual(
      result.averageNetworkConnectivity!,
    );
    expect(result.minimumGroundConnectedSatelliteFraction!).toBeLessThanOrEqual(
      result.averageGroundConnectedSatelliteFraction!,
    );
    expect(ground.length).toBe(5);
    expect(result.limitations).toContain("sampled");
  });

  it("calculates outage intervals and durations from sampled connectivity", () => {
    const config = makeOverheadConfiguration();
    const result = evaluateConfigurationTimeSeries(config, {
      intervalSeconds: 1_200,
      sampleIntervalSeconds: 300,
    });
    expect(result.totalOutageDurationSeconds).toBeGreaterThan(0);
    expect(result.maximumUninterruptedOutageSeconds).toBeGreaterThan(0);
    expect(result.maximumUninterruptedOutageSeconds).toBeLessThanOrEqual(
      result.totalOutageDurationSeconds,
    );
    expect(result.totalOutageDurationSeconds).toBeLessThanOrEqual(1_200);
    expect(result.outageIntervals.length).toBeGreaterThan(0);
    for (const interval of result.outageIntervals) {
      expect(interval.startSimulationSeconds).toBeGreaterThanOrEqual(0);
      expect(interval.endSimulationSeconds).toBeLessThanOrEqual(1_200);
      expect(interval.durationSeconds).toBeGreaterThan(0);
      expect(interval.durationSeconds).toBeCloseTo(
        interval.endSimulationSeconds - interval.startSimulationSeconds,
        9,
      );
    }
    expect(result.fullConnectivityFraction).not.toBeNull();
    expect(result.fullConnectivityFraction!).toBeLessThan(1);
  });

  it("reports full connectivity when every sampled point remains connected", () => {
    const config = geostationaryConfiguration();
    const result = evaluateConfigurationTimeSeries(config, {
      intervalSeconds: 3_600,
      sampleIntervalSeconds: 600,
    });
    expect(result.fullConnectivityFraction).toBe(1);
    expect(result.outageIntervals).toEqual([]);
    expect(result.totalOutageDurationSeconds).toBe(0);
    expect(result.maximumUninterruptedOutageSeconds).toBe(0);
    expect(result.minimumGroundConnectedSatelliteFraction).toBe(1);
  });

  it("returns deterministic results for identical inputs", () => {
    const config = makeOverheadConfiguration();
    const options = { intervalSeconds: 600, sampleIntervalSeconds: 200 };
    const first = evaluateConfigurationTimeSeries(config, options);
    const second = evaluateConfigurationTimeSeries(config, options);
    expect(second).toEqual(first);
    expect(first.deterministic).toBe(true);
  });

  it("rejects invalid observation windows and sampling intervals", () => {
    const config = makeOverheadConfiguration();
    expect(() =>
      evaluateConfigurationTimeSeries(config, { intervalSeconds: -1, sampleIntervalSeconds: 60 }),
    ).toThrow(RangeError);
    expect(() =>
      evaluateConfigurationTimeSeries(config, { intervalSeconds: 60, sampleIntervalSeconds: 0 }),
    ).toThrow(RangeError);
  });

  it("handles a zero-length window without inventing a full-connectivity fraction", () => {
    const config = makeOverheadConfiguration();
    const result = evaluateConfigurationTimeSeries(config, {
      intervalSeconds: 0,
      sampleIntervalSeconds: 60,
    });
    expect(result.sampleCount).toBe(1);
    expect(result.fullConnectivityFraction).toBeNull();
    expect(result.outageIntervals).toEqual([]);
  });
});
