import {
  DEFAULT_ENVIRONMENT_ID,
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
  assertFiniteNumber,
  assertFiniteWithin,
  assertIntegerInRange,
} from "@/lib/simulation/shared/validation";
import type { SimulationConfig } from "@/types/simulation";

/** Default configuration for an empty space-infrastructure run. */
export const DEFAULT_SIMULATION_CONFIG: Readonly<SimulationConfig> = Object.freeze({
  environmentId: DEFAULT_ENVIRONMENT_ID,
  scenarioId: null,
  epochUnixSeconds: DEFAULT_SIMULATION_EPOCH_UNIX_SECONDS,
  fixedStepSeconds: DEFAULT_SIMULATION_FIXED_STEP_SECONDS,
  initialSpeedMultiplier: DEFAULT_SIMULATION_SPEED_MULTIPLIER,
  maxRealDeltaSeconds: DEFAULT_MAX_REAL_DELTA_SECONDS,
  maxStepsPerAdvance: DEFAULT_MAX_STEPS_PER_ADVANCE,
});

/** Throw a RangeError when a simulation configuration is not valid. */
export function assertValidSimulationConfig(config: SimulationConfig): void {
  if (typeof config.environmentId !== "string" || config.environmentId.trim().length === 0) {
    throw new RangeError("environmentId must be a non-empty string.");
  }
  if (config.scenarioId !== null && (typeof config.scenarioId !== "string" || config.scenarioId.trim().length === 0)) {
    throw new RangeError("scenarioId must be null or a non-empty string.");
  }
  assertFiniteNumber(config.epochUnixSeconds, "epochUnixSeconds");
  assertFiniteWithin(
    config.fixedStepSeconds,
    MIN_SIMULATION_FIXED_STEP_SECONDS,
    MAX_SIMULATION_FIXED_STEP_SECONDS,
    "fixedStepSeconds",
  );
  assertFiniteWithin(
    config.initialSpeedMultiplier,
    Number.EPSILON,
    MAX_SIMULATION_SPEED_MULTIPLIER,
    "initialSpeedMultiplier",
  );
  assertFiniteWithin(
    config.maxRealDeltaSeconds,
    Number.EPSILON,
    MAX_REAL_DELTA_SECONDS,
    "maxRealDeltaSeconds",
  );
  assertIntegerInRange(config.maxStepsPerAdvance, 1, MAX_STEPS_PER_ADVANCE_LIMIT, "maxStepsPerAdvance");
}

/**
 * Build a validated simulation configuration from the defaults and optional
 * overrides. Invalid values throw a RangeError instead of being coerced.
 */
export function createSimulationConfig(overrides: Partial<SimulationConfig> = {}): SimulationConfig {
  const config: SimulationConfig = { ...DEFAULT_SIMULATION_CONFIG, ...overrides };
  assertValidSimulationConfig(config);
  return config;
}
