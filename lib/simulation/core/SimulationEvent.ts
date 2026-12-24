/**
 * Typed event construction and runtime guards for simulation events.
 *
 * Events are the only way user actions and scenario disruptions change the
 * simulation. Each event carries a caller-assigned id, a source, an optional
 * description, and simulation time, so a recorded sequence of events reproduces
 * identical results when replayed with identical initial conditions.
 */

import { assertFiniteNonNegative } from "@/lib/simulation/shared/validation";
import type {
  SimulationEvent,
  SimulationEventPayloads,
  SimulationEventSource,
  SimulationEventType,
} from "@/types/simulation";

/**
 * Exhaustive runtime list of event types. If a new member is added to
 * `SimulationEventPayloads`, this record fails to compile until it is listed.
 */
const EVENT_TYPE_FLAGS: Readonly<Record<SimulationEventType, true>> = {
  SATELLITE_DISABLED: true,
  SATELLITE_ENABLED: true,
  SATELLITE_ADDED: true,
  SATELLITE_MODIFIED: true,
  SATELLITE_REMOVED: true,
  GROUND_STATION_DISABLED: true,
  GROUND_STATION_ENABLED: true,
  GROUND_STATION_ADDED: true,
  GROUND_STATION_MODIFIED: true,
  GROUND_STATION_REMOVED: true,
  COMMUNICATION_FAILURE: true,
  COMMUNICATION_RESTORED: true,
  POWER_DEPLETED: true,
  POWER_RESTORED: true,
  SATELLITE_POWER_CHANGED: true,
  ORBIT_MODIFIED: true,
  DEMAND_CHANGED: true,
  SPACE_WEATHER_STARTED: true,
  SPACE_WEATHER_ENDED: true,
  COMMUNICATION_INTERFERENCE_STARTED: true,
  COMMUNICATION_INTERFERENCE_ENDED: true,
  DEMAND_SURGE_STARTED: true,
  DEMAND_SURGE_ENDED: true,
  SCENARIO_COMPLETED: true,
  OPERATIONS_STARTED: true,
  OPERATIONS_EVENT_SCHEDULED: true,
  OPERATIONS_EVENT_CANCELLED: true,
  OPERATIONS_POLICY_CHANGED: true,
  OPERATIONS_DEMAND_CHANGED: true,
  OPERATIONS_MISSION_SET: true,
  OPERATIONS_MISSION_REMOVED: true,
  OPERATIONS_DURATION_SET: true,
};

const EVENT_SOURCES: readonly SimulationEventSource[] = ["user", "scenario", "automatic"];

export const SIMULATION_EVENT_TYPES = Object.keys(EVENT_TYPE_FLAGS) as SimulationEventType[];

export interface SimulationEventContext {
  /** Deterministic, caller-assigned event identifier. */
  id: string;
  /** Simulation time (seconds since epoch) at which the event occurs. */
  occurredAtSimSeconds: number;
  /** Origin of the event. Defaults to `"user"`. */
  source?: SimulationEventSource;
  /** Optional operator-readable description. */
  description?: string;
}

export function isSimulationEventType(value: unknown): value is SimulationEventType {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(EVENT_TYPE_FLAGS, value);
}

export function isSimulationEventSource(value: unknown): value is SimulationEventSource {
  return typeof value === "string" && EVENT_SOURCES.includes(value as SimulationEventSource);
}

/**
 * Create a strongly typed event. Payload fields are checked by the engine that
 * processes the event; this function checks the common envelope.
 */
export function createSimulationEvent<K extends SimulationEventType>(
  type: K,
  payload: SimulationEventPayloads[K],
  context: SimulationEventContext,
): Extract<SimulationEvent, { type: K }> {
  if (context.id.trim().length === 0) {
    throw new RangeError("Simulation event id must be a non-empty string.");
  }
  assertFiniteNonNegative(context.occurredAtSimSeconds, "occurredAtSimSeconds");
  const source = context.source ?? "user";
  if (!isSimulationEventSource(source)) {
    throw new RangeError(`Unknown simulation event source "${String(source)}".`);
  }
  const event: Record<string, unknown> = {
    id: context.id,
    type,
    occurredAtSimSeconds: context.occurredAtSimSeconds,
    source,
    payload,
  };
  if (context.description !== undefined) {
    event.description = context.description;
  }
  return event as Extract<SimulationEvent, { type: K }>;
}

/**
 * Structural guard for untrusted event-like values (e.g. loaded from storage).
 * It checks the envelope only; the engine validates the payload semantics.
 */
export function isSimulationEvent(value: unknown): value is SimulationEvent {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== "string" || candidate.id.trim().length === 0) {
    return false;
  }
  if (
    typeof candidate.occurredAtSimSeconds !== "number" ||
    !Number.isFinite(candidate.occurredAtSimSeconds) ||
    candidate.occurredAtSimSeconds < 0
  ) {
    return false;
  }
  if (!isSimulationEventType(candidate.type)) {
    return false;
  }
  if (!isSimulationEventSource(candidate.source)) {
    return false;
  }
  if (candidate.description !== undefined && typeof candidate.description !== "string") {
    return false;
  }
  return typeof candidate.payload === "object" && candidate.payload !== null;
}
