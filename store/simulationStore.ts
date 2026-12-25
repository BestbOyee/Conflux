/**
 * Application state for the running simulation.
 *
 * The store owns:
 * - a SimulationClock instance,
 * - a SimulationOrchestrator that binds that clock to SpaceSimulationEngine,
 * - the active scenario (defaults to "The Global Ground Network"),
 * - throttled snapshots for React consumers (10 Hz while running).
 *
 * It contains no physics or graph algorithms: orbital propagation lives in
 * lib/simulation/space/orbitalMechanics.ts, visibility in visibility.ts,
 * network construction/metrics in lib/simulation/network/**, and engine state
 * lives in SpaceSimulationEngine.ts.
 *
 * High-frequency rendering (the 3D scene) reads `clock.timeSeconds` directly
 * inside its render loop and avoids subscribing to `clockState`.
 */

import { create } from "zustand";
import { SimulationClock, type SimulationClockSnapshot } from "@/lib/simulation/core/SimulationClock";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { SimulationOrchestrator } from "@/lib/simulation/core/SimulationOrchestrator";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import type { SimulationEventOutcome } from "@/lib/simulation/core/SimulationEngine";
import { createSpaceInitialState, SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import {
  createScenarioById,
  DEFAULT_SCENARIO_ID,
  getScenarioDurationSimSeconds,
} from "@/lib/scenarios/scenarioRegistry";
import { createScenarioRunState } from "@/lib/simulation/environment/scenarioRun";
import type { InfrastructureConfiguration } from "@/types/analysis";
import type { ScenarioBuildOptions, ScenarioDefinition } from "@/types/scenarios";
import type { SimulationEvent, SimulationState } from "@/types/simulation";
import type { NetworkNodeRef } from "@/types/network";
import type { GroundStation, GroundStationChanges, OrbitalElements, SatelliteDefinition } from "@/types/space";
import type { SatelliteChanges } from "@/lib/simulation/space/satellites";

/** UI clock readouts refresh at 10 Hz; the clock and engine advance every frame. */
const UI_CLOCK_SYNC_INTERVAL_MS = 100;

export interface SimulationStore {
  /** Direct clock handle for render loops. Components should prefer hooks/selectors. */
  readonly clock: SimulationClock;
  /** Clock-to-engine orchestrator. UI code should use the actions below. */
  readonly orchestrator: SimulationOrchestrator;
  /** Throttled clock snapshot for React consumers. */
  clockState: SimulationClockSnapshot;
  /** Latest simulation state snapshot from the engine. */
  simulationState: SimulationState;
  /** Scenario currently loaded into the engine. */
  activeScenarioId: string;
  /** Complete active scenario definition, including a working scenario. */
  activeScenario: ScenarioDefinition;

  start(): void;
  pause(): void;
  toggleRunning(): void;
  /** Reset simulated time to zero and pause. The selected speed is kept. */
  reset(): void;
  setSpeed(multiplier: number): void;
  /** Advance clock and engine by exactly one fixed simulation step immediately. */
  step(): void;
  /**
   * Reposition the simulation at the nearest fixed step to `timeSeconds`.
   * Pauses playback. Seeking forward steps the existing engine; seeking
   * backward rebuilds the scenario and replays recorded user events so
   * satellites, links, outages, and metrics match that exact timestamp.
   */
  seekTo(timeSeconds: number): void;
  /**
   * Feed a real-time delta to the orchestrator. Returns the number of fixed
   * steps executed by the clock and the engine.
   */
  advance(realDeltaSeconds: number): number;
  /** Load a scenario by id, resetting the clock, engine, and event sequence. */
  loadScenario(scenarioId: string, options?: ScenarioBuildOptions): void;
  /**
   * Load a configuration into a separate editable working scenario without
   * modifying the registry baseline it came from. Resets clock and events.
   */
  loadWorkingScenario(config: InfrastructureConfiguration, label?: string): void;
  /** True when the active scenario is an in-memory working scenario. */
  isWorkingScenarioActive(): boolean;
  /** Submit a typed event to the engine and publish state when accepted. */
  dispatchEvent(event: SimulationEvent): SimulationEventOutcome;
  /** Publish the engine's current state (used after direct isolated/active engine actions). */
  syncFromEngine(): void;
  /** Disable a satellite now. Event ids are deterministic per session. */
  disableSatellite(satelliteId: string, reason?: string): SimulationEventOutcome;
  /** Return a disabled satellite to operational status. */
  enableSatellite(satelliteId: string): SimulationEventOutcome;
  /** Add a validated satellite definition to the running simulation. */
  addSatellite(satellite: SatelliteDefinition): SimulationEventOutcome;
  /** Apply validated non-orbit changes to an existing satellite. */
  updateSatellite(satelliteId: string, changes: SatelliteChanges): SimulationEventOutcome;
  /** Remove a satellite and its incident links. */
  removeSatellite(satelliteId: string): SimulationEventOutcome;
  /** Set a satellite's battery energy in Wh. Low values trigger automatic depletion. */
  setSatellitePower(satelliteId: string, powerWh: number): SimulationEventOutcome;
  /** Restore power and recover a power-depleted satellite when its battery is sufficient. */
  restoreSatellitePower(satelliteId: string, powerWh?: number): SimulationEventOutcome;
  /** Interrupt an active communication link. It stays failed until restored. */
  failCommunicationLink(linkId: string, reason?: string): SimulationEventOutcome;
  /** Restore a failed communication link; current visibility decides if it reconnects. */
  restoreCommunicationLink(linkId: string): SimulationEventOutcome;
  /** Set explicit communication demand on a node in Mbps. */
  setDemand(node: NetworkNodeRef, demandMbps: number): SimulationEventOutcome;
  /** Replace a satellite's circular orbit with validated orbital elements. */
  modifyOrbit(satelliteId: string, orbit: OrbitalElements): SimulationEventOutcome;
  /** Disable a ground station now. Its links are removed immediately. */
  disableGroundStation(groundStationId: string, reason?: string): SimulationEventOutcome;
  /** Return a disabled ground station to operational status. */
  enableGroundStation(groundStationId: string): SimulationEventOutcome;
  /** Add a validated ground station. */
  addGroundStation(groundStation: GroundStation): SimulationEventOutcome;
  /** Apply validated parameter changes to an existing ground station. */
  updateGroundStation(groundStationId: string, changes: GroundStationChanges): SimulationEventOutcome;
  /** Remove a ground station and its incident links. */
  removeGroundStation(groundStationId: string): SimulationEventOutcome;
  /** Direct read of simulated seconds since t = 0, for render loops. */
  getSimulationTimeSeconds(): number;
}

export const WORKING_SCENARIO_ID = "working-scenario";

interface ScenarioRuntime {
  scenarioId: string;
  scenario: ScenarioDefinition;
  clock: SimulationClock;
  orchestrator: SimulationOrchestrator;
}

/** Build a ScenarioDefinition from an immutable configuration. */
export function scenarioFromConfiguration(
  config: InfrastructureConfiguration,
  label?: string,
): ScenarioDefinition {
  const epochUnixSeconds =
    config.epochUnixSeconds ??
    config.satellites[0]?.orbit.epochUnixSeconds ??
    createSimulationConfig().epochUnixSeconds;
  return {
    id: WORKING_SCENARIO_ID,
    name: label ?? "Working scenario",
    description:
      "Editable working scenario created from a configuration. The baseline scenario in the registry is unchanged.",
    seed: 0,
    satellites: config.satellites.map((satellite) => ({ ...satellite, orbit: { ...satellite.orbit } })),
    groundStations: config.groundStations.map((station) => ({
      ...station,
      visibleSatelliteIds: [],
      activeLinkIds: [],
    })),
    network: {
      interSatelliteLinksEnabled: config.interSatelliteLinksEnabled,
      networkUpdateIntervalSeconds: config.networkUpdateIntervalSeconds,
    },
    initialDemandByNodeKey: { ...config.demandByNodeKey },
    initialFailedLinkIds: [...config.failedLinkIds],
    simulationConfigOverrides: { epochUnixSeconds },
  };
}

function withClockFields(state: SimulationState, snapshot: SimulationClockSnapshot): SimulationState {
  return {
    ...state,
    simulationTimeSeconds: snapshot.timeSeconds,
    timeAcceleration: snapshot.speedMultiplier,
    running: snapshot.running,
  };
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function createScenarioRuntime(
  scenarioOrId: string | ScenarioDefinition,
  options?: ScenarioBuildOptions,
): ScenarioRuntime {
  const scenario =
    typeof scenarioOrId === "string"
      ? createScenarioById(scenarioOrId, options)
      : scenarioOrId;
  const config = createSimulationConfig({
    ...(scenario.simulationConfigOverrides ?? {}),
    scenarioId: scenario.id,
  });
  const clock = new SimulationClock({
    epochUnixSeconds: config.epochUnixSeconds,
    fixedStepSeconds: config.fixedStepSeconds,
    speedMultiplier: config.initialSpeedMultiplier,
    maxRealDeltaSeconds: config.maxRealDeltaSeconds,
    maxStepsPerAdvance: config.maxStepsPerAdvance,
  });
  const scenarioRun =
    scenario.advancedScenario === undefined
      ? null
      : createScenarioRunState({
          scenarioId: scenario.id,
          schedule: scenario.advancedScenario.schedule,
          durationSimSeconds: scenario.advancedScenario.durationSimSeconds,
        });
  const initialState = createSpaceInitialState(
    {
      id: scenario.id,
      satellites: scenario.satellites,
      groundStations: scenario.groundStations,
      demandByNodeKey: scenario.initialDemandByNodeKey,
      failedLinkIds: scenario.initialFailedLinkIds,
      initialSatellitePowerWhBySatelliteId: scenario.initialSatellitePowerWhBySatelliteId,
      initialSatelliteStatusBySatelliteId: scenario.initialSatelliteStatusBySatelliteId,
      operationsSetup: scenario.operationsSetup ?? null,
      scenarioRun,
    },
    config,
  );
  const engine = new SpaceSimulationEngine({
    interSatelliteLinksEnabled: scenario.network?.interSatelliteLinksEnabled ?? false,
    networkUpdateIntervalSeconds: scenario.network?.networkUpdateIntervalSeconds,
  });
  const orchestrator = new SimulationOrchestrator({
    clock,
    engine,
    initialState,
    snapshotIntervalMs: UI_CLOCK_SYNC_INTERVAL_MS,
    now: nowMs,
  });
  return { scenarioId: scenario.id, scenario, clock, orchestrator };
}

export const useSimulationStore = create<SimulationStore>()((set, get) => {
  let runtime = createScenarioRuntime(DEFAULT_SCENARIO_ID);
  let eventSequence = 0;
  let userEvents: SimulationEvent[] = [];
  /** Recorded user events already reflected in (or rejected by) the current runtime. */
  let processedUserEventIds = new Set<string>();
  let lastUiSyncAtMs = Number.NEGATIVE_INFINITY;

  const nextEventId = (): string => {
    eventSequence += 1;
    return `evt-${eventSequence.toString().padStart(4, "0")}`;
  };

  const publish = (force: boolean, nextSimulationState?: SimulationState): void => {
    const timestamp = nowMs();
    if (!force && timestamp - lastUiSyncAtMs < UI_CLOCK_SYNC_INTERVAL_MS) {
      return;
    }
    lastUiSyncAtMs = timestamp;
    const snapshot = runtime.clock.snapshot();
    set((state) => ({
      clockState: snapshot,
      simulationState: withClockFields(nextSimulationState ?? state.simulationState, snapshot),
    }));
  };

  const dispatch = (event: SimulationEvent): SimulationEventOutcome => {
    const outcome = runtime.orchestrator.dispatchEvent(event);
    if (outcome.accepted) {
      userEvents.push(event);
      processedUserEventIds.add(event.id);
      publish(true, runtime.orchestrator.getState());
    }
    return outcome;
  };

  const initialSnapshot = runtime.clock.snapshot();

  return {
    clock: runtime.clock,
    orchestrator: runtime.orchestrator,
    clockState: initialSnapshot,
    simulationState: runtime.orchestrator.getState(),
    activeScenarioId: runtime.scenarioId,
    activeScenario: runtime.scenario,

    start() {
      runtime.clock.start();
      publish(true);
    },

    pause() {
      runtime.clock.pause();
      publish(true);
    },

    toggleRunning() {
      if (runtime.clock.running) {
        runtime.clock.pause();
      } else {
        runtime.clock.start();
      }
      publish(true);
    },

    reset() {
      const resetState = runtime.orchestrator.reset();
      eventSequence = 0;
      userEvents = [];
      processedUserEventIds = new Set<string>();
      publish(true, resetState);
    },

    setSpeed(multiplier) {
      runtime.clock.setSpeed(multiplier);
      publish(true);
    },

    step() {
      const steppedState = runtime.orchestrator.stepOnce();
      publish(true, steppedState);
    },

    seekTo(timeSeconds) {
      if (!Number.isFinite(timeSeconds)) {
        return;
      }
      const fixedStep = runtime.clock.fixedStepSeconds;
      const duration = getScenarioDurationSimSeconds(runtime.scenario);
      const clamped = Math.max(0, duration === null ? timeSeconds : Math.min(timeSeconds, duration));
      const targetSeconds = Math.round(clamped / fixedStep) * fixedStep;
      const currentSeconds = runtime.clock.timeSeconds;
      if (Math.abs(targetSeconds - currentSeconds) < fixedStep / 2) {
        return;
      }

      // Scrubbing pauses playback and discards fractional pending time.
      runtime.clock.rewindSteps(0);

      const replayEvents = [...userEvents].sort(
        (left, right) => left.occurredAtSimSeconds - right.occurredAtSimSeconds,
      );

      if (targetSeconds > currentSeconds) {
        // Forward scrub: step the existing runtime and apply any recorded user
        // events that were left in the future by an earlier backward scrub.
        let eventIndex = 0;
        const applyDueEvents = (): void => {
          while (
            eventIndex < replayEvents.length &&
            replayEvents[eventIndex]!.occurredAtSimSeconds <= runtime.clock.timeSeconds + 1e-9
          ) {
            const event = replayEvents[eventIndex]!;
            eventIndex += 1;
            if (processedUserEventIds.has(event.id)) {
              continue;
            }
            processedUserEventIds.add(event.id);
            runtime.orchestrator.dispatchEvent(event);
          }
        };
        applyDueEvents();
        const stepCount = Math.round((targetSeconds - currentSeconds) / fixedStep);
        for (let index = 0; index < stepCount; index += 1) {
          const before = runtime.clock.timeSeconds;
          runtime.orchestrator.stepOnce();
          applyDueEvents();
          if (runtime.clock.timeSeconds === before) {
            break;
          }
        }
        publish(true, runtime.orchestrator.getState());
        return;
      }

      const previousSpeed = runtime.clock.speedMultiplier;
      const rebuilt = createScenarioRuntime(runtime.scenario);
      rebuilt.clock.setSpeed(previousSpeed);
      const rebuiltProcessedEventIds = new Set<string>();
      let eventIndex = 0;
      const applyDueEvents = (): void => {
        while (
          eventIndex < replayEvents.length &&
          replayEvents[eventIndex]!.occurredAtSimSeconds <= rebuilt.clock.timeSeconds + 1e-9
        ) {
          const event = replayEvents[eventIndex]!;
          eventIndex += 1;
          rebuiltProcessedEventIds.add(event.id);
          rebuilt.orchestrator.dispatchEvent(event);
        }
      };
      applyDueEvents();
      const stepCount = Math.round(targetSeconds / fixedStep);
      for (let index = 0; index < stepCount; index += 1) {
        const before = rebuilt.clock.timeSeconds;
        rebuilt.orchestrator.stepOnce();
        applyDueEvents();
        if (rebuilt.clock.timeSeconds === before) {
          break;
        }
      }
      rebuilt.clock.rewindSteps(0);
      runtime = rebuilt;
      processedUserEventIds = rebuiltProcessedEventIds;
      lastUiSyncAtMs = nowMs();
      const snapshot = runtime.clock.snapshot();
      set({
        clock: runtime.clock,
        orchestrator: runtime.orchestrator,
        clockState: snapshot,
        simulationState: withClockFields(runtime.orchestrator.getState(), snapshot),
        activeScenarioId: runtime.scenarioId,
        activeScenario: runtime.scenario,
      });
    },

    advance(realDeltaSeconds) {
      const result = runtime.orchestrator.advance(realDeltaSeconds);
      if (result.snapshot !== null) {
        publish(true, result.snapshot);
      }
      return result.stepsExecuted;
    },

    loadScenario(scenarioId, options) {
      if (
        scenarioId === runtime.scenarioId &&
        scenarioId !== WORKING_SCENARIO_ID &&
        options === undefined
      ) {
        return;
      }
      if (scenarioId === WORKING_SCENARIO_ID) {
        // Selecting the current working scenario from the scenario control is a no-op.
        return;
      }
      runtime = createScenarioRuntime(scenarioId, options);
      eventSequence = 0;
      userEvents = [];
      processedUserEventIds = new Set<string>();
      lastUiSyncAtMs = nowMs();
      const snapshot = runtime.clock.snapshot();
      set({
        clock: runtime.clock,
        orchestrator: runtime.orchestrator,
        clockState: snapshot,
        simulationState: runtime.orchestrator.getState(),
        activeScenarioId: runtime.scenarioId,
        activeScenario: runtime.scenario,
      });
    },

    loadWorkingScenario(config, label) {
      runtime = createScenarioRuntime(scenarioFromConfiguration(config, label));
      eventSequence = 0;
      userEvents = [];
      processedUserEventIds = new Set<string>();
      lastUiSyncAtMs = nowMs();
      const snapshot = runtime.clock.snapshot();
      set({
        clock: runtime.clock,
        orchestrator: runtime.orchestrator,
        clockState: snapshot,
        simulationState: runtime.orchestrator.getState(),
        activeScenarioId: runtime.scenarioId,
        activeScenario: runtime.scenario,
      });
    },

    isWorkingScenarioActive() {
      return runtime.scenarioId === WORKING_SCENARIO_ID;
    },

    dispatchEvent(event) {
      return dispatch(event);
    },

    syncFromEngine() {
      publish(true, runtime.orchestrator.getState());
    },

    disableSatellite(satelliteId, reason) {
      const event = createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId, reason },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: reason ?? "Satellite disabled by operator.",
        },
      );
      return dispatch(event);
    },

    enableSatellite(satelliteId) {
      const event = createSimulationEvent(
        "SATELLITE_ENABLED",
        { satelliteId },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: "Satellite restored by operator.",
        },
      );
      return dispatch(event);
    },

    addSatellite(satellite) {
      const event = createSimulationEvent(
        "SATELLITE_ADDED",
        { satellite },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: `Satellite ${satellite.name} added by operator.`,
        },
      );
      return dispatch(event);
    },

    updateSatellite(satelliteId, changes) {
      const event = createSimulationEvent(
        "SATELLITE_MODIFIED",
        { satelliteId, changes },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: "Satellite parameters updated by operator.",
        },
      );
      return dispatch(event);
    },

    removeSatellite(satelliteId) {
      const event = createSimulationEvent(
        "SATELLITE_REMOVED",
        { satelliteId },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: "Satellite removed by operator.",
        },
      );
      return dispatch(event);
    },

    setSatellitePower(satelliteId, powerWh) {
      const event = createSimulationEvent(
        "SATELLITE_POWER_CHANGED",
        { satelliteId, powerWh },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: `Battery reserve changed to ${powerWh.toFixed(1)} Wh by operator.`,
        },
      );
      return dispatch(event);
    },

    restoreSatellitePower(satelliteId, powerWh) {
      const event = createSimulationEvent(
        "POWER_RESTORED",
        { satelliteId, powerWh },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: "Satellite power restored by operator.",
        },
      );
      return dispatch(event);
    },

    failCommunicationLink(linkId, reason) {
      const event = createSimulationEvent(
        "COMMUNICATION_FAILURE",
        { linkId, reason },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: reason ?? "Communication link interrupted by operator.",
        },
      );
      return dispatch(event);
    },

    restoreCommunicationLink(linkId) {
      const event = createSimulationEvent(
        "COMMUNICATION_RESTORED",
        { linkId },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: "Communication link restored by operator.",
        },
      );
      return dispatch(event);
    },

    setDemand(node, demandMbps) {
      const event = createSimulationEvent(
        "DEMAND_CHANGED",
        { node, demandMbps },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: `Demand on ${node.kind} ${node.id} set to ${demandMbps.toFixed(1)} Mbps by operator.`,
        },
      );
      return dispatch(event);
    },

    modifyOrbit(satelliteId, orbit) {
      const event = createSimulationEvent(
        "ORBIT_MODIFIED",
        { satelliteId, orbit },
        { id: nextEventId(), occurredAtSimSeconds: runtime.clock.timeSeconds },
      );
      return dispatch(event);
    },

    disableGroundStation(groundStationId, reason) {
      const event = createSimulationEvent(
        "GROUND_STATION_DISABLED",
        { groundStationId, reason },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: reason ?? "Ground station disabled by operator.",
        },
      );
      return dispatch(event);
    },

    enableGroundStation(groundStationId) {
      const event = createSimulationEvent(
        "GROUND_STATION_ENABLED",
        { groundStationId },
        {
          id: nextEventId(),
          occurredAtSimSeconds: runtime.clock.timeSeconds,
          source: "user",
          description: "Ground station restored by operator.",
        },
      );
      return dispatch(event);
    },

    addGroundStation(groundStation) {
      const event = createSimulationEvent(
        "GROUND_STATION_ADDED",
        { groundStation },
        { id: nextEventId(), occurredAtSimSeconds: runtime.clock.timeSeconds },
      );
      return dispatch(event);
    },

    updateGroundStation(groundStationId, changes) {
      const event = createSimulationEvent(
        "GROUND_STATION_MODIFIED",
        { groundStationId, changes },
        { id: nextEventId(), occurredAtSimSeconds: runtime.clock.timeSeconds },
      );
      return dispatch(event);
    },

    removeGroundStation(groundStationId) {
      const event = createSimulationEvent(
        "GROUND_STATION_REMOVED",
        { groundStationId },
        { id: nextEventId(), occurredAtSimSeconds: runtime.clock.timeSeconds },
      );
      return dispatch(event);
    },

    getSimulationTimeSeconds() {
      return get().clock.timeSeconds;
    },
  };
});
