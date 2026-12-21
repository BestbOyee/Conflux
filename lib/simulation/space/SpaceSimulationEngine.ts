/**
 * Space-infrastructure simulation engine.
 *
 * Owns:
 * - Satellite runtime state derived from orbital elements with the two-body
 *   circular-orbit model.
 * - Ground-station runtime state with geodetic coordinates and derived
 *   visibility lists.
 * - Dynamic communication links and network metrics computed by the pure
 *   modules in `lib/simulation/space/visibility.ts` and
 *   `lib/simulation/network/**`.
 * - Time stepping driven by whole fixed steps from the host orchestrator.
 * - Explicit events: satellite disable/enable, orbit modification, ground
 *   station add/modify/remove/disable/enable.
 *
 * The network graph is rebuilt:
 * - at initialization/reset,
 * - after every `networkUpdateIntervalSeconds` of simulated time during
 *   stepping (default 1 s, the fixed step),
 * - immediately after any accepted event that changes infrastructure.
 *
 * Immutability: every method replaces the internal state object and the arrays
 * it changes. `getState()` returns the current immutable snapshot directly, so
 * previously returned snapshots never change.
 */

import { createEmptySimulationState } from "@/lib/simulation/core/SimulationState";
import { isSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import type { SimulationEngine, SimulationEventOutcome } from "@/lib/simulation/core/SimulationEngine";
import { assertValidSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import {
  DEFAULT_ENVIRONMENT_ID,
  DEFAULT_NETWORK_UPDATE_INTERVAL_SECONDS,
} from "@/lib/simulation/shared/constants";
import {
  assertFiniteNonNegative,
  assertFiniteNumber,
  assertFinitePositive,
  assertValidGroundStation,
  assertValidSatelliteDefinition,
  isValidGroundStation,
  isValidOrbitalElements,
} from "@/lib/simulation/shared/validation";
import { computeNetwork } from "@/lib/simulation/network/networkModel";
import { applyGroundStationChanges } from "./groundStations";
import { propagateOrbit, type OrbitState } from "./orbitalMechanics";
import type {
  GroundStation,
  GroundStationChanges,
  OrbitalElements,
  Satellite,
  SatelliteDefinition,
} from "@/types/space";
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

export interface SpaceSimulationEngineOptions {
  /** Optional inter-satellite links. Off unless enabled here or by a scenario. */
  interSatelliteLinksEnabled?: boolean;
  /** Simulated seconds between scheduled network rebuilds. Default 1 s. */
  networkUpdateIntervalSeconds?: number;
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
 * `operational` and batteries start full. Links and metrics are computed when
 * the engine initializes/resets, not here.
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
    return {
      ...station,
      visibleSatelliteIds: [],
      activeLinkIds: [],
    };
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

function isGroundStationPayload(value: unknown): value is GroundStation {
  return isValidGroundStation(value as GroundStation);
}

export class SpaceSimulationEngine implements SimulationEngine {
  readonly environmentId = DEFAULT_ENVIRONMENT_ID;

  private readonly interSatelliteLinksEnabled: boolean;
  private readonly networkUpdateIntervalSeconds: number;
  private state: SimulationState | null = null;
  private lastNetworkUpdateSimSeconds = 0;

  constructor(options: SpaceSimulationEngineOptions = {}) {
    this.interSatelliteLinksEnabled = options.interSatelliteLinksEnabled ?? false;
    const interval =
      options.networkUpdateIntervalSeconds ?? DEFAULT_NETWORK_UPDATE_INTERVAL_SECONDS;
    assertFinitePositive(interval, "networkUpdateIntervalSeconds");
    this.networkUpdateIntervalSeconds = interval;
  }

  initialize(initialState: SimulationState): void {
    this.state = this.prepareState(initialState);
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

    const nextState: SimulationState = {
      ...state,
      simulationTimeSeconds,
      satellites,
    };

    if (
      simulationTimeSeconds + 1e-9 >=
      this.lastNetworkUpdateSimSeconds + this.networkUpdateIntervalSeconds
    ) {
      this.state = this.refreshNetwork(nextState);
    } else {
      this.state = nextState;
    }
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
      case "GROUND_STATION_DISABLED":
        return this.applyGroundStationDisabled(state, event);
      case "GROUND_STATION_ENABLED":
        return this.applyGroundStationEnabled(state, event);
      case "GROUND_STATION_ADDED":
        return this.applyGroundStationAdded(state, event);
      case "GROUND_STATION_MODIFIED":
        return this.applyGroundStationModified(state, event);
      case "GROUND_STATION_REMOVED":
        return this.applyGroundStationRemoved(state, event);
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
    this.state = this.prepareState(initialState);
  }

  private requireState(): SimulationState {
    if (this.state === null) {
      throw new Error("SpaceSimulationEngine is not initialized. Call initialize() first.");
    }
    return this.state;
  }

  private prepareState(initialState: SimulationState): SimulationState {
    const normalized = normalizeInitialState(initialState);
    this.lastNetworkUpdateSimSeconds = normalized.simulationTimeSeconds;
    return this.refreshNetwork(normalized);
  }

  /**
   * Rebuild links, station runtime lists, and metrics at the state's simulated
   * time. Also resets the scheduled-update timer because the network is current.
   */
  private refreshNetwork(state: SimulationState): SimulationState {
    const unixSeconds = state.epochUnixSeconds + state.simulationTimeSeconds;
    const result = computeNetwork({
      satellites: state.satellites,
      groundStations: state.groundStations,
      unixSeconds,
      interSatelliteLinksEnabled: this.interSatelliteLinksEnabled,
    });
    this.lastNetworkUpdateSimSeconds = state.simulationTimeSeconds;
    return {
      ...state,
      links: result.links,
      groundStations: result.groundStations,
      metrics: result.metrics,
    };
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

    this.state = this.refreshNetwork({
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
    });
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

    this.state = this.refreshNetwork({
      ...state,
      satellites: state.satellites.map((satellite) =>
        satellite.id === target.id ? { ...satellite, status: "operational" } : satellite,
      ),
      activeDisruptions: state.activeDisruptions.filter(
        (entry) => !(entry.kind === "satellite-disabled" && entry.targetId === target.id),
      ),
    });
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

    this.state = this.refreshNetwork({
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
    });
    return { accepted: true };
  }

  private applyGroundStationDisabled(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_DISABLED" }>,
  ): SimulationEventOutcome {
    const groundStationId: unknown = event.payload.groundStationId;
    if (typeof groundStationId !== "string" || groundStationId.length === 0) {
      return reject("GROUND_STATION_DISABLED requires a non-empty groundStationId.");
    }
    const target = state.groundStations.find((station) => station.id === groundStationId);
    if (target === undefined) {
      return reject(`Ground station "${groundStationId}" does not exist.`);
    }
    if (target.status === "offline") {
      return reject(`Ground station "${groundStationId}" is already offline.`);
    }

    const reason: unknown = event.payload.reason;
    const disruption: ActiveDisruption = {
      id: event.id,
      kind: "ground-station-disabled",
      targetId: target.id,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      description:
        typeof reason === "string" && reason.trim().length > 0
          ? reason.trim()
          : `Ground station ${target.name} disabled.`,
    };

    this.state = this.refreshNetwork({
      ...state,
      groundStations: state.groundStations.map((station) =>
        station.id === target.id ? { ...station, status: "offline" } : station,
      ),
      activeDisruptions: [
        ...state.activeDisruptions.filter(
          (entry) => !(entry.kind === "ground-station-disabled" && entry.targetId === target.id),
        ),
        disruption,
      ],
    });
    return { accepted: true };
  }

  private applyGroundStationEnabled(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_ENABLED" }>,
  ): SimulationEventOutcome {
    const groundStationId: unknown = event.payload.groundStationId;
    if (typeof groundStationId !== "string" || groundStationId.length === 0) {
      return reject("GROUND_STATION_ENABLED requires a non-empty groundStationId.");
    }
    const target = state.groundStations.find((station) => station.id === groundStationId);
    if (target === undefined) {
      return reject(`Ground station "${groundStationId}" does not exist.`);
    }
    if (target.status !== "offline") {
      return reject(`Ground station "${groundStationId}" is not offline.`);
    }

    this.state = this.refreshNetwork({
      ...state,
      groundStations: state.groundStations.map((station) =>
        station.id === target.id ? { ...station, status: "operational" } : station,
      ),
      activeDisruptions: state.activeDisruptions.filter(
        (entry) => !(entry.kind === "ground-station-disabled" && entry.targetId === target.id),
      ),
    });
    return { accepted: true };
  }

  private applyGroundStationAdded(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_ADDED" }>,
  ): SimulationEventOutcome {
    const groundStation: unknown = event.payload.groundStation;
    if (!isGroundStationPayload(groundStation)) {
      return reject("GROUND_STATION_ADDED requires a valid ground station.");
    }
    if (state.groundStations.some((station) => station.id === groundStation.id)) {
      return reject(`Ground station "${groundStation.id}" already exists.`);
    }
    const added: GroundStation = {
      ...groundStation,
      visibleSatelliteIds: [],
      activeLinkIds: [],
    };
    this.state = this.refreshNetwork({
      ...state,
      groundStations: [...state.groundStations, added],
    });
    return { accepted: true };
  }

  private applyGroundStationModified(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_MODIFIED" }>,
  ): SimulationEventOutcome {
    const groundStationId: unknown = event.payload.groundStationId;
    if (typeof groundStationId !== "string" || groundStationId.length === 0) {
      return reject("GROUND_STATION_MODIFIED requires a non-empty groundStationId.");
    }
    const target = state.groundStations.find((station) => station.id === groundStationId);
    if (target === undefined) {
      return reject(`Ground station "${groundStationId}" does not exist.`);
    }
    const changes: unknown = event.payload.changes;
    if (typeof changes !== "object" || changes === null || Array.isArray(changes)) {
      return reject("GROUND_STATION_MODIFIED requires a changes object.");
    }

    let updated: GroundStation;
    try {
      updated = applyGroundStationChanges(target, changes as GroundStationChanges);
    } catch (error) {
      return reject(error instanceof Error ? error.message : "Ground station changes are invalid.");
    }

    this.state = this.refreshNetwork({
      ...state,
      groundStations: state.groundStations.map((station) =>
        station.id === target.id ? updated : station,
      ),
    });
    return { accepted: true };
  }

  private applyGroundStationRemoved(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_REMOVED" }>,
  ): SimulationEventOutcome {
    const groundStationId: unknown = event.payload.groundStationId;
    if (typeof groundStationId !== "string" || groundStationId.length === 0) {
      return reject("GROUND_STATION_REMOVED requires a non-empty groundStationId.");
    }
    const target = state.groundStations.find((station) => station.id === groundStationId);
    if (target === undefined) {
      return reject(`Ground station "${groundStationId}" does not exist.`);
    }

    this.state = this.refreshNetwork({
      ...state,
      groundStations: state.groundStations.filter((station) => station.id !== target.id),
      activeDisruptions: state.activeDisruptions.filter(
        (entry) => !(entry.kind === "ground-station-disabled" && entry.targetId === target.id),
      ),
    });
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
    return {
      ...station,
      visibleSatelliteIds: [...station.visibleSatelliteIds],
      activeLinkIds: [...station.activeLinkIds],
    };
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
