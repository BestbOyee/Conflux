import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS, EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { degToRad, kmToMeters, normalizeAngleRad } from "@/lib/simulation/shared/units";
import { gmstRadFromUnixSeconds } from "@/lib/simulation/space/coordinateTransforms";
import { createConfiguredGroundStation } from "@/lib/simulation/space/groundStations";
import {
  createSpaceInitialState,
  SpaceSimulationEngine,
  type SpaceSimulationEngineOptions,
} from "@/lib/simulation/space/SpaceSimulationEngine";
import type { GroundStation, SatelliteDefinition } from "@/types/space";
import type { SimulationState } from "@/types/simulation";

export const EPOCH = DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS;
export const R = EARTH_MEAN_RADIUS_METERS;

export function makeSatelliteDefinition(
  id: string,
  options: {
    orbitRadiusMeters?: number;
    meanAnomalyAtEpochRad?: number;
    rangeMeters?: number;
    capacityMbps?: number;
    powerCapacityWh?: number;
    powerConsumptionRateWatts?: number;
    powerGenerationRateWatts?: number;
    operationalPowerThresholdWh?: number;
  } = {},
): SatelliteDefinition {
  const orbitRadiusMeters = options.orbitRadiusMeters ?? R + kmToMeters(500);
  return {
    id,
    name: id.toUpperCase(),
    category: "communication",
    orbit: {
      semiMajorAxisMeters: orbitRadiusMeters,
      eccentricity: 0,
      inclinationRad: 0,
      raanRad: 0,
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: normalizeAngleRad(options.meanAnomalyAtEpochRad ?? 0),
      epochUnixSeconds: EPOCH,
    },
    communicationRangeMeters: options.rangeMeters ?? kmToMeters(5_000),
    communicationCapacityMbps: options.capacityMbps ?? 1_000,
    powerCapacityWh: options.powerCapacityWh ?? 5_000,
    powerConsumptionRateWatts: options.powerConsumptionRateWatts ?? 240,
    powerGenerationRateWatts: options.powerGenerationRateWatts ?? 150,
    operationalPowerThresholdWh: options.operationalPowerThresholdWh ?? 500,
  };
}

export function makeStation(
  overrides: {
    id?: string;
    name?: string;
    latitudeRad?: number;
    longitudeRad?: number;
    capacityMbps?: number;
    rangeMeters?: number;
  } = {},
): GroundStation {
  return createConfiguredGroundStation(overrides.id ?? "gs-one", {
    name: overrides.name ?? "Station One",
    latitudeRad: overrides.latitudeRad ?? 0,
    longitudeRad: overrides.longitudeRad ?? 0,
    altitudeMeters: 0,
    minimumElevationRad: degToRad(10),
    communicationRangeMeters: overrides.rangeMeters ?? kmToMeters(2_600),
    communicationCapacityMbps: overrides.capacityMbps ?? 800,
  });
}

export function orbitOverStationAtEpoch(station: GroundStation, offsetRad = 0): number {
  return normalizeAngleRad(
    gmstRadFromUnixSeconds(EPOCH) + station.longitudeRad + offsetRad,
  );
}

export function buildEngine(options: {
  satellites: SatelliteDefinition[];
  groundStations?: GroundStation[];
  engineOptions?: SpaceSimulationEngineOptions;
  demandByNodeKey?: Record<string, number>;
  failedLinkIds?: string[];
  scenarioId?: string;
}): { engine: SpaceSimulationEngine; initialState: SimulationState } {
  const config = createSimulationConfig({ scenarioId: options.scenarioId ?? "phase4-test" });
  const initialState = createSpaceInitialState(
    {
      id: options.scenarioId ?? "phase4-test",
      satellites: options.satellites,
      groundStations: options.groundStations ?? [],
      demandByNodeKey: options.demandByNodeKey,
      failedLinkIds: options.failedLinkIds,
    },
    config,
  );
  const engine = new SpaceSimulationEngine(options.engineOptions);
  engine.initialize(initialState);
  return { engine, initialState };
}

export function buildOverheadSatelliteEngine(options: {
  satelliteOverrides?: Parameters<typeof makeSatelliteDefinition>[1];
  stationCapacityMbps?: number;
  engineOptions?: SpaceSimulationEngineOptions;
  demandByNodeKey?: Record<string, number>;
} = {}): {
  engine: SpaceSimulationEngine;
  station: GroundStation;
  initialState: SimulationState;
} {
  const station = makeStation({ capacityMbps: options.stationCapacityMbps ?? 800 });
  const definition = makeSatelliteDefinition("sat-one", {
    meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station),
    ...options.satelliteOverrides,
  });
  const { engine, initialState } = buildEngine({
    satellites: [definition],
    groundStations: [station],
    engineOptions: options.engineOptions,
    demandByNodeKey: options.demandByNodeKey,
  });
  return { engine, station, initialState };
}

export function stateOf(engine: SpaceSimulationEngine): SimulationState {
  return engine.getState() as SimulationState;
}
