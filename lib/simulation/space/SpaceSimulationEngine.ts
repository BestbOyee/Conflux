/**
 * Space-infrastructure simulation engine.
 *
 * Owns:
 * - Satellite runtime state derived from orbital elements with the two-body
 *   circular-orbit model and a simplified battery model.
 * - Ground-station runtime state with geodetic coordinates and derived
 *   visibility lists.
 * - Dynamic communication links, demand allocation, and network metrics.
 * - Explicit typed events for satellite/station failures and restorations,
 *   link failures/restorations, power changes, demand changes, orbit edits,
 *   and station management.
 * - A deterministic central event/cascade processor and chronological history.
 *
 * The network graph is rebuilt:
 * - at initialization/reset,
 * - after every `networkUpdateIntervalSeconds` of simulated time during
 *   stepping (default 1 s, the fixed step),
 * - immediately after any accepted event that changes infrastructure or demand,
 * - immediately after automatic power-depletion failures.
 *
 * Disruption rules (Phase 4):
 * - Direct failures mark the target offline (satellite/station) or failed
 *   (link) and rebuild the network.
 * - Disconnected or ground-unreachable nodes remain operational; they are
 *   recorded as indirect consequences, not as failed infrastructure.
 * - The only automatic secondary failure event is power depletion when a
 *   satellite battery is below its operational threshold. Overload is reported
 *   but does not automatically fail endpoints.
 * - Failed link ids persist until COMMUNICATION_RESTORED. Visibility rebuilds
 *   never recreate a manually failed link.
 *
 * Immutability: every method replaces the internal state object and changed
 * arrays. `getState()` returns the current immutable snapshot directly.
 */

import { createEmptySimulationState } from "@/lib/simulation/core/SimulationState";
import { createSimulationEvent, isSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import type { SimulationEngine, SimulationEventOutcome } from "@/lib/simulation/core/SimulationEngine";
import { assertValidSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import {
  DEFAULT_ENVIRONMENT_ID,
  DEFAULT_NETWORK_UPDATE_INTERVAL_SECONDS,
  MAX_CASCADE_ITERATIONS,
  MAX_NODE_DEMAND_MBPS,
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
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { validateSimulationEventPayload } from "@/lib/simulation/failures/eventValidation";
import {
  advanceSatellitePowerWithRates,
  isBelowOperationalPowerThreshold,
} from "@/lib/simulation/failures/power";
import { getSatelliteEnvironmentModifiers } from "@/lib/simulation/environment/effects";
import {
  addScenarioDisruptionEventId,
  addUserInterventionEventId,
  cloneScenarioRunState,
  isScenarioDisruptionEventType,
  observeScenarioRun,
  resolveScheduledEventDueTime,
  scenarioScheduleEventId,
} from "@/lib/simulation/environment/scenarioRun";
import {
  evaluateDisruptionConsequences,
  getLinkEndpointNodeKeys,
} from "@/lib/simulation/failures/impact";
import { applyGroundStationChanges } from "./groundStations";
import {
  applySatelliteChanges,
  isValidSatelliteDefinitionPayload,
  type SatelliteChanges,
} from "./satellites";
import { propagateOrbit, type OrbitState } from "./orbitalMechanics";
import type {
  CommunicationInterferenceEffect,
  DemandSurgeEffect,
  EnvironmentalEffect,
  SpaceWeatherEffect,
} from "@/types/environment";
import type {
  GroundStation,
  GroundStationChanges,
  OrbitalElements,
  Satellite,
  SatelliteDefinition,
} from "@/types/space";
import type {
  ActiveDisruption,
  ScenarioRunState,
  SimulationConfig,
  SimulationEvent,
  SimulationEventPayloads,
  SimulationEventRecord,
  SimulationEventType,
  SimulationState,
} from "@/types/simulation";

/** Initial conditions for a space scenario. Satellites are definitions, not runtime state. */
export interface SpaceScenarioInput {
  id: string | null;
  satellites: readonly SatelliteDefinition[];
  groundStations?: readonly GroundStation[];
  demandByNodeKey?: Readonly<Record<string, number>>;
  failedLinkIds?: readonly string[];
  /** Optional initial battery energy overrides keyed by satellite id. Watt-hours. */
  initialSatellitePowerWhBySatelliteId?: Readonly<Record<string, number>>;
  /** Optional advanced-scenario schedule/observation state. */
  scenarioRun?: ScenarioRunState | null;
}

export interface SpaceSimulationEngineOptions {
  /** Optional inter-satellite links. Off unless enabled here or by a scenario. */
  interSatelliteLinksEnabled?: boolean;
  /** Simulated seconds between scheduled network rebuilds. Default 1 s. */
  networkUpdateIntervalSeconds?: number;
}

type TargetKind = SimulationEventRecord["targetKind"];

interface FollowUpEvent {
  type: "POWER_DEPLETED" | "POWER_RESTORED";
  payload: SimulationEventPayloads["POWER_DEPLETED"] | SimulationEventPayloads["POWER_RESTORED"];
  description: string;
}

type ApplyOutcome =
  | { accepted: false; reason: string }
  | {
      accepted: true;
      nextState: SimulationState;
      targetKind: TargetKind;
      targetId: string;
      description: string;
      causeSummary: string;
      directEffects: string[];
      affectedNodeKeys: string[];
      affectedLinkIds: string[];
      followUps: FollowUpEvent[];
    };

interface QueueItem {
  event: SimulationEvent;
  causedByEventId: string | null;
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

function assertValidDemandMap(demandByNodeKey: Record<string, number>): void {
  for (const [key, value] of Object.entries(demandByNodeKey)) {
    if (key.trim().length === 0) {
      throw new RangeError("Demand node keys must be non-empty.");
    }
    assertFiniteNonNegative(value, `demandByNodeKey["${key}"]`);
    if (value > MAX_NODE_DEMAND_MBPS) {
      throw new RangeError(`demandByNodeKey["${key}"] must be at most ${MAX_NODE_DEMAND_MBPS} Mbps.`);
    }
  }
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
  const initialPower = input.initialSatellitePowerWhBySatelliteId ?? {};
  for (const [satelliteId, powerWh] of Object.entries(initialPower)) {
    const target = satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      throw new RangeError(`initialSatellitePowerWhBySatelliteId references unknown satellite "${satelliteId}".`);
    }
    assertFiniteNonNegative(powerWh, `initialSatellitePowerWhBySatelliteId["${satelliteId}"]`);
    if (powerWh > target.powerCapacityWh) {
      throw new RangeError(
        `initialSatellitePowerWhBySatelliteId["${satelliteId}"] cannot exceed satellite powerCapacityWh (${target.powerCapacityWh} Wh).`,
      );
    }
    target.currentPowerWh = powerWh;
  }

  const groundStations = (input.groundStations ?? []).map((station) => {
    assertValidGroundStation(station);
    return {
      ...station,
      visibleSatelliteIds: [],
      activeLinkIds: [],
    };
  });
  assertUniqueIds(groundStations, "ground station");

  const demandByNodeKey: Record<string, number> = { ...(input.demandByNodeKey ?? {}) };
  assertValidDemandMap(demandByNodeKey);
  const failedLinkIds = [...new Set(input.failedLinkIds ?? [])].sort();
  if (failedLinkIds.some((id) => id.trim().length === 0)) {
    throw new RangeError("failedLinkIds must contain non-empty link ids.");
  }

  const base = createEmptySimulationState(config);
  return {
    ...base,
    scenarioId: input.id,
    satellites,
    groundStations,
    failedLinkIds,
    demandByNodeKey,
    scenarioRun: input.scenarioRun === undefined || input.scenarioRun === null
      ? null
      : cloneScenarioRunState(input.scenarioRun),
  };
}

function reject(reason: string): { accepted: false; reason: string } {
  return { accepted: false, reason };
}

function isGroundStationPayload(value: unknown): value is GroundStation {
  return isValidGroundStation(value as GroundStation);
}

function isOrbitalElementsShape(value: unknown): value is OrbitalElements {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  return isValidOrbitalElements(value as OrbitalElements);
}

function availableStatus(status: Satellite["status"]): boolean {
  return status === "operational" || status === "degraded";
}

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

function describeReason(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function createEnvironmentalEndEvent(effect: EnvironmentalEffect): SimulationEvent {
  const context = {
    id: `auto-${effect.kind}-ended-${effect.id}`,
    occurredAtSimSeconds: Math.max(0, effect.endsAtSimSeconds),
    source: "automatic" as const,
    description: `${effect.label} ended; affected systems begin to recover.`,
  };
  switch (effect.kind) {
    case "space-weather":
      return createSimulationEvent(
        "SPACE_WEATHER_ENDED",
        { effectId: effect.id, reason: "Space-weather duration elapsed." },
        context,
      );
    case "communication-interference":
      return createSimulationEvent(
        "COMMUNICATION_INTERFERENCE_ENDED",
        { effectId: effect.id, reason: "Interference duration elapsed." },
        context,
      );
    case "demand-surge":
      return createSimulationEvent(
        "DEMAND_SURGE_ENDED",
        { effectId: effect.id, reason: "Demand surge duration elapsed." },
        context,
      );
  }
}

function createScheduledEventFromEntry(
  eventId: string,
  entry: { event: { type: SimulationEventType; payload: unknown; description?: string }; label: string },
  occurredAtSimSeconds: number,
): SimulationEvent {
  return createSimulationEvent(
    entry.event.type as never,
    entry.event.payload as never,
    {
      id: eventId,
      occurredAtSimSeconds,
      source: "scenario",
      description: entry.event.description ?? entry.label,
    },
  ) as SimulationEvent;
}

function describeEventTarget(
  type: SimulationEventType,
  payload: unknown,
  eventDescription?: string,
): string {
  if (eventDescription !== undefined && eventDescription.trim().length > 0) {
    return eventDescription.trim();
  }
  const p = payload as Record<string, unknown>;
  const targetId =
    typeof p.satelliteId === "string"
      ? p.satelliteId
      : typeof p.groundStationId === "string"
        ? p.groundStationId
        : typeof p.linkId === "string"
          ? p.linkId
          : "network";
  switch (type) {
    case "SATELLITE_DISABLED":
      return `Satellite ${targetId} disabled.`;
    case "SATELLITE_ENABLED":
      return `Satellite ${targetId} restored.`;
    case "SATELLITE_ADDED":
      return "Satellite added.";
    case "SATELLITE_MODIFIED":
      return `Satellite ${targetId} modified.`;
    case "SATELLITE_REMOVED":
      return `Satellite ${targetId} removed.`;
    case "GROUND_STATION_DISABLED":
      return `Ground station ${targetId} disabled.`;
    case "GROUND_STATION_ENABLED":
      return `Ground station ${targetId} restored.`;
    case "GROUND_STATION_ADDED":
      return "Ground station added.";
    case "GROUND_STATION_MODIFIED":
      return `Ground station ${targetId} modified.`;
    case "GROUND_STATION_REMOVED":
      return `Ground station ${targetId} removed.`;
    case "COMMUNICATION_FAILURE":
      return `Communication link ${targetId} interrupted.`;
    case "COMMUNICATION_RESTORED":
      return `Communication link ${targetId} restored.`;
    case "POWER_DEPLETED":
      return `Satellite ${targetId} lost operational power.`;
    case "POWER_RESTORED":
      return `Satellite ${targetId} power restored.`;
    case "SATELLITE_POWER_CHANGED":
      return `Satellite ${targetId} battery level changed.`;
    case "ORBIT_MODIFIED":
      return `Satellite ${targetId} orbit modified.`;
    case "DEMAND_CHANGED":
      return "Communication demand changed.";
    case "SPACE_WEATHER_STARTED":
      return "Space-weather event started.";
    case "SPACE_WEATHER_ENDED":
      return "Space-weather event ended.";
    case "COMMUNICATION_INTERFERENCE_STARTED":
      return "Communication interference started.";
    case "COMMUNICATION_INTERFERENCE_ENDED":
      return "Communication interference ended.";
    case "DEMAND_SURGE_STARTED":
      return "Demand surge started.";
    case "DEMAND_SURGE_ENDED":
      return "Demand surge ended.";
    case "SCENARIO_COMPLETED":
      return "Scenario completed.";
    default:
      return "Simulation event processed.";
  }
}

function uniqueAutoEventId(
  state: SimulationState,
  type: FollowUpEvent["type"],
  targetId: string,
  occurredAtSimSeconds: number,
): string {
  const base = `auto-${type.toLowerCase().replace(/_/g, "-")}-${targetId}-${occurredAtSimSeconds}`;
  let candidate = base;
  let suffix = 2;
  while (state.eventHistory.some((record) => record.id === candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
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
    // A completed scenario is frozen at its completion boundary so results and
    // objectives stay consistent. User interventions still apply at that time.
    if (state.scenarioRun?.completed === true) return;
    let effectiveDtSeconds = dtSeconds;
    if (state.scenarioRun !== null) {
      const remaining = state.scenarioRun.durationSimSeconds - state.simulationTimeSeconds;
      if (remaining > 1e-9 && effectiveDtSeconds > remaining) {
        effectiveDtSeconds = remaining;
      }
    }

    const simulationTimeSeconds = state.simulationTimeSeconds + effectiveDtSeconds;
    const unixSeconds = state.epochUnixSeconds + simulationTimeSeconds;
    const effects = state.environmentalEffects ?? [];
    const newlyDepletedSatelliteIds: string[] = [];

    const satellites = state.satellites.map((satellite) => {
      const kinematics = propagateOrbit(satellite.orbit, unixSeconds);
      const withMechanics: Satellite = {
        ...satellite,
        positionEciMeters: kinematics.positionEciMeters,
        velocityEciMetersPerSecond: kinematics.velocityEciMetersPerSecond,
      };
      const modifier = getSatelliteEnvironmentModifiers(satellite.id, effects);
      const withPower = advanceSatellitePowerWithRates(withMechanics, effectiveDtSeconds, {
        generationWatts:
          withMechanics.powerGenerationRateWatts * modifier.powerGenerationMultiplier,
        consumptionWatts:
          withMechanics.powerConsumptionRateWatts * modifier.powerConsumptionMultiplier,
      });
      if (
        availableStatus(satellite.status) &&
        isBelowOperationalPowerThreshold(withPower)
      ) {
        newlyDepletedSatelliteIds.push(satellite.id);
      }
      return withPower;
    });

    let nextState: SimulationState = {
      ...state,
      simulationTimeSeconds,
      satellites,
    };

    // Scenario progression and environmental recovery run on simulated time.
    nextState = this.processScheduledScenarioEvents(nextState, simulationTimeSeconds);
    nextState = this.processDueEnvironmentalEffectExpiries(nextState, simulationTimeSeconds);
    nextState = this.processScenarioCompletion(nextState, simulationTimeSeconds);

    if (newlyDepletedSatelliteIds.length > 0) {
      // Refresh before failures so consequences compare against the network at
      // the new simulated time.
      nextState = this.refreshNetwork(nextState);
      for (const satelliteId of newlyDepletedSatelliteIds) {
        const target = nextState.satellites.find((satellite) => satellite.id === satelliteId);
        if (target === undefined) {
          continue;
        }
        const event = createSimulationEvent(
          "POWER_DEPLETED",
          {
            satelliteId,
            reason: `Battery fell below operational threshold (${target.currentPowerWh.toFixed(1)} Wh < ${target.operationalPowerThresholdWh} Wh).`,
          },
          {
            id: uniqueAutoEventId(nextState, "POWER_DEPLETED", satelliteId, simulationTimeSeconds),
            occurredAtSimSeconds: simulationTimeSeconds,
            source: "automatic",
            description: `Satellite ${target.name} depleted its operational power reserve.`,
          },
        );
        const processed = this.processEventSequence(nextState, event, null);
        if (processed.accepted) {
          nextState = processed.state;
        }
      }
      this.state = nextState;
      return;
    }

    if (
      simulationTimeSeconds + 1e-9 >=
      this.lastNetworkUpdateSimSeconds + this.networkUpdateIntervalSeconds
    ) {
      this.state = this.refreshNetwork(nextState);
    } else {
      this.state = this.observeScenarioState(nextState);
    }
  }

  /** Process scenario-scheduled events whose simulated time or dependencies are satisfied. */
  private processScheduledScenarioEvents(
    state: SimulationState,
    simulationTimeSeconds: number,
  ): SimulationState {
    let current = state;
    if (current.scenarioRun === null) return current;
    const maxRounds = current.scenarioRun.schedule.length + 1;
    for (let round = 0; round < maxRounds; round += 1) {
      const run = current.scenarioRun;
      if (run === null) break;
      const processed = new Set([...run.firedScheduleIds, ...run.skippedScheduleIds]);
      const candidates: { entry: (typeof run.schedule)[number]; dueTime: number }[] = [];
      for (const entry of run.schedule) {
        if (processed.has(entry.id)) continue;
        const dueTime = resolveScheduledEventDueTime(
          run.scenarioId,
          entry,
          run.schedule,
          current.eventHistory,
        );
        if (dueTime === null || dueTime > simulationTimeSeconds + 1e-9) continue;
        candidates.push({ entry, dueTime });
      }
      if (candidates.length === 0) break;
      candidates.sort(
        (left, right) =>
          left.dueTime - right.dueTime || left.entry.id.localeCompare(right.entry.id),
      );
      let progressed = false;
      for (const { entry, dueTime } of candidates) {
        const latestRun = current.scenarioRun;
        if (latestRun === null) break;
        if (
          latestRun.firedScheduleIds.includes(entry.id) ||
          latestRun.skippedScheduleIds.includes(entry.id)
        ) {
          continue;
        }
        const dependencies = entry.dependsOnEventIds ?? [];
        if (dependencies.some((id) => latestRun.skippedScheduleIds.includes(id))) {
          current = {
            ...current,
            scenarioRun: {
              ...latestRun,
              skippedScheduleIds: [...latestRun.skippedScheduleIds, entry.id],
            },
          };
          progressed = true;
          continue;
        }
        if (dependencies.some((id) => !latestRun.firedScheduleIds.includes(id))) {
          continue;
        }
        const eventId = scenarioScheduleEventId(latestRun.scenarioId, entry.id);
        if (current.eventHistory.some((record) => record.id === eventId)) {
          current = {
            ...current,
            scenarioRun: {
              ...latestRun,
              firedScheduleIds: [...latestRun.firedScheduleIds, entry.id],
            },
          };
          progressed = true;
          continue;
        }
        // If a dependency finished after this entry's nominal time, record the
        // event at the later time so history stays chronological and
        // deterministic.
        let occurredAtSimSeconds = dueTime;
        for (const dependencyId of dependencies) {
          const dependencyRecord = current.eventHistory.find(
            (record) =>
              record.id === scenarioScheduleEventId(latestRun.scenarioId, dependencyId),
          );
          if (
            dependencyRecord !== undefined &&
            dependencyRecord.occurredAtSimSeconds > occurredAtSimSeconds
          ) {
            occurredAtSimSeconds = dependencyRecord.occurredAtSimSeconds;
          }
        }
        const event = createScheduledEventFromEntry(eventId, entry, occurredAtSimSeconds);
        const markedState: SimulationState = {
          ...current,
          scenarioRun: {
            ...latestRun,
            firedScheduleIds: [...latestRun.firedScheduleIds, entry.id],
          },
        };
        const result = this.processEventSequence(markedState, event, null);
        if (result.accepted) {
          current = result.state;
        } else {
          current = {
            ...current,
            scenarioRun: {
              ...latestRun,
              skippedScheduleIds: [...latestRun.skippedScheduleIds, entry.id],
            },
          };
        }
        progressed = true;
      }
      if (!progressed) break;
    }
    return current;
  }

  /** End environmental effects whose simulated end time has been reached. */
  private processDueEnvironmentalEffectExpiries(
    state: SimulationState,
    simulationTimeSeconds: number,
  ): SimulationState {
    let current = state;
    for (let round = 0; round < 32; round += 1) {
      const effects = current.environmentalEffects ?? [];
      const due = effects
        .filter((effect) => effect.endsAtSimSeconds <= simulationTimeSeconds + 1e-9)
        .sort(
          (left, right) =>
            left.endsAtSimSeconds - right.endsAtSimSeconds || left.id.localeCompare(right.id),
        );
      if (due.length === 0) break;
      let progressed = false;
      for (const effect of due) {
        if (!(current.environmentalEffects ?? []).some((entry) => entry.id === effect.id)) {
          continue;
        }
        const result = this.processEventSequence(
          current,
          createEnvironmentalEndEvent(effect),
          effect.startedByEventId,
        );
        if (result.accepted) {
          current = result.state;
          progressed = true;
        }
      }
      if (!progressed) break;
    }
    return current;
  }

  /** Complete an advanced scenario once its duration and scheduled events are done. */
  private processScenarioCompletion(
    state: SimulationState,
    simulationTimeSeconds: number,
  ): SimulationState {
    const run = state.scenarioRun;
    if (run === null || run.completed) return state;
    if (simulationTimeSeconds + 1e-9 < run.durationSimSeconds) return state;
    const processed = new Set([...run.firedScheduleIds, ...run.skippedScheduleIds]);
    if (processed.size < run.schedule.length) return state;
    const eventId = `auto-scenario-completed-${run.scenarioId}`;
    if (state.eventHistory.some((record) => record.id === eventId)) return state;
    const event = createSimulationEvent(
      "SCENARIO_COMPLETED",
      { scenarioId: run.scenarioId },
      {
        id: eventId,
        occurredAtSimSeconds: run.durationSimSeconds,
        source: "automatic",
        description: `Scenario ${run.scenarioId} completed.`,
      },
    );
    const result = this.processEventSequence(state, event, null);
    return result.accepted ? result.state : state;
  }

  private observeScenarioState(state: SimulationState): SimulationState {
    if (state.scenarioRun === null) return state;
    return {
      ...state,
      scenarioRun: observeScenarioRun(
        state.scenarioRun,
        state.metrics,
        state.simulationTimeSeconds,
        state.baselineMetrics,
        (state.environmentalEffects ?? []).length,
      ),
    };
  }

  dispatchEvent(event: SimulationEvent): SimulationEventOutcome {
    const state = this.requireState();
    if (!isSimulationEvent(event)) {
      return reject("Invalid simulation event envelope.");
    }
    const processed = this.processEventSequence(state, event, null);
    if (!processed.accepted) {
      return processed;
    }
    this.state = processed.state;
    return { accepted: true };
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
    const refreshed = this.refreshNetwork(normalized);
    const baselineMetrics = refreshed.metrics === null ? null : { ...refreshed.metrics };
    return {
      ...refreshed,
      baselineMetrics,
      scenarioRun:
        refreshed.scenarioRun === null
          ? null
          : observeScenarioRun(
              refreshed.scenarioRun,
              refreshed.metrics,
              refreshed.simulationTimeSeconds,
              baselineMetrics,
              refreshed.environmentalEffects.length,
            ),
    };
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
      failedLinkIds: state.failedLinkIds,
      demandByNodeKey: state.demandByNodeKey,
      environmentalEffects: state.environmentalEffects ?? [],
    });
    this.lastNetworkUpdateSimSeconds = state.simulationTimeSeconds;
    return {
      ...state,
      links: result.links,
      groundStations: result.groundStations,
      metrics: result.metrics,
      scenarioRun:
        state.scenarioRun === null
          ? null
          : observeScenarioRun(
              state.scenarioRun,
              result.metrics,
              state.simulationTimeSeconds,
              state.baselineMetrics,
              (state.environmentalEffects ?? []).length,
            ),
    };
  }

  /**
   * Central deterministic event processor. Applies the primary event, rebuilds
   * the network, evaluates indirect consequences, records history, and processes
   * any automatic secondary events until the queue is empty or the safe
   * iteration limit is reached. No state is committed on primary rejection.
   */
  private processEventSequence(
    initialState: SimulationState,
    initialEvent: SimulationEvent,
    initialCausedByEventId: string | null,
  ): { accepted: true; state: SimulationState } | { accepted: false; reason: string } {
    let currentState = initialState;
    let iterations = 0;
    const queue: QueueItem[] = [
      { event: initialEvent, causedByEventId: initialCausedByEventId },
    ];

    while (queue.length > 0) {
      const item = queue.shift();
      if (item === undefined) {
        break;
      }
      if (iterations >= MAX_CASCADE_ITERATIONS) {
        break;
      }
      iterations += 1;

      const event = item.event;
      if (!isSimulationEvent(event)) {
        if (item.causedByEventId === null) {
          return reject("Invalid simulation event envelope.");
        }
        continue;
      }
      const payloadValidation = validateSimulationEventPayload(event);
      if (!payloadValidation.valid) {
        if (item.causedByEventId === null) {
          return reject(payloadValidation.reason);
        }
        continue;
      }
      if (currentState.eventHistory.some((record) => record.id === event.id)) {
        if (item.causedByEventId === null) {
          return reject(`Simulation event id "${event.id}" was already processed.`);
        }
        continue;
      }

      const before = currentState;
      const outcome = this.applySingleEvent(before, event);
      if (!outcome.accepted) {
        if (item.causedByEventId === null) {
          return outcome;
        }
        continue;
      }

      const afterNetwork = this.refreshNetwork(outcome.nextState);
      const consequenceEvaluation = evaluateDisruptionConsequences(before, afterNetwork, {
        causeEventId: event.id,
        causeSummary: outcome.causeSummary,
      });

      const directEffects = [...outcome.directEffects];
      if (consequenceEvaluation.lostActiveLinkIds.length > 0) {
        directEffects.push(
          `Removed ${consequenceEvaluation.lostActiveLinkIds.length} active ${consequenceEvaluation.lostActiveLinkIds.length === 1 ? "link" : "links"}: ${consequenceEvaluation.lostActiveLinkIds.join(", ")}.`,
        );
      }

      const record: SimulationEventRecord = {
        id: event.id,
        eventType: event.type,
        occurredAtSimSeconds: event.occurredAtSimSeconds,
        source: event.source,
        targetKind: outcome.targetKind,
        targetId: outcome.targetId,
        description: outcome.description,
        directEffects,
        consequences: consequenceEvaluation.consequences,
        affectedNodeKeys: uniqueSorted([
          ...outcome.affectedNodeKeys,
          ...consequenceEvaluation.affectedNodeKeys,
        ]),
        affectedLinkIds: uniqueSorted([
          ...outcome.affectedLinkIds,
          ...consequenceEvaluation.lostActiveLinkIds,
        ]),
        causedByEventId: item.causedByEventId,
      };

      let nextScenarioRun: ScenarioRunState | null = afterNetwork.scenarioRun;
      if (nextScenarioRun !== null) {
        let updatedRun: ScenarioRunState = nextScenarioRun;
        if (event.source === "user") {
          updatedRun = addUserInterventionEventId(updatedRun, event.id) ?? updatedRun;
        }
        if (event.source === "scenario" && isScenarioDisruptionEventType(event.type)) {
          updatedRun = addScenarioDisruptionEventId(
            updatedRun,
            event.id,
            event.occurredAtSimSeconds,
          );
        }
        nextScenarioRun = updatedRun;
      }
      currentState = {
        ...afterNetwork,
        scenarioRun: nextScenarioRun,
        eventHistory: [...afterNetwork.eventHistory, record],
      };

      for (const followUp of outcome.followUps) {
        const followUpId = uniqueAutoEventId(
          currentState,
          followUp.type,
          followUp.type === "POWER_DEPLETED"
            ? (followUp.payload as SimulationEventPayloads["POWER_DEPLETED"]).satelliteId
            : (followUp.payload as SimulationEventPayloads["POWER_RESTORED"]).satelliteId,
          event.occurredAtSimSeconds,
        );
        const followUpEvent = createSimulationEvent(followUp.type, followUp.payload, {
          id: followUpId,
          occurredAtSimSeconds: event.occurredAtSimSeconds,
          source: "automatic",
          description: followUp.description,
        });
        queue.push({ event: followUpEvent, causedByEventId: event.id });
      }
    }

    return { accepted: true, state: currentState };
  }

  private applySingleEvent(state: SimulationState, event: SimulationEvent): ApplyOutcome {
    switch (event.type) {
      case "SATELLITE_DISABLED":
        return this.applySatelliteDisabled(state, event);
      case "SATELLITE_ENABLED":
        return this.applySatelliteEnabled(state, event);
      case "SATELLITE_ADDED":
        return this.applySatelliteAdded(state, event);
      case "SATELLITE_MODIFIED":
        return this.applySatelliteModified(state, event);
      case "SATELLITE_REMOVED":
        return this.applySatelliteRemoved(state, event);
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
      case "COMMUNICATION_FAILURE":
        return this.applyCommunicationFailure(state, event);
      case "COMMUNICATION_RESTORED":
        return this.applyCommunicationRestored(state, event);
      case "POWER_DEPLETED":
        return this.applyPowerDepleted(state, event);
      case "POWER_RESTORED":
        return this.applyPowerRestored(state, event);
      case "SATELLITE_POWER_CHANGED":
        return this.applySatellitePowerChanged(state, event);
      case "DEMAND_CHANGED":
        return this.applyDemandChanged(state, event);
      case "SPACE_WEATHER_STARTED":
        return this.applySpaceWeatherStarted(state, event);
      case "SPACE_WEATHER_ENDED":
        return this.applySpaceWeatherEnded(state, event);
      case "COMMUNICATION_INTERFERENCE_STARTED":
        return this.applyCommunicationInterferenceStarted(state, event);
      case "COMMUNICATION_INTERFERENCE_ENDED":
        return this.applyCommunicationInterferenceEnded(state, event);
      case "DEMAND_SURGE_STARTED":
        return this.applyDemandSurgeStarted(state, event);
      case "DEMAND_SURGE_ENDED":
        return this.applyDemandSurgeEnded(state, event);
      case "SCENARIO_COMPLETED":
        return this.applyScenarioCompleted(state, event);
      default:
        return reject(
          `Event type ${String((event as { type?: unknown }).type)} is not supported by the space engine.`,
        );
    }
  }

  private applySatelliteDisabled(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SATELLITE_DISABLED" }>,
  ): ApplyOutcome {
    const satelliteId = event.payload.satelliteId;
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite "${satelliteId}" does not exist.`);
    }
    if (target.status === "offline") {
      return reject(`Satellite "${satelliteId}" is already offline.`);
    }

    const reason = describeReason(event.payload.reason) ?? describeReason(event.description);
    const disruptionDescription =
      reason ?? `Satellite ${target.name} disabled.`;
    const disruption: ActiveDisruption = {
      id: event.id,
      kind: "satellite-disabled",
      targetId: target.id,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      description: disruptionDescription,
    };

    return {
      accepted: true,
      nextState: {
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
      },
      targetKind: "satellite",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `satellite ${target.name} was disabled`,
      directEffects: [`Satellite ${target.name} marked offline.`],
      affectedNodeKeys: [nodeKey({ kind: "satellite", id: target.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applySatelliteEnabled(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SATELLITE_ENABLED" }>,
  ): ApplyOutcome {
    const satelliteId = event.payload.satelliteId;
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite "${satelliteId}" does not exist.`);
    }
    if (target.status !== "offline") {
      return reject(`Satellite "${satelliteId}" is not offline.`);
    }
    if (state.activeDisruptions.some((entry) => entry.kind === "power-depleted" && entry.targetId === target.id)) {
      return reject(`Satellite "${satelliteId}" lacks operational power. Restore power first.`);
    }
    if (isBelowOperationalPowerThreshold(target)) {
      return reject(`Satellite "${satelliteId}" lacks operational power. Restore power first.`);
    }

    const environment = getSatelliteEnvironmentModifiers(target.id, state.environmentalEffects ?? []);
    const restoredStatus = environment.availabilityDegraded ? "degraded" : "operational";
    return {
      accepted: true,
      nextState: {
        ...state,
        satellites: state.satellites.map((satellite) =>
          satellite.id === target.id ? { ...satellite, status: restoredStatus } : satellite,
        ),
        activeDisruptions: state.activeDisruptions.filter(
          (entry) => !(entry.kind === "satellite-disabled" && entry.targetId === target.id),
        ),
      },
      targetKind: "satellite",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `satellite ${target.name} was restored`,
      directEffects: [
        `Satellite ${target.name} restored to ${restoredStatus} status; links are recalculated from current visibility and environmental effects.`,
      ],
      affectedNodeKeys: [nodeKey({ kind: "satellite", id: target.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applySatelliteAdded(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SATELLITE_ADDED" }>,
  ): ApplyOutcome {
    const satellite: unknown = event.payload.satellite;
    if (!isValidSatelliteDefinitionPayload(satellite)) {
      return reject("SATELLITE_ADDED requires a valid satellite definition.");
    }
    if (state.satellites.some((existing) => existing.id === satellite.id)) {
      return reject(`Satellite \"${satellite.id}\" already exists.`);
    }
    let runtime: Satellite;
    try {
      runtime = createRuntimeSatellite(
        { ...satellite, orbit: { ...satellite.orbit } },
        state.epochUnixSeconds + state.simulationTimeSeconds,
      );
    } catch (error) {
      return reject(error instanceof Error ? error.message : "Satellite definition is invalid.");
    }
    const environment = getSatelliteEnvironmentModifiers(runtime.id, state.environmentalEffects ?? []);
    if (environment.availabilityDegraded) {
      runtime = { ...runtime, status: "degraded" };
    }
    return {
      accepted: true,
      nextState: {
        ...state,
        satellites: [...state.satellites, runtime],
      },
      targetKind: "satellite",
      targetId: runtime.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `satellite ${runtime.name} was added`,
      directEffects: [`Satellite ${runtime.name} added to the simulation; network links are recalculated.`],
      affectedNodeKeys: [nodeKey({ kind: "satellite", id: runtime.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applySatelliteModified(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SATELLITE_MODIFIED" }>,
  ): ApplyOutcome {
    const satelliteId = event.payload.satelliteId;
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite \"${satelliteId}\" does not exist.`);
    }
    const changes: unknown = event.payload.changes;
    if (typeof changes !== "object" || changes === null || Array.isArray(changes)) {
      return reject("SATELLITE_MODIFIED requires a changes object.");
    }
    let updated: Satellite;
    try {
      updated = applySatelliteChanges(target, changes as SatelliteChanges);
    } catch (error) {
      return reject(error instanceof Error ? error.message : "Satellite changes are invalid.");
    }
    const clampedPower = Math.min(updated.currentPowerWh, updated.powerCapacityWh);
    if (
      availableStatus(target.status) &&
      clampedPower < updated.operationalPowerThresholdWh
    ) {
      return reject(
        `Satellite \"${satelliteId}\" would fall below its operational power threshold. Restore power or lower the threshold first.`,
      );
    }
    updated = { ...updated, currentPowerWh: clampedPower };
    return {
      accepted: true,
      nextState: {
        ...state,
        satellites: state.satellites.map((satellite) =>
          satellite.id === target.id ? updated : satellite,
        ),
      },
      targetKind: "satellite",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `satellite ${target.name} was modified`,
      directEffects: [`Satellite ${updated.name} parameters updated; links are recalculated.`],
      affectedNodeKeys: [nodeKey({ kind: "satellite", id: target.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applySatelliteRemoved(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SATELLITE_REMOVED" }>,
  ): ApplyOutcome {
    const satelliteId = event.payload.satelliteId;
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite \"${satelliteId}\" does not exist.`);
    }
    const removedNodeKey = nodeKey({ kind: "satellite", id: target.id });
    const affectedLinkIds = state.links
      .filter(
        (link) =>
          nodeKey(link.source) === removedNodeKey || nodeKey(link.destination) === removedNodeKey,
      )
      .map((link) => link.id);
    const affectedLinkSet = new Set(affectedLinkIds);
    const demandByNodeKey = { ...state.demandByNodeKey };
    delete demandByNodeKey[removedNodeKey];
    return {
      accepted: true,
      nextState: {
        ...state,
        satellites: state.satellites.filter((satellite) => satellite.id !== target.id),
        failedLinkIds: state.failedLinkIds.filter((linkId) => !affectedLinkSet.has(linkId)),
        demandByNodeKey,
        activeDisruptions: state.activeDisruptions.filter(
          (entry) =>
            !(entry.kind === "satellite-disabled" && entry.targetId === target.id) &&
            !(entry.kind === "power-depleted" && entry.targetId === target.id) &&
            !(entry.kind === "communication-failure" && affectedLinkSet.has(entry.targetId)),
        ),
      },
      targetKind: "satellite",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `satellite ${target.name} was removed`,
      directEffects: [`Satellite ${target.name} removed from the simulation and its links dropped.`],
      affectedNodeKeys: [removedNodeKey],
      affectedLinkIds,
      followUps: [],
    };
  }

  private applyOrbitModified(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "ORBIT_MODIFIED" }>,
  ): ApplyOutcome {
    const satelliteId = event.payload.satelliteId;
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
      return reject(
        error instanceof Error ? error.message : "Orbit is not supported by the current model.",
      );
    }

    return {
      accepted: true,
      nextState: {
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
      },
      targetKind: "satellite",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `satellite ${target.name} orbit was modified`,
      directEffects: [`Orbit of ${target.name} replaced and position recomputed at current simulated time.`],
      affectedNodeKeys: [nodeKey({ kind: "satellite", id: target.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applyGroundStationDisabled(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_DISABLED" }>,
  ): ApplyOutcome {
    const groundStationId = event.payload.groundStationId;
    const target = state.groundStations.find((station) => station.id === groundStationId);
    if (target === undefined) {
      return reject(`Ground station "${groundStationId}" does not exist.`);
    }
    if (target.status === "offline") {
      return reject(`Ground station "${groundStationId}" is already offline.`);
    }

    const reason = describeReason(event.payload.reason) ?? describeReason(event.description);
    const disruption: ActiveDisruption = {
      id: event.id,
      kind: "ground-station-disabled",
      targetId: target.id,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      description: reason ?? `Ground station ${target.name} disabled.`,
    };

    return {
      accepted: true,
      nextState: {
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
      },
      targetKind: "ground-station",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `ground station ${target.name} was disabled`,
      directEffects: [`Ground station ${target.name} marked offline.`],
      affectedNodeKeys: [nodeKey({ kind: "ground-station", id: target.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applyGroundStationEnabled(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_ENABLED" }>,
  ): ApplyOutcome {
    const groundStationId = event.payload.groundStationId;
    const target = state.groundStations.find((station) => station.id === groundStationId);
    if (target === undefined) {
      return reject(`Ground station "${groundStationId}" does not exist.`);
    }
    if (target.status !== "offline") {
      return reject(`Ground station "${groundStationId}" is not offline.`);
    }

    return {
      accepted: true,
      nextState: {
        ...state,
        groundStations: state.groundStations.map((station) =>
          station.id === target.id ? { ...station, status: "operational" } : station,
        ),
        activeDisruptions: state.activeDisruptions.filter(
          (entry) => !(entry.kind === "ground-station-disabled" && entry.targetId === target.id),
        ),
      },
      targetKind: "ground-station",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `ground station ${target.name} was restored`,
      directEffects: [
        `Ground station ${target.name} restored to operational status; links are recalculated from current visibility.`,
      ],
      affectedNodeKeys: [nodeKey({ kind: "ground-station", id: target.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applyGroundStationAdded(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_ADDED" }>,
  ): ApplyOutcome {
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
    return {
      accepted: true,
      nextState: {
        ...state,
        groundStations: [...state.groundStations, added],
      },
      targetKind: "ground-station",
      targetId: added.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `ground station ${added.name} was added`,
      directEffects: [`Ground station ${added.name} added to the simulation.`],
      affectedNodeKeys: [nodeKey({ kind: "ground-station", id: added.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applyGroundStationModified(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_MODIFIED" }>,
  ): ApplyOutcome {
    const groundStationId = event.payload.groundStationId;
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

    return {
      accepted: true,
      nextState: {
        ...state,
        groundStations: state.groundStations.map((station) =>
          station.id === target.id ? updated : station,
        ),
      },
      targetKind: "ground-station",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `ground station ${target.name} was modified`,
      directEffects: [`Ground station ${target.name} parameters updated.`],
      affectedNodeKeys: [nodeKey({ kind: "ground-station", id: target.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applyGroundStationRemoved(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "GROUND_STATION_REMOVED" }>,
  ): ApplyOutcome {
    const groundStationId = event.payload.groundStationId;
    const target = state.groundStations.find((station) => station.id === groundStationId);
    if (target === undefined) {
      return reject(`Ground station "${groundStationId}" does not exist.`);
    }
    const removedNodeKey = nodeKey({ kind: "ground-station", id: target.id });
    const affectedLinkIds = state.links
      .filter(
        (link) => nodeKey(link.source) === removedNodeKey || nodeKey(link.destination) === removedNodeKey,
      )
      .map((link) => link.id);
    const affectedLinkSet = new Set(affectedLinkIds);

    return {
      accepted: true,
      nextState: {
        ...state,
        groundStations: state.groundStations.filter((station) => station.id !== target.id),
        failedLinkIds: state.failedLinkIds.filter((linkId) => !affectedLinkSet.has(linkId)),
        activeDisruptions: state.activeDisruptions.filter(
          (entry) =>
            !(entry.kind === "ground-station-disabled" && entry.targetId === target.id) &&
            !(entry.kind === "communication-failure" && affectedLinkSet.has(entry.targetId)),
        ),
      },
      targetKind: "ground-station",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `ground station ${target.name} was removed`,
      directEffects: [`Ground station ${target.name} removed from the simulation.`],
      affectedNodeKeys: [removedNodeKey],
      affectedLinkIds,
      followUps: [],
    };
  }

  private applyCommunicationFailure(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "COMMUNICATION_FAILURE" }>,
  ): ApplyOutcome {
    const linkId = event.payload.linkId;
    if (state.failedLinkIds.includes(linkId)) {
      return reject(`Communication link "${linkId}" is already failed.`);
    }
    const activeLink = state.links.find((link) => link.id === linkId && link.status === "active");
    if (activeLink === undefined) {
      return reject(`Communication link "${linkId}" is not an active link at the current simulated time.`);
    }

    const reason = describeReason(event.payload.reason) ?? describeReason(event.description);
    const disruption: ActiveDisruption = {
      id: event.id,
      kind: "communication-failure",
      targetId: linkId,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      description: reason ?? `Communication link ${linkId} interrupted.`,
    };

    return {
      accepted: true,
      nextState: {
        ...state,
        failedLinkIds: uniqueSorted([...state.failedLinkIds, linkId]),
        activeDisruptions: [
          ...state.activeDisruptions.filter(
            (entry) => !(entry.kind === "communication-failure" && entry.targetId === linkId),
          ),
          disruption,
        ],
      },
      targetKind: "link",
      targetId: linkId,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `communication link ${linkId} failed`,
      directEffects: [
        `Link ${linkId} marked failed; it remains unavailable until explicitly restored.`,
      ],
      affectedNodeKeys: getLinkEndpointNodeKeys(activeLink),
      affectedLinkIds: [linkId],
      followUps: [],
    };
  }

  private applyCommunicationRestored(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "COMMUNICATION_RESTORED" }>,
  ): ApplyOutcome {
    const linkId = event.payload.linkId;
    if (!state.failedLinkIds.includes(linkId)) {
      return reject(`Communication link "${linkId}" is not in a failed state.`);
    }
    const existingLink = state.links.find((link) => link.id === linkId);
    const endpoints = existingLink === undefined ? [] : getLinkEndpointNodeKeys(existingLink);
    return {
      accepted: true,
      nextState: {
        ...state,
        failedLinkIds: state.failedLinkIds.filter((id) => id !== linkId),
        activeDisruptions: state.activeDisruptions.filter(
          (entry) => !(entry.kind === "communication-failure" && entry.targetId === linkId),
        ),
      },
      targetKind: "link",
      targetId: linkId,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `communication link ${linkId} was restored`,
      directEffects: [
        `Link ${linkId} restored; it becomes active only if visibility and endpoint status currently permit it.`,
      ],
      affectedNodeKeys: endpoints,
      affectedLinkIds: [linkId],
      followUps: [],
    };
  }

  private applyPowerDepleted(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "POWER_DEPLETED" }>,
  ): ApplyOutcome {
    const satelliteId = event.payload.satelliteId;
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite "${satelliteId}" does not exist.`);
    }
    if (
      state.activeDisruptions.some(
        (entry) => entry.kind === "power-depleted" && entry.targetId === target.id,
      )
    ) {
      return reject(`Satellite "${satelliteId}" is already without operational power.`);
    }

    const reason = describeReason(event.payload.reason) ?? describeReason(event.description);
    const disruption: ActiveDisruption = {
      id: event.id,
      kind: "power-depleted",
      targetId: target.id,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      description: reason ?? `Satellite ${target.name} lost operational power.`,
    };
    const wasOffline = target.status === "offline";

    return {
      accepted: true,
      nextState: {
        ...state,
        satellites: state.satellites.map((satellite) =>
          satellite.id === target.id
            ? { ...satellite, status: "offline", currentPowerWh: 0 }
            : satellite,
        ),
        activeDisruptions: [
          ...state.activeDisruptions.filter(
            (entry) => !(entry.kind === "power-depleted" && entry.targetId === target.id),
          ),
          disruption,
        ],
      },
      targetKind: "satellite",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `satellite ${target.name} lost operational power`,
      directEffects: [
        `Battery of ${target.name} is 0 Wh; satellite is offline${wasOffline ? " (other active disruptions remain)" : ""}.`,
      ],
      affectedNodeKeys: [nodeKey({ kind: "satellite", id: target.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applyPowerRestored(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "POWER_RESTORED" }>,
  ): ApplyOutcome {
    const satelliteId = event.payload.satelliteId;
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite "${satelliteId}" does not exist.`);
    }
    const requestedPowerWh = event.payload.powerWh;
    if (requestedPowerWh !== undefined && requestedPowerWh > target.powerCapacityWh) {
      return reject(
        `POWER_RESTORED powerWh cannot exceed satellite capacity (${target.powerCapacityWh} Wh).`,
      );
    }
    const restoredPowerWh = requestedPowerWh ?? target.powerCapacityWh;
    if (restoredPowerWh < target.operationalPowerThresholdWh) {
      return reject(
        `POWER_RESTORED powerWh (${restoredPowerWh} Wh) is below the operational threshold (${target.operationalPowerThresholdWh} Wh).`,
      );
    }

    const remainingActiveDisruptions = state.activeDisruptions.filter(
      (entry) => !(entry.kind === "power-depleted" && entry.targetId === target.id),
    );
    const stillDisabledByUser = remainingActiveDisruptions.some(
      (entry) => entry.kind === "satellite-disabled" && entry.targetId === target.id,
    );
    const nextStatus =
      target.status === "offline" && !stillDisabledByUser ? "operational" : target.status;

    return {
      accepted: true,
      nextState: {
        ...state,
        satellites: state.satellites.map((satellite) =>
          satellite.id === target.id
            ? { ...satellite, currentPowerWh: restoredPowerWh, status: nextStatus }
            : satellite,
        ),
        activeDisruptions: remainingActiveDisruptions,
      },
      targetKind: "satellite",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `satellite ${target.name} power was restored`,
      directEffects: [
        `Battery of ${target.name} restored to ${restoredPowerWh.toFixed(1)} Wh${nextStatus === "offline" ? "; satellite remains offline because another failure is active" : "; satellite is operational"}.`,
      ],
      affectedNodeKeys: [nodeKey({ kind: "satellite", id: target.id })],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applySatellitePowerChanged(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SATELLITE_POWER_CHANGED" }>,
  ): ApplyOutcome {
    const satelliteId = event.payload.satelliteId;
    const target = state.satellites.find((satellite) => satellite.id === satelliteId);
    if (target === undefined) {
      return reject(`Satellite "${satelliteId}" does not exist.`);
    }
    const powerWh = event.payload.powerWh;
    if (powerWh > target.powerCapacityWh) {
      return reject(
        `SATELLITE_POWER_CHANGED powerWh cannot exceed satellite capacity (${target.powerCapacityWh} Wh).`,
      );
    }
    const previousPowerWh = target.currentPowerWh;
    const hasPowerDisruption = state.activeDisruptions.some(
      (entry) => entry.kind === "power-depleted" && entry.targetId === target.id,
    );
    const belowThreshold = powerWh < target.operationalPowerThresholdWh;
    const followUps: FollowUpEvent[] = [];

    if (belowThreshold && !hasPowerDisruption) {
      followUps.push({
        type: "POWER_DEPLETED",
        payload: {
          satelliteId: target.id,
          reason: `Battery set below operational threshold (${powerWh.toFixed(1)} Wh < ${target.operationalPowerThresholdWh} Wh).`,
        },
        description: `Satellite ${target.name} depleted its operational power reserve after a manual battery change.`,
      });
    } else if (!belowThreshold && hasPowerDisruption) {
      followUps.push({
        type: "POWER_RESTORED",
        payload: {
          satelliteId: target.id,
          powerWh,
          reason: "Battery rose above operational power threshold.",
        },
        description: `Satellite ${target.name} recovered after its battery rose above the operational threshold.`,
      });
    }

    return {
      accepted: true,
      nextState: {
        ...state,
        satellites: state.satellites.map((satellite) =>
          satellite.id === target.id ? { ...satellite, currentPowerWh: powerWh } : satellite,
        ),
      },
      targetKind: "satellite",
      targetId: target.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `battery reserve of satellite ${target.name} was changed`,
      directEffects: [
        `Battery of ${target.name} set from ${previousPowerWh.toFixed(1)} Wh to ${powerWh.toFixed(1)} Wh.`,
      ],
      affectedNodeKeys: [nodeKey({ kind: "satellite", id: target.id })],
      affectedLinkIds: [],
      followUps,
    };
  }

  private applyDemandChanged(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "DEMAND_CHANGED" }>,
  ): ApplyOutcome {
    const node = event.payload.node;
    const key = nodeKey(node);
    const satelliteExists =
      node.kind === "satellite" && state.satellites.some((satellite) => satellite.id === node.id);
    const stationExists =
      node.kind === "ground-station" &&
      state.groundStations.some((station) => station.id === node.id);
    if (!satelliteExists && !stationExists) {
      return reject(`Demand target "${key}" does not exist.`);
    }
    const demandMbps = event.payload.demandMbps;
    const previous = Object.prototype.hasOwnProperty.call(state.demandByNodeKey, key)
      ? state.demandByNodeKey[key]
      : undefined;
    const affectedLinkIds = state.links
      .filter(
        (link) =>
          link.status === "active" &&
          (nodeKey(link.source) === key || nodeKey(link.destination) === key),
      )
      .map((link) => link.id);

    return {
      accepted: true,
      nextState: {
        ...state,
        demandByNodeKey: {
          ...state.demandByNodeKey,
          [key]: demandMbps,
        },
      },
      targetKind: "network",
      targetId: key,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `demand on ${key} changed`,
      directEffects: [
        `Demand on ${key} set to ${demandMbps.toFixed(1)} Mbps${previous === undefined ? " (was using the default link demand)" : ` (was ${previous.toFixed(1)} Mbps)`}.`,
      ],
      affectedNodeKeys: [key],
      affectedLinkIds,
      followUps: [],
    };
  }

  private applySpaceWeatherStarted(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SPACE_WEATHER_STARTED" }>,
  ): ApplyOutcome {
    const payload = event.payload;
    if (state.environmentalEffects.some((effect) => effect.id === payload.effectId)) {
      return reject(`Environmental effect \"${payload.effectId}\" is already active.`);
    }
    let affectedSatelliteIds: string[] | null = null;
    if (payload.affectedSatelliteIds !== null) {
      for (const satelliteId of payload.affectedSatelliteIds) {
        if (!state.satellites.some((satellite) => satellite.id === satelliteId)) {
          return reject(`Satellite \"${satelliteId}\" does not exist.`);
        }
      }
      affectedSatelliteIds = uniqueSorted(payload.affectedSatelliteIds);
    }
    const effect: SpaceWeatherEffect = {
      id: payload.effectId,
      kind: "space-weather",
      label: payload.label,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      endsAtSimSeconds: event.occurredAtSimSeconds + payload.durationSeconds,
      affectedSatelliteIds,
      powerGenerationMultiplier: payload.powerGenerationMultiplier,
      powerConsumptionMultiplier: payload.powerConsumptionMultiplier,
      communicationCapacityMultiplier: payload.communicationCapacityMultiplier,
      degradeAvailability: payload.degradeAvailability,
      startedByEventId: event.id,
      source: event.source,
    };
    const affectedSet = affectedSatelliteIds === null ? null : new Set(affectedSatelliteIds);
    let degradedCount = 0;
    const satellites = state.satellites.map((satellite) => {
      if (!payload.degradeAvailability || satellite.status !== "operational") return satellite;
      if (affectedSet !== null && !affectedSet.has(satellite.id)) return satellite;
      degradedCount += 1;
      return { ...satellite, status: "degraded" as const };
    });
    const disruption: ActiveDisruption = {
      id: event.id,
      kind: "space-weather",
      targetId: payload.effectId,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      description: payload.label,
    };
    const affectedNodeKeys =
      affectedSatelliteIds === null
        ? state.satellites.map((satellite) => nodeKey({ kind: "satellite", id: satellite.id }))
        : affectedSatelliteIds.map((id) => nodeKey({ kind: "satellite", id }));
    return {
      accepted: true,
      nextState: {
        ...state,
        satellites,
        environmentalEffects: [...state.environmentalEffects, effect],
        activeDisruptions: [
          ...state.activeDisruptions.filter(
            (entry) => !(entry.kind === "space-weather" && entry.targetId === payload.effectId),
          ),
          disruption,
        ],
      },
      targetKind: "network",
      targetId: payload.effectId,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `space-weather event \"${payload.label}\" started`,
      directEffects: [
        `Space-weather event \"${payload.label}\" started for ${affectedSatelliteIds === null ? "all satellites" : `${affectedSatelliteIds.length} selected satellites`} until T+${effect.endsAtSimSeconds.toFixed(0)} s.`,
        `Effective power generation ×${payload.powerGenerationMultiplier.toFixed(2)}, consumption ×${payload.powerConsumptionMultiplier.toFixed(2)}, communication capacity ×${payload.communicationCapacityMultiplier.toFixed(2)}.`,
        payload.degradeAvailability
          ? `${degradedCount} operational satellite(s) marked degraded for the duration.`
          : "Operational availability is not reduced by this effect.",
      ],
      affectedNodeKeys: uniqueSorted(affectedNodeKeys),
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applySpaceWeatherEnded(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SPACE_WEATHER_ENDED" }>,
  ): ApplyOutcome {
    const effect = state.environmentalEffects.find(
      (entry) => entry.id === event.payload.effectId && entry.kind === "space-weather",
    );
    if (effect === undefined || effect.kind !== "space-weather") {
      return reject(`Active space-weather effect \"${event.payload.effectId}\" does not exist.`);
    }
    const remaining = state.environmentalEffects.filter((entry) => entry.id !== effect.id);
    const affectedSet =
      effect.affectedSatelliteIds === null ? null : new Set(effect.affectedSatelliteIds);
    let recoveredCount = 0;
    const satellites = state.satellites.map((satellite) => {
      if (satellite.status !== "degraded") return satellite;
      if (affectedSet !== null && !affectedSet.has(satellite.id)) return satellite;
      const modifiers = getSatelliteEnvironmentModifiers(satellite.id, remaining);
      if (modifiers.availabilityDegraded) return satellite;
      recoveredCount += 1;
      return { ...satellite, status: "operational" as const };
    });
    return {
      accepted: true,
      nextState: {
        ...state,
        satellites,
        environmentalEffects: remaining,
        activeDisruptions: state.activeDisruptions.filter(
          (entry) => !(entry.kind === "space-weather" && entry.targetId === effect.id),
        ),
      },
      targetKind: "network",
      targetId: effect.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `space-weather event \"${effect.label}\" ended`,
      directEffects: [
        `Space-weather effect \"${effect.label}\" ended; ${recoveredCount} degraded satellite(s) recovered to operational status.`,
        "Power rates, communication capacity, and links are recalculated without this effect.",
      ],
      affectedNodeKeys:
        effect.affectedSatelliteIds === null
          ? state.satellites.map((satellite) => nodeKey({ kind: "satellite", id: satellite.id }))
          : effect.affectedSatelliteIds.map((id) => nodeKey({ kind: "satellite", id })),
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applyCommunicationInterferenceStarted(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "COMMUNICATION_INTERFERENCE_STARTED" }>,
  ): ApplyOutcome {
    const payload = event.payload;
    if (state.environmentalEffects.some((effect) => effect.id === payload.effectId)) {
      return reject(`Environmental effect \"${payload.effectId}\" is already active.`);
    }
    for (const stationId of payload.affectedGroundStationIds) {
      if (!state.groundStations.some((station) => station.id === stationId)) {
        return reject(`Ground station \"${stationId}\" does not exist.`);
      }
    }
    const effect: CommunicationInterferenceEffect = {
      id: payload.effectId,
      kind: "communication-interference",
      label: payload.label,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      endsAtSimSeconds: event.occurredAtSimSeconds + payload.durationSeconds,
      affectedLinkIds: uniqueSorted(payload.affectedLinkIds),
      affectedGroundStationIds: uniqueSorted(payload.affectedGroundStationIds),
      affectedRegions: uniqueSorted(payload.affectedRegions),
      allLinks: payload.allLinks,
      capacityMultiplier: payload.capacityMultiplier,
      unavailable: payload.unavailable,
      startedByEventId: event.id,
      source: event.source,
    };
    const disruption: ActiveDisruption = {
      id: event.id,
      kind: "communication-interference",
      targetId: payload.effectId,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      description: payload.label,
    };
    const affectedLinkIds = state.links
      .filter((link) => link.status === "active" && link.effectIds !== undefined)
      .map((link) => link.id);
    return {
      accepted: true,
      nextState: {
        ...state,
        environmentalEffects: [...state.environmentalEffects, effect],
        activeDisruptions: [
          ...state.activeDisruptions.filter(
            (entry) =>
              !(
                entry.kind === "communication-interference" &&
                entry.targetId === payload.effectId
              ),
          ),
          disruption,
        ],
      },
      targetKind: "network",
      targetId: payload.effectId,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `communication interference \"${payload.label}\" started`,
      directEffects: [
        payload.unavailable
          ? `Interference \"${payload.label}\" temporarily blocks matching links until T+${effect.endsAtSimSeconds.toFixed(0)} s.`
          : `Interference \"${payload.label}\" reduces matching link capacity to ×${payload.capacityMultiplier.toFixed(2)} until T+${effect.endsAtSimSeconds.toFixed(0)} s.`,
        "Matching links are resolved from the current network geometry and affected region/station/link selectors.",
      ],
      affectedNodeKeys:
        payload.affectedGroundStationIds.length > 0
          ? payload.affectedGroundStationIds.map((id) => nodeKey({ kind: "ground-station", id }))
          : [],
      affectedLinkIds: uniqueSorted(affectedLinkIds),
      followUps: [],
    };
  }

  private applyCommunicationInterferenceEnded(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "COMMUNICATION_INTERFERENCE_ENDED" }>,
  ): ApplyOutcome {
    const effect = state.environmentalEffects.find(
      (entry) =>
        entry.id === event.payload.effectId && entry.kind === "communication-interference",
    );
    if (effect === undefined || effect.kind !== "communication-interference") {
      return reject(`Active interference effect \"${event.payload.effectId}\" does not exist.`);
    }
    return {
      accepted: true,
      nextState: {
        ...state,
        environmentalEffects: state.environmentalEffects.filter((entry) => entry.id !== effect.id),
        activeDisruptions: state.activeDisruptions.filter(
          (entry) =>
            !(entry.kind === "communication-interference" && entry.targetId === effect.id),
        ),
      },
      targetKind: "network",
      targetId: effect.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `communication interference \"${effect.label}\" ended`,
      directEffects: [
        `Interference \"${effect.label}\" ended; matching links recover capacity or availability where geometry and endpoints permit.`,
      ],
      affectedNodeKeys: [],
      affectedLinkIds: state.links
        .filter((link) => link.effectIds?.includes(effect.id))
        .map((link) => link.id),
      followUps: [],
    };
  }

  private applyDemandSurgeStarted(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "DEMAND_SURGE_STARTED" }>,
  ): ApplyOutcome {
    const payload = event.payload;
    if (state.environmentalEffects.some((effect) => effect.id === payload.effectId)) {
      return reject(`Environmental effect \"${payload.effectId}\" is already active.`);
    }
    for (const key of payload.affectedNodeKeys) {
      const separator = key.indexOf(":");
      const kind = separator > 0 ? key.slice(0, separator) : "";
      const id = separator > 0 ? key.slice(separator + 1) : "";
      const exists =
        (kind === "satellite" && state.satellites.some((satellite) => satellite.id === id)) ||
        (kind === "ground-station" &&
          state.groundStations.some((station) => station.id === id));
      if (!exists) {
        return reject(`Demand target \"${key}\" does not exist.`);
      }
    }
    const effect: DemandSurgeEffect = {
      id: payload.effectId,
      kind: "demand-surge",
      label: payload.label,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      endsAtSimSeconds: event.occurredAtSimSeconds + payload.durationSeconds,
      affectedRegions: uniqueSorted(payload.affectedRegions),
      affectedNodeKeys: uniqueSorted(payload.affectedNodeKeys),
      allNodes: payload.allNodes,
      demandMultiplier: payload.demandMultiplier,
      addedDemandMbps: payload.addedDemandMbps,
      startedByEventId: event.id,
      source: event.source,
    };
    const disruption: ActiveDisruption = {
      id: event.id,
      kind: "demand-surge",
      targetId: payload.effectId,
      startedAtSimSeconds: event.occurredAtSimSeconds,
      description: payload.label,
    };
    return {
      accepted: true,
      nextState: {
        ...state,
        environmentalEffects: [...state.environmentalEffects, effect],
        activeDisruptions: [
          ...state.activeDisruptions.filter(
            (entry) => !(entry.kind === "demand-surge" && entry.targetId === payload.effectId),
          ),
          disruption,
        ],
      },
      targetKind: "network",
      targetId: payload.effectId,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `demand surge \"${payload.label}\" started`,
      directEffects: [
        `Demand surge \"${payload.label}\" multiplies offered demand by ×${payload.demandMultiplier.toFixed(2)}${payload.addedDemandMbps > 0 ? ` and adds ${payload.addedDemandMbps.toFixed(0)} Mbps` : ""} until T+${effect.endsAtSimSeconds.toFixed(0)} s.`,
        "Existing per-node demand overrides and default link demand remain the base for this multiplier.",
      ],
      affectedNodeKeys: [...effect.affectedNodeKeys],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applyDemandSurgeEnded(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "DEMAND_SURGE_ENDED" }>,
  ): ApplyOutcome {
    const effect = state.environmentalEffects.find(
      (entry) => entry.id === event.payload.effectId && entry.kind === "demand-surge",
    );
    if (effect === undefined || effect.kind !== "demand-surge") {
      return reject(`Active demand surge \"${event.payload.effectId}\" does not exist.`);
    }
    return {
      accepted: true,
      nextState: {
        ...state,
        environmentalEffects: state.environmentalEffects.filter((entry) => entry.id !== effect.id),
        activeDisruptions: state.activeDisruptions.filter(
          (entry) => !(entry.kind === "demand-surge" && entry.targetId === effect.id),
        ),
      },
      targetKind: "network",
      targetId: effect.id,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `demand surge \"${effect.label}\" ended`,
      directEffects: [
        `Demand surge \"${effect.label}\" ended; offered demand returns to the base demand model.`,
      ],
      affectedNodeKeys: [...effect.affectedNodeKeys],
      affectedLinkIds: [],
      followUps: [],
    };
  }

  private applyScenarioCompleted(
    state: SimulationState,
    event: Extract<SimulationEvent, { type: "SCENARIO_COMPLETED" }>,
  ): ApplyOutcome {
    const run = state.scenarioRun;
    if (run === null || run.scenarioId !== event.payload.scenarioId) {
      return reject(`Scenario \"${event.payload.scenarioId}\" is not active.`);
    }
    if (run.completed) {
      return reject(`Scenario \"${event.payload.scenarioId}\" is already completed.`);
    }
    return {
      accepted: true,
      nextState: {
        ...state,
        scenarioRun: {
          ...run,
          completed: true,
          completedAtSimSeconds: event.occurredAtSimSeconds,
        },
      },
      targetKind: "network",
      targetId: run.scenarioId,
      description: describeEventTarget(event.type, event.payload, event.description),
      causeSummary: `scenario \"${run.scenarioId}\" completed`,
      directEffects: [
        `Scenario completed at T+${event.occurredAtSimSeconds.toFixed(0)} s. Objectives are evaluated against the recorded baseline, disruption, and final metrics.`,
      ],
      affectedNodeKeys: [],
      affectedLinkIds: [],
      followUps: [],
    };
  }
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
    assertFiniteNonNegative(satellite.currentPowerWh, `satellite "${satellite.id}" currentPowerWh`);
    if (satellite.currentPowerWh > satellite.powerCapacityWh) {
      throw new RangeError(
        `Satellite "${satellite.id}" currentPowerWh cannot exceed powerCapacityWh.`,
      );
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

  const demandByNodeKey: Record<string, number> = { ...(initialState.demandByNodeKey ?? {}) };
  assertValidDemandMap(demandByNodeKey);
  const failedLinkIds = uniqueSorted(initialState.failedLinkIds ?? []);
  const environmentalEffects = (initialState.environmentalEffects ?? []).map((effect) => {
    if (effect.kind === "space-weather") {
      return {
        ...effect,
        affectedSatelliteIds:
          effect.affectedSatelliteIds === null ? null : [...effect.affectedSatelliteIds],
      };
    }
    if (effect.kind === "communication-interference") {
      return {
        ...effect,
        affectedLinkIds: [...effect.affectedLinkIds],
        affectedGroundStationIds: [...effect.affectedGroundStationIds],
        affectedRegions: [...effect.affectedRegions],
      };
    }
    return {
      ...effect,
      affectedRegions: [...effect.affectedRegions],
      affectedNodeKeys: [...effect.affectedNodeKeys],
    };
  });
  const scenarioRun =
    initialState.scenarioRun === undefined || initialState.scenarioRun === null
      ? null
      : cloneScenarioRunState(initialState.scenarioRun);

  return {
    ...initialState,
    satellites,
    groundStations,
    links: initialState.links.map((link) => ({ ...link })),
    activeDisruptions: initialState.activeDisruptions.map((entry) => ({ ...entry })),
    metrics: initialState.metrics === null ? null : { ...initialState.metrics },
    baselineMetrics:
      initialState.baselineMetrics === null ? null : { ...initialState.baselineMetrics },
    failedLinkIds,
    demandByNodeKey,
    environmentalEffects,
    scenarioRun,
    eventHistory: (initialState.eventHistory ?? []).map((record) => ({
      ...record,
      directEffects: [...record.directEffects],
      consequences: record.consequences.map((consequence) => ({
        ...consequence,
        description: consequence.description,
      })),
      affectedNodeKeys: [...record.affectedNodeKeys],
      affectedLinkIds: [...record.affectedLinkIds],
    })),
  };
}
