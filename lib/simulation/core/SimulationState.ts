import type { SimulationConfig, SimulationState } from "@/types/simulation";

/**
 * Create the initial state of a run with no infrastructure and no metrics.
 *
 * Counts are real zeros: the arrays are empty. `metrics` and `baselineMetrics`
 * stay `null` because no analytics have been computed yet; the UI must not
 * display metrics until an engine provides them.
 */
export function createEmptySimulationState(config: SimulationConfig): SimulationState {
  return {
    simulationTimeSeconds: 0,
    epochUnixSeconds: config.epochUnixSeconds,
    timeAcceleration: config.initialSpeedMultiplier,
    running: false,
    scenarioId: config.scenarioId,
    satellites: [],
    groundStations: [],
    links: [],
    activeDisruptions: [],
    metrics: null,
    baselineMetrics: null,
    failedLinkIds: [],
    demandByNodeKey: {},
    eventHistory: [],
    environmentalEffects: [],
    scenarioRun: null,
    operations: null,
  };
}
