import { DEFAULT_INFRASTRUCTURE_BUDGET } from "@/lib/simulation/analysis/configuration";
import type { InfrastructureConfiguration } from "@/types/analysis";
import type { GroundStation, SatelliteDefinition } from "@/types/space";
import { EPOCH, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch } from "./phase4Fixtures";

export function makeOverheadConfiguration(overrides: {
  satellites?: SatelliteDefinition[];
  groundStations?: GroundStation[];
  budget?: Partial<InfrastructureConfiguration["budget"]>;
  demandByNodeKey?: Record<string, number>;
  interSatelliteLinksEnabled?: boolean;
  scenarioId?: string;
  name?: string;
  epochUnixSeconds?: number;
} = {}): InfrastructureConfiguration {
  const station = makeStation();
  return {
    id: overrides.scenarioId ?? "phase5-test",
    name: overrides.name ?? "Phase 5 test configuration",
    epochUnixSeconds: overrides.epochUnixSeconds ?? EPOCH,
    satellites:
      overrides.satellites ?? [
        makeSatelliteDefinition("sat-one", {
          meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station),
        }),
      ],
    groundStations: overrides.groundStations ?? [station],
    interSatelliteLinksEnabled: overrides.interSatelliteLinksEnabled ?? false,
    networkUpdateIntervalSeconds: 1,
    demandByNodeKey: { ...(overrides.demandByNodeKey ?? {}) },
    failedLinkIds: [],
    budget: { ...DEFAULT_INFRASTRUCTURE_BUDGET, ...(overrides.budget ?? {}) },
  };
}

export function makeSecondOverheadSatellite(id = "sat-two", station = makeStation()): SatelliteDefinition {
  return makeSatelliteDefinition(id, {
    meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, 0.01),
  });
}

/** Create a configuration with a station and N satellites spread near the station. */
export function makeVisibleConfiguration(
  options: { satelliteCount?: number; budget?: Partial<InfrastructureConfiguration["budget"]> } = {},
): InfrastructureConfiguration {
  const station = makeStation();
  const count = Math.max(1, options.satelliteCount ?? 1);
  const satellites = Array.from({ length: count }, (_, index) =>
    makeSatelliteDefinition(`sat-${String(index + 1).padStart(2, "0")}`, {
      meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, index * 0.05),
    }),
  );
  return makeOverheadConfiguration({
    satellites,
    groundStations: [station],
    budget: options.budget,
  });
}
