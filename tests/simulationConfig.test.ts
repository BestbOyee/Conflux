import { describe, expect, it } from "vitest";
import {
  assertValidSimulationConfig,
  createSimulationConfig,
  DEFAULT_SIMULATION_CONFIG,
} from "@/lib/simulation/core/SimulationConfig";
import { createEmptySimulationState } from "@/lib/simulation/core/SimulationState";
import {
  DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  DEFAULT_SIMULATION_FIXED_STEP_SECONDS,
  DEFAULT_SIMULATION_SPEED_MULTIPLIER,
  MAX_REAL_DELTA_SECONDS,
  MAX_SIMULATION_FIXED_STEP_SECONDS,
  MAX_SIMULATION_SPEED_MULTIPLIER,
} from "@/lib/simulation/shared/constants";

describe("SimulationConfig", () => {
  it("provides a valid, frozen default configuration", () => {
    expect(Object.isFrozen(DEFAULT_SIMULATION_CONFIG)).toBe(true);
    expect(DEFAULT_SIMULATION_CONFIG).toMatchObject({
      environmentId: "space-infrastructure",
      scenarioId: null,
      epochUnixSeconds: DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
      fixedStepSeconds: DEFAULT_SIMULATION_FIXED_STEP_SECONDS,
      initialSpeedMultiplier: DEFAULT_SIMULATION_SPEED_MULTIPLIER,
    });
    expect(() => assertValidSimulationConfig(DEFAULT_SIMULATION_CONFIG)).not.toThrow();
  });

  it("merges overrides without mutating the defaults", () => {
    const config = createSimulationConfig({ scenarioId: "demo", fixedStepSeconds: 2 });
    expect(config.scenarioId).toBe("demo");
    expect(config.fixedStepSeconds).toBe(2);
    expect(DEFAULT_SIMULATION_CONFIG.scenarioId).toBeNull();
    expect(DEFAULT_SIMULATION_CONFIG.fixedStepSeconds).toBe(DEFAULT_SIMULATION_FIXED_STEP_SECONDS);
  });

  it("rejects invalid timing values", () => {
    expect(() => createSimulationConfig({ fixedStepSeconds: 0 })).toThrow(RangeError);
    expect(() => createSimulationConfig({ fixedStepSeconds: MAX_SIMULATION_FIXED_STEP_SECONDS + 1 })).toThrow(
      RangeError,
    );
    expect(() => createSimulationConfig({ initialSpeedMultiplier: 0 })).toThrow(RangeError);
    expect(() =>
      createSimulationConfig({ initialSpeedMultiplier: MAX_SIMULATION_SPEED_MULTIPLIER + 1 }),
    ).toThrow(RangeError);
    expect(() => createSimulationConfig({ maxRealDeltaSeconds: MAX_REAL_DELTA_SECONDS + 1 })).toThrow(
      RangeError,
    );
    expect(() => createSimulationConfig({ maxStepsPerAdvance: 2.5 })).toThrow(RangeError);
    expect(() => createSimulationConfig({ epochUnixSeconds: Number.NaN })).toThrow(RangeError);
  });

  it("rejects invalid environment and scenario identities", () => {
    expect(() => createSimulationConfig({ environmentId: "" })).toThrow(RangeError);
    expect(() => createSimulationConfig({ scenarioId: "" })).toThrow(RangeError);
  });
});

describe("createEmptySimulationState", () => {
  it("creates real empty infrastructure state with no computed metrics", () => {
    const config = createSimulationConfig();
    const state = createEmptySimulationState(config);

    expect(state.simulationTimeSeconds).toBe(0);
    expect(state.epochUnixSeconds).toBe(config.epochUnixSeconds);
    expect(state.timeAcceleration).toBe(config.initialSpeedMultiplier);
    expect(state.running).toBe(false);
    expect(state.satellites).toEqual([]);
    expect(state.groundStations).toEqual([]);
    expect(state.links).toEqual([]);
    expect(state.activeDisruptions).toEqual([]);
    expect(state.metrics).toBeNull();
  });

  it("returns independent arrays on each call", () => {
    const config = createSimulationConfig();
    const first = createEmptySimulationState(config);
    const second = createEmptySimulationState(config);
    expect(first.satellites).not.toBe(second.satellites);
  });
});
