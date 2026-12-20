/**
 * Space-infrastructure simulation engine.
 *
 * This is the first implementation of the environment-agnostic
 * `SimulationEngine` contract. In Phase 2 it owns:
 *
 * - Satellite runtime state derived from orbital elements with the two-body
 *   circular-orbit model.
 * - Time stepping driven by whole fixed steps from the host orchestrator.
 * - Explicit satellite events: disable, enable, and orbit modification.
 *
 * It does not yet own links, visibility, coverage, or metrics. Those arrive in
 * Phases 3-5. Events for unsupported features are rejected with a clear reason
 * and never change state.
 *
 * Immutability: every method replaces the internal state object and the arrays
 * it changes. `getState()` returns the current immutable snapshot directly, so
 * previously returned snapshots never change.
 */

import {
  createEmptySimulationState,
} from "@/lib/simulation/core/SimulationState";
import { isSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import type { SimulationEngine, SimulationEventOutcome } from "@/lib/simulation/core/SimulationEngine";
import { assertValidSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { DEFAULT_ENVIRONMENT_ID } from "@/lib/simulation/shared/constants";
import {
  assertFiniteNonNegative,
  assertFiniteNumber,
  assertFinitePositive,
  assertValidGroundStation,
  assertValidSatelliteDefinition,
  isValidOrbitalElements,
} from "@/lib/simulation/shared/validation";
import { propagateOrbit, type OrbitState } from "./orbitalMechanics";
import type { GroundStation, OrbitalElements, Satellite, SatelliteDefinition } from "@/types/space";
import type {
  ActiveDisruption,
  SimulationConfig,
  SimulationEvent,
  SimulationState,
} from "@/types/simulation";

/** Initial conditions for a space scenario. Satellites are definitions, not runtime state. */
export interface SpaceScenarioInput {
  id: string | null;
  satellites: readonly SatelliteDefinition[];
  groundStations?: readonly GroundStation[];
}

function assertUniqueIds(items: readonly { id: string }[], label: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) {
      throw new RangeError(`Duplicate ${label} id "${item.id}".`);
    }
    seen.add(item.id);
  }
}

function createRuntimeSatellite(definition: SatelliteDefinition, unixSeconds: number): Satellite {
  assertValidSatelliteDefinition(definition);
  const { positionEciMeters, velocityEciMetersPerSecond } = propagateOrbit(definition.orbit, unixSeconds);
  return {
    ...definition,
    orbit: { ...definition.orbit },
    status: "operational",
    currentPowerWh: definition.powerCapacityWh,
    positionEciMeters,
    velocityEciMetersPerSecond,
  };
}

/**
 * Build a complete initial simulation state for a space scenario at t = 0.
 * Kinematics are computed at `config.epochUnixSeconds`. Statuses start as
 * `operational` and batteries start full.
 */
export function createSpaceInitialState(
  input: SpaceScenarioInput,
  config: SimulationConfig,
): SimulationState {
  assertValidSimulationConfig(config);

  const satellites = input.satellites.map((definition) =>
    createRuntimeSatellite(definition, config.epochUnixSeconds),
  );
  assertUniqueIds(satellites, "satellite");

  const groundStations = (input.groundStations ?? []).map((station) => {
    assertValidGroundStation(station);
    return { ...station };
  });
  assertUniqueIds(groundStations, "ground station");

  const base = createEmptySimulationState(config);
  return {
    ...base,
    scenarioId: input.id,
    satellites,
    groundStations,
  };
}

function reject(reason: string): SimulationEventOutcome {
  return { accepted: false, reason };
}

export class SpaceSimulationEngine implements SimulationEngine {
  readonly environmentId = DEFAULT_ENVIRONMENT_ID;

  private state: SimulationState | null = null;

  initialize(initialState: SimulationState): void {
    this.state = normalizeInitialState(initialState);
  }

  step(dtSeconds: number): void {
    const state = this.requireState();
    assertFinitePositive(dtSeconds, "dtSeconds");

    const simulationTimeSeconds = state.simulationTimeSeconds + dtSeconds;
    const unixSeconds = state.epochUnixSeconds + simulationTimeSeconds;
    const satellites = state.satellites.map((satellite) => {
      const kinematics = propagateOrbit(satellite.orbit, unixSeconds);
      return {
        ...satellite,
        positionEciMeters: kinematics.positionEciMeters,
        velocityEciMetersPerSecond: kinematics.velocityEciMetersPerSecond,
      };
    });

    this.state = {
      ...state,
      simulationTimeSeconds,
      satellites,
    };
  }

  dispatchEvent(event: SimulationEvent): SimulationEventOutcome {
    const state = this.requireState();
    if (!isSimulationEvent(event)) {
      return reject("Invalid simulation event envelope.");
    }

    switch (event.type) {
      case "SATELLITE_DISABLED":
        return this.applySatelliteDisabled(state, event);
      case "SATELLITE_ENABLED":
        return this.applySatelliteEnabled(state, event);
      case "ORBIT_MODIFIED":
        return this.applyOrbitModified(state, event);
      default:
        return reject(
          `Event type ${event.type} is not supported by the space engine yet. It is scheduled for a later phase.`,
        );
    }
  }

  getState(): Readonly<SimulationState> {
    return this.requireState();
  }

  reset(initialState: SimulationState): void {
    this.state = normalizeInitialState(initialState);
  }

  private requireState(): SimulationState {
    if (this.state === null) {
      throw new Error("SpaceSimulationEngine is not initialized. Call initialize() first.");
    }
    return this.state;
  }

  private applySatelliteDisabled(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SATELLITE_DISABLED" }>,
  ): SimulationEventOutcome {
    const satelliteId: unknown = event.payload.satelliteId;
    if (typeof satelliteId !== "string" || satelliteId.length === 0) {
      return reject("SATELLITE_DISABLED requires a non-empty satelliteId.");
    }
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite "${satelliteId}" does not exist.`);
    }
    if (target.status === "offline") {
      return reject(`Satellite "${satelliteId}" is already offline.`);
    }

    const reason: unknown = event.payload.reason;
    const disruption: ActiveDisruption = {
      id: event.id,
      kind: "satellite-disabled",
      targetId: target.id,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      description:
        typeof reason === "string" && reason.trim().length > 0
          ? reason.trim()
          : `Satellite ${target.name} disabled.`,
    };

    this.state = {
      ...state,
      satellites: state.satellites.map((satellite) =>
        satellite.id === target.id ? { ...satellite, status: "offline" } : satellite,
      ),
      activeDisruptions: [
        ...state.activeDisruptions.filter(
          (entry) => !(entry.kind === "satellite-disabled" && entry.targetId === target.id),
        ),
        disruption,
      ],
    };
    return { accepted: true };
  }

  private applySatelliteEnabled(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SATELLITE_ENABLED" }>,
  ): SimulationEventOutcome {
    const satelliteId: unknown = event.payload.satelliteId;
    if (typeof satelliteId !== "string" || satelliteId.length === 0) {
      return reject("SATELLITE_ENABLED requires a non-empty satelliteId.");
    }
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite "${satelliteId}" does not exist.`);
    }
    if (target.status !== "offline") {
      return reject(`Satellite "${satelliteId}" is not offline.`);
    }

    this.state = {
      ...state,
      satellites: state.satellites.map((satellite) =>
        satellite.id === target.id ? { ...satellite, status: "operational" } : satellite,
      ),
      activeDisruptions: state.activeDisruptions.filter(
        (entry) => !(entry.kind === "satellite-disabled" && entry.targetId === target.id),
      ),
    };
    return { accepted: true };
  }

  private applyOrbitModified(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "ORBIT_MODIFIED" }>,
  ): SimulationEventOutcome {
    const satelliteId: unknown = event.payload.satelliteId;
    if (typeof satelliteId !== "string" || satelliteId.length === 0) {
      return reject("ORBIT_MODIFIED requires a non-empty satelliteId.");
    }
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite "${satelliteId}" does not exist.`);
    }

    const orbit: unknown = event.payload.orbit;
    if (!isOrbitalElementsShape(orbit)) {
      return reject("ORBIT_MODIFIED requires valid orbital elements.");
    }
    const nextOrbit: OrbitalElements = orbit;

    let kinematics: OrbitState;
    try {
      kinematics = propagateOrbit(nextOrbit, state.epochUnixSeconds + state.simulationTimeSeconds);
    } catch (error) {
      return reject(error instanceof Error ? error.message : "Orbit is not supported by the current model.");
    }

    this.state = {
      ...state,
      satellites: state.satellites.map((satellite) =>
        satellite.id === target.id
          ? {
              ...satellite,
              orbit: { ...nextOrbit },
              positionEciMeters: kinematics.positionEciMeters,
              velocityEciMetersPerSecond: kinematics.velocityEciMetersPerSecond,
            }
          : satellite,
      ),
    };
    return { accepted: true };
  }
}

function isOrbitalElementsShape(value: unknown): value is OrbitalElements {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  return isValidOrbitalElements(value as OrbitalElements);
}

/**
 * Validate and copy a state before the engine uses it. Kinematics are always
 * recomputed from orbital elements and the state's current simulated time, so
 * stored or stale position fields can never override the model.
 */
function normalizeInitialState(initialState: SimulationState): SimulationState {
  assertFiniteNonNegative(initialState.simulationTimeSeconds, "initialState.simulationTimeSeconds");
  assertFiniteNumber(initialState.epochUnixSeconds, "initialState.epochUnixSeconds");

  if (initialState.epochUnixSeconds < 0) {
    throw new RangeError("initialState.epochUnixSeconds must be zero or greater.");
  }
  if (initialState.scenarioId !== null && typeof initialState.scenarioId !== "string") {
    throw new RangeError("initialState.scenarioId must be a string or null.");
  }

  const unixSeconds = initialState.epochUnixSeconds + initialState.simulationTimeSeconds;

  const satellites = initialState.satellites.map((satellite) => {
    assertValidSatelliteDefinition(satellite);
    if (
      satellite.status !== "operational" &&
      satellite.status !== "degraded" &&
      satellite.status !== "offline"
    ) {
      throw new RangeError(`Satellite "${satellite.id}" has an unknown status.`);
    }
    const kinematics = propagateOrbit(satellite.orbit, unixSeconds);
    return {
      ...satellite,
      orbit: { ...satellite.orbit },
      positionEciMeters: kinematics.positionEciMeters,
      velocityEciMetersPerSecond: kinematics.velocityEciMetersPerSecond,
    };
  });
  assertUniqueIds(satellites, "satellite");

  const groundStations = initialState.groundStations.map((station) => {
    assertValidGroundStation(station);
    return { ...station };
  });
  assertUniqueIds(groundStations, "ground station");

  return {
    ...initialState,
    satellites,
    groundStations,
    links: initialState.links.map((link) => ({ ...link })),
    activeDisruptions: initialState.activeDisruptions.map((entry) => ({ ...entry })),
    metrics: initialState.metrics === null ? null : { ...initialState.metrics },
  };
}

