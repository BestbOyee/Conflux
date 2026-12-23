/**
 * Phase 7 advanced, multi-stage scenarios.
 *
 * Every scenario is data-driven and built on the existing engine, event
 * system, visibility/network/demand/power models, and scenario registry.
 * Scenario events are scheduled on simulated time. Consequences are never
 * scripted: they emerge from the real models and event processing.
 *
 * Models are simplified engineering approximations (documented in
 * docs/SIMULATION_MODELS.md):
 * - Space weather changes power/capacity multipliers and temporary degraded
 *   availability for selected satellites.
 * - Communication interference reduces link capacity or blocks selected links.
 * - Demand surge scales or adds offered demand for selected regions/nodes.
 * - Orbital congestion reports density-based indicators, not collision risk.
 */

import { degToRad, kmToMeters, normalizeAngleRad } from "@/lib/simulation/shared/units";
import { applyGroundStationChanges } from "@/lib/simulation/space/groundStations";
import { altitudeToOrbitalRadiusMeters } from "@/lib/simulation/space/orbitalMechanics";
import type { ScenarioScheduledEvent, SimulationEventPayloads, SimulationEventType } from "@/types/simulation";
import type {
  AdvancedScenarioDefinition,
  ScenarioBuildOptions,
  ScenarioDefinition,
} from "@/types/scenarios";
import type { GroundStation, SatelliteCategory, SatelliteDefinition } from "@/types/space";
import {
  DEFAULT_ORBITAL_CONGESTION_THRESHOLDS,
  DEFAULT_ORBITAL_CONGESTION_REGIONS,
} from "@/lib/simulation/environment/orbitalCongestion";
import { createGlobalGroundNetworkScenario } from "./globalGroundNetwork";

export const SOLAR_STORM_SCENARIO_ID = "advanced-solar-storm";
export const SOLAR_STORM_SCENARIO_NAME = "The Solar Storm";
export const COMMS_CRISIS_SCENARIO_ID = "advanced-comms-crisis";
export const COMMS_CRISIS_SCENARIO_NAME = "The Global Communications Crisis";
export const CONGESTED_ORBIT_SCENARIO_ID = "advanced-congested-orbit";
export const CONGESTED_ORBIT_SCENARIO_NAME = "The Congested Orbit";
export const COMPOUND_FAILURE_SCENARIO_ID = "advanced-compound-failure";
export const COMPOUND_FAILURE_SCENARIO_NAME = "The Compound Failure";
export const HIDDEN_BOTTLENECK_SCENARIO_ID = "advanced-hidden-bottleneck";
export const HIDDEN_BOTTLENECK_SCENARIO_NAME = "The Hidden Bottleneck";
/** The Tokyo gateway is the scenario's hidden single gateway at the start. */
export const HIDDEN_BOTTLENECK_STATION_ID = "gs-tokyo";

export const ADVANCED_SCENARIO_IDS: readonly string[] = [
  SOLAR_STORM_SCENARIO_ID,
  COMMS_CRISIS_SCENARIO_ID,
  CONGESTED_ORBIT_SCENARIO_ID,
  COMPOUND_FAILURE_SCENARIO_ID,
  HIDDEN_BOTTLENECK_SCENARIO_ID,
];

interface ScheduleEventInput<K extends SimulationEventType> {
  id: string;
  label: string;
  kind: ScenarioScheduledEvent["kind"];
  atSimSeconds?: number;
  afterEventId?: string;
  delaySeconds?: number;
  dependsOnEventIds?: string[];
  explanation?: string;
  type: K;
  payload: SimulationEventPayloads[K];
  description?: string;
}

function scheduled<K extends SimulationEventType>(
  input: ScheduleEventInput<K>,
): ScenarioScheduledEvent {
  const entry: Record<string, unknown> = {
    id: input.id,
    label: input.label,
    kind: input.kind,
    event: {
      type: input.type,
      payload: input.payload,
      ...(input.description !== undefined ? { description: input.description } : {}),
    },
  };
  if (input.atSimSeconds !== undefined) entry.atSimSeconds = input.atSimSeconds;
  if (input.afterEventId !== undefined) entry.afterEventId = input.afterEventId;
  if (input.delaySeconds !== undefined) entry.delaySeconds = input.delaySeconds;
  if (input.dependsOnEventIds !== undefined) entry.dependsOnEventIds = input.dependsOnEventIds;
  if (input.explanation !== undefined) entry.explanation = input.explanation;
  return entry as unknown as ScenarioScheduledEvent;
}

// ---------------------------------------------------------------------------
// Scenario 1 — The Solar Storm
// ---------------------------------------------------------------------------

export function createSolarStormScenario(): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  const affectedSatelliteIds = base.satellites.slice(0, 9).map((satellite) => satellite.id);
  const initialPower: Record<string, number> = {};
  for (const satellite of base.satellites) {
    initialPower[satellite.id] = 650;
  }
  const advanced: AdvancedScenarioDefinition = {
    whatIsHappening:
      "A distributed constellation is operating normally when a simplified space-weather event degrades nine satellites at once.",
    whyItMatters:
      "External environmental events can reduce power reserves and communication capacity across many satellites at the same time, without physically destroying any of them.",
    investigationPrompt:
      "Watch battery levels, degraded status, and link capacity while the event lasts. Then check how fast the network returns to normal after it ends.",
    successDescription:
      "All satellites return to operational status, ground connectivity recovers, and communication demand is served again after the event.",
    difficulty: "Starter",
    estimatedMinutes: 5,
    durationSimSeconds: 900,
    schedule: [
      scheduled({
        id: "solar-storm-onset",
        label: "Space-weather event begins",
        kind: "environment",
        atSimSeconds: 30,
        explanation:
          "Solar activity degrades nine selected satellites: lower power generation, higher consumption, and reduced communication capacity for 600 simulated seconds.",
        type: "SPACE_WEATHER_STARTED",
        payload: {
          effectId: "solar-storm-event",
          label: "Solar storm",
          durationSeconds: 600,
          affectedSatelliteIds,
          powerGenerationMultiplier: 0.2,
          powerConsumptionMultiplier: 2.0,
          communicationCapacityMultiplier: 0.55,
          degradeAvailability: true,
        },
      }),
    ],
    objectives: [
      {
        id: "recovered-degradation",
        label: "All satellites recovered from degradation",
        metric: "degradedSatellites",
        operator: "<=",
        threshold: 0,
        unit: "count",
        description: "No satellite remains in degraded status at scenario completion.",
      },
      {
        id: "operational-satellites",
        label: "Keep all satellites operational",
        metric: "operationalSatellites",
        operator: ">=",
        threshold: 12,
        unit: "count",
        description: "The constellation stays available at scenario completion.",
      },
      {
        id: "power-reserve",
        label: "Keep lowest battery reserve at or above 500 Wh",
        metric: "minimumSatellitePowerWh",
        operator: ">=",
        threshold: 500,
        unit: "Wh",
        description: "No satellite drops to its operational power threshold (500 Wh).",
      },
      {
        id: "ground-connectivity",
        label: "Maintain ground-connected satellites",
        metric: "groundReachableSatellites",
        operator: ">=",
        threshold: 2,
        unit: "count",
        description: "At least two satellites have a path to an operational station at completion.",
      },
      {
        id: "demand-served",
        label: "Serve communication demand",
        metric: "unservedDemandMbps",
        operator: "<=",
        threshold: 0,
        unit: "Mbps",
        description: "No unserved demand remains at scenario completion.",
      },
    ],
    failureConditions: [
      {
        id: "constellation-collapse",
        label: "Most satellites lost",
        metric: "operationalSatellites",
        operator: "<=",
        threshold: 4,
        unit: "count",
      },
    ],
    hints: [
      "Select a degraded satellite to watch its battery level and capacity.",
      "The event ends automatically after 600 simulated seconds. Use the timeline to see when it started and ended.",
      "If a battery falls below its threshold, restore power as an intervention.",
    ],
    modelAssumptions: [
      "Space weather is a simplified time-window multiplier model, not a physical propagation model.",
      "Affected satellites: 9 selected satellites. Power generation ×0.2, consumption ×2.0, communication capacity ×0.55.",
      "Temporary degradation is represented by the degraded status; permanent failures are separate offline states.",
      "Initial battery energy is set to 650 Wh for this scenario to make reserve depletion observable.",
    ],
    interventionsAllowed: [
      "Restore power to a depleted satellite.",
      "Restore a disabled satellite.",
      "Change satellite orbits or parameters.",
    ],
  };
  return {
    ...base,
    id: SOLAR_STORM_SCENARIO_ID,
    name: SOLAR_STORM_SCENARIO_NAME,
    description:
      "A simplified space-weather event degrades nine satellites at once, reducing power generation and communication capacity for a limited time. Observe degradation, reserve behaviour, and recovery.",
    objective:
      "Observe how an external environmental event degrades a distributed satellite network, and evaluate how quickly the network recovers.",
    completionCriteria: [
      "All degraded satellites return to operational status after the event ends.",
      "Satellites keep enough power reserve to avoid permanent outage.",
      "Ground connectivity and served demand return to normal.",
    ],
    concepts:
      "Environmental vulnerability, power reserves, infrastructure redundancy, and recovery behaviour. The space-weather model is a simplified engineering approximation.",
    investigationQuestions: [
      "Which satellites degrade, and which stay unaffected?",
      "How much battery reserve does each satellite lose during the event?",
      "Which links keep serving demand while capacity is reduced?",
      "How long after the event ends does the network return to its starting state?",
    ],
    initialSatellitePowerWhBySatelliteId: initialPower,
    advancedScenario: advanced,
  };
}

// ---------------------------------------------------------------------------
// Scenario 2 — The Global Communications Crisis
// ---------------------------------------------------------------------------

export function createCommsCrisisScenario(): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  const groundStations: GroundStation[] = base.groundStations.map((station) =>
    applyGroundStationChanges(station, { communicationCapacityMbps: 300 }),
  );
  const advanced: AdvancedScenarioDefinition = {
    whatIsHappening:
      "Demand rises across two regions, interference degrades links in two regions, and then a major ground station fails.",
    whyItMatters:
      "A communication crisis combines higher demand, reduced link capacity, and lost infrastructure. Each effect changes the same network at the same time.",
    investigationPrompt:
      "Track unserved demand, overloaded links, and lost ground access. Restore the disabled station or adjust demand, then compare the network before and after your intervention.",
    successDescription:
      "Restore the disabled ground station, keep substantial ground connectivity, and return overload and unserved demand to normal after the effects end.",
    difficulty: "Intermediate",
    estimatedMinutes: 8,
    durationSimSeconds: 300,
    schedule: [
      scheduled({
        id: "crisis-demand-surge",
        label: "Multi-region demand surge",
        kind: "environment",
        atSimSeconds: 30,
        explanation:
          "Offered demand on regional links is multiplied by 3 and gains 80 Mbps for 150 simulated seconds.",
        type: "DEMAND_SURGE_STARTED",
        payload: {
          effectId: "crisis-demand",
          label: "Multi-region demand surge",
          durationSeconds: 150,
          affectedRegions: [
            "North America",
            "South America",
            "Europe",
            "Africa",
            "Asia",
            "Oceania",
          ],
          affectedNodeKeys: [],
          allNodes: false,
          demandMultiplier: 3,
          addedDemandMbps: 80,
        },
      }),
      scheduled({
        id: "crisis-interference",
        label: "Communication interference",
        kind: "environment",
        atSimSeconds: 60,
        explanation:
          "Links touching Europe, Asia, and Oceania are degraded to 35% effective capacity for 120 simulated seconds.",
        type: "COMMUNICATION_INTERFERENCE_STARTED",
        payload: {
          effectId: "crisis-interference",
          label: "Regional link interference",
          durationSeconds: 120,
          affectedLinkIds: [],
          affectedGroundStationIds: [],
          affectedRegions: ["Europe", "Asia", "Oceania"],
          allLinks: false,
          capacityMultiplier: 0.35,
          unavailable: false,
        },
      }),
      scheduled({
        id: "crisis-station-outage",
        label: "Tokyo ground station fails",
        kind: "disruption",
        atSimSeconds: 90,
        dependsOnEventIds: ["crisis-interference"],
        explanation:
          "The Tokyo gateway is disabled by the scenario. Restore it from the station inspector or the interventions controls to meet the objectives.",
        type: "GROUND_STATION_DISABLED",
        payload: {
          groundStationId: "gs-tokyo",
          reason: "Major ground station failure during the communications crisis.",
        },
      }),
    ],
    objectives: [
      {
        id: "restore-station",
        label: "All six ground stations operational",
        metric: "operationalGroundStations",
        operator: ">=",
        threshold: 6,
        unit: "count",
        description: "The failed station is restored before scenario completion.",
      },
      {
        id: "ground-connectivity",
        label: "Keep at least two ground-connected satellites",
        metric: "groundReachableSatellites",
        operator: ">=",
        threshold: 2,
        unit: "count",
        description: "At least two satellites have an active ground path at completion.",
      },
      {
        id: "no-overload",
        label: "No overloaded links at completion",
        metric: "overloadedLinkCount",
        operator: "<=",
        threshold: 0,
        unit: "count",
      },
      {
        id: "no-unserved",
        label: "No unserved demand at completion",
        metric: "unservedDemandMbps",
        operator: "<=",
        threshold: 0,
        unit: "Mbps",
      },
    ],
    failureConditions: [
      {
        id: "total-ground-loss",
        label: "No satellite can reach the ground",
        metric: "groundReachableSatellites",
        operator: "<=",
        threshold: 0,
        unit: "count",
      },
    ],
    hints: [
      "Select a link to see its capacity, utilization, and unserved demand.",
      "The station outage is a scenario disruption. Restoring the station is a user intervention and appears separately in the timeline.",
      "Interference and demand surge end automatically; the station stays offline until you restore it.",
    ],
    modelAssumptions: [
      "Ground stations start with 300 Mbps capacity so normal regional demand uses about 40% of a link.",
      "Demand surge multiplies existing offered demand on matching regional links by 3 and adds 80 Mbps.",
      "Interference reduces matching link capacity to 35%; it is not an RF propagation model.",
      "The Tokyo ground station failure is a real engine event; links are recalculated from current visibility.",
    ],
    interventionsAllowed: [
      "Restore the disabled ground station.",
      "Adjust demand on a satellite or station.",
      "Change station capacity or add infrastructure.",
    ],
  };
  return {
    ...base,
    id: COMMS_CRISIS_SCENARIO_ID,
    name: COMMS_CRISIS_SCENARIO_NAME,
    description:
      "A regional demand surge, link interference, and a major ground station failure interact on the same live network. Investigate bottlenecks, restore infrastructure, and compare performance before and after intervention.",
    objective:
      "Investigate the interaction between communication demand, interference, and infrastructure failures, then restore service.",
    completionCriteria: [
      "Restore the failed major ground station.",
      "Keep enough ground-connected satellites to serve the network.",
      "Return overloaded links and unserved demand to normal.",
    ],
    concepts:
      "Communication capacity, network bottlenecks, infrastructure dependencies, resource allocation, and redundancy.",
    investigationQuestions: [
      "Which links become overloaded first when demand rises?",
      "How much unserved demand appears when interference reduces capacity?",
      "Which satellites lose ground access when the Tokyo station fails?",
      "Does restoring the station recover all lost connectivity?",
    ],
    groundStations,
    advancedScenario: advanced,
  };
}

// ---------------------------------------------------------------------------
// Scenario 3 — The Congested Orbit
// ---------------------------------------------------------------------------

export const CONGESTED_ORBIT_DEFAULT_OPTIONS = {
  satellitesPerPlane: 4,
  planeCount: 3,
  clusterSatellites: 16,
} as const;

const CONGESTION_PLANE_PROFILES: readonly {
  altitudeMeters: number;
  inclinationDeg: number;
  category: SatelliteCategory;
}[] = [
  { altitudeMeters: kmToMeters(600), inclinationDeg: 53, category: "communication" },
  { altitudeMeters: kmToMeters(850), inclinationDeg: 98, category: "earth-observation" },
  { altitudeMeters: kmToMeters(1_200), inclinationDeg: 28.5, category: "weather" },
  { altitudeMeters: kmToMeters(1_500), inclinationDeg: 65, category: "navigation" },
];

function buildOrbitSatellite(
  id: string,
  name: string,
  category: SatelliteCategory,
  epochUnixSeconds: number,
  altitudeMeters: number,
  inclinationDeg: number,
  raanDeg: number,
  meanAnomalyRad: number,
): SatelliteDefinition {
  return {
    id,
    name,
    category,
    orbit: {
      semiMajorAxisMeters: altitudeToOrbitalRadiusMeters(altitudeMeters),
      eccentricity: 0,
      inclinationRad: degToRad(inclinationDeg),
      raanRad: normalizeAngleRad(degToRad(raanDeg)),
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: normalizeAngleRad(meanAnomalyRad),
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

function validateCongestedOrbitOptions(options: ScenarioBuildOptions["congestedOrbit"]): {
  satellitesPerPlane: number;
  planeCount: number;
  clusterSatellites: number;
} {
  const merged = {
    satellitesPerPlane:
      options?.satellitesPerPlane ?? CONGESTED_ORBIT_DEFAULT_OPTIONS.satellitesPerPlane,
    planeCount: options?.planeCount ?? CONGESTED_ORBIT_DEFAULT_OPTIONS.planeCount,
    clusterSatellites:
      options?.clusterSatellites ?? CONGESTED_ORBIT_DEFAULT_OPTIONS.clusterSatellites,
  };
  const requireInteger = (value: number, min: number, max: number, label: string): void => {
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new RangeError(`${label} must be an integer between ${min} and ${max}.`);
    }
  };
  requireInteger(merged.planeCount, 1, 6, "congestedOrbit.planeCount");
  requireInteger(merged.satellitesPerPlane, 1, 12, "congestedOrbit.satellitesPerPlane");
  requireInteger(merged.clusterSatellites, 0, 60, "congestedOrbit.clusterSatellites");
  return merged;
}

export function createCongestedOrbitScenario(options?: ScenarioBuildOptions): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  const epochUnixSeconds = base.satellites[0]?.orbit.epochUnixSeconds ?? 0;
  const config = validateCongestedOrbitOptions(options?.congestedOrbit);

  const satellites: SatelliteDefinition[] = [];
  let counter = 0;
  for (let planeIndex = 0; planeIndex < config.planeCount; planeIndex += 1) {
    const profile =
      CONGESTION_PLANE_PROFILES[planeIndex % CONGESTION_PLANE_PROFILES.length] ??
      CONGESTION_PLANE_PROFILES[0]!;
    const raanDeg = 15 + planeIndex * 55;
    for (let slot = 0; slot < config.satellitesPerPlane; slot += 1) {
      counter += 1;
      const label = counter.toString().padStart(3, "0");
      const meanAnomaly = (slot / config.satellitesPerPlane) * 2 * Math.PI + planeIndex * 0.25;
      satellites.push(
        buildOrbitSatellite(
          `cong-sat-${label}`,
          `ORBIT-${label}`,
          profile.category,
          epochUnixSeconds,
          profile.altitudeMeters,
          profile.inclinationDeg,
          raanDeg,
          meanAnomaly,
        ),
      );
    }
  }

  // Cluster population in one shared plane inside the 700–1,000 km shell.
  const clusterSatellites: SatelliteDefinition[] = [];
  for (let index = 0; index < config.clusterSatellites; index += 1) {
    const label = (index + 1).toString().padStart(3, "0");
    clusterSatellites.push(
      buildOrbitSatellite(
        `cong-cluster-${label}`,
        `CLUSTER-${label}`,
        "communication",
        epochUnixSeconds,
        kmToMeters(850),
        53,
        60,
        (index / Math.max(1, config.clusterSatellites)) * 2 * Math.PI,
      ),
    );
  }

  const schedule: ScenarioScheduledEvent[] = clusterSatellites.map((satellite, index) =>
    scheduled({
      id: `deploy-cluster-${(index + 1).toString().padStart(3, "0")}`,
      label: `Deploy ${satellite.name} into the 850 km cluster plane`,
      kind: "intervention",
      atSimSeconds: 30,
      explanation:
        "A new satellite joins the 850 km shell and the shared cluster plane. Congestion indicators update from the real constellation.",
      type: "SATELLITE_ADDED",
      payload: { satellite },
      description: `Population deployment added satellite ${satellite.name} to the 850 km cluster plane.`,
    }),
  );

  const congestion = {
    ...DEFAULT_ORBITAL_CONGESTION_THRESHOLDS,
    regions: DEFAULT_ORBITAL_CONGESTION_REGIONS,
  };

  const advanced: AdvancedScenarioDefinition = {
    whatIsHappening:
      "A multi-plane constellation grows when a dense cluster of satellites is deployed into one shared orbital plane and altitude shell.",
    whyItMatters:
      "Crowded orbital regions change distribution and design tradeoffs. Density indicators help compare arrangements, but they do not predict collisions.",
    investigationPrompt:
      "Watch the congestion indicators as the cluster is added. Then edit satellite orbits or remove satellites to reduce density while keeping the constellation useful.",
    successDescription:
      "Keep at least 24 satellites while holding the highest shell density at or below 0.09 satellites per billion km³ and at most one flagged region.",
    difficulty: "Intermediate",
    estimatedMinutes: 8,
    durationSimSeconds: 150,
    schedule,
    objectives: [
      {
        id: "keep-population",
        label: "Keep at least 24 satellites",
        metric: "satelliteCount",
        operator: ">=",
        threshold: 24,
        unit: "count",
      },
      {
        id: "limit-density",
        label: "Highest region density at or below 0.09 per billion km³",
        metric: "maxRegionDensityPerBillionKm3",
        operator: "<=",
        threshold: 0.09,
        unit: "density",
      },
      {
        id: "limit-congested-regions",
        label: "At most one flagged congested region",
        metric: "congestedRegionCount",
        operator: "<=",
        threshold: 1,
        unit: "count",
      },
      {
        id: "ground-connectivity",
        label: "Maintain ground-connected satellites",
        metric: "groundReachableSatelliteFraction",
        operator: ">=",
        threshold: 0.3,
        unit: "fraction",
      },
    ],
    failureConditions: [
      {
        id: "excessive-congestion",
        label: "Three or more regions flagged",
        metric: "congestedRegionCount",
        operator: ">=",
        threshold: 3,
        unit: "count",
      },
    ],
    hints: [
      "Open Layers and enable Congested orbital regions to see simplified altitude shells.",
      "Change thresholds in the congestion section to see how user-defined limits change the flags.",
      "Use the satellite inspector to edit altitude or RAAN, or Manage to remove satellites and compare distributions.",
    ],
    modelAssumptions: [
      "Regions are simplified altitude shells; density = satellite count / spherical-shell volume.",
      "Plane occupancy counts satellites sharing radius, inclination, and RAAN within a region.",
      "These indicators are not collision probability, conjunction predictions, or debris-risk estimates.",
      "Configurable populations: satellites per plane, plane count, and cluster size. Default: 4 × 3 planes + 16 cluster satellites.",
    ],
    congestion,
    interventionsAllowed: [
      "Modify satellite orbits (altitude, inclination, RAAN, phase).",
      "Add or remove satellites.",
      "Change congestion thresholds in the scenario panel.",
    ],
  };

  return {
    ...base,
    id: CONGESTED_ORBIT_SCENARIO_ID,
    name: CONGESTED_ORBIT_SCENARIO_NAME,
    description:
      "A multi-plane constellation gains a dense shared-plane cluster. Investigate orbital distribution, density-based congestion indicators, and constellation design tradeoffs. Not a collision-risk model.",
    objective:
      "Investigate how growing satellite populations change orbital density and how orbital configuration choices affect congestion indicators.",
    completionCriteria: [
      "Observe how the added cluster changes shell density and plane occupancy.",
      "Keep at least 24 satellites in the constellation.",
      "Reduce the highest region density to 0.09 per billion km³ or lower with at most one flagged region.",
    ],
    concepts:
      "Orbital geometry, constellation design, orbital distribution, and infrastructure planning. Congestion indicators are not collision predictions.",
    investigationQuestions: [
      "Which altitude shell and plane become most occupied?",
      "How does spreading satellites across shells change the density indicator?",
      "What happens to ground connectivity if you remove or move satellites?",
      "How do user-defined thresholds change which regions are flagged?",
    ],
    satellites,
    advancedScenario: advanced,
  };
}

// ---------------------------------------------------------------------------
// Scenario 4 — The Compound Failure
// ---------------------------------------------------------------------------

export const COMPOUND_FAILURE_STRATEGIC_SATELLITE_ID = "demo-sat-03";
export const COMPOUND_FAILURE_GROUND_STATION_ID = "gs-tokyo";

export function createCompoundFailureScenario(): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  const groundStations: GroundStation[] = base.groundStations.map((station) =>
    applyGroundStationChanges(station, { communicationCapacityMbps: 250 }),
  );

  const advanced: AdvancedScenarioDefinition = {
    whatIsHappening:
      "A functioning but thinly redundant 12-satellite network loses a strategic satellite, then a major ground station, while a demand surge loads the remaining links.",
    whyItMatters:
      "Compound disruptions interact: a failure that is survivable alone can combine with others to isolate infrastructure or overload the remaining paths.",
    investigationPrompt:
      "Watch which links and ground paths disappear after each event. Then restore or redesign infrastructure and compare final performance with the baseline.",
    successDescription:
      "Restore the lost satellite and station, keep at least six links active, and return unserved demand to normal.",
    difficulty: "Advanced",
    estimatedMinutes: 12,
    durationSimSeconds: 260,
    schedule: [
      scheduled({
        id: "compound-satellite-outage",
        label: "Strategic satellite disabled",
        kind: "disruption",
        atSimSeconds: 30,
        explanation:
          "A selected satellite is disabled by the scenario. Remaining satellites must carry its paths.",
        type: "SATELLITE_DISABLED",
        payload: {
          satelliteId: COMPOUND_FAILURE_STRATEGIC_SATELLITE_ID,
          reason: "Strategic satellite failure in the compound-failure scenario.",
        },
      }),
      scheduled({
        id: "compound-station-outage",
        label: "Ground station outage",
        kind: "disruption",
        atSimSeconds: 70,
        dependsOnEventIds: ["compound-satellite-outage"],
        explanation:
          "The Tokyo ground station goes offline while the satellite is still lost, removing an alternative ground path.",
        type: "GROUND_STATION_DISABLED",
        payload: {
          groundStationId: COMPOUND_FAILURE_GROUND_STATION_ID,
          reason: "Ground station outage during the compound failure.",
        },
      }),
      scheduled({
        id: "compound-demand-surge",
        label: "Network-wide demand surge",
        kind: "environment",
        atSimSeconds: 110,
        dependsOnEventIds: ["compound-station-outage"],
        explanation:
          "Offered demand on all active links is multiplied by 3 and gains 100 Mbps for 90 simulated seconds, loading the remaining links.",
        type: "DEMAND_SURGE_STARTED",
        payload: {
          effectId: "compound-demand",
          label: "Network demand surge",
          durationSeconds: 90,
          affectedRegions: [],
          affectedNodeKeys: [],
          allNodes: true,
          demandMultiplier: 3,
          addedDemandMbps: 100,
        },
      }),
    ],
    objectives: [
      {
        id: "restore-satellite",
        label: "All twelve satellites operational",
        metric: "operationalSatellites",
        operator: ">=",
        threshold: 12,
        unit: "count",
      },
      {
        id: "restore-ground-station",
        label: "All six ground stations operational",
        metric: "operationalGroundStations",
        operator: ">=",
        threshold: 6,
        unit: "count",
      },
      {
        id: "restore-links",
        label: "At least six active links at completion",
        metric: "activeLinks",
        operator: ">=",
        threshold: 6,
        unit: "count",
      },
      {
        id: "serve-demand",
        label: "No unserved demand at completion",
        metric: "unservedDemandMbps",
        operator: "<=",
        threshold: 0,
        unit: "Mbps",
      },
    ],
    failureConditions: [
      {
        id: "ground-isolation",
        label: "No satellite can reach the ground",
        metric: "groundReachableSatellites",
        operator: "<=",
        threshold: 0,
        unit: "count",
      },
    ],
    hints: [
      "Open the timeline to see the order of scenario events and your own interventions.",
      "Restoring the disabled satellite and ground station are real engine events, recorded with source User.",
      "Try increasing station capacity or adding a station to compare alternatives in Analysis.",
    ],
    modelAssumptions: [
      "The starting network has 12 satellites and 6 stations with 250 Mbps station capacity.",
      "Disable events are real engine events; all connectivity and capacity consequences come from the network model.",
      "Demand surge multiplies offered demand on active links by 3 and adds 100 Mbps for 90 simulated seconds.",
      "No dramatic collapse is forced; outcomes depend on orbital geometry, capacity, and your interventions.",
    ],
    interventionsAllowed: [
      "Restore the disabled satellite and ground station.",
      "Modify satellite orbits or station capacity.",
      "Add satellites, ground stations, or links through the existing editors.",
    ],
  };

  return {
    ...base,
    id: COMPOUND_FAILURE_SCENARIO_ID,
    name: COMPOUND_FAILURE_SCENARIO_NAME,
    description:
      "A thinly redundant 12-satellite, 6-station network loses a strategic satellite, then a major ground station, then absorbs a demand surge. Restore or redesign infrastructure and compare with the baseline.",
    objective:
      "Investigate how multiple disruptions combine, identify bottlenecks and disconnected infrastructure, and restore or redesign the network.",
    completionCriteria: [
      "Observe satellite loss, station outage, and demand surge in sequence.",
      "Identify disconnected components and overloaded infrastructure.",
      "Restore the lost satellite and ground station and return served demand to normal.",
    ],
    concepts:
      "Compound disruptions, network dependencies, failure propagation, bottleneck identification, and resilience engineering.",
    investigationQuestions: [
      "Which links disappear after the satellite failure, and which remain after the station outage?",
      "Which infrastructure becomes most critical after two failures?",
      "How much unserved demand appears during the surge?",
      "Does restoring both failures return performance to the baseline?",
    ],
    groundStations,
    advancedScenario: advanced,
  };
}


// ---------------------------------------------------------------------------
// Scenario 5 — The Hidden Bottleneck (Phase 8)
// ---------------------------------------------------------------------------

export function createHiddenBottleneckScenario(): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  const groundStations: GroundStation[] = base.groundStations.map((station) =>
    applyGroundStationChanges(station, { communicationCapacityMbps: 600 }),
  );
  const advanced: AdvancedScenarioDefinition = {
    whatIsHappening:
      "A 12-satellite, 6-station network is operational, but at the start only one gateway has an active path to satellites. That hidden single gateway carries the network's ground access.",
    whyItMatters:
      "A network can look redundant because infrastructure is online, while its actual active topology depends on one component. Stress testing can reveal the bottleneck before a disruption exposes it.",
    investigationPrompt:
      "Open Infrastructure Intelligence, inspect dependencies and criticality, and run stress tests. Identify the hidden gateway, intervene before T+00:01:30 (add a station, change orbit/capacity, or add infrastructure), then watch the predefined outage and compare the outcome with the baseline.",
    successDescription:
      "After the Tokyo outage, keep at least six stations operational, at least three ground-reachable satellites, at least seven active links, and no unserved demand at completion.",
    difficulty: "Advanced",
    estimatedMinutes: 12,
    durationSimSeconds: 210,
    schedule: [
      scheduled({
        id: "hidden-bottleneck-outage",
        label: "Hidden gateway fails: Tokyo ground station outage",
        kind: "disruption",
        atSimSeconds: 90,
        explanation:
          "The predefined disruption disables the Tokyo ground station at T+00:01:30. Its links are removed and the network recalculates connectivity. Any pre-disruption redundancy you added remains available.",
        type: "GROUND_STATION_DISABLED",
        payload: {
          groundStationId: HIDDEN_BOTTLENECK_STATION_ID,
          reason: "Predefined disruption: the hidden Tokyo gateway fails.",
        },
      }),
    ],
    objectives: [
      {
        id: "operational-ground-stations",
        label: "At least six ground stations operational after the outage",
        metric: "operationalGroundStations",
        operator: ">=",
        threshold: 6,
        unit: "count",
        description: "The failed station plus any added station must leave at least six operational stations at completion.",
      },
      {
        id: "ground-connectivity",
        label: "At least three ground-reachable satellites",
        metric: "groundReachableSatellites",
        operator: ">=",
        threshold: 3,
        unit: "count",
        description: "After the outage, at least three satellites still have a path to an operational station.",
      },
      {
        id: "active-links",
        label: "Keep at least seven active links",
        metric: "activeLinks",
        operator: ">=",
        threshold: 7,
        unit: "count",
        description: "The redesigned network keeps enough active connectivity after the outage.",
      },
      {
        id: "demand-served",
        label: "No unserved demand at completion",
        metric: "unservedDemandMbps",
        operator: "<=",
        threshold: 0,
        unit: "Mbps",
      },
    ],
    failureConditions: [
      {
        id: "network-ground-loss",
        label: "No satellite can reach the ground",
        metric: "groundReachableSatellites",
        operator: "<=",
        threshold: 0,
        unit: "count",
      },
    ],
    hints: [
      "Use the Infrastructure Intelligence workspace: check Dependency Explorer and Critical Infrastructure, then run Station removal stress tests.",
      "Stress testing shows which gateway failure removes the most ground access at the current simulated time. Use it to find the hidden bottleneck before the outage at T+00:01:30.",
      "Intervene before the outage: add a ground station under a dependent satellite's footprint, add a satellite, or modify station capacity/orbits. The Scenario panel lists all user interventions.",
      "The comparison in Scenario results uses actual engine metrics at completion; restoring Tokyo after the outage is allowed, but does not by itself add pre-disruption redundancy.",
    ],
    modelAssumptions: [
      "Starting network: 12 satellites, 6 stations (600 Mbps station capacity), inter-satellite links enabled as in the Global Ground Network.",
      "The hidden bottleneck is not scripted: it emerges from visibility and the active-link graph. At the scenario start, only the Tokyo gateway has active satellite-ground links.",
      "The outage at T+00:01:30 is a real engine GROUND_STATION_DISABLED event; all connectivity, capacity, coverage, and objective consequences are calculated by the existing models.",
      "Interventions are real engine events. The intelligence workspace's stress tests and recommendations run in isolated copies and never change the active scenario.",
    ],
    interventionsAllowed: [
      "Add a ground station, satellite, or other infrastructure through the existing editors.",
      "Modify ground-station capacity, location, or satellite orbits.",
      "Adjust node demand or restore failures after the disruption.",
    ],
  };

  return {
    ...base,
    id: HIDDEN_BOTTLENECK_SCENARIO_ID,
    name: HIDDEN_BOTTLENECK_SCENARIO_NAME,
    description:
      "An operational but imperfectly redundant network hides a single active gateway. Investigate dependencies, stress test failures, intervene before a predefined Tokyo outage, and compare the redesigned network with the original using real scenario metrics.",
    objective:
      "Identify and eliminate a hidden network bottleneck before a major disruption, then compare the redesigned network against the original using actual system metrics.",
    completionCriteria: [
      "Investigate dependencies and critical infrastructure in the Intelligence workspace.",
      "Stress test station and satellite removals to find the most consequential single failure.",
      "Make an infrastructure intervention before the T+00:01:30 Tokyo outage.",
      "At completion: at least six operational stations, three ground-reachable satellites, seven active links, and zero unserved demand.",
    ],
    concepts:
      "Infrastructure dependencies, criticality, single points of failure, hidden bottlenecks, stress testing, redundancy, scenario comparison, and evidence-based interventions.",
    investigationQuestions: [
      "Which gateway is the hidden bottleneck at the start, and which satellites depend on it?",
      "Which single station removal produces the largest loss of ground access in a stress test?",
      "Does adding a station or changing capacity/orbits improve the stressed outcome?",
      "How do the final metrics compare with the original baseline and with no intervention?",
    ],
    groundStations,
    advancedScenario: advanced,
  };
}

export function createAdvancedScenarioById(
  scenarioId: string,
  options?: ScenarioBuildOptions,
): ScenarioDefinition | null {
  switch (scenarioId) {
    case SOLAR_STORM_SCENARIO_ID:
      return createSolarStormScenario();
    case COMMS_CRISIS_SCENARIO_ID:
      return createCommsCrisisScenario();
    case CONGESTED_ORBIT_SCENARIO_ID:
      return createCongestedOrbitScenario(options);
    case COMPOUND_FAILURE_SCENARIO_ID:
      return createCompoundFailureScenario();
    case HIDDEN_BOTTLENECK_SCENARIO_ID:
      return createHiddenBottleneckScenario();
    default:
      return null;
  }
}
