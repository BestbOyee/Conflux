/**
 * Deterministic, fixed-step simulation clock.
 *
 * Time model
 * ----------
 * - `timeSeconds` is simulated time elapsed since t = 0, in seconds.
 * - `fixedStepSeconds` is the duration of one simulation step (default 1 s).
 * - `speedMultiplier` is simulated seconds per real second (1 = real time).
 * - `advance(realDeltaSeconds)` converts a real-time delta into simulated time,
 *   spends whole fixed steps, and keeps the remainder as an accumulator. The
 *   number of steps taken is returned so a caller (later: the engine) can run
 *   exactly that many fixed steps.
 *
 * The class is pure TypeScript: no React, no Zustand, no browser APIs. It does
 * not read the wall clock; callers pass real-time deltas.
 */

import {
  DEFAULT_MAX_REAL_DELTA_SECONDS,
  DEFAULT_MAX_STEPS_PER_ADVANCE,
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  DEFAULT_SIMULATION_FIXED_STEP_SECONDS,
  DEFAULT_SIMULATION_SPEED_MULTIPLIER,
  MAX_REAL_DELTA_SECONDS,
  MAX_SIMULATION_FIXED_STEP_SECONDS,
  MAX_SIMULATION_SPEED_MULTIPLIER,
  MAX_STEPS_PER_ADVANCE_LIMIT,
  MIN_SIMULATION_FIXED_STEP_SECONDS,
} from "@/lib/simulation/shared/constants";
import {
  assertFiniteNonNegative,
  assertFiniteNumber,
  assertFiniteWithin,
  assertIntegerInRange,
} from "@/lib/simulation/shared/validation";

export interface SimulationClockOptions {
  /** Unix time (seconds) that corresponds to t = 0. */
  epochUnixSeconds?: number;
  /** Duration of one fixed step. Seconds. */
  fixedStepSeconds?: number;
  /** Simulated seconds per real second. */
  speedMultiplier?: number;
  /** Largest accepted real-time delta. Seconds. */
  maxRealDeltaSeconds?: number;
  /** Largest number of fixed steps one `advance` call may execute. */
  maxStepsPerAdvance?: number;
}

/** Immutable view of the clock for UI consumers. */
export interface SimulationClockSnapshot {
  /** Simulated seconds since t = 0. */
  timeSeconds: number;
  /** Unix time (seconds) of t = 0. */
  epochUnixSeconds: number;
  /** Simulated seconds per real second. */
  speedMultiplier: number;
  running: boolean;
  fixedStepSeconds: number;
  /** Simulated time accumulated but not yet spent on a whole fixed step. */
  pendingSimulatedSeconds: number;
  /** Total fixed steps executed since the last reset. */
  stepsExecuted: number;
}

/** Tolerance used to absorb floating-point error at step boundaries. Seconds. */
const STEP_EPSILON = 1e-9;

export class SimulationClock {
  readonly epochUnixSeconds: number;
  readonly fixedStepSeconds: number;
  readonly maxRealDeltaSeconds: number;
  readonly maxStepsPerAdvance: number;

  private _timeSeconds = 0;
  private _pendingSimulatedSeconds = 0;
  private _stepsExecuted = 0;
  private _running = false;
  private _speedMultiplier: number;

  constructor(options: SimulationClockOptions = {}) {
    const epochUnixSeconds = options.epochUnixSeconds ?? DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS;
    const fixedStepSeconds = options.fixedStepSeconds ?? DEFAULT_SIMULATION_FIXED_STEP_SECONDS;
    const speedMultiplier = options.speedMultiplier ?? DEFAULT_SIMULATION_SPEED_MULTIPLIER;
    const maxRealDeltaSeconds = options.maxRealDeltaSeconds ?? DEFAULT_MAX_REAL_DELTA_SECONDS;
    const maxStepsPerAdvance = options.maxStepsPerAdvance ?? DEFAULT_MAX_STEPS_PER_ADVANCE;

    assertFiniteNumber(epochUnixSeconds, "epochUnixSeconds");
    assertFiniteWithin(
      fixedStepSeconds,
      MIN_SIMULATION_FIXED_STEP_SECONDS,
      MAX_SIMULATION_FIXED_STEP_SECONDS,
      "fixedStepSeconds",
    );
    assertFiniteWithin(
      speedMultiplier,
      Number.EPSILON,
      MAX_SIMULATION_SPEED_MULTIPLIER,
      "speedMultiplier",
    );
    assertFiniteWithin(maxRealDeltaSeconds, Number.EPSILON, MAX_REAL_DELTA_SECONDS, "maxRealDeltaSeconds");
    assertIntegerInRange(maxStepsPerAdvance, 1, MAX_STEPS_PER_ADVANCE_LIMIT, "maxStepsPerAdvance");

    this.epochUnixSeconds = epochUnixSeconds;
    this.fixedStepSeconds = fixedStepSeconds;
    this.maxRealDeltaSeconds = maxRealDeltaSeconds;
    this.maxStepsPerAdvance = maxStepsPerAdvance;
    this._speedMultiplier = speedMultiplier;
  }

  get timeSeconds(): number {
    return this._timeSeconds;
  }

  get running(): boolean {
    return this._running;
  }

  get speedMultiplier(): number {
    return this._speedMultiplier;
  }

  get pendingSimulatedSeconds(): number {
    return this._pendingSimulatedSeconds;
  }

  get stepsExecuted(): number {
    return this._stepsExecuted;
  }

  /** Absolute simulated time as Unix seconds. */
  get unixSeconds(): number {
    return this.epochUnixSeconds + this._timeSeconds;
  }

  start(): void {
    this._running = true;
  }

  pause(): void {
    this._running = false;
  }

  /**
   * Reset simulated time, accumulator, and step count to zero, and pause.
   * The epoch and selected speed multiplier are kept.
   */
  reset(): void {
    this._timeSeconds = 0;
    this._pendingSimulatedSeconds = 0;
    this._stepsExecuted = 0;
    this._running = false;
  }

  /**
   * Change time acceleration. Valid while running or paused; it applies to
   * future `advance` calls only and does not rewrite elapsed time.
   */
  setSpeed(multiplier: number): void {
    assertFiniteWithin(
      multiplier,
      Number.EPSILON,
      MAX_SIMULATION_SPEED_MULTIPLIER,
      "speedMultiplier",
    );
    this._speedMultiplier = multiplier;
  }

  /**
   * Feed a real-time delta into the clock.
   *
   * Returns the number of whole fixed steps that should now be executed.
   * Deltas larger than `maxRealDeltaSeconds` are clamped. If more steps are due
   * than `maxStepsPerAdvance`, only that many are spent now; the remainder
   * stays in the accumulator and is spent on later calls (no simulated time is
   * dropped). When paused, the delta is ignored and 0 is returned.
   */
  advance(realDeltaSeconds: number): number {
    assertFiniteNonNegative(realDeltaSeconds, "realDeltaSeconds");
    if (!this._running) {
      return 0;
    }

    const clampedDelta = Math.min(realDeltaSeconds, this.maxRealDeltaSeconds);
    this._pendingSimulatedSeconds += clampedDelta * this._speedMultiplier;

    const dueSteps = Math.floor((this._pendingSimulatedSeconds + STEP_EPSILON) / this.fixedStepSeconds);
    const steps = Math.min(dueSteps, this.maxStepsPerAdvance);

    this._pendingSimulatedSeconds -= steps * this.fixedStepSeconds;
    if (this._pendingSimulatedSeconds < 0 && this._pendingSimulatedSeconds > -STEP_EPSILON) {
      this._pendingSimulatedSeconds = 0;
    }
    this._timeSeconds += steps * this.fixedStepSeconds;
    this._stepsExecuted += steps;

    return steps;
  }

  /**
   * Undo `stepsToUndo` whole fixed steps already accounted for by `advance`,
   * clear pending time, and pause. Used when the engine stops mid-advance at
   * a deterministic boundary (for example, scenario completion).
   */
  rewindSteps(stepsToUndo: number): void {
    if (!Number.isInteger(stepsToUndo) || stepsToUndo < 0 || stepsToUndo > this._stepsExecuted) {
      throw new RangeError(`stepsToUndo must be an integer between 0 and stepsExecuted (${this._stepsExecuted}).`);
    }
    this._timeSeconds -= stepsToUndo * this.fixedStepSeconds;
    if (this._timeSeconds < 0 && this._timeSeconds > -STEP_EPSILON) this._timeSeconds = 0;
    this._stepsExecuted -= stepsToUndo;
    this._pendingSimulatedSeconds = 0;
    this._running = false;
  }

  /**
   * Advance exactly one fixed step immediately, whether running or paused.
   * Returns the new simulation time in seconds. The accumulator is unchanged.
   */
  stepOnce(): number {
    this._timeSeconds += this.fixedStepSeconds;
    this._stepsExecuted += 1;
    return this._timeSeconds;
  }

  /** Return an immutable snapshot of the current clock state. */
  snapshot(): SimulationClockSnapshot {
    return {
      timeSeconds: this._timeSeconds,
      epochUnixSeconds: this.epochUnixSeconds,
      speedMultiplier: this._speedMultiplier,
      running: this._running,
      fixedStepSeconds: this.fixedStepSeconds,
      pendingSimulatedSeconds: this._pendingSimulatedSeconds,
      stepsExecuted: this._stepsExecuted,
    };
  }
}
