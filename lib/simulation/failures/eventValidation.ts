/**
 * Payload validation for simulation events.
 *
 * This module is independent of React, Three.js, Zustand, and the engine. It
 * checks the shape and numeric bounds of event payloads. State-dependent
 * checks (does the target exist, is it already in the requested state) stay in
 * the engine that owns the state.
 */

import { MAX_NODE_DEMAND_MBPS } from "@/lib/simulation/shared/constants";
import { isValidOrbitalElements } from "@/lib/simulation/shared/validation";
import type { SimulationEvent, SimulationEventPayloads } from "@/types/simulation";

export type EventValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

const VALID: EventValidationResult = { valid: true };

function invalid(reason: string): EventValidationResult {
  return { valid: false, reason };
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isFiniteInRange(value: unknown, minimum: number, maximum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum
  );
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((entry) => typeof entry === "string" && entry.trim().length > 0)
  );
}

function validateEffectDuration(payload: Record<string, unknown>): EventValidationResult {
  if (!isNonEmptyString(payload.effectId)) {
    return invalid("Environmental effect events require a non-empty effectId.");
  }
  if (!isNonEmptyString(payload.label)) {
    return invalid("Environmental effect events require a non-empty label.");
  }
  if (
    typeof payload.durationSeconds !== "number" ||
    !Number.isFinite(payload.durationSeconds) ||
    payload.durationSeconds <= 0
  ) {
    return invalid("durationSeconds must be a finite positive number.");
  }
  return { valid: true };
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isFinitePowerValue(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function validateDemandPayload(
  payload: SimulationEventPayloads["DEMAND_CHANGED"],
): EventValidationResult {
  if (typeof payload !== "object" || payload === null) {
    return invalid("DEMAND_CHANGED requires a payload object.");
  }
  const node: unknown = payload.node;
  if (typeof node !== "object" || node === null) {
    return invalid("DEMAND_CHANGED requires a node reference.");
  }
  const candidate = node as Record<string, unknown>;
  if (candidate.kind !== "satellite" && candidate.kind !== "ground-station") {
    return invalid("DEMAND_CHANGED node kind must be satellite or ground-station.");
  }
  if (!isNonEmptyString(candidate.id)) {
    return invalid("DEMAND_CHANGED requires a non-empty node id.");
  }
  if (
    typeof payload.demandMbps !== "number" ||
    !Number.isFinite(payload.demandMbps) ||
    payload.demandMbps < 0 ||
    payload.demandMbps > MAX_NODE_DEMAND_MBPS
  ) {
    return invalid(
      `DEMAND_CHANGED demandMbps must be a finite number between 0 and ${MAX_NODE_DEMAND_MBPS}.`,
    );
  }
  return VALID;
}

/**
 * Validate event payload shape and numeric bounds. Does not check whether a
 * target exists or whether the requested transition is valid for state.
 */
export function validateSimulationEventPayload(event: SimulationEvent): EventValidationResult {
  const payload = event.payload as unknown as Record<string, unknown>;
  switch (event.type) {
    case "SATELLITE_DISABLED":
    case "SATELLITE_ENABLED":
    case "POWER_DEPLETED":
      return isNonEmptyString(payload.satelliteId)
        ? VALID
        : invalid(`${event.type} requires a non-empty satelliteId.`);
    case "SATELLITE_ADDED":
      return typeof payload.satellite === "object" && payload.satellite !== null
        ? VALID
        : invalid("SATELLITE_ADDED requires a valid satellite definition.");
    case "SATELLITE_MODIFIED":
      if (!isNonEmptyString(payload.satelliteId)) {
        return invalid("SATELLITE_MODIFIED requires a non-empty satelliteId.");
      }
      return typeof payload.changes === "object" &&
        payload.changes !== null &&
        !Array.isArray(payload.changes)
        ? VALID
        : invalid("SATELLITE_MODIFIED requires a changes object.");
    case "SATELLITE_REMOVED":
      return isNonEmptyString(payload.satelliteId)
        ? VALID
        : invalid("SATELLITE_REMOVED requires a non-empty satelliteId.");
    case "POWER_RESTORED":
      if (!isNonEmptyString(payload.satelliteId)) {
        return invalid("POWER_RESTORED requires a non-empty satelliteId.");
      }
      if (payload.powerWh !== undefined && !isFinitePowerValue(payload.powerWh)) {
        return invalid("POWER_RESTORED powerWh must be a finite non-negative number.");
      }
      return VALID;
    case "SATELLITE_POWER_CHANGED":
      if (!isNonEmptyString(payload.satelliteId)) {
        return invalid("SATELLITE_POWER_CHANGED requires a non-empty satelliteId.");
      }
      return isFinitePowerValue(payload.powerWh)
        ? VALID
        : invalid("SATELLITE_POWER_CHANGED powerWh must be a finite non-negative number.");
    case "GROUND_STATION_DISABLED":
    case "GROUND_STATION_ENABLED":
    case "GROUND_STATION_MODIFIED":
    case "GROUND_STATION_REMOVED":
      return isNonEmptyString(payload.groundStationId)
        ? VALID
        : invalid(`${event.type} requires a non-empty groundStationId.`);
    case "GROUND_STATION_ADDED":
      return typeof payload.groundStation === "object" && payload.groundStation !== null
        ? VALID
        : invalid("GROUND_STATION_ADDED requires a valid ground station.");
    case "COMMUNICATION_FAILURE":
    case "COMMUNICATION_RESTORED":
      return isNonEmptyString(payload.linkId)
        ? VALID
        : invalid(`${event.type} requires a non-empty linkId.`);
    case "ORBIT_MODIFIED": {
      if (!isNonEmptyString(payload.satelliteId)) {
        return invalid("ORBIT_MODIFIED requires a non-empty satelliteId.");
      }
      const orbit: unknown = payload.orbit;
      if (typeof orbit !== "object" || orbit === null || !isValidOrbitalElements(orbit as never)) {
        return invalid("ORBIT_MODIFIED requires valid orbital elements.");
      }
      return VALID;
    }
    case "DEMAND_CHANGED":
      return validateDemandPayload(payload as unknown as SimulationEventPayloads["DEMAND_CHANGED"]);
    case "SPACE_WEATHER_STARTED": {
      const base = validateEffectDuration(payload);
      if (!base.valid) return base;
      const affected = payload.affectedSatelliteIds;
      if (affected !== null && !isStringArray(affected)) {
        return invalid("affectedSatelliteIds must be null or a list of non-empty ids.");
      }
      if (!isFiniteInRange(payload.powerGenerationMultiplier, 0, 2)) {
        return invalid("powerGenerationMultiplier must be between 0 and 2.");
      }
      if (!isFiniteInRange(payload.powerConsumptionMultiplier, 0, 5)) {
        return invalid("powerConsumptionMultiplier must be between 0 and 5.");
      }
      if (!isFiniteInRange(payload.communicationCapacityMultiplier, 0, 1)) {
        return invalid("communicationCapacityMultiplier must be between 0 and 1.");
      }
      if (typeof payload.degradeAvailability !== "boolean") {
        return invalid("degradeAvailability must be a boolean.");
      }
      return VALID;
    }
    case "COMMUNICATION_INTERFERENCE_STARTED": {
      const base = validateEffectDuration(payload);
      if (!base.valid) return base;
      if (!isStringArray(payload.affectedLinkIds)) {
        return invalid("affectedLinkIds must be a list of non-empty ids.");
      }
      if (!isStringArray(payload.affectedGroundStationIds)) {
        return invalid("affectedGroundStationIds must be a list of non-empty ids.");
      }
      if (!isStringArray(payload.affectedRegions)) {
        return invalid("affectedRegions must be a list of non-empty strings.");
      }
      if (typeof payload.allLinks !== "boolean") {
        return invalid("allLinks must be a boolean.");
      }
      if (!isFiniteInRange(payload.capacityMultiplier, 0, 1)) {
        return invalid("capacityMultiplier must be between 0 and 1.");
      }
      if (typeof payload.unavailable !== "boolean") {
        return invalid("unavailable must be a boolean.");
      }
      return VALID;
    }
    case "DEMAND_SURGE_STARTED": {
      const base = validateEffectDuration(payload);
      if (!base.valid) return base;
      if (!isStringArray(payload.affectedRegions)) {
        return invalid("affectedRegions must be a list of non-empty strings.");
      }
      if (!isStringArray(payload.affectedNodeKeys)) {
        return invalid("affectedNodeKeys must be a list of non-empty strings.");
      }
      if (typeof payload.allNodes !== "boolean") {
        return invalid("allNodes must be a boolean.");
      }
      if (!isFiniteInRange(payload.demandMultiplier, 0, 100)) {
        return invalid("demandMultiplier must be between 0 and 100.");
      }
      if (
        !isNonNegativeFinite(payload.addedDemandMbps) ||
        payload.addedDemandMbps > MAX_NODE_DEMAND_MBPS
      ) {
        return invalid(`addedDemandMbps must be between 0 and ${MAX_NODE_DEMAND_MBPS}.`);
      }
      return VALID;
    }
    case "SPACE_WEATHER_ENDED":
    case "COMMUNICATION_INTERFERENCE_ENDED":
    case "DEMAND_SURGE_ENDED":
      return isNonEmptyString(payload.effectId)
        ? VALID
        : invalid(`${event.type} requires a non-empty effectId.`);
    case "SCENARIO_COMPLETED":
      return isNonEmptyString(payload.scenarioId)
        ? VALID
        : invalid("SCENARIO_COMPLETED requires a non-empty scenarioId.");
    case "OPERATIONS_STARTED": {
      if (!isNonEmptyString(payload.runId)) return invalid("OPERATIONS_STARTED requires a non-empty runId.");
      if (!isNonEmptyString(payload.label)) return invalid("OPERATIONS_STARTED requires a non-empty label.");
      if (typeof payload.durationSimSeconds !== "number" || !Number.isFinite(payload.durationSimSeconds) || payload.durationSimSeconds <= 0) {
        return invalid("OPERATIONS_STARTED requires a positive durationSimSeconds.");
      }
      if (payload.budgetTotalUnits !== undefined && !isFinitePowerValue(payload.budgetTotalUnits)) {
        return invalid("budgetTotalUnits must be a finite non-negative number.");
      }
      if (typeof payload.telemetryIntervalSeconds !== "number" || !Number.isFinite(payload.telemetryIntervalSeconds) || payload.telemetryIntervalSeconds <= 0) {
        return invalid("OPERATIONS_STARTED requires a positive telemetryIntervalSeconds.");
      }
      if (typeof payload.interSatelliteLinksEnabled !== "boolean") {
        return invalid("interSatelliteLinksEnabled must be a boolean.");
      }
      if (payload.allocationPolicy !== undefined && payload.allocationPolicy !== "priority" && payload.allocationPolicy !== "proportional" && payload.allocationPolicy !== "throughput") {
        return invalid("Unknown allocation policy.");
      }
      if (payload.challengeId !== undefined && payload.challengeId !== null && typeof payload.challengeId !== "string") {
        return invalid("challengeId must be a string or null.");
      }
      return VALID;
    }
    case "OPERATIONS_EVENT_SCHEDULED": {
      const event: unknown = payload.event;
      if (typeof event !== "object" || event === null) {
        return invalid("OPERATIONS_EVENT_SCHEDULED requires a scheduled event object.");
      }
      const candidate = event as Record<string, unknown>;
      if (!isNonEmptyString(candidate.id)) {
        return invalid("Scheduled operations event requires a non-empty id.");
      }
      if (!isNonEmptyString(candidate.type)) {
        return invalid("Scheduled operations event requires a type.");
      }
      return VALID;
    }
    case "OPERATIONS_EVENT_CANCELLED":
      return isNonEmptyString(payload.eventId)
        ? VALID
        : invalid("OPERATIONS_EVENT_CANCELLED requires a non-empty eventId.");
    case "OPERATIONS_POLICY_CHANGED":
      return payload.policy === "priority" || payload.policy === "proportional" || payload.policy === "throughput"
        ? VALID
        : invalid("OPERATIONS_POLICY_CHANGED requires a valid allocation policy.");
    case "OPERATIONS_DEMAND_CHANGED": {
      if (typeof payload !== "object" || payload === null) {
        return invalid("OPERATIONS_DEMAND_CHANGED requires a payload object.");
      }
      const node: unknown = payload.node;
      if (typeof node !== "object" || node === null) {
        return invalid("OPERATIONS_DEMAND_CHANGED requires a node reference.");
      }
      const candidate = node as Record<string, unknown>;
      if (candidate.kind !== "satellite" && candidate.kind !== "ground-station") {
        return invalid("OPERATIONS_DEMAND_CHANGED node kind must be satellite or ground-station.");
      }
      if (!isNonEmptyString(candidate.id)) {
        return invalid("OPERATIONS_DEMAND_CHANGED requires a non-empty node id.");
      }
      if (
        payload.priority !== "emergency" &&
        payload.priority !== "critical-infrastructure" &&
        payload.priority !== "navigation-timing" &&
        payload.priority !== "scientific" &&
        payload.priority !== "general"
      ) {
        return invalid("OPERATIONS_DEMAND_CHANGED requires a valid priority class.");
      }
      if (
        typeof payload.demandMbps !== "number" ||
        !Number.isFinite(payload.demandMbps) ||
        payload.demandMbps < 0 ||
        payload.demandMbps > MAX_NODE_DEMAND_MBPS
      ) {
        return invalid(`demandMbps must be between 0 and ${MAX_NODE_DEMAND_MBPS}.`);
      }
      if (payload.note !== undefined && typeof payload.note !== "string") {
        return invalid("note must be a string when provided.");
      }
      return VALID;
    }
    case "OPERATIONS_MISSION_SET": {
      const mission: unknown = payload.mission;
      if (typeof mission !== "object" || mission === null) {
        return invalid("OPERATIONS_MISSION_SET requires a mission object.");
      }
      const candidate = mission as Record<string, unknown>;
      if (!isNonEmptyString(candidate.id)) {
        return invalid("Mission requires a non-empty id.");
      }
      return VALID;
    }
    case "OPERATIONS_MISSION_REMOVED":
      return isNonEmptyString(payload.missionId)
        ? VALID
        : invalid("OPERATIONS_MISSION_REMOVED requires a non-empty missionId.");
    case "OPERATIONS_DURATION_SET":
      return typeof payload.durationSimSeconds === "number" &&
        Number.isFinite(payload.durationSimSeconds) &&
        payload.durationSimSeconds > 0
        ? VALID
        : invalid("OPERATIONS_DURATION_SET requires a positive durationSimSeconds.");
    default:
      return invalid("Unsupported simulation event type.");
  }
}
