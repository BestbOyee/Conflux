/**
 * Phase 5 experiment: "Design a Resilient Constellation".
 *
 * The user starts with a reduced constellation and a limited simulated
 * infrastructure budget. All metrics and recommendations come from the real
 * simulation, network, and disruption engines; the optimal answer is not
 * scripted.
 */

import { DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS } from "@/lib/simulation/shared/constants";
import { degToRad, kmToMeters } from "@/lib/simulation/shared/units";
import { createConfiguredGroundStation } from "@/lib/simulation/space/groundStations";
import { altitudeToOrbitalRadiusMeters } from "@/lib/simulation/space/orbitalMechanics";
import { configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import { createDefaultCandidateSet } from "@/lib/simulation/optimization/candidates";
import type { ScenarioDefinition } from "@/types/scenarios";
import type { GroundStation, SatelliteDefinition } from "@/types/space";
import type { OrbitalAdjustment } from "@/types/analysis";
import { createGlobalGroundNetworkScenario } from "./globalGroundNetwork";

export const RESILIENT_CONSTELLATION_EXPERIMENT_ID = "experiment-resilient-constellation";
export const RESILIENT_CONSTELLATION_EXPERIMENT_NAME =
  "Experiment D — Design a Resilient Constellation";

const EXPERIMENT_BASELINE_SATELLITE_IDS = [
  "demo-sat-05",
  "demo-sat-06",
  "demo-sat-07",
  "demo-sat-08",
  "demo-sat-09",
  "demo-sat-10",
  "demo-sat-11",
  "demo-sat-12",
];

const EXPERIMENT_BASELINE_STATION_IDS = ["gs-boulder", "gs-tokyo", "gs-nairobi", "gs-alice-springs"];

const CANDIDATE_STATION_SITES = [
  { id: "exp-gs-madrid", name: "Madrid Relay", region: "Europe", latitudeDeg: 40.4168, longitudeDeg: -3.7038 },
  { id: "exp-gs-saopaulo", name: "Sao Paulo Relay", region: "South America", latitudeDeg: -23.5505, longitudeDeg: -46.6333 },
  { id: "exp-gs-singapore", name: "Singapore Relay", region: "Asia", latitudeDeg: 1.3521, longitudeDeg: 103.8198 },
  { id: "exp-gs-sydney", name: "Sydney Relay", region: "Oceania", latitudeDeg: -33.8688, longitudeDeg: 151.2093 },
] as const;

function buildExperimentGroundStations(template: GroundStation): GroundStation[] {
  return CANDIDATE_STATION_SITES.map((site) =>
    createConfiguredGroundStation(site.id, {
      name: site.name,
      latitudeRad: degToRad(site.latitudeDeg),
      longitudeRad: degToRad(site.longitudeDeg),
      altitudeMeters: template.altitudeMeters,
      minimumElevationRad: template.minimumElevationRad,
      communicationRangeMeters: template.communicationRangeMeters,
      communicationCapacityMbps: template.communicationCapacityMbps,
      region: site.region,
    }),
  );
}

function buildCandidateSatellite(
  id: string,
  name: string,
  epochUnixSeconds: number,
  altitudeMeters: number,
  inclinationDeg: number,
  raanDeg: number,
  meanAnomalyDeg: number,
): SatelliteDefinition {
  return {
    id,
    name,
    category: "communication",
    orbit: {
      semiMajorAxisMeters: altitudeToOrbitalRadiusMeters(altitudeMeters),
      eccentricity: 0,
      inclinationRad: degToRad(inclinationDeg),
      raanRad: ((raanDeg % 360) * Math.PI) / 180,
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: ((meanAnomalyDeg % 360) * Math.PI) / 180,
      epochUnixSeconds,
    },
    communicationRangeMeters: kmToMeters(5_000),
    communicationCapacityMbps: 1_000,
    powerCapacityWh: 5_000,
    powerConsumptionRateWatts: 240,
    powerGenerationRateWatts: 150,
    operationalPowerThresholdWh: 500,
  };
}

export function createResilientConstellationExperiment(): ScenarioDefinition {
  const global = createGlobalGroundNetworkScenario();
  const satellites = global.satellites.filter((satellite) =>
    EXPERIMENT_BASELINE_SATELLITE_IDS.includes(satellite.id),
  );
  const groundStations = global.groundStations.filter((station) =>
    EXPERIMENT_BASELINE_STATION_IDS.includes(station.id),
  );
  const templateStation = groundStations[0];
  if (templateStation === undefined) {
    throw new Error("Experiment D requires at least one baseline ground station.");
  }
  const epochUnixSeconds =
    satellites[0]?.orbit.epochUnixSeconds ?? DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS;
  const candidateSatellites = [
    buildCandidateSatellite("exp-sat-01", "RESIL-01", epochUnixSeconds, kmToMeters(800), 53, 30, 0),
    buildCandidateSatellite("exp-sat-02", "RESIL-02", epochUnixSeconds, kmToMeters(1_200), 70, 90, 90),
    buildCandidateSatellite("exp-sat-03", "RESIL-03", epochUnixSeconds, kmToMeters(550), 98, 150, 180),
    buildCandidateSatellite("exp-sat-04", "RESIL-04", epochUnixSeconds, kmToMeters(1_400), 45, 210, 270),
  ];
  const candidateGroundStations = buildExperimentGroundStations(templateStation);

  const budget = {
    totalBudget: 1_400,
    satelliteCost: 100,
    groundStationCost: 60,
    capacityUpgradeCostPer100Mbps: 10,
    referenceSatelliteCapacityMbps: 1_000,
    referenceStationCapacityMbps: 800,
    maxSatellites: 12,
    maxGroundStations: 7,
  };
  const coverageTarget = 0.30;
  const groundConnectivityTarget = 0.36;
  const networkConnectivityTarget = 0.18;
  const disruptionPerformanceTarget = 55;

  const draftScenario: ScenarioDefinition = {
    ...global,
    id: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
    name: RESILIENT_CONSTELLATION_EXPERIMENT_NAME,
    description:
      "Design a more resilient constellation from a reduced 8-satellite, 4-station baseline. You have a limited simulated budget for added satellites, ground stations, and upgrades. Improve geographic coverage and ground connectivity while keeping performance after a satellite failure above the target.",
    seed: global.seed,
    satellites,
    groundStations,
    objective:
      "Improve geographic coverage and ground connectivity within the simulated budget while maintaining resilience after one satellite failure. Compare your design with the optimizer recommendation evaluated by the same simulation engine.",
    completionCriteria: [
      "Keep total simulated infrastructure cost within the 1,400 budget.",
      "Reach at least 30% minimum sampled operational geographic coverage over the observation window.",
      "Reach at least 36% average ground-connected operational satellites.",
      "Keep largest-component share at or above 18% across the observation window.",
      "Achieve at least 55 resilience score after the specified satellite-failure disruption.",
      "Compare your configuration with the optimizer recommendation under the same times and conditions.",
    ],
    concepts:
      "Resilience trade-offs: redundancy and coverage can improve by adding satellites or ground stations, but each asset has a simulated cost. The optimizer evaluates candidates with the actual orbital, visibility, network, and disruption models and returns a best-found heuristic recommendation, not a guaranteed global optimum.",
    investigationQuestions: [
      "Which single addition gives the largest coverage improvement per unit cost?",
      "Does another satellite or a new ground station improve resilience more?",
      "Is the most expensive configuration actually the most resilient under the same satellite failure?",
      "Which constraint is hardest to satisfy with the available budget?",
    ],
  };

  const baselineConfig = configurationFromScenario(draftScenario, { budget: { ...budget } });
  const defaultCandidates = createDefaultCandidateSet(baselineConfig, {
    includeOrbitAdjustments: false,
    includeCapacityUpgrades: false,
  });
  const candidateOrbitAdjustments: OrbitalAdjustment[] = [...satellites]
    .sort((left, right) => left.id.localeCompare(right.id))
    .slice(0, 3)
    .flatMap((satellite) => {
      const raanDeg = (satellite.orbit.raanRad * 180) / Math.PI;
      const inclinationDeg = (satellite.orbit.inclinationRad * 180) / Math.PI;
      return [
        {
          satelliteId: satellite.id,
          label: `${satellite.name}: rotate RAAN +30°`,
          raanDeg: raanDeg + 30,
        },
        {
          satelliteId: satellite.id,
          label: `${satellite.name}: change inclination +10°`,
          inclinationDeg: Math.min(180, inclinationDeg + 10),
        },
      ];
    });
  void defaultCandidates;

  return {
    ...draftScenario,
    resilienceExperiment: {
      scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
      startingConfigurationId: `${RESILIENT_CONSTELLATION_EXPERIMENT_ID}-start`,
      budget,
      constraints: {
        maxSatellites: 12,
        maxGroundStations: 7,
        minGeographicCoverage: coverageTarget,
        minNetworkConnectivity: networkConnectivityTarget,
        minPerformanceAfterDisruption: disruptionPerformanceTarget,
      },
      objective: "maximize-coverage",
      candidateSatellites,
      candidateGroundStations,
      candidateOrbitAdjustments,
      disruptionTests: [
        {
          id: "exp-resilient-single-satellite",
          label: "Disable one satellite",
          kind: "disable-satellite",
          restore: true,
        },
      ],
      targetCoverage: coverageTarget,
      targetGroundConnectivity: groundConnectivityTarget,
      completionCriteria: [
        "Keep total simulated infrastructure cost within the 1,400 budget.",
        "Reach at least 30% minimum sampled operational geographic coverage over the observation window.",
        "Reach at least 36% average ground-connected operational satellites.",
        "Keep largest-component share at or above 18% across the observation window.",
        "Achieve at least 55 resilience score after the specified satellite-failure disruption.",
        "Compare your configuration with the optimizer recommendation under the same times and conditions.",
      ],
      explanation:
        "Candidate additions are evaluated by adding them to the baseline and simulating the resulting network at the same times. The greedy optimizer chooses the best improving feasible change found, not a proven global optimum.",
    },
  };
}
