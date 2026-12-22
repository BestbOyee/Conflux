import { describe, expect, it } from "vitest";
import { compareConfigurations } from "@/lib/simulation/analysis/comparison";
import { cloneInfrastructureConfiguration } from "@/lib/simulation/analysis/configuration";
import { resolveResilienceWeights } from "@/lib/simulation/analysis/defaults";
import { calculateInfrastructureCost } from "@/lib/simulation/analysis/configuration";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import {
  buildOverheadSatelliteEngine,
  EPOCH,
  makeSatelliteDefinition,
  makeStation,
  orbitOverStationAtEpoch,
  stateOf,
} from "./phase4Fixtures";
import { makeOverheadConfiguration } from "./phase5Fixtures";
import { validateResilienceWeights } from "@/lib/simulation/analysis/defaults";

function twoSatelliteConfiguration() {
  const baseline = makeOverheadConfiguration();
  const improved = cloneInfrastructureConfiguration(baseline);
  improved.id = "improved";
  improved.name = "Improved configuration";
  improved.satellites.push(
    makeSatelliteDefinition("sat-two", {
      meanAnomalyAtEpochRad: orbitOverStationAtEpoch(baseline.groundStations[0]!, Math.PI),
    }),
  );
  improved.groundStations[0]!.communicationCapacityMbps = 1_000;
  improved.demandByNodeKey[nodeKey({ kind: "satellite", id: "sat-one" })] = 240;
  return { baseline, improved };
}

describe("scenario comparison", () => {
  it("evaluates two configurations at the same absolute times and conditions", () => {
    const { baseline, improved } = twoSatelliteConfiguration();
    const result = compareConfigurations(baseline, improved, {
      commonEpochUnixSeconds: EPOCH,
      evaluationTimesSeconds: [0, 600],
      disruptionTests: [
        { id: "disable-one", label: "Disable one satellite", kind: "disable-satellite", restore: true },
      ],
    });
    expect(result.equivalentConditions).toMatchObject({
      epochUnixSeconds: EPOCH,
      sameEpoch: true,
      sameTimes: true,
      sampleCount: 2,
    });
    expect(result.evaluationTimesSeconds).toEqual([0, 600]);
    expect(result.sampleSeries.map((sample) => sample.timeSeconds)).toEqual([0, 600]);
    expect(result.a.epochUnixSeconds).toBe(EPOCH);
    expect(result.b.epochUnixSeconds).toBe(EPOCH);
    expect(result.disruptionResults).toHaveLength(1);
    expect(result.disruptionResults[0]!.a.supported).toBe(true);
    expect(result.disruptionResults[0]!.b.supported).toBe(true);
  });

  it("forces a shared epoch when the source configurations have different epochs", () => {
    const { baseline, improved } = twoSatelliteConfiguration();
    improved.epochUnixSeconds = EPOCH + 86_400;
    const result = compareConfigurations(baseline, improved, {
      commonEpochUnixSeconds: EPOCH,
      evaluationTimesSeconds: [0],
      disruptionTests: [],
    });
    expect(result.equivalentConditions.sameEpoch).toBe(false);
    expect(result.a.epochUnixSeconds).toBe(EPOCH);
    expect(result.b.epochUnixSeconds).toBe(EPOCH);
    expect(result.sampleSeries[0]!.timeSeconds).toBe(0);
  });

  it("compares metrics and reports configuration differences", () => {
    const { baseline, improved } = twoSatelliteConfiguration();
    const result = compareConfigurations(baseline, improved, {
      commonEpochUnixSeconds: EPOCH,
      evaluationTimesSeconds: [0],
      disruptionTests: [],
    });
    const rows = new Map(result.rows.map((row) => [row.key, row]));
    expect(rows.get("totalSatellites")).toMatchObject({ a: 1, b: 2, delta: 1 });
    expect(rows.get("totalCost")!.delta).toBe(120);
    expect(rows.get("totalCost")!.a).toBe(calculateInfrastructureCost(baseline).totalCost);
    expect(rows.get("operationalCoverage")!.b!).toBeGreaterThan(rows.get("operationalCoverage")!.a!);
    expect(rows.get("resilienceScore")!.delta).not.toBeNull();
    expect(rows.get("averageAfterDisruptionScore")).toBeDefined();
    expect(result.differences.addedSatelliteIds).toEqual(["sat-two"]);
    expect(result.differences.removedSatelliteIds).toEqual([]);
    expect(result.differences.changedGroundStationIds).toEqual(["gs-one"]);
    expect(result.differences.capacityChanges).toContainEqual({
      nodeKey: "ground-station:gs-one",
      a: 800,
      b: 1_000,
    });
    expect(result.differences.demandChanges).toContainEqual({
      nodeKey: "satellite:sat-one",
      a: null,
      b: 240,
    });
    expect(result.differences.totalCostDelta).toBe(120);
  });

  it("handles missing comparison metrics without inventing zero deltas", () => {
    const noStations = makeOverheadConfiguration({ groundStations: [] });
    const withStation = makeOverheadConfiguration();
    const result = compareConfigurations(noStations, withStation, {
      evaluationTimesSeconds: [0],
      disruptionTests: [],
    });
    const rows = new Map(result.rows.map((row) => [row.key, row]));
    const disruption = rows.get("averageAfterDisruptionScore")!;
    expect(disruption.a).toBeNull();
    expect(disruption.b).toBeNull();
    expect(disruption.delta).toBeNull();
    // With no station there is no ground path, but the default link demand is
    // absent too, so demand served is not measurable for the first config.
    const demand = rows.get("allocatedDemandMbps")!;
    expect(demand.a).toBe(0);
  });

  it("produces repeatable disruption results for the same configurations", () => {
    const { baseline, improved } = twoSatelliteConfiguration();
    const options = {
      commonEpochUnixSeconds: EPOCH,
      evaluationTimesSeconds: [0],
      disruptionTests: [
        { id: "disable-one", label: "Disable one satellite", kind: "disable-satellite" as const, restore: true },
      ],
    };
    const first = compareConfigurations(baseline, improved, options);
    const second = compareConfigurations(baseline, improved, options);
    expect(second.disruptionResults).toEqual(first.disruptionResults);
    expect(second.rows).toEqual(first.rows);
  });

  it("does not mutate either input configuration", () => {
    const { baseline, improved } = twoSatelliteConfiguration();
    const snapshotA = JSON.stringify(baseline);
    const snapshotB = JSON.stringify(improved);
    compareConfigurations(baseline, improved, {
      evaluationTimesSeconds: [0],
      disruptionTests: [],
    });
    expect(JSON.stringify(baseline)).toBe(snapshotA);
    expect(JSON.stringify(improved)).toBe(snapshotB);
  });
});

describe("resilience weight helpers", () => {
  it("merges partial weights with equal defaults and validates sums", () => {
    const weights = resolveResilienceWeights({ coverage: 0.5 });
    expect(weights.coverage).toBe(0.5);
    expect(validateResilienceWeights(weights).valid).toBe(false);
    expect(
      validateResilienceWeights(
        resolveResilienceWeights({ coverage: 0.4, demandServed: 0.1 }),
      ).valid,
    ).toBe(true);
  });
});

describe("active simulation remains untouched by analysis", () => {
  it("does not change engine state when building comparison inputs", () => {
    const { engine } = buildOverheadSatelliteEngine();
    const before = JSON.stringify(stateOf(engine));
    const config = makeOverheadConfiguration({ groundStations: [makeStation()] });
    compareConfigurations(config, makeOverheadConfiguration(), {
      evaluationTimesSeconds: [0],
      disruptionTests: [],
    });
    expect(JSON.stringify(stateOf(engine))).toBe(before);
  });
});
