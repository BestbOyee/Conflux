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
    default:
      return invalid("Unsupported simulation event type.");
  }
}
