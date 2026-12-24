/**
 * Simulation orchestrator.
 *
 * Binds the deterministic clock to a SimulationEngine:
 *
 * - Each fixed step produced by `clock.advance` is executed on the engine with
 *   `engine.step(clock.fixedStepSeconds)`.
 * - A manual single step (`stepOnce`) advances both clock and engine by one
 *   fixed step.
 * - `reset` resets the clock and re-initializes the engine from the initial
 *   state.
 * - Engine snapshots are pulled at most once per `snapshotIntervalMs` during
 *   continuous advance, and immediately for explicit actions. This keeps React
 *   readouts independent of the display frame rate.
 *
 * The clock is the authority for `simulationTimeSeconds`, `running`, and
 * `timeAcceleration`. `getState()` overlays those fields onto engine state so
 * consumers always see a consistent state.
 *
 * The orchestrator is pure TypeScript: no React, no Zustand, no browser APIs.
 */

import type { SimulationEvent, SimulationState } from "@/types/simulation";
import { assertFiniteWithin } from "@/lib/simulation/shared/validation";
import type { SimulationClock } from "./SimulationClock";
import type { SimulationEngine, SimulationEventOutcome } from "./SimulationEngine";

export interface SimulationOrchestratorOptions {
  clock: SimulationClock;
  engine: SimulationEngine;
  /** Starting state passed to the engine. Also used when `reset` is called. */
  initialState: SimulationState;
  /** Minimum real-time interval between snapshots during `advance`. Milliseconds. */
  snapshotIntervalMs?: number;
  /** Real-time source for snapshot throttling. Injectable for tests. Milliseconds. */
  now?: () => number;
}

export interface OrchestratorAdvanceResult {
  /** Number of fixed steps executed by the clock and the engine. */
  stepsExecuted: number;
  /** Fresh state snapshot when a throttled snapshot was due, otherwise null. */
  snapshot: SimulationState | null;
}

const DEFAULT_SNAPSHOT_INTERVAL_MS = 100;

function defaultNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export class SimulationOrchestrator {
  readonly clock: SimulationClock;
  readonly engine: SimulationEngine;

  private readonly initialState: SimulationState;
  private readonly snapshotIntervalMs: number;
  private readonly now: () => number;
  private lastSnapshotAtMs = Number.NEGATIVE_INFINITY;

  constructor(options: SimulationOrchestratorOptions) {
    const snapshotIntervalMs = options.snapshotIntervalMs ?? DEFAULT_SNAPSHOT_INTERVAL_MS;
    assertFiniteWithin(snapshotIntervalMs, 0, 60_000, "snapshotIntervalMs");
    this.clock = options.clock;
    this.engine = options.engine;
    this.initialState = options.initialState;
    this.snapshotIntervalMs = snapshotIntervalMs;
    this.now = options.now ?? defaultNow;
    this.engine.initialize(this.initialState);
  }

  /**
   * Feed a real-time delta into the clock, execute every fixed step it
   * produces on the engine, and return a throttled snapshot when due.
   */
  advance(realDeltaSeconds: number): OrchestratorAdvanceResult {
    const startState = this.engine.getState();
    if (
      startState.scenarioRun?.completed === true ||
      startState.operations?.completed === true
    ) {
      if (!this.clock.running) return { stepsExecuted: 0, snapshot: null };
      this.clock.pause();
      this.lastSnapshotAtMs = this.now();
      return { stepsExecuted: 0, snapshot: this.getState() };
    }

    const stepsExecuted = this.clock.advance(realDeltaSeconds);
    if (stepsExecuted === 0) {
      return { stepsExecuted: 0, snapshot: null };
    }

    let executed = 0;
    let stoppedByCompletion = false;
    for (let step = 0; step < stepsExecuted; step += 1) {
      this.engine.step(this.clock.fixedStepSeconds);
      executed += 1;
      const steppedState = this.engine.getState();
      if (
        steppedState.scenarioRun?.completed === true ||
        steppedState.operations?.completed === true
      ) {
        const remaining = stepsExecuted - executed;
        if (remaining > 0) this.clock.rewindSteps(remaining);
        this.clock.pause();
        stoppedByCompletion = true;
        break;
      }
    }

    const nowMs = this.now();
    if (stoppedByCompletion || nowMs - this.lastSnapshotAtMs >= this.snapshotIntervalMs) {
      this.lastSnapshotAtMs = nowMs;
      return { stepsExecuted: executed, snapshot: this.getState() };
    }
    return { stepsExecuted: executed, snapshot: null };
  }

  /**
   * Advance clock and engine by exactly one fixed step immediately (whether
   * running or paused) and return the new state snapshot.
   */
  stepOnce(): SimulationState {
    this.lastSnapshotAtMs = this.now();
    const before = this.engine.getState();
    if (before.scenarioRun?.completed === true || before.operations?.completed === true) {
      return this.getState();
    }
    this.clock.stepOnce();
    this.engine.step(this.clock.fixedStepSeconds);
    const after = this.engine.getState();
    if (after.scenarioRun?.completed === true || after.operations?.completed === true) {
      this.clock.pause();
    }
    return this.getState();
  }

  /**
   * Reset clock and engine to the initial state and pause. The clock keeps its
   * selected speed multiplier.
   */
  reset(): SimulationState {
    this.clock.reset();
    this.engine.reset(this.initialState);
    this.lastSnapshotAtMs = this.now();
    return this.getState();
  }

  /**
   * Submit one event to the engine. Accepted events change engine state
   * immediately; rejected events leave state unchanged.
   */
  dispatchEvent(event: SimulationEvent): SimulationEventOutcome {
    return this.engine.dispatchEvent(event);
  }

  /** Current state with clock-owned fields overlaid. */
  getState(): SimulationState {
    const state = this.engine.getState();
    // If the engine clamped the final step at an operations completion
    // boundary, report the engine's simulated time rather than the clock's
    // overshoot.
    const engineClampedAtOpsCompletion =
      state.operations?.completed === true &&
      state.operations.completedAtSimSeconds !== null &&
      state.simulationTimeSeconds < this.clock.timeSeconds;
    const simulationTimeSeconds = engineClampedAtOpsCompletion
      ? state.simulationTimeSeconds
      : this.clock.timeSeconds;
    return {
      ...state,
      simulationTimeSeconds,
      running: this.clock.running,
      timeAcceleration: this.clock.speedMultiplier,
    };
  }
}

