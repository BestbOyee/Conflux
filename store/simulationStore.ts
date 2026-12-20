/**
 * Application state for the running simulation.
 *
 * The store owns:
 * - a SimulationClock instance,
 * - a SimulationOrchestrator that binds that clock to SpaceSimulationEngine,
 * - the demonstration constellation as the active scenario,
 * - throttled snapshots for React consumers (10 Hz while running).
 *
 * It contains no physics: orbital propagation lives in
 * lib/simulation/space/orbitalMechanics.ts and engine state lives in
 * lib/simulation/space/SpaceSimulationEngine.ts.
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
import { createDemonstrationScenario } from "@/lib/scenarios/demonstrationConstellation";
import type { SimulationEvent, SimulationState } from "@/types/simulation";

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

  start(): void;
  pause(): void;
  toggleRunning(): void;
  /** Reset simulated time to zero and pause. The selected speed is kept. */
  reset(): void;
  setSpeed(multiplier: number): void;
  /** Advance clock and engine by exactly one fixed simulation step immediately. */
  step(): void;
  /**
   * Feed a real-time delta to the orchestrator. Returns the number of fixed
   * steps executed by the clock and the engine.
   */
  advance(realDeltaSeconds: number): number;
  /** Submit a typed event to the engine and publish state when accepted. */
  dispatchEvent(event: SimulationEvent): SimulationEventOutcome;
  /** Disable a satellite now. Event ids are deterministic per session. */
  disableSatellite(satelliteId: string, reason?: string): SimulationEventOutcome;
  /** Return a disabled satellite to operational status. */
  enableSatellite(satelliteId: string): SimulationEventOutcome;
  /** Direct read of simulated seconds since t = 0, for render loops. */
  getSimulationTimeSeconds(): number;
}

function withClockFields(state: SimulationState, snapshot: SimulationClockSnapshot): SimulationState {
  return {
    ...state,
    simulationTimeSeconds: snapshot.timeSeconds,
    timeAcceleration: snapshot.speedMultiplier,
    running: snapshot.running,
  };
}

export const useSimulationStore = create<SimulationStore>()((set, get) => {
  const scenario = createDemonstrationScenario();
  const config = createSimulationConfig({ scenarioId: scenario.id });
  const clock = new SimulationClock({
    epochUnixSeconds: config.epochUnixSeconds,
    fixedStepSeconds: config.fixedStepSeconds,
    speedMultiplier: config.initialSpeedMultiplier,
    maxRealDeltaSeconds: config.maxRealDeltaSeconds,
    maxStepsPerAdvance: config.maxStepsPerAdvance,
  });
  const initialState = createSpaceInitialState(
    {
      id: scenario.id,
      satellites: scenario.satellites,
      groundStations: scenario.groundStations,
    },
    config,
  );
  const engine = new SpaceSimulationEngine();
  const nowMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const orchestrator = new SimulationOrchestrator({
    clock,
    engine,
    initialState,
    snapshotIntervalMs: UI_CLOCK_SYNC_INTERVAL_MS,
    now: nowMs,
  });

  let eventSequence = 0;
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
    const snapshot = clock.snapshot();
    set((state) => ({
      clockState: snapshot,
      simulationState: withClockFields(nextSimulationState ?? state.simulationState, snapshot),
    }));
  };

  const dispatch = (event: SimulationEvent): SimulationEventOutcome => {
    const outcome = orchestrator.dispatchEvent(event);
    if (outcome.accepted) {
      publish(true, orchestrator.getState());
    }
    return outcome;
  };

  return {
    clock,
    orchestrator,
    clockState: clock.snapshot(),
    simulationState: orchestrator.getState(),

    start() {
      clock.start();
      publish(true);
    },

    pause() {
      clock.pause();
      publish(true);
    },

    toggleRunning() {
      if (clock.running) {
        clock.pause();
      } else {
        clock.start();
      }
      publish(true);
    },

    reset() {
      const resetState = orchestrator.reset();
      eventSequence = 0;
      publish(true, resetState);
    },

    setSpeed(multiplier) {
      clock.setSpeed(multiplier);
      publish(true);
    },

    step() {
      const steppedState = orchestrator.stepOnce();
      publish(true, steppedState);
    },

    advance(realDeltaSeconds) {
      const result = orchestrator.advance(realDeltaSeconds);
      if (result.snapshot !== null) {
        publish(true, result.snapshot);
      }
      return result.stepsExecuted;
    },

    dispatchEvent(event) {
      return dispatch(event);
    },

    disableSatellite(satelliteId, reason) {
      const event = createSimulationEvent(
        "SATELLITE_DISABLED",
        { satelliteId, reason },
        { id: nextEventId(), occurredAtSimSeconds: clock.timeSeconds },
      );
      return dispatch(event);
    },

    enableSatellite(satelliteId) {
      const event = createSimulationEvent(
        "SATELLITE_ENABLED",
        { satelliteId },
        { id: nextEventId(), occurredAtSimSeconds: clock.timeSeconds },
      );
      return dispatch(event);
    },

    getSimulationTimeSeconds() {
      return get().clock.timeSeconds;
    },
  };
});
