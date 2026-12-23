/**
 * Phase 7 environmental-effect helpers (pure TypeScript).
 *
 * These functions interpret active effects for the existing power, network,
 * and demand models. They are simplified engineering approximations:
 * - space weather is a configurable set of multipliers over a time window,
 * - interference reduces link capacity or blocks selected links temporarily,
 * - demand surges scale or add to existing offered demand.
 *
 * No physical propagation, radio-frequency, or collision model is implemented.
 */

import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import type {
  CommunicationInterferenceEffect,
  DemandSurgeEffect,
  EnvironmentalEffect,
  SpaceWeatherEffect,
} from "@/types/environment";
import type { CommunicationLink } from "@/types/network";
import type { GroundStation } from "@/types/space";

export interface SatelliteEnvironmentModifiers {
  powerGenerationMultiplier: number;
  powerConsumptionMultiplier: number;
  communicationCapacityMultiplier: number;
  availabilityDegraded: boolean;
  effectIds: string[];
}

export function isSpaceWeatherEffect(
  effect: EnvironmentalEffect,
): effect is SpaceWeatherEffect {
  return effect.kind === "space-weather";
}

export function isInterferenceEffect(
  effect: EnvironmentalEffect,
): effect is CommunicationInterferenceEffect {
  return effect.kind === "communication-interference";
}

export function isDemandSurgeEffect(effect: EnvironmentalEffect): effect is DemandSurgeEffect {
  return effect.kind === "demand-surge";
}

export function spaceWeatherAffectsSatellite(
  effect: SpaceWeatherEffect,
  satelliteId: string,
): boolean {
  return effect.affectedSatelliteIds === null || effect.affectedSatelliteIds.includes(satelliteId);
}

/**
 * Aggregate active space-weather modifiers for one satellite. The most severe
 * multiplier applies (minimum for generation/capacity, maximum for consumption).
 */
export function getSatelliteEnvironmentModifiers(
  satelliteId: string,
  effects: readonly EnvironmentalEffect[],
): SatelliteEnvironmentModifiers {
  let powerGenerationMultiplier = 1;
  let powerConsumptionMultiplier = 1;
  let communicationCapacityMultiplier = 1;
  let availabilityDegraded = false;
  const effectIds: string[] = [];
  for (const effect of effects) {
    if (!isSpaceWeatherEffect(effect)) continue;
    if (!spaceWeatherAffectsSatellite(effect, satelliteId)) continue;
    effectIds.push(effect.id);
    powerGenerationMultiplier = Math.min(
      powerGenerationMultiplier,
      effect.powerGenerationMultiplier,
    );
    powerConsumptionMultiplier = Math.max(
      powerConsumptionMultiplier,
      effect.powerConsumptionMultiplier,
    );
    communicationCapacityMultiplier = Math.min(
      communicationCapacityMultiplier,
      effect.communicationCapacityMultiplier,
    );
    if (effect.degradeAvailability) availabilityDegraded = true;
  }
  return {
    powerGenerationMultiplier,
    powerConsumptionMultiplier,
    communicationCapacityMultiplier,
    availabilityDegraded,
    effectIds: effectIds.sort(),
  };
}

export interface LinkInterferenceResult {
  capacityMultiplier: number;
  unavailable: boolean;
  effectIds: string[];
}

function interferenceAffectsLink(
  effect: CommunicationInterferenceEffect,
  link: Pick<CommunicationLink, "id" | "source" | "destination">,
  stationById: ReadonlyMap<string, GroundStation>,
): boolean {
  if (effect.allLinks) return true;
  if (effect.affectedLinkIds.includes(link.id)) return true;
  for (const endpoint of [link.source, link.destination]) {
    if (endpoint.kind !== "ground-station") continue;
    if (effect.affectedGroundStationIds.includes(endpoint.id)) return true;
    const station = stationById.get(endpoint.id);
    if (station?.region !== undefined && effect.affectedRegions.includes(station.region)) {
      return true;
    }
  }
  return false;
}

/** Aggregate matching interference effects for one link. */
export function getLinkInterference(
  link: Pick<CommunicationLink, "id" | "source" | "destination">,
  effects: readonly EnvironmentalEffect[],
  groundStations: readonly GroundStation[],
): LinkInterferenceResult {
  const stationById = new Map<string, GroundStation>();
  for (const station of groundStations) stationById.set(station.id, station);
  let capacityMultiplier = 1;
  let unavailable = false;
  const effectIds: string[] = [];
  for (const effect of effects) {
    if (!isInterferenceEffect(effect)) continue;
    if (!interferenceAffectsLink(effect, link, stationById)) continue;
    effectIds.push(effect.id);
    capacityMultiplier = Math.min(capacityMultiplier, effect.capacityMultiplier);
    if (effect.unavailable) unavailable = true;
  }
  return { capacityMultiplier, unavailable, effectIds: effectIds.sort() };
}

export interface DemandModifier {
  multiplier: number;
  addedDemandMbps: number;
  effectIds: string[];
}

function demandSurgeAffectsLink(
  effect: DemandSurgeEffect,
  link: Pick<CommunicationLink, "source" | "destination">,
  stationById: ReadonlyMap<string, GroundStation>,
): boolean {
  if (effect.allNodes) return true;
  for (const endpoint of [link.source, link.destination]) {
    if (effect.affectedNodeKeys.includes(nodeKey(endpoint))) return true;
    if (endpoint.kind === "ground-station") {
      const station = stationById.get(endpoint.id);
      if (station?.region !== undefined && effect.affectedRegions.includes(station.region)) {
        return true;
      }
    }
  }
  return false;
}

/** Aggregate matching demand-surge effects for one link. */
export function getLinkDemandModifier(
  link: Pick<CommunicationLink, "source" | "destination">,
  effects: readonly EnvironmentalEffect[],
  groundStations: readonly GroundStation[],
): DemandModifier {
  const stationById = new Map<string, GroundStation>();
  for (const station of groundStations) stationById.set(station.id, station);
  let multiplier = 1;
  let addedDemandMbps = 0;
  const effectIds: string[] = [];
  for (const effect of effects) {
    if (!isDemandSurgeEffect(effect)) continue;
    if (!demandSurgeAffectsLink(effect, link, stationById)) continue;
    effectIds.push(effect.id);
    multiplier *= effect.demandMultiplier;
    addedDemandMbps += effect.addedDemandMbps;
  }
  return { multiplier, addedDemandMbps, effectIds: effectIds.sort() };
}

/** Satellite ids affected by any active space-weather effect. */
export function getWeatherAffectedSatelliteIds(
  effects: readonly EnvironmentalEffect[],
  satellites: readonly { id: string }[],
): Set<string> {
  const affected = new Set<string>();
  for (const effect of effects) {
    if (!isSpaceWeatherEffect(effect)) continue;
    if (effect.affectedSatelliteIds === null) {
      for (const satellite of satellites) affected.add(satellite.id);
    } else {
      for (const id of effect.affectedSatelliteIds) affected.add(id);
    }
  }
  return affected;
}

/** Ground-station ids affected by active interference or demand surges. */
export function getEnvironmentAffectedStationIds(
  effects: readonly EnvironmentalEffect[],
  groundStations: readonly GroundStation[],
): Set<string> {
  const affected = new Set<string>();
  for (const effect of effects) {
    if (isInterferenceEffect(effect)) {
      for (const station of groundStations) {
        if (effect.allLinks) affected.add(station.id);
        else if (
          effect.affectedGroundStationIds.includes(station.id) ||
          (station.region !== undefined && effect.affectedRegions.includes(station.region))
        ) {
          affected.add(station.id);
        }
      }
    } else if (isDemandSurgeEffect(effect)) {
      for (const station of groundStations) {
        if (effect.allNodes) affected.add(station.id);
        else if (
          effect.affectedNodeKeys.includes(nodeKey({ kind: "ground-station", id: station.id })) ||
          (station.region !== undefined && effect.affectedRegions.includes(station.region))
        ) {
          affected.add(station.id);
        }
      }
    }
  }
  return affected;
}

/** Short parameter summary for the scenario panel and timeline. */
export function describeEnvironmentalEffect(effect: EnvironmentalEffect): string {
  const duration = Math.max(0, effect.endsAtSimSeconds - effect.startedAtSimSeconds);
  if (effect.kind === "space-weather") {
    const parts = [
      `generation ×${effect.powerGenerationMultiplier.toFixed(2)}`,
      `consumption ×${effect.powerConsumptionMultiplier.toFixed(2)}`,
      `capacity ×${effect.communicationCapacityMultiplier.toFixed(2)}`,
    ];
    if (effect.degradeAvailability) parts.push("availability degraded");
    return `${effect.label}: ${parts.join(", ")}. Ends at T+${effect.endsAtSimSeconds.toFixed(0)} s (duration ${duration.toFixed(0)} s).`;
  }
  if (effect.kind === "communication-interference") {
    const scope =
      effect.allLinks
        ? "all links"
        : [
            effect.affectedLinkIds.length > 0 ? `${effect.affectedLinkIds.length} link id(s)` : null,
            effect.affectedGroundStationIds.length > 0
              ? `${effect.affectedGroundStationIds.length} station(s)`
              : null,
            effect.affectedRegions.length > 0 ? `regions: ${effect.affectedRegions.join(", ")}` : null,
          ]
            .filter((value): value is string => value !== null)
            .join(", ") || "no matching links";
    return effect.unavailable
      ? `${effect.label}: temporary link outage on ${scope}. Ends at T+${effect.endsAtSimSeconds.toFixed(0)} s.`
      : `${effect.label}: link capacity ×${effect.capacityMultiplier.toFixed(2)} on ${scope}. Ends at T+${effect.endsAtSimSeconds.toFixed(0)} s.`;
  }
  const scope =
    effect.allNodes
      ? "all nodes"
      : [
          effect.affectedRegions.length > 0 ? `regions: ${effect.affectedRegions.join(", ")}` : null,
          effect.affectedNodeKeys.length > 0 ? `${effect.affectedNodeKeys.length} node(s)` : null,
        ]
          .filter((value): value is string => value !== null)
          .join(", ") || "no matching nodes";
  return `${effect.label}: offered demand ×${effect.demandMultiplier.toFixed(2)}${
    effect.addedDemandMbps > 0 ? ` + ${effect.addedDemandMbps.toFixed(0)} Mbps` : ""
  } on ${scope}. Ends at T+${effect.endsAtSimSeconds.toFixed(0)} s.`;
}
