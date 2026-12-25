/**
 * "The Global Ground Network" — the Phase 3 predefined network scenario.
 *
 * It uses the demonstration constellation (12 satellites in 3 orbital planes)
 * plus six simulated ground stations distributed across North America, South
 * America, Europe, Africa, Asia, and Oceania. The locations are documented
 * sample sites for simulation; they are not claims about real operating
 * facilities.
 *
 * Satellite-to-ground links are always evaluated. Inter-satellite links are
 * enabled for this scenario through the same configurable network model used by
 * the engine. Nothing here is specific to the visualization.
 */

import { degToRad, kmToMeters } from "@/lib/simulation/shared/units";
import { createConfiguredGroundStation, type GroundStationConfiguration } from "@/lib/simulation/space/groundStations";
import type { ScenarioDefinition } from "@/types/scenarios";
import type { GroundStation } from "@/types/space";
import { createDemonstrationScenario } from "./demonstrationConstellation";

export const GLOBAL_GROUND_NETWORK_SCENARIO_ID = "global-ground-network";
export const GLOBAL_GROUND_NETWORK_SCENARIO_NAME = "The Global Ground Network";
export const GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_ID = "global-ground-network-expanded";
export const GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_NAME = "Global Ground Network — Expanded";
export const GLOBAL_GROUND_NETWORK_EXPANDED_SATELLITE_RANGE_METERS = kmToMeters(8_500);

export const GLOBAL_GROUND_NETWORK_DESCRIPTION =
  "The 12-satellite AURORA constellation plus six simulated ground stations across six " +
  "geographic regions, with satellite-to-ground and inter-satellite links enabled. Watch " +
  "links appear and disappear as satellites pass over stations and cross the horizon.";

export const GLOBAL_GROUND_NETWORK_QUESTIONS: readonly string[] = [
  "Which satellites have the most ground station access?",
  "Which ground stations support the largest number of satellites?",
  "How does geographic station distribution affect connectivity?",
  "What happens when a satellite moves beyond the horizon?",
  "Which infrastructure nodes are most important to the network?",
];

interface GroundStationSample {
  id: string;
  name: string;
  region: string;
  country: string;
  latitudeDeg: number;
  longitudeDeg: number;
  altitudeMeters: number;
}

/**
 * Sample station sites. Coordinates are approximate published city/observatory
 * locations used only to distribute simulated assets across the globe.
 */
export const GLOBAL_GROUND_STATION_SAMPLES: readonly GroundStationSample[] = [
  {
    id: "gs-boulder",
    name: "Boulder",
    region: "North America",
    country: "United States",
    latitudeDeg: 40.015,
    longitudeDeg: -105.2705,
    altitudeMeters: 1_655,
  },
  {
    id: "gs-atacama",
    name: "Atacama",
    region: "South America",
    country: "Chile",
    latitudeDeg: -23.5,
    longitudeDeg: -68.2,
    altitudeMeters: 2_400,
  },
  {
    id: "gs-svalbard",
    name: "Svalbard",
    region: "Europe",
    country: "Norway",
    latitudeDeg: 78.2297,
    longitudeDeg: 15.4077,
    altitudeMeters: 500,
  },
  {
    id: "gs-nairobi",
    name: "Nairobi",
    region: "Africa",
    country: "Kenya",
    latitudeDeg: -1.2921,
    longitudeDeg: 36.8219,
    altitudeMeters: 1_795,
  },
  {
    id: "gs-tokyo",
    name: "Tokyo",
    region: "Asia",
    country: "Japan",
    latitudeDeg: 35.6762,
    longitudeDeg: 139.6503,
    altitudeMeters: 40,
  },
  {
    id: "gs-alice-springs",
    name: "Alice Springs",
    region: "Oceania",
    country: "Australia",
    latitudeDeg: -23.698,
    longitudeDeg: 133.8807,
    altitudeMeters: 545,
  },
];

export const GLOBAL_GROUND_STATION_MIN_ELEVATION_RAD = degToRad(10);
export const GLOBAL_GROUND_STATION_RANGE_METERS = kmToMeters(2_600);
export const GLOBAL_GROUND_STATION_CAPACITY_MBPS = 800;

function buildStation(sample: GroundStationSample): GroundStation {
  const configuration: GroundStationConfiguration = {
    name: sample.name,
    latitudeRad: degToRad(sample.latitudeDeg),
    longitudeRad: degToRad(sample.longitudeDeg),
    altitudeMeters: sample.altitudeMeters,
    minimumElevationRad: GLOBAL_GROUND_STATION_MIN_ELEVATION_RAD,
    communicationRangeMeters: GLOBAL_GROUND_STATION_RANGE_METERS,
    communicationCapacityMbps: GLOBAL_GROUND_STATION_CAPACITY_MBPS,
    region: sample.region,
    country: sample.country,
  };
  return createConfiguredGroundStation(sample.id, configuration);
}

/** Build the six initial ground stations. Returns fresh objects on each call. */
export function createGlobalGroundStations(): GroundStation[] {
  return GLOBAL_GROUND_STATION_SAMPLES.map(buildStation);
}

export function createGlobalGroundNetworkScenario(): ScenarioDefinition {
  const constellation = createDemonstrationScenario();
  return {
    id: GLOBAL_GROUND_NETWORK_SCENARIO_ID,
    name: GLOBAL_GROUND_NETWORK_SCENARIO_NAME,
    description: GLOBAL_GROUND_NETWORK_DESCRIPTION,
    seed: constellation.seed,
    satellites: constellation.satellites,
    groundStations: createGlobalGroundStations(),
    network: {
      interSatelliteLinksEnabled: true,
      networkUpdateIntervalSeconds: 1,
    },
    investigationQuestions: [...GLOBAL_GROUND_NETWORK_QUESTIONS],
  };
}

/**
 * Default launch view of The Global Ground Network. It uses the same 12
 * satellites and six stations, but gives satellites a longer inter-satellite
 * communication range so more links are active immediately. The base scenario
 * and every experiment or challenge built from it stay unchanged.
 */
export function createGlobalGroundNetworkExpandedScenario(): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  return {
    ...base,
    id: GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_ID,
    name: GLOBAL_GROUND_NETWORK_EXPANDED_SCENARIO_NAME,
    description:
      "The 12-satellite AURORA constellation plus six simulated ground stations across six " +
      "geographic regions. Satellites use an expanded 8,500 km inter-satellite range so more " +
      "links are active at launch.",
    satellites: base.satellites.map((satellite) => ({
      ...satellite,
      communicationRangeMeters: GLOBAL_GROUND_NETWORK_EXPANDED_SATELLITE_RANGE_METERS,
    })),
  };
}
