/**
 * Independent playback clock for the Real-World Space workspace.
 *
 * It never reads or modifies the global simulation store. Time is Unix seconds
 * (UTC) advanced by real-time deltas from the UI ticker. Speeds above 1× jump
 * the displayed time; satellite positions are then recalculated by SGP4 for
 * the requested time, not integrated by the playback clock.
 */

export interface PlaybackClockSnapshot {
  unixSeconds: number;
  speedMultiplier: number;
  running: boolean;
}

export const PLAYBACK_SPEED_PRESETS = [1, 10, 60, 300, 1800, 7200] as const;

export class PlaybackClock {
  private currentUnixSeconds: number;
  private speedMultiplier: number;
  private _running = false;

  constructor(initialUnixSeconds: number, speedMultiplier = 1) {
    if (!Number.isFinite(initialUnixSeconds)) throw new RangeError("Initial playback time must be finite.");
    if (!Number.isFinite(speedMultiplier) || speedMultiplier <= 0) {
      throw new RangeError("Playback speed must be positive.");
    }
    this.currentUnixSeconds = initialUnixSeconds;
    this.speedMultiplier = speedMultiplier;
  }

  get unixSeconds(): number {
    return this.currentUnixSeconds;
  }

  get speed(): number {
    return this.speedMultiplier;
  }

  get running(): boolean {
    return this._running;
  }

  snapshot(): PlaybackClockSnapshot {
    return {
      unixSeconds: this.currentUnixSeconds,
      speedMultiplier: this.speedMultiplier,
      running: this._running,
    };
  }

  play(): void {
    this._running = true;
  }

  pause(): void {
    this._running = false;
  }

  toggle(): void {
    this._running = !this._running;
  }

  setSpeed(multiplier: number): void {
    if (!Number.isFinite(multiplier) || multiplier <= 0 || multiplier > 1_000_000) {
      throw new RangeError("Playback speed must be in (0, 1e6].");
    }
    this.speedMultiplier = multiplier;
  }

  setUnixSeconds(unixSeconds: number): void {
    if (!Number.isFinite(unixSeconds)) throw new RangeError("Playback time must be finite.");
    this.currentUnixSeconds = unixSeconds;
  }

  stepBy(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds)) throw new RangeError("Playback step must be finite.");
    this.currentUnixSeconds += deltaSeconds;
  }

  /** Feed a real-time delta in seconds. Does nothing while paused. */
  advance(realDeltaSeconds: number): number {
    if (!Number.isFinite(realDeltaSeconds) || realDeltaSeconds <= 0) return 0;
    if (!this._running) return 0;
    const simulatedDelta = Math.min(realDeltaSeconds, 60) * this.speedMultiplier;
    this.currentUnixSeconds += simulatedDelta;
    return simulatedDelta;
  }
}
