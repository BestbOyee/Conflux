/**
 * Immutable configuration evaluation and multi-time resilience sampling.
 *
 * Every evaluation builds a fresh `SpaceSimulationEngine` from a cloned
 * configuration. The active application store and engine are never mutated.
 */

import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import { createSpaceInitialState, SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import {
  calculateBaselinePerformanceRatio,
  calculateResilienceAssessmentAt,
  type ResilienceAssessmentOptions,
} from "@/lib/simulation/analysis/resilience";
import type {
  InfrastructureConfiguration,
  OutageInterval,
  ResilienceAssessment,
  ResilienceWeights,
  TimeSample,
  TimeSeriesEvaluation,
} from "@/types/analysis";
import type { CoverageOptions } from "@/types/analysis";
import type { SimulationState } from "@/types/simulation";

export interface EvaluationEngine {
  engine: SpaceSimulationEngine;
  epochUnixSeconds: number;
}

/** Create an isolated engine initialized from a configuration at t = 0. */
export function createEvaluationEngine(config: InfrastructureConfiguration): EvaluationEngine {
  const simulationConfig = createSimulationConfig({
    scenarioId: config.id,
    epochUnixSeconds: config.epochUnixSeconds,
  });
  const initialState = createSpaceInitialState(
    {
      id: config.id,
      satellites: config.satellites,
      groundStations: config.groundStations,
      demandByNodeKey: config.demandByNodeKey,
      failedLinkIds: config.failedLinkIds,
    },
    simulationConfig,
  );
  const engine = new SpaceSimulationEngine({
    interSatelliteLinksEnabled: config.interSatelliteLinksEnabled,
    networkUpdateIntervalSeconds: config.networkUpdateIntervalSeconds,
  });
  engine.initialize(initialState);
  return { engine, epochUnixSeconds: config.epochUnixSeconds };
}

export interface EvaluatedSample {
  simulationTimeSeconds: number;
  unixSeconds: number;
  state: SimulationState;
  resilience: ResilienceAssessment;
}

export interface EvaluateAtOptions extends ResilienceAssessmentOptions {
  coverage?: CoverageOptions;
}

function advanceEngine(engine: SpaceSimulationEngine, deltaSeconds: number): void {
  if (deltaSeconds > 0) {
    engine.step(deltaSeconds);
  }
}

/** Evaluate one configuration at an explicit simulated time from t = 0. */
export function evaluateConfigurationAt(
  config: InfrastructureConfiguration,
  simulationTimeSeconds: number,
  options: EvaluateAtOptions = {},
): EvaluatedSample {
  const safeTime = Math.max(0, simulationTimeSeconds);
  const { engine, epochUnixSeconds } = createEvaluationEngine(config);
  advanceEngine(engine, safeTime);
  const state = engine.getState() as SimulationState;
  const unixSeconds = epochUnixSeconds + state.simulationTimeSeconds;
  return {
    simulationTimeSeconds: state.simulationTimeSeconds,
    unixSeconds,
    state,
    resilience: calculateResilienceAssessmentAt(state, unixSeconds, options),
  };
}

/**
 * Evaluate a configuration at ordered sample times using the engine
 * sequentially. Duplicate times are evaluated once.
 */
export function evaluateConfigurationAtTimes(
  config: InfrastructureConfiguration,
  timesSeconds: readonly number[],
  options: EvaluateAtOptions = {},
): EvaluatedSample[] {
  const sortedTimes = [...new Set(timesSeconds.map((time) => Math.max(0, time)))].sort(
    (a, b) => a - b,
  );
  const { engine, epochUnixSeconds } = createEvaluationEngine(config);
  const samples: EvaluatedSample[] = [];
  let currentTime = 0;
  for (const targetTime of sortedTimes) {
    advanceEngine(engine, targetTime - currentTime);
    currentTime = targetTime;
    const state = engine.getState() as SimulationState;
    const unixSeconds = epochUnixSeconds + state.simulationTimeSeconds;
    samples.push({
      simulationTimeSeconds: state.simulationTimeSeconds,
      unixSeconds,
      state,
      resilience: calculateResilienceAssessmentAt(state, unixSeconds, options),
    });
  }
  return samples;
}

export interface TimeSeriesOptions {
  /** Observation window length from t = 0. Seconds. */
  intervalSeconds: number;
  /** Spacing between samples. Seconds. */
  sampleIntervalSeconds: number;
  weights?: ResilienceWeights;
  coverage?: CoverageOptions;
}

function sampleTimes(intervalSeconds: number, sampleIntervalSeconds: number): number[] {
  const times: number[] = [];
  for (let t = 0; t <= intervalSeconds + 1e-9; t += sampleIntervalSeconds) {
    times.push(Math.min(intervalSeconds, t));
  }
  const last = times[times.length - 1];
  if (last === undefined || last < intervalSeconds - 1e-9) {
    times.push(intervalSeconds);
  }
  return [...new Set(times.map((time) => Math.round(time * 1e6) / 1e6))];
}

/**
 * Multi-time resilience evaluation over a defined window. Metrics are sampled
 * at regular simulation-time intervals; outage durations are piecewise-constant
 * estimates based on those samples, not continuous guarantees.
 */
export function evaluateConfigurationTimeSeries(
  config: InfrastructureConfiguration,
  options: TimeSeriesOptions,
): TimeSeriesEvaluation {
  if (!Number.isFinite(options.intervalSeconds) || options.intervalSeconds < 0) {
    throw new RangeError("intervalSeconds must be a non-negative finite number.");
  }
  if (!Number.isFinite(options.sampleIntervalSeconds) || options.sampleIntervalSeconds <= 0) {
    throw new RangeError("sampleIntervalSeconds must be a positive finite number.");
  }
  const times = sampleTimes(options.intervalSeconds, options.sampleIntervalSeconds);
  const evaluated = evaluateConfigurationAtTimes(config, times, {
    weights: options.weights,
    coverage: options.coverage,
  });
  const samples: TimeSample[] = evaluated.map((sample) => ({
    simulationTimeSeconds: sample.simulationTimeSeconds,
    unixSeconds: sample.unixSeconds,
    resilience: sample.resilience,
  }));

  const valid = <T>(values: (T | null)[]): T[] =>
    values.filter((value): value is T => value !== null && Number.isFinite(value));
  const average = (values: number[]): number | null =>
    values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
  const minimum = (values: number[]): number | null =>
    values.length === 0 ? null : Math.min(...values);

  const coverageValues = valid(
    samples.map((sample) => sample.resilience.coverage.selected.selectedCoverageFraction),
  );
  const groundValues = valid(
    samples.map((sample) => sample.resilience.connectivity.groundConnectedSatelliteFraction),
  );
  const networkValues = valid(
    samples.map((sample) => sample.resilience.connectivity.largestComponentFraction),
  );
  const scoreValues = valid(samples.map((sample) => sample.resilience.score));

  // Piecewise-constant sample hold over [t_i, t_{i+1}).
  const totalDuration = samples.length > 1 ? options.intervalSeconds : 0;
  let connectedDuration = 0;
  const outageIntervals: OutageInterval[] = [];
  let currentOutage: OutageInterval | null = null;

  for (let index = 0; index < samples.length - 1; index += 1) {
    const sample = samples[index];
    const next = samples[index + 1];
    if (sample === undefined || next === undefined) {
      continue;
    }
    const duration = Math.max(0, next.simulationTimeSeconds - sample.simulationTimeSeconds);
    const fraction = sample.resilience.connectivity.groundConnectedSatelliteFraction;
    const fullConnectivity = fraction !== null && fraction >= 1 - 1e-9;
    if (fullConnectivity) {
      connectedDuration += duration;
      if (currentOutage !== null) {
        outageIntervals.push(currentOutage);
        currentOutage = null;
      }
    } else if (duration > 0) {
      if (currentOutage === null) {
        currentOutage = {
          startSimulationSeconds: sample.simulationTimeSeconds,
          endSimulationSeconds: next.simulationTimeSeconds,
          durationSeconds: duration,
        };
      } else {
        currentOutage.endSimulationSeconds = next.simulationTimeSeconds;
        currentOutage.durationSeconds += duration;
      }
    }
  }
  if (currentOutage !== null) {
    outageIntervals.push(currentOutage);
  }

  const fullConnectivityFraction =
    totalDuration > 0 ? connectedDuration / totalDuration : null;
  const totalOutageDurationSeconds = outageIntervals.reduce(
    (sum, interval) => sum + interval.durationSeconds,
    0,
  );
  const maximumUninterruptedOutageSeconds = outageIntervals.reduce(
    (maximum, interval) => Math.max(maximum, interval.durationSeconds),
    0,
  );

  return {
    intervalSeconds: options.intervalSeconds,
    sampleIntervalSeconds: options.sampleIntervalSeconds,
    sampleCount: samples.length,
    samples,
    averageGeographicCoverage: average(coverageValues),
    minimumGeographicCoverage: minimum(coverageValues),
    averageGroundConnectedSatelliteFraction: average(groundValues),
    minimumGroundConnectedSatelliteFraction: minimum(groundValues),
    averageNetworkConnectivity: average(networkValues),
    minimumNetworkConnectivity: minimum(networkValues),
    averageResilienceScore: average(scoreValues),
    minimumResilienceScore: minimum(scoreValues),
    fullConnectivityFraction,
    outageIntervals,
    totalOutageDurationSeconds,
    maximumUninterruptedOutageSeconds,
    deterministic: true,
    limitations:
      "Results are sampled at the configured interval and held piecewise-constant between samples. They depend on the sampling resolution and are not continuous guarantees.",
  };
}

export { calculateBaselinePerformanceRatio };
