/**
 * Deterministic candidate generation for the Phase 5 optimizer.
 *
 * Candidate options are explicit, finite, and ordered. The optimizer never
 * invents random infrastructure configurations.
 */

import { MAX_GROUND_STATION_CAPACITY_MBPS } from "@/lib/simulation/shared/constants";
import { degToRad, kmToMeters, normalizeAngleRad } from "@/lib/simulation/shared/units";
import { createConfiguredGroundStation } from "@/lib/simulation/space/groundStations";
import { altitudeToOrbitalRadiusMeters, createConfiguredCircularOrbit, orbitalRadiusToAltitudeMeters } from "@/lib/simulation/space/orbitalMechanics";
import type {
  InfrastructureConfiguration,
  OptimizationAction,
  OptimizationCandidateSet,
  OptimizationSettings,
  OrbitalAdjustment,
  ResilienceWeights,
} from "@/types/analysis";
import type { GroundStation, SatelliteDefinition } from "@/types/space";
import type { NetworkNodeRef } from "@/types/network";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { DEFAULT_RESILIENCE_WEIGHTS } from "@/lib/simulation/analysis/defaults";
import { createDefaultDisruptionTests } from "@/lib/simulation/analysis/disruptionTesting";

function uniqueId(base: string, existingIds: Set<string>): string {
  if (!existingIds.has(base)) {
    existingIds.add(base);
    return base;
  }
  let suffix = 2;
  while (existingIds.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  const id = `${base}-${suffix}`;
  existingIds.add(id);
  return id;
}

function makeCandidateSatellite(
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
      raanRad: normalizeAngleRad(degToRad(raanDeg)),
      argumentOfPeriapsisRad: 0,
      meanAnomalyAtEpochRad: normalizeAngleRad(degToRad(meanAnomalyDeg)),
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

interface CandidateSite {
  name: string;
  region: string;
  latitudeDeg: number;
  longitudeDeg: number;
}

const CANDIDATE_SITES: readonly CandidateSite[] = [
  { name: "Madrid", region: "Europe", latitudeDeg: 40.4168, longitudeDeg: -3.7038 },
  { name: "Singapore", region: "Asia", latitudeDeg: 1.3521, longitudeDeg: 103.8198 },
  { name: "Lagos", region: "Africa", latitudeDeg: 6.5244, longitudeDeg: 3.3792 },
  { name: "Sydney", region: "Oceania", latitudeDeg: -33.8688, longitudeDeg: 151.2093 },
  { name: "Brasilia", region: "South America", latitudeDeg: -15.7939, longitudeDeg: -47.8828 },
  { name: "Anchorage", region: "North America", latitudeDeg: 61.2181, longitudeDeg: -149.9003 },
];

/** Generate a deterministic infrastructure candidate set for a baseline. */
export function createDefaultCandidateSet(
  baseline: InfrastructureConfiguration,
  options: { includeOrbitAdjustments?: boolean; includeCapacityUpgrades?: boolean } = {},
): OptimizationCandidateSet {
  const satelliteIds = new Set(baseline.satellites.map((satellite) => satellite.id));
  const stationIds = new Set(baseline.groundStations.map((station) => station.id));
  const existingNodeKeys = new Set<string>([
    ...baseline.satellites.map((satellite) => nodeKey({ kind: "satellite", id: satellite.id })),
    ...baseline.groundStations.map((station) => nodeKey({ kind: "ground-station", id: station.id })),
  ]);

  const satelliteTemplates = [
    [kmToMeters(800), 53, 30, 0],
    [kmToMeters(1_200), 70, 90, 90],
    [kmToMeters(550), 98, 150, 180],
    [kmToMeters(1_400), 45, 210, 270],
  ] as const;
  const satellites: SatelliteDefinition[] = satelliteTemplates.map((template, index) => {
    const id = uniqueId(`opt-sat-${String(index + 1).padStart(2, "0")}`, satelliteIds);
    return makeCandidateSatellite(
      id,
      `OPT-SAT-${String(index + 1).padStart(2, "0")}`,
      baseline.epochUnixSeconds,
      template[0],
      template[1],
      template[2],
      template[3],
    );
  });

  const templateStation = baseline.groundStations[0];
  const groundStations: GroundStation[] = CANDIDATE_SITES.map((site, index) => {
    const id = uniqueId(`opt-gs-${String(index + 1).padStart(2, "0")}`, stationIds);
    return createConfiguredGroundStation(id, {
      name: `OPT-${site.name}`,
      latitudeRad: degToRad(site.latitudeDeg),
      longitudeRad: degToRad(site.longitudeDeg),
      altitudeMeters: templateStation?.altitudeMeters ?? 0,
      minimumElevationRad: templateStation?.minimumElevationRad ?? degToRad(10),
      communicationRangeMeters: templateStation?.communicationRangeMeters ?? kmToMeters(2_600),
      communicationCapacityMbps: templateStation?.communicationCapacityMbps ?? 800,
      region: site.region,
    });
  });

  const orbitAdjustments: OrbitalAdjustment[] = [];
  if (options.includeOrbitAdjustments !== false) {
    const sortedSatellites = [...baseline.satellites]
      .sort((left, right) => left.id.localeCompare(right.id))
      .slice(0, 3);
    for (const satellite of sortedSatellites) {
      const raanDeg = (satellite.orbit.raanRad * 180) / Math.PI;
      const inclinationDeg = (satellite.orbit.inclinationRad * 180) / Math.PI;
      orbitAdjustments.push({
        satelliteId: satellite.id,
        label: `${satellite.name}: rotate RAAN +30°`,
        raanDeg: raanDeg + 30,
      });
      orbitAdjustments.push({
        satelliteId: satellite.id,
        label: `${satellite.name}: change inclination +10°`,
        inclinationDeg: Math.min(180, inclinationDeg + 10),
      });
    }
  }

  const capacityUpgrades: { node: NetworkNodeRef; addedCapacityMbps: number; label: string }[] = [];
  if (options.includeCapacityUpgrades !== false) {
    for (const satellite of baseline.satellites) {
      const key = nodeKey({ kind: "satellite", id: satellite.id });
      existingNodeKeys.add(key);
      if (satellite.communicationCapacityMbps < MAX_GROUND_STATION_CAPACITY_MBPS) {
        capacityUpgrades.push({
          node: { kind: "satellite", id: satellite.id },
          addedCapacityMbps: 200,
          label: `${satellite.name}: +200 Mbps satellite capacity`,
        });
      }
    }
    for (const station of baseline.groundStations) {
      const key = nodeKey({ kind: "ground-station", id: station.id });
      existingNodeKeys.add(key);
      if (station.communicationCapacityMbps < MAX_GROUND_STATION_CAPACITY_MBPS) {
        capacityUpgrades.push({
          node: { kind: "ground-station", id: station.id },
          addedCapacityMbps: 200,
          label: `${station.name}: +200 Mbps station capacity`,
        });
      }
    }
  }

  return { satellites, groundStations, orbitAdjustments, capacityUpgrades };
}

/** Default evaluation settings for the optimizer. */
export function createDefaultOptimizationSettings(
  overrides: Partial<OptimizationSettings> = {},
): OptimizationSettings {
  const weights: ResilienceWeights = { ...DEFAULT_RESILIENCE_WEIGHTS, ...(overrides.weights ?? {}) };
  return {
    objective: "maximize-coverage",
    constraints: {},
    evaluationTimesSeconds: [0, 1_800, 3_600],
    disruptionTests: createDefaultDisruptionTests().slice(0, 2),
    maxEvaluations: 120,
    maxIterations: 4,
    ...overrides,
    weights,
  };
}

/** Enumerate deterministic candidate actions from a candidate set. */
export function generateCandidateActions(
  baseline: InfrastructureConfiguration,
  candidateSet: OptimizationCandidateSet,
): OptimizationAction[] {
  const actions: OptimizationAction[] = [];
  const existingSatelliteIds = new Set(baseline.satellites.map((satellite) => satellite.id));
  const existingStationIds = new Set(baseline.groundStations.map((station) => station.id));

  for (const satellite of candidateSet.satellites ?? []) {
    if (!existingSatelliteIds.has(satellite.id)) {
      actions.push({
        kind: "add-satellite",
        satellite: { ...satellite, orbit: { ...satellite.orbit } },
        label: `Add satellite ${satellite.name} (${Math.round(orbitalRadiusToAltitudeMeters(satellite.orbit.semiMajorAxisMeters) / 1000)} km, ${((satellite.orbit.inclinationRad * 180) / Math.PI).toFixed(0)}°)`,
      });
    }
  }
  for (const station of candidateSet.groundStations ?? []) {
    if (!existingStationIds.has(station.id)) {
      actions.push({
        kind: "add-ground-station",
        groundStation: { ...station, visibleSatelliteIds: [], activeLinkIds: [] },
        label: `Add ground station ${station.name}`,
      });
    }
  }
  for (const adjustment of candidateSet.orbitAdjustments ?? []) {
    actions.push({ kind: "adjust-orbit", adjustment: { ...adjustment } });
  }
  for (const upgrade of candidateSet.capacityUpgrades ?? []) {
    actions.push({
      kind: "increase-capacity",
      node: { ...upgrade.node },
      addedCapacityMbps: upgrade.addedCapacityMbps,
      label: upgrade.label,
    });
  }
  for (const demandChange of candidateSet.demandChanges ?? []) {
    actions.push({
      kind: "change-demand",
      node: { ...demandChange.node },
      demandMbps: demandChange.demandMbps,
      label: demandChange.label,
    });
  }
  return actions;
}

/** Apply one action to a cloned configuration. Returns null when unsupported. */
export function applyOptimizationAction(
  config: InfrastructureConfiguration,
  action: OptimizationAction,
): InfrastructureConfiguration | null {
  const next: InfrastructureConfiguration = {
    ...config,
    satellites: config.satellites.map((satellite) => ({ ...satellite, orbit: { ...satellite.orbit } })),
    groundStations: config.groundStations.map((station) => ({
      ...station,
      visibleSatelliteIds: [],
      activeLinkIds: [],
    })),
    demandByNodeKey: { ...config.demandByNodeKey },
    failedLinkIds: [...config.failedLinkIds],
    budget: { ...config.budget },
  };
  switch (action.kind) {
    case "add-satellite": {
      if (next.satellites.some((satellite) => satellite.id === action.satellite.id)) {
        return null;
      }
      next.satellites.push({ ...action.satellite, orbit: { ...action.satellite.orbit } });
      return next;
    }
    case "add-ground-station": {
      if (next.groundStations.some((station) => station.id === action.groundStation.id)) {
        return null;
      }
      next.groundStations.push({
        ...action.groundStation,
        visibleSatelliteIds: [],
        activeLinkIds: [],
      });
      return next;
    }
    case "adjust-orbit": {
      const index = next.satellites.findIndex(
        (satellite) => satellite.id === action.adjustment.satelliteId,
      );
      const satellite = next.satellites[index];
      if (satellite === undefined) {
        return null;
      }
      try {
        const orbit = createConfiguredCircularOrbit(satellite.orbit, {
          altitudeMeters:
            action.adjustment.altitudeMeters ??
            orbitalRadiusToAltitudeMeters(satellite.orbit.semiMajorAxisMeters),
          inclinationRad:
            action.adjustment.inclinationDeg !== undefined
              ? degToRad(action.adjustment.inclinationDeg)
              : satellite.orbit.inclinationRad,
          raanRad:
            action.adjustment.raanDeg !== undefined
              ? degToRad(action.adjustment.raanDeg)
              : satellite.orbit.raanRad,
          meanAnomalyAtEpochRad:
            action.adjustment.meanAnomalyDeg !== undefined
              ? degToRad(action.adjustment.meanAnomalyDeg)
              : satellite.orbit.meanAnomalyAtEpochRad,
        });
        next.satellites[index] = { ...satellite, orbit };
        return next;
      } catch {
        return null;
      }
    }
    case "increase-capacity": {
      const key = nodeKey(action.node);
      if (!Number.isFinite(action.addedCapacityMbps) || action.addedCapacityMbps <= 0) {
        return null;
      }
      if (action.node.kind === "satellite") {
        const index = next.satellites.findIndex((satellite) => satellite.id === action.node.id);
        const satellite = next.satellites[index];
        if (satellite === undefined) return null;
        const capacity = Math.min(
          MAX_GROUND_STATION_CAPACITY_MBPS,
          satellite.communicationCapacityMbps + action.addedCapacityMbps,
        );
        if (capacity <= satellite.communicationCapacityMbps) return null;
        next.satellites[index] = { ...satellite, communicationCapacityMbps: capacity };
        return next;
      }
      if (action.node.kind === "ground-station") {
        const index = next.groundStations.findIndex((station) => station.id === action.node.id);
        const station = next.groundStations[index];
        if (station === undefined) return null;
        const capacity = Math.min(
          MAX_GROUND_STATION_CAPACITY_MBPS,
          station.communicationCapacityMbps + action.addedCapacityMbps,
        );
        if (capacity <= station.communicationCapacityMbps) return null;
        next.groundStations[index] = { ...station, communicationCapacityMbps: capacity };
        return next;
      }
      void key;
      return null;
    }
    case "change-demand": {
      const key = nodeKey(action.node);
      if (
        !Number.isFinite(action.demandMbps) ||
        action.demandMbps < 0 ||
        action.demandMbps > 1_000_000
      ) {
        return null;
      }
      const exists =
        action.node.kind === "satellite"
          ? next.satellites.some((satellite) => satellite.id === action.node.id)
          : next.groundStations.some((station) => station.id === action.node.id);
      if (!exists) return null;
      next.demandByNodeKey[key] = action.demandMbps;
      return next;
    }
  }
}
