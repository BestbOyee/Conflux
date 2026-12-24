/**
 * Phase 11 deterministic operations scheduler helpers.
 *
 * The space engine owns state transitions. This module supplies pure selection,
 * structural validation, runtime precondition checks, budget cost calculations,
 * and deterministic ordering rules.
 *
 * Ordering rule: due events run in ascending scheduled simulation time, then by
 * ascending event id. The same rule applies when several events are due in one
 * fixed simulation step. Events that were already executed are never selected
 * again because their status is no longer `scheduled`; mapped simulation event
 * ids are also deterministic and de-duplicated by the engine event history.
 */

import {
  MAX_GROUND_STATION_CAPACITY_MBPS,
  MAX_NODE_DEMAND_MBPS,
} from "@/lib/simulation/shared/constants";
import { isValidOrbitalElements } from "@/lib/simulation/shared/validation";
import type { SimulationState } from "@/types/simulation";
import type {
  OperationsEventTargetKind,
  OperationsEventType,
  OperationsRunState,
  OperationsScheduledEvent,
} from "@/types/operations";
import {
  OPERATIONS_MAINTENANCE_COST_PER_HOUR_UNITS,
  OPERATIONS_MAX_CONCURRENT_MAINTENANCE,
  OPERATIONS_REPOSITIONING_BUDGET_COST_UNITS,
  OPERATIONS_REPOSITIONING_MAX_DURATION_SECONDS,
  OPERATIONS_REPOSITIONING_MIN_DURATION_SECONDS,
  OPERATIONS_UPGRADE_COST_PER_MBPS,
} from "./OperationsConfig";
import {
  createScheduledOperationsEvent,
  isOperationsEventType,
  OPERATIONS_EVENT_METADATA,
} from "./OperationsEvent";
import { isDemandPriority } from "./OperationsState";

const MAX_MAINTENANCE_DURATION_SECONDS = 30 * 24 * 3_600;
const EPSILON = 1e-9;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegative(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function isPositive(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((entry) => typeof entry === "string" && entry.trim().length > 0)
  );
}

function isCircularOrbitValue(value: unknown): boolean {
  if (!isRecord(value)) return false;
  try {
    return (
      isValidOrbitalElements(value as never) &&
      (value as { eccentricity?: unknown }).eccentricity === 0
    );
  } catch {
    return false;
  }
}

function allowedTargetKinds(type: OperationsEventType): readonly OperationsEventTargetKind[] {
  switch (type) {
    case "satellite-activation":
    case "satellite-deactivation":
    case "satellite-maintenance":
    case "satellite-maintenance-completion":
    case "power-depletion":
    case "satellite-repositioning":
    case "satellite-repositioning-completion":
      return ["satellite"];
    case "ground-station-outage":
    case "ground-station-restoration":
    case "ground-station-maintenance":
    case "ground-station-maintenance-completion":
      return ["ground-station"];
    case "communication-capacity-change":
    case "infrastructure-upgrade":
      return ["satellite", "ground-station"];
    case "increased-communication-demand":
      return ["satellite", "ground-station", "network"];
    case "space-weather":
      return ["network"];
  }
}

function validateParameters(
  type: OperationsEventType,
  parameters: unknown,
): { valid: true } | { valid: false; reason: string } {
  if (!isRecord(parameters)) {
    return { valid: false, reason: `${type} requires a parameters object.` };
  }
  const p = parameters;
  switch (type) {
    case "satellite-activation":
    case "satellite-deactivation":
    case "ground-station-outage":
    case "ground-station-restoration":
    case "power-depletion":
    case "satellite-maintenance-completion":
    case "ground-station-maintenance-completion":
      return { valid: true };
    case "satellite-maintenance":
    case "ground-station-maintenance": {
      if (!isPositive(p.durationSeconds) || p.durationSeconds > MAX_MAINTENANCE_DURATION_SECONDS) {
        return {
          valid: false,
          reason: `durationSeconds must be a positive number no larger than ${MAX_MAINTENANCE_DURATION_SECONDS}.`,
        };
      }
      if (p.note !== undefined && typeof p.note !== "string") {
        return { valid: false, reason: "note must be a string when provided." };
      }
      return { valid: true };
    }
    case "communication-capacity-change":
    case "infrastructure-upgrade": {
      if (!isPositive(p.capacityMbps) || p.capacityMbps > MAX_GROUND_STATION_CAPACITY_MBPS) {
        return {
          valid: false,
          reason: `capacityMbps must be between 0 and ${MAX_GROUND_STATION_CAPACITY_MBPS}.`,
        };
      }
      return { valid: true };
    }
    case "increased-communication-demand": {
      const node = p.node;
      if (!isRecord(node) || (node.kind !== "satellite" && node.kind !== "ground-station")) {
        return { valid: false, reason: "increased-communication-demand requires a valid node reference." };
      }
      if (!isNonEmptyString(node.id)) {
        return { valid: false, reason: "increased-communication-demand requires a node id." };
      }
      if (!isDemandPriority(p.priority)) {
        return { valid: false, reason: "increased-communication-demand requires a valid priority class." };
      }
      if (!isNonNegative(p.demandMbps) || p.demandMbps > MAX_NODE_DEMAND_MBPS) {
        return {
          valid: false,
          reason: `demandMbps must be between 0 and ${MAX_NODE_DEMAND_MBPS}.`,
        };
      }
      return { valid: true };
    }
    case "satellite-repositioning": {
      if (!isCircularOrbitValue(p.orbit)) {
        return { valid: false, reason: "satellite-repositioning requires a valid circular orbit." };
      }
      if (
        !isFiniteNumber(p.durationSeconds) ||
        p.durationSeconds < OPERATIONS_REPOSITIONING_MIN_DURATION_SECONDS ||
        p.durationSeconds > OPERATIONS_REPOSITIONING_MAX_DURATION_SECONDS
      ) {
        return {
          valid: false,
          reason: `durationSeconds must be between ${OPERATIONS_REPOSITIONING_MIN_DURATION_SECONDS} and ${OPERATIONS_REPOSITIONING_MAX_DURATION_SECONDS}.`,
        };
      }
      if (!isNonNegative(p.powerCostWh)) {
        return { valid: false, reason: "powerCostWh must be zero or greater." };
      }
      return { valid: true };
    }
    case "satellite-repositioning-completion": {
      if (!isCircularOrbitValue(p.orbit)) {
        return { valid: false, reason: "satellite-repositioning-completion requires a valid circular orbit." };
      }
      return { valid: true };
    }
    case "space-weather": {
      if (!isPositive(p.durationSeconds)) {
        return { valid: false, reason: "space-weather requires a positive durationSeconds." };
      }
      if (p.affectedSatelliteIds !== null && !isStringArray(p.affectedSatelliteIds)) {
        return { valid: false, reason: "affectedSatelliteIds must be null or a list of non-empty ids." };
      }
      if (
        !isFiniteNumber(p.powerGenerationMultiplier) ||
        p.powerGenerationMultiplier < 0 ||
        p.powerGenerationMultiplier > 2
      ) {
        return { valid: false, reason: "powerGenerationMultiplier must be between 0 and 2." };
      }
      if (
        !isFiniteNumber(p.powerConsumptionMultiplier) ||
        p.powerConsumptionMultiplier < 0 ||
        p.powerConsumptionMultiplier > 5
      ) {
        return { valid: false, reason: "powerConsumptionMultiplier must be between 0 and 5." };
      }
      if (
        !isFiniteNumber(p.communicationCapacityMultiplier) ||
        p.communicationCapacityMultiplier < 0 ||
        p.communicationCapacityMultiplier > 1
      ) {
        return { valid: false, reason: "communicationCapacityMultiplier must be between 0 and 1." };
      }
      if (typeof p.degradeAvailability !== "boolean") {
        return { valid: false, reason: "degradeAvailability must be a boolean." };
      }
      if (p.label !== undefined && typeof p.label !== "string") {
        return { valid: false, reason: "label must be a string when provided." };
      }
      return { valid: true };
    }
  }
}

export type ScheduledEventValidation =
  | { valid: true; event: OperationsScheduledEvent }
  | { valid: false; reason: string };

/**
 * Structural validation for a scheduled operations event payload. Does not
 * check live state. Used when a user schedules an event and when normalizing
 * scenario setup schedules.
 */
export function parseScheduledOperationsEvent(
  value: unknown,
  options: { allowGenerated?: boolean; checkedAtSimSeconds?: number; requireGeneratedAllowed?: boolean } = {},
): ScheduledEventValidation {
  if (!isRecord(value)) {
    return { valid: false, reason: "Scheduled operations event must be an object." };
  }
  if (!isNonEmptyString(value.id)) {
    return { valid: false, reason: "Scheduled operations event requires a non-empty id." };
  }
  if (!isOperationsEventType(value.type)) {
    return { valid: false, reason: `Unknown operations event type "${String(value.type)}".` };
  }
  const type = value.type;
  const metadata = OPERATIONS_EVENT_METADATA[type];
  if (!options.allowGenerated && options.requireGeneratedAllowed === true && !metadata.userSchedulable) {
    return { valid: false, reason: `${metadata.label} is generated automatically and cannot be scheduled directly.` };
  }
  if (!isNonEmptyString(value.targetKind)) {
    return { valid: false, reason: "targetKind is required." };
  }
  const targetKind = value.targetKind as OperationsEventTargetKind;
  if (!allowedTargetKinds(type).includes(targetKind)) {
    return { valid: false, reason: `${metadata.label} does not support target kind "${String(value.targetKind)}".` };
  }
  if (!isNonEmptyString(value.targetId)) {
    return { valid: false, reason: "targetId must be a non-empty string." };
  }
  if (!isNonNegative(value.scheduledAtSimSeconds)) {
    return { valid: false, reason: "scheduledAtSimSeconds must be a finite non-negative number." };
  }
  if (value.source !== undefined && value.source !== "user" && value.source !== "scenario" && value.source !== "automatic") {
    return { valid: false, reason: "source must be user, scenario, or automatic." };
  }
  if (value.generatedByEventId !== undefined && value.generatedByEventId !== null && !isNonEmptyString(value.generatedByEventId)) {
    return { valid: false, reason: "generatedByEventId must be null or a non-empty string." };
  }
  if (value.label !== undefined && !isNonEmptyString(value.label)) {
    return { valid: false, reason: "label must be a non-empty string when provided." };
  }
  const parametersCheck = validateParameters(type, value.parameters);
  if (!parametersCheck.valid) return parametersCheck;

  const event = createScheduledOperationsEvent({
    id: value.id,
    type,
    label: typeof value.label === "string" ? value.label : undefined,
    targetKind,
    targetId: value.targetId,
    scheduledAtSimSeconds: value.scheduledAtSimSeconds,
    source:
      value.source === "scenario" || value.source === "automatic" ? value.source : "user",
    generatedByEventId:
      typeof value.generatedByEventId === "string" ? value.generatedByEventId : null,
    parameters: value.parameters as never,
  });
  return {
    valid: true,
    event: {
      ...event,
      validation: {
        valid: true,
        reason: null,
        checkedAtSimSeconds: options.checkedAtSimSeconds ?? value.scheduledAtSimSeconds,
      },
    } as OperationsScheduledEvent,
  };
}

/**
 * Deterministic ordering for due scheduled events: scheduled simulation time
 * first, then event id.
 */
export function compareOperationsEvents(
  left: Pick<OperationsScheduledEvent, "scheduledAtSimSeconds" | "id">,
  right: Pick<OperationsScheduledEvent, "scheduledAtSimSeconds" | "id">,
): number {
  return (
    left.scheduledAtSimSeconds - right.scheduledAtSimSeconds ||
    left.id.localeCompare(right.id)
  );
}

/** Return events whose scheduled simulation time has been reached, sorted deterministically. */
export function getDueOperationsEvents(
  operations: OperationsRunState,
  simulationTimeSeconds: number,
): OperationsScheduledEvent[] {
  return operations.schedule
    .filter(
      (event) =>
        event.status === "scheduled" &&
        event.scheduledAtSimSeconds <= simulationTimeSeconds + EPSILON,
    )
    .sort(compareOperationsEvents);
}

/** Budget cost for a maintenance window. Relative units. */
export function computeMaintenanceCostUnits(durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  return Math.max(
    1,
    Math.ceil((durationSeconds / 3_600) * OPERATIONS_MAINTENANCE_COST_PER_HOUR_UNITS),
  );
}

/** Budget cost for a permanent capacity increase. Relative units. */
export function computeUpgradeCostUnits(
  currentCapacityMbps: number,
  newCapacityMbps: number,
): number {
  const delta = Math.max(0, newCapacityMbps - currentCapacityMbps);
  if (delta <= 0) return 0;
  return Math.max(1, Math.ceil(delta * OPERATIONS_UPGRADE_COST_PER_MBPS));
}

function findSatellite(state: SimulationState, id: string) {
  return state.satellites.find((satellite) => satellite.id === id);
}

function findStation(state: SimulationState, id: string) {
  return state.groundStations.find((station) => station.id === id);
}

function isAvailableStatus(status: string): boolean {
  return status === "operational" || status === "degraded";
}

function activeMaintenanceCount(operations: OperationsRunState | null | undefined): number {
  return operations?.activeMaintenance.length ?? 0;
}

function budgetRemaining(state: SimulationState): number {
  const operations = state.operations;
  if (!operations) return 0;
  return Math.max(0, operations.budget.totalUnits - operations.budget.spentUnits);
}

/**
 * Budget cost that executing the event would charge, computed from live state.
 * Upgrade cost depends on the current target capacity.
 */
export function getOperationsEventBudgetCost(
  event: OperationsScheduledEvent,
  state: SimulationState,
): number {
  switch (event.type) {
    case "satellite-maintenance":
    case "ground-station-maintenance":
      return computeMaintenanceCostUnits(event.parameters.durationSeconds);
    case "satellite-repositioning":
      return OPERATIONS_REPOSITIONING_BUDGET_COST_UNITS;
    case "infrastructure-upgrade": {
      const target =
        event.targetKind === "satellite"
          ? findSatellite(state, event.targetId)
          : event.targetKind === "ground-station"
            ? findStation(state, event.targetId)
            : undefined;
      if (target === undefined) return 0;
      return computeUpgradeCostUnits(target.communicationCapacityMbps, event.parameters.capacityMbps);
    }
    default:
      return 0;
  }
}

export interface ExecutionValidation {
  valid: boolean;
  reason: string | null;
}

/**
 * Validate live-state preconditions when an event is due. A false result marks
 * the scheduled event as failed with this reason and leaves simulation state
 * unchanged for that event.
 */
export function validateOperationsEventExecution(
  event: OperationsScheduledEvent,
  state: SimulationState,
): ExecutionValidation {
  const operations = state.operations ?? null;
  if (operations === null) {
    return { valid: false, reason: "The operations layer is not active." };
  }
  const metadata = OPERATIONS_EVENT_METADATA[event.type];
  try {
    switch (event.type) {
      case "satellite-activation": {
        const satellite = findSatellite(state, event.targetId);
        if (satellite === undefined) return { valid: false, reason: `Satellite "${event.targetId}" does not exist.` };
        if (satellite.status !== "offline") return { valid: false, reason: `Satellite "${satellite.name}" is not offline.` };
        if (state.activeDisruptions.some((entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id)) {
          return { valid: false, reason: `Satellite "${satellite.name}" lacks operational power. Restore power first.` };
        }
        if (satellite.currentPowerWh < satellite.operationalPowerThresholdWh - EPSILON) {
          return { valid: false, reason: `Satellite "${satellite.name}" is below its operational power threshold.` };
        }
        return { valid: true, reason: null };
      }
      case "satellite-deactivation": {
        const satellite = findSatellite(state, event.targetId);
        if (satellite === undefined) return { valid: false, reason: `Satellite "${event.targetId}" does not exist.` };
        if (!isAvailableStatus(satellite.status)) return { valid: false, reason: `Satellite "${satellite.name}" is already offline.` };
        return { valid: true, reason: null };
      }
      case "ground-station-outage": {
        const station = findStation(state, event.targetId);
        if (station === undefined) return { valid: false, reason: `Ground station "${event.targetId}" does not exist.` };
        if (!isAvailableStatus(station.status)) return { valid: false, reason: `Ground station "${station.name}" is already offline.` };
        return { valid: true, reason: null };
      }
      case "ground-station-restoration": {
        const station = findStation(state, event.targetId);
        if (station === undefined) return { valid: false, reason: `Ground station "${event.targetId}" does not exist.` };
        if (station.status !== "offline") return { valid: false, reason: `Ground station "${station.name}" is not offline.` };
        return { valid: true, reason: null };
      }
      case "satellite-maintenance": {
        const satellite = findSatellite(state, event.targetId);
        if (satellite === undefined) return { valid: false, reason: `Satellite "${event.targetId}" does not exist.` };
        if (!isAvailableStatus(satellite.status)) return { valid: false, reason: `Satellite "${satellite.name}" is not available for maintenance.` };
        if (activeMaintenanceCount(operations) >= OPERATIONS_MAX_CONCURRENT_MAINTENANCE) {
          return { valid: false, reason: `Maintenance capacity is full (${OPERATIONS_MAX_CONCURRENT_MAINTENANCE} concurrent windows).` };
        }
        const cost = getOperationsEventBudgetCost(event, state);
        if (cost > budgetRemaining(state) + EPSILON) {
          return { valid: false, reason: `Insufficient operational budget: ${cost} units required, ${budgetRemaining(state)} remaining.` };
        }
        return { valid: true, reason: null };
      }
      case "ground-station-maintenance": {
        const station = findStation(state, event.targetId);
        if (station === undefined) return { valid: false, reason: `Ground station "${event.targetId}" does not exist.` };
        if (!isAvailableStatus(station.status)) return { valid: false, reason: `Ground station "${station.name}" is not available for maintenance.` };
        if (activeMaintenanceCount(operations) >= OPERATIONS_MAX_CONCURRENT_MAINTENANCE) {
          return { valid: false, reason: `Maintenance capacity is full (${OPERATIONS_MAX_CONCURRENT_MAINTENANCE} concurrent windows).` };
        }
        const cost = getOperationsEventBudgetCost(event, state);
        if (cost > budgetRemaining(state) + EPSILON) {
          return { valid: false, reason: `Insufficient operational budget: ${cost} units required, ${budgetRemaining(state)} remaining.` };
        }
        return { valid: true, reason: null };
      }
      case "satellite-maintenance-completion": {
        const satellite = findSatellite(state, event.targetId);
        if (satellite === undefined) return { valid: false, reason: `Satellite "${event.targetId}" does not exist.` };
        if (satellite.status !== "offline") return { valid: false, reason: `Satellite "${satellite.name}" is not offline at maintenance completion.` };
        if (state.activeDisruptions.some((entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id)) {
          return { valid: false, reason: `Satellite "${satellite.name}" lost power during maintenance and cannot be restored automatically.` };
        }
        if (satellite.currentPowerWh < satellite.operationalPowerThresholdWh - EPSILON) {
          return { valid: false, reason: `Satellite "${satellite.name}" is below its operational power threshold.` };
        }
        return { valid: true, reason: null };
      }
      case "ground-station-maintenance-completion": {
        const station = findStation(state, event.targetId);
        if (station === undefined) return { valid: false, reason: `Ground station "${event.targetId}" does not exist.` };
        if (station.status !== "offline") return { valid: false, reason: `Ground station "${station.name}" is not offline at maintenance completion.` };
        return { valid: true, reason: null };
      }
      case "satellite-repositioning-completion": {
        const satellite = findSatellite(state, event.targetId);
        if (satellite === undefined) return { valid: false, reason: `Satellite "${event.targetId}" does not exist.` };
        if (!isCircularOrbitValue(event.parameters.orbit)) {
          return { valid: false, reason: "Repositioning completion requires a valid circular orbit." };
        }
        if (satellite.status === "offline") {
          if (state.activeDisruptions.some((entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id)) {
            return { valid: false, reason: `Satellite "${satellite.name}" lost power during the maneuver and cannot be restored.` };
          }
          if (satellite.currentPowerWh < satellite.operationalPowerThresholdWh - EPSILON) {
            return { valid: false, reason: `Satellite "${satellite.name}" is below its operational power threshold.` };
          }
        }
        return { valid: true, reason: null };
      }
      case "communication-capacity-change": {
        if (event.parameters.capacityMbps > MAX_GROUND_STATION_CAPACITY_MBPS) {
          return { valid: false, reason: "capacityMbps exceeds the supported maximum." };
        }
        if (event.targetKind === "satellite") {
          const satellite = findSatellite(state, event.targetId);
          if (satellite === undefined) return { valid: false, reason: `Satellite "${event.targetId}" does not exist.` };
        } else if (event.targetKind === "ground-station") {
          const station = findStation(state, event.targetId);
          if (station === undefined) return { valid: false, reason: `Ground station "${event.targetId}" does not exist.` };
        } else {
          return { valid: false, reason: "Target must be a satellite or ground station." };
        }
        return { valid: true, reason: null };
      }
      case "increased-communication-demand": {
        const node = event.parameters.node;
        const exists =
          node.kind === "satellite"
            ? findSatellite(state, node.id) !== undefined
            : findStation(state, node.id) !== undefined;
        if (!exists) return { valid: false, reason: `Demand target "${node.kind}:${node.id}" does not exist.` };
        return { valid: true, reason: null };
      }
      case "power-depletion": {
        const satellite = findSatellite(state, event.targetId);
        if (satellite === undefined) return { valid: false, reason: `Satellite "${event.targetId}" does not exist.` };
        if (state.activeDisruptions.some((entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id)) {
          return { valid: false, reason: `Satellite "${satellite.name}" is already without operational power.` };
        }
        return { valid: true, reason: null };
      }
      case "satellite-repositioning": {
        const satellite = findSatellite(state, event.targetId);
        if (satellite === undefined) return { valid: false, reason: `Satellite "${event.targetId}" does not exist.` };
        if (!isAvailableStatus(satellite.status)) return { valid: false, reason: `Satellite "${satellite.name}" is offline and cannot start a maneuver.` };
        if (satellite.currentPowerWh - event.parameters.powerCostWh < satellite.operationalPowerThresholdWh - EPSILON) {
          return {
            valid: false,
            reason: `Satellite "${satellite.name}" lacks enough energy: ${event.parameters.powerCostWh} Wh is required above its ${satellite.operationalPowerThresholdWh} Wh threshold.`,
          };
        }
        const cost = getOperationsEventBudgetCost(event, state);
        if (cost > budgetRemaining(state) + EPSILON) {
          return { valid: false, reason: `Insufficient operational budget: ${cost} units required, ${budgetRemaining(state)} remaining.` };
        }
        return { valid: true, reason: null };
      }
      case "infrastructure-upgrade": {
        if (event.parameters.capacityMbps > MAX_GROUND_STATION_CAPACITY_MBPS) {
          return { valid: false, reason: "capacityMbps exceeds the supported maximum." };
        }
        const target =
          event.targetKind === "satellite"
            ? findSatellite(state, event.targetId)
            : event.targetKind === "ground-station"
              ? findStation(state, event.targetId)
              : undefined;
        if (target === undefined) return { valid: false, reason: `Upgrade target "${event.targetId}" does not exist.` };
        if (event.parameters.capacityMbps <= target.communicationCapacityMbps + EPSILON) {
          return { valid: false, reason: `Upgrade must increase capacity above the current ${target.communicationCapacityMbps} Mbps.` };
        }
        const cost = getOperationsEventBudgetCost(event, state);
        if (cost > budgetRemaining(state) + EPSILON) {
          return { valid: false, reason: `Insufficient operational budget: ${cost} units required, ${budgetRemaining(state)} remaining.` };
        }
        return { valid: true, reason: null };
      }
      case "space-weather": {
        const effectId = `ops-weather-${event.id}`;
        if (state.environmentalEffects.some((effect) => effect.id === effectId)) {
          return { valid: false, reason: "A space-weather effect for this event is already active." };
        }
        if (event.parameters.affectedSatelliteIds !== null) {
          for (const satelliteId of event.parameters.affectedSatelliteIds) {
            if (findSatellite(state, satelliteId) === undefined) {
              return { valid: false, reason: `Satellite "${satelliteId}" does not exist.` };
            }
          }
        }
        return { valid: true, reason: null };
      }
    }
  } catch (error) {
    return {
      valid: false,
      reason: error instanceof Error ? error.message : `${metadata.label} validation failed.`,
    };
  }
}

/** Filter and normalize a full schedule payload (used for persisted/initial states). */
export function validateOperationsSchedule(
  schedule: readonly OperationsScheduledEvent[],
): { valid: true; events: OperationsScheduledEvent[] } | { valid: false; reason: string } {
  const ids = new Set<string>();
  const events: OperationsScheduledEvent[] = [];
  for (const entry of schedule) {
    if (ids.has(entry.id)) {
      return { valid: false, reason: `Duplicate scheduled operations event id "${entry.id}".` };
    }
    ids.add(entry.id);
    const parsed = parseScheduledOperationsEvent(entry, { allowGenerated: true, checkedAtSimSeconds: entry.scheduledAtSimSeconds });
    if (!parsed.valid) return parsed;
    events.push(parsed.event);
  }
  return { valid: true, events };
}
