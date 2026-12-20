import { describe, expect, it } from "vitest";
import { SimulationClock } from "@/lib/simulation/core/SimulationClock";
import {
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  DEFAULT_SIMULATION_FIXED_STEP_SECONDS,
  DEFAULT_SIMULATION_SPEED_MULTIPLIER,
  MAX_REAL_DELTA_SECONDS,
  MAX_SIMULATION_FIXED_STEP_SECONDS,
  MAX_SIMULATION_SPEED_MULTIPLIER,
  SIMULATION_SPEED_OPTIONS,
} from "@/lib/simulation/shared/constants";

function startClock(options: ConstructorParameters<typeof SimulationClock>[0] = {}): SimulationClock {
  const clock = new SimulationClock(options);
  clock.start();
  return clock;
}

describe("SimulationClock construction", () => {
  it("starts paused at t = 0 with the documented defaults", () => {
    const clock = new SimulationClock();
    expect(clock.snapshot()).toEqual({
      timeSeconds: 0,
      epochUnixSeconds: DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
      speedMultiplier: DEFAULT_SIMULATION_SPEED_MULTIPLIER,
      running: false,
      fixedStepSeconds: DEFAULT_SIMULATION_FIXED_STEP_SECONDS,
      pendingSimulatedSeconds: 0,
      stepsExecuted: 0,
    });
    expect(clock.unixSeconds).toBe(DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS);
  });

  it("rejects invalid options with RangeError", () => {
    expect(() => new SimulationClock({ fixedStepSeconds: 0 })).toThrow(RangeError);
    expect(() => new SimulationClock({ fixedStepSeconds: MAX_SIMULATION_FIXED_STEP_SECONDS + 1 })).toThrow(
      RangeError,
    );
    expect(() => new SimulationClock({ speedMultiplier: 0 })).toThrow(RangeError);
    expect(() => new SimulationClock({ speedMultiplier: -5 })).toThrow(RangeError);
    expect(() => new SimulationClock({ speedMultiplier: MAX_SIMULATION_SPEED_MULTIPLIER + 1 })).toThrow(
      RangeError,
    );
    expect(() => new SimulationClock({ speedMultiplier: Number.NaN })).toThrow(RangeError);
    expect(() => new SimulationClock({ epochUnixSeconds: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    expect(() => new SimulationClock({ maxRealDeltaSeconds: MAX_REAL_DELTA_SECONDS + 1 })).toThrow(RangeError);
    expect(() => new SimulationClock({ maxStepsPerAdvance: 0 })).toThrow(RangeError);
    expect(() => new SimulationClock({ maxStepsPerAdvance: 1.5 })).toThrow(RangeError);
  });

  it("keeps the epoch absolute time as epoch + elapsed time", () => {
    const clock = startClock({ epochUnixSeconds: 1_000_000, speedMultiplier: 1 });
    clock.advance(0.2);
    clock.advance(0.2);
    clock.advance(0.2);
    clock.advance(0.2);
    clock.advance(0.2);
    expect(clock.timeSeconds).toBe(1);
    expect(clock.unixSeconds).toBe(1_000_001);
  });
});

describe("SimulationClock running and accumulation", () => {
  it("ignores real time while paused", () => {
    const clock = new SimulationClock({ speedMultiplier: 60 });
    expect(clock.advance(0.25)).toBe(0);
    expect(clock.advance(0.25)).toBe(0);
    expect(clock.timeSeconds).toBe(0);
    expect(clock.pendingSimulatedSeconds).toBe(0);
    expect(clock.stepsExecuted).toBe(0);
  });

  it("converts real seconds to whole fixed steps at the selected rate", () => {
    const clock = startClock({ fixedStepSeconds: 1, speedMultiplier: 10, maxRealDeltaSeconds: 1 });
    expect(clock.advance(0.5)).toBe(5);
    expect(clock.timeSeconds).toBe(5);
    expect(clock.stepsExecuted).toBe(5);
    expect(clock.pendingSimulatedSeconds).toBe(0);
  });

  it("carries fractional simulated time between updates", () => {
    const clock = startClock({ fixedStepSeconds: 1, speedMultiplier: 1, maxRealDeltaSeconds: 1 });

    expect(clock.advance(0.4)).toBe(0);
    expect(clock.advance(0.4)).toBe(0);
    expect(clock.timeSeconds).toBe(0);
    expect(clock.pendingSimulatedSeconds).toBeCloseTo(0.8, 12);

    expect(clock.advance(0.4)).toBe(1);
    expect(clock.timeSeconds).toBe(1);
    expect(clock.pendingSimulatedSeconds).toBeCloseTo(0.2, 12);
  });

  it("handles floating-point boundaries without losing or duplicating steps", () => {
    const clock = startClock({ fixedStepSeconds: 1, speedMultiplier: 60 });

    // 1/60 s at 60x is exactly one simulated second, but 0.016666... * 60 is
    // 0.9999999999999999 in binary floating point.
    let totalSteps = 0;
    for (let frame = 0; frame < 600; frame += 1) {
      totalSteps += clock.advance(1 / 60);
    }

    expect(totalSteps).toBe(600);
    expect(clock.timeSeconds).toBe(600);
    expect(clock.stepsExecuted).toBe(600);
    expect(Math.abs(clock.pendingSimulatedSeconds)).toBeLessThan(1e-9);
  });

  it("pauses without losing accumulated time and resumes from the same state", () => {
    const clock = startClock({ fixedStepSeconds: 1, speedMultiplier: 1, maxRealDeltaSeconds: 1 });
    expect(clock.advance(0.5)).toBe(0);
    expect(clock.pendingSimulatedSeconds).toBeCloseTo(0.5, 12);

    clock.pause();
    expect(clock.advance(5)).toBe(0);
    expect(clock.pendingSimulatedSeconds).toBeCloseTo(0.5, 12);

    clock.start();
    expect(clock.advance(0.5)).toBe(1);
    expect(clock.timeSeconds).toBe(1);
  });

  it("changes the rate only for future real time", () => {
    const clock = startClock({ fixedStepSeconds: 1, speedMultiplier: 60 });
    expect(clock.advance(0.1)).toBe(6);
    clock.setSpeed(300);
    expect(clock.advance(0.1)).toBe(30);
    expect(clock.timeSeconds).toBe(36);
    expect(clock.stepsExecuted).toBe(36);
  });

  it("accepts every interface speed preset", () => {
    const clock = startClock({ fixedStepSeconds: 1 });
    for (const option of SIMULATION_SPEED_OPTIONS) {
      clock.setSpeed(option);
      expect(clock.speedMultiplier).toBe(option);
      expect(clock.advance(0.01)).toBe(option === 1 ? 0 : Math.floor(option * 0.01));
    }
  });

  it("rejects invalid rates and negative deltas", () => {
    const clock = startClock();
    expect(() => clock.setSpeed(0)).toThrow(RangeError);
    expect(() => clock.setSpeed(-1)).toThrow(RangeError);
    expect(() => clock.setSpeed(MAX_SIMULATION_SPEED_MULTIPLIER + 1)).toThrow(RangeError);
    expect(() => clock.advance(-0.1)).toThrow(RangeError);
    expect(() => clock.advance(Number.NaN)).toThrow(RangeError);
    expect(clock.timeSeconds).toBe(0);
  });
});

describe("SimulationClock clamping and backlog", () => {
  it("clamps oversized real-time deltas to maxRealDeltaSeconds", () => {
    const clock = startClock({ fixedStepSeconds: 1, speedMultiplier: 1, maxRealDeltaSeconds: 0.25 });

    for (let call = 0; call < 3; call += 1) {
      expect(clock.advance(10)).toBe(0);
      expect(clock.pendingSimulatedSeconds).toBeCloseTo(0.25 * (call + 1), 12);
    }

    expect(clock.advance(10)).toBe(1);
    expect(clock.timeSeconds).toBe(1);
    expect(clock.pendingSimulatedSeconds).toBeCloseTo(0, 12);
  });

  it("spends at most maxStepsPerAdvance steps and keeps the remaining due time", () => {
    const clock = startClock({
      fixedStepSeconds: 1,
      speedMultiplier: 10,
      maxRealDeltaSeconds: 0.25,
      maxStepsPerAdvance: 2,
    });

    // 0.25 s * 10 = 2.5 simulated seconds due; only 2 steps allowed now.
    expect(clock.advance(0.25)).toBe(2);
    expect(clock.timeSeconds).toBe(2);
    expect(clock.pendingSimulatedSeconds).toBeCloseTo(0.5, 12);

    // Another 2.5 s due plus 0.5 carried = 3.0 s; 2 steps, 1.0 s carried.
    expect(clock.advance(0.25)).toBe(2);
    expect(clock.timeSeconds).toBe(4);
    expect(clock.pendingSimulatedSeconds).toBeCloseTo(1, 12);

    // No real time needed to drain carried time while running.
    expect(clock.advance(0)).toBe(1);
    expect(clock.timeSeconds).toBe(5);
    expect(clock.pendingSimulatedSeconds).toBeCloseTo(0, 12);
  });
});

describe("SimulationClock stepping, reset, and determinism", () => {
  it("steps exactly one fixed step manually while paused", () => {
    const clock = new SimulationClock({ fixedStepSeconds: 0.5, speedMultiplier: 60 });
    expect(clock.running).toBe(false);
    expect(clock.stepOnce()).toBe(0.5);
    expect(clock.stepOnce()).toBe(1);
    expect(clock.timeSeconds).toBe(1);
    expect(clock.stepsExecuted).toBe(2);
    expect(clock.running).toBe(false);
    expect(clock.pendingSimulatedSeconds).toBe(0);
  });

  it("resets time, accumulator, and step count but keeps epoch and rate", () => {
    const clock = startClock({
      epochUnixSeconds: 1_000,
      fixedStepSeconds: 1,
      speedMultiplier: 300,
    });
    clock.advance(0.05); // 15 s due
    clock.stepOnce();
    expect(clock.timeSeconds).toBe(16);
    clock.setSpeed(10);
    clock.advance(0.03);
    clock.reset();

    expect(clock.timeSeconds).toBe(0);
    expect(clock.stepsExecuted).toBe(0);
    expect(clock.pendingSimulatedSeconds).toBe(0);
    expect(clock.running).toBe(false);
    expect(clock.epochUnixSeconds).toBe(1_000);
    expect(clock.speedMultiplier).toBe(10);
    expect(clock.advance(1)).toBe(0);
  });

  it("produces identical results for identical real-time totals split differently", () => {
    const options = { fixedStepSeconds: 1, speedMultiplier: 60 };
    const coarse = startClock(options);
    const medium = startClock(options);
    const fine = startClock(options);

    for (let i = 0; i < 4; i += 1) {
      coarse.advance(0.25);
    }
    for (let i = 0; i < 250; i += 1) {
      medium.advance(0.004);
    }
    for (let i = 0; i < 1000; i += 1) {
      fine.advance(0.001);
    }

    for (const clock of [coarse, medium, fine]) {
      expect(clock.timeSeconds).toBe(60);
      expect(clock.stepsExecuted).toBe(60);
      expect(Math.abs(clock.pendingSimulatedSeconds)).toBeLessThan(1e-9);
    }
  });

  it("returns snapshots that do not change when the clock advances", () => {
    const clock = startClock({ fixedStepSeconds: 1, speedMultiplier: 10 });
    const before = clock.snapshot();
    clock.advance(0.2);
    const after = clock.snapshot();

    expect(before.timeSeconds).toBe(0);
    expect(before.running).toBe(true);
    expect(before.stepsExecuted).toBe(0);
    expect(after.timeSeconds).toBe(2);
    expect(after.stepsExecuted).toBe(2);
    expect(after).not.toBe(before);
  });
});
