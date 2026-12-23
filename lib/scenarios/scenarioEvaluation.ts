/**
 * Phase 7 scenario objective evaluation, results summary, and phase comparison.
 *
 * All values come from the existing simulation metrics, event history, and the
 * simplified orbital congestion indicators. No arbitrary success score is
 * introduced: each objective is a transparent threshold comparison.
 */

import { analyzeBottlenecks } from "@/lib/simulation/analysis/bottlenecks";
import { compareConfigurations, type ScenarioComparisonOptions } from "@/lib/simulation/analysis/comparison";
import { configurationFromScenario } from "@/lib/simulation/analysis/configuration";
import {
  DEFAULT_ORBITAL_CONGESTION_CONFIG,
  assessOrbitalCongestion,
} from "@/lib/simulation/environment/orbitalCongestion";
import {
  calculateScenarioRecoverySeconds,
  isScenarioDisruptionEventType,
} from "@/lib/simulation/environment/scenarioRun";
import type { OrbitalCongestionConfig } from "@/types/environment";
import type { InfrastructureConfiguration, ScenarioComparisonResult } from "@/types/analysis";
import type {
  AdvancedScenarioDefinition,
  ScenarioDefinition,
  ScenarioObjective,
  ScenarioObjectiveMetric,
} from "@/types/scenarios";
import type { SimulationMetrics, SimulationState } from "@/types/simulation";

export interface ScenarioObjectiveEvaluation {
  objective: ScenarioObjective;
  currentValue: number | null;
  met: boolean | null;
}

export interface ScenarioEvaluationResult {
  objectives: ScenarioObjectiveEvaluation[];
  failureConditions: ScenarioObjectiveEvaluation[];
  objectivesAchieved: boolean | null;
  failureTriggered: boolean;
  status: "achieved" | "not-achieved" | "failed" | "in-progress";
  criteriaExplanation: string[];
}

type MetricState = Pick<
  SimulationState,
  "satellites" | "groundStations" | "metrics" | "scenarioRun" | "baselineMetrics"
> &
  Partial<Pick<SimulationState, "environmentalEffects">>;

function fraction(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

/** Resolve an objective metric from existing simulation metrics or congestion indicators. */
export function resolveScenarioObjectiveMetric(
  state: MetricState,
  metric: ScenarioObjectiveMetric,
  congestionConfig?: OrbitalCongestionConfig,
): number | null {
  const metrics = state.metrics;
  if (metrics === null) return null;
  switch (metric) {
    case "satelliteCount":
      return metrics.totalSatellites;
    case "operationalSatellites":
      return metrics.operationalSatellites;
    case "degradedSatellites":
      return state.satellites.filter((satellite) => satellite.status === "degraded").length;
    case "offlineSatellites":
      return state.satellites.filter((satellite) => satellite.status === "offline").length;
    case "minimumSatellitePowerWh":
      return state.satellites.length === 0
        ? null
        : Math.min(...state.satellites.map((satellite) => satellite.currentPowerWh));
    case "operationalGroundStations":
      return metrics.operationalGroundStations;
    case "groundReachableSatellites":
      return metrics.groundReachableSatellites;
    case "activeLinks":
      return metrics.activeLinks;
    case "connectedComponents":
      return metrics.connectedComponents;
    case "overloadedLinkCount":
      return metrics.overloadedLinkCount;
    case "unservedDemandMbps":
      return metrics.unservedDemandMbps;
    case "operationalSatelliteFraction":
      return fraction(metrics.operationalSatellites, metrics.totalSatellites);
    case "operationalGroundStationFraction":
      return fraction(metrics.operationalGroundStations, metrics.totalGroundStations);
    case "groundReachableSatelliteFraction":
      return fraction(metrics.groundReachableSatellites, metrics.totalSatellites);
    case "largestComponentFraction":
      return fraction(
        metrics.largestComponentSize,
        metrics.totalSatellites + metrics.totalGroundStations,
      );
    case "maxRegionDensityPerBillionKm3": {
      const assessment = assessOrbitalCongestion(
        state.satellites,
        congestionConfig ?? DEFAULT_ORBITAL_CONGESTION_CONFIG,
      );
      return assessment.highestDensityRegionId === null
        ? 0
        : assessment.highestDensityPerBillionKm3;
    }
    case "congestedRegionCount": {
      const assessment = assessOrbitalCongestion(
        state.satellites,
        congestionConfig ?? DEFAULT_ORBITAL_CONGESTION_CONFIG,
      );
      return assessment.congestedRegionIds.length;
    }
  }
}

function compare(value: number, operator: ScenarioObjective["operator"], threshold: number): boolean {
  const epsilon = 1e-9;
  switch (operator) {
    case ">=":
      return value >= threshold - epsilon;
    case "<=":
      return value <= threshold + epsilon;
    case ">":
      return value > threshold + epsilon;
    case "<":
      return value < threshold - epsilon;
    case "===":
      return Math.abs(value - threshold) <= epsilon;
  }
}

function evaluateList(
  state: MetricState,
  objectives: readonly ScenarioObjective[],
  congestionConfig?: OrbitalCongestionConfig,
): ScenarioObjectiveEvaluation[] {
  return objectives.map((objective) => {
    const currentValue = resolveScenarioObjectiveMetric(state, objective.metric, congestionConfig);
    return {
      objective,
      currentValue,
      met: currentValue === null ? null : compare(currentValue, objective.operator, objective.threshold),
    };
  });
}

export function formatObjectiveCriterion(objective: ScenarioObjective): string {
  const unit =
    objective.unit === "fraction"
      ? " (fraction)"
      : objective.unit === "Mbps"
        ? " Mbps"
        : objective.unit === "density"
          ? " satellites per billion km³"
          : objective.unit === "Wh"
            ? " Wh"
            : objective.unit === "count"
              ? ""
              : "";
  return `${objective.label}: ${objective.metric} ${objective.operator} ${objective.threshold}${unit}`;
}

export function evaluateScenarioObjectives(
  state: MetricState,
  advanced: Pick<AdvancedScenarioDefinition, "objectives" | "failureConditions" | "congestion">,
  congestionConfig?: OrbitalCongestionConfig,
): ScenarioEvaluationResult {
  const config = congestionConfig ?? advanced.congestion;
  const objectives = evaluateList(state, advanced.objectives, config);
  const failureConditions = evaluateList(state, advanced.failureConditions ?? [], config);
  const failureTriggered = failureConditions.some((entry) => entry.met === true);
  const objectivesAchieved =
    objectives.length === 0 ? null : objectives.every((entry) => entry.met === true);
  const completed = state.scenarioRun?.completed === true;
  let status: ScenarioEvaluationResult["status"];
  if (failureTriggered) {
    status = "failed";
  } else if (!completed) {
    status = "in-progress";
  } else {
    status = objectivesAchieved === true ? "achieved" : "not-achieved";
  }
  return {
    objectives,
    failureConditions,
    objectivesAchieved,
    failureTriggered,
    status,
    criteriaExplanation: [
      ...advanced.objectives.map(formatObjectiveCriterion),
      ...(advanced.failureConditions ?? []).map(
        (objective) => `Failure condition: ${formatObjectiveCriterion(objective)}`,
      ),
    ],
  };
}

export interface ScenarioDisruptionEntry {
  eventId: string;
  atSimSeconds: number;
  description: string;
  eventType: string;
}

export interface ScenarioLowestObserved {
  lowestGroundReachableSatellites: number | null;
  lowestOperationalSatellites: number | null;
  lowestActiveLinks: number | null;
  highestUnservedDemandMbps: number;
  highestOverloadedLinkCount: number;
  highestConnectedComponents: number;
}

export interface ScenarioResultsSummary {
  scenarioId: string;
  title: string;
  completed: boolean;
  completedAtSimSeconds: number | null;
  initialMetrics: SimulationMetrics | null;
  majorDisruptions: ScenarioDisruptionEntry[];
  userInterventions: ScenarioDisruptionEntry[];
  lowestObserved: ScenarioLowestObserved;
  finalMetrics: SimulationMetrics | null;
  unservedDemand: {
    baselineMbps: number | null;
    finalMbps: number | null;
    highestObservedMbps: number;
  };
  disconnectedInfrastructure: {
    satellitesWithoutGroundConnection: number;
    isolatedNodes: number;
    connectedComponents: number;
  };
  recovery: {
    lastDisruptionAtSimSeconds: number | null;
    recoveredAtSimSeconds: number | null;
    recoverySeconds: number | null;
  };
  importantBottlenecks: {
    criticalNodes: { key: string; name: string; criticalityScore: number }[];
    overloadedLinks: { linkId: string; label: string; unservedDemandMbps: number }[];
  } | null;
  objectives: ScenarioEvaluationResult;
}

export function buildScenarioResults(
  state: Pick<
    SimulationState,
    | "satellites"
    | "groundStations"
    | "links"
    | "metrics"
    | "baselineMetrics"
    | "eventHistory"
    | "scenarioRun"
    | "failedLinkIds"
    | "demandByNodeKey"
    | "environmentalEffects"
    | "simulationTimeSeconds"
    | "epochUnixSeconds"
  >,
  scenario: ScenarioDefinition,
  options: { congestionConfig?: OrbitalCongestionConfig } = {},
): ScenarioResultsSummary | null {
  const advanced = scenario.advancedScenario;
  const run = state.scenarioRun;
  if (advanced === undefined || run === null) return null;

  const majorDisruptions = state.eventHistory
    .filter(
      (record) =>
        record.source === "scenario" && isScenarioDisruptionEventType(record.eventType),
    )
    .map((record) => ({
      eventId: record.id,
      atSimSeconds: record.occurredAtSimSeconds,
      description: record.description,
      eventType: record.eventType,
    }));
  const userInterventions = state.eventHistory
    .filter((record) => record.source === "user")
    .map((record) => ({
      eventId: record.id,
      atSimSeconds: record.occurredAtSimSeconds,
      description: record.description,
      eventType: record.eventType,
    }));

  let importantBottlenecks: ScenarioResultsSummary["importantBottlenecks"] = null;
  if (state.metrics !== null) {
    try {
      const analysis = analyzeBottlenecks(
        {
          satellites: state.satellites,
          groundStations: state.groundStations,
          links: state.links,
          metrics: state.metrics,
          failedLinkIds: state.failedLinkIds,
          demandByNodeKey: state.demandByNodeKey,
          epochUnixSeconds: state.epochUnixSeconds,
          simulationTimeSeconds: state.simulationTimeSeconds,
          environmentalEffects: state.environmentalEffects,
        },
        {
          interSatelliteLinksEnabled: scenario.network?.interSatelliteLinksEnabled ?? false,
        },
      );
      importantBottlenecks = {
        criticalNodes: analysis.ranking.slice(0, 3).map((entry) => ({
          key: `${entry.kind}:${entry.ref.id}`,
          name: entry.name,
          criticalityScore: entry.criticalityScore,
        })),
        overloadedLinks: analysis.capacity.overloadedLinks.slice(0, 3).map((entry) => ({
          linkId: entry.linkId,
          label: entry.label,
          unservedDemandMbps: entry.unservedDemandMbps,
        })),
      };
    } catch {
      importantBottlenecks = null;
    }
  }

  const finalMetrics = state.metrics;
  const lowestObserved: ScenarioLowestObserved = {
    lowestGroundReachableSatellites: run.lowestGroundReachableSatellites,
    lowestOperationalSatellites: run.lowestOperationalSatellites,
    lowestActiveLinks: run.lowestActiveLinks,
    highestUnservedDemandMbps: run.highestUnservedDemandMbps,
    highestOverloadedLinkCount: run.highestOverloadedLinkCount,
    highestConnectedComponents: run.highestConnectedComponents,
  };
  const objectives = evaluateScenarioObjectives(state, advanced, options.congestionConfig);
  return {
    scenarioId: scenario.id,
    title: scenario.name,
    completed: run.completed,
    completedAtSimSeconds: run.completedAtSimSeconds,
    initialMetrics: state.baselineMetrics,
    majorDisruptions,
    userInterventions,
    lowestObserved,
    finalMetrics,
    unservedDemand: {
      baselineMbps: state.baselineMetrics?.unservedDemandMbps ?? null,
      finalMbps: finalMetrics?.unservedDemandMbps ?? null,
      highestObservedMbps: run.highestUnservedDemandMbps,
    },
    disconnectedInfrastructure: {
      satellitesWithoutGroundConnection: finalMetrics?.satellitesWithoutGroundConnection ?? 0,
      isolatedNodes: finalMetrics?.isolatedNodes ?? 0,
      connectedComponents: finalMetrics?.connectedComponents ?? 0,
    },
    recovery: {
      lastDisruptionAtSimSeconds: run.lastScenarioDisruptionSimSeconds,
      recoveredAtSimSeconds: run.recoveredToBaselineAtSimSeconds,
      recoverySeconds: calculateScenarioRecoverySeconds(run),
    },
    importantBottlenecks,
    objectives,
  };
}

export interface ScenarioPhaseComparisonRow {
  key: string;
  label: string;
  unit: "count" | "Mbps";
  /** "lowest" or "highest": how the observed extreme is directioned. */
  extremeLabel: "lowest" | "highest";
  initial: number | null;
  observedExtreme: number | null;
  final: number | null;
  changeFinalVsInitial: number | null;
}

export interface ScenarioPhaseComparison {
  rows: ScenarioPhaseComparisonRow[];
  explanation: string;
  comparingEquivalentConditions: false;
}

/**
 * Compare the recorded initial, worst-observed, and final scenario states.
 * These phases occur at different simulated times and conditions, so the result
 * states that difference explicitly. For like-for-like infrastructure
 * comparison under identical epoch and sample times, use
 * `compareScenarioWithConfiguration` (existing Phase 5 comparison logic).
 */
export function buildScenarioPhaseComparison(
  state: Pick<SimulationState, "baselineMetrics" | "metrics" | "scenarioRun">,
): ScenarioPhaseComparison | null {
  const run = state.scenarioRun;
  if (run === null || state.baselineMetrics === null || state.metrics === null) return null;
  const baseline = state.baselineMetrics;
  const current = state.metrics;
  const makeRow = (
    key: string,
    label: string,
    unit: "count" | "Mbps",
    extremeLabel: "lowest" | "highest",
    initial: number,
    extreme: number | null,
    final: number,
  ): ScenarioPhaseComparisonRow => ({
    key,
    label,
    unit,
    extremeLabel,
    initial,
    observedExtreme: extreme,
    final,
    changeFinalVsInitial: final - initial,
  });
  return {
    rows: [
      makeRow(
        "groundReachableSatellites",
        "Ground-reachable satellites",
        "count",
        "lowest",
        baseline.groundReachableSatellites,
        run.lowestGroundReachableSatellites,
        current.groundReachableSatellites,
      ),
      makeRow(
        "operationalSatellites",
        "Operational satellites",
        "count",
        "lowest",
        baseline.operationalSatellites,
        run.lowestOperationalSatellites,
        current.operationalSatellites,
      ),
      makeRow(
        "activeLinks",
        "Active links",
        "count",
        "lowest",
        baseline.activeLinks,
        run.lowestActiveLinks,
        current.activeLinks,
      ),
      makeRow(
        "unservedDemandMbps",
        "Unserved demand",
        "Mbps",
        "highest",
        baseline.unservedDemandMbps,
        run.highestUnservedDemandMbps,
        current.unservedDemandMbps,
      ),
      makeRow(
        "overloadedLinkCount",
        "Overloaded links",
        "count",
        "highest",
        baseline.overloadedLinkCount,
        run.highestOverloadedLinkCount,
        current.overloadedLinkCount,
      ),
      makeRow(
        "connectedComponents",
        "Connected components",
        "count",
        "highest",
        baseline.connectedComponents,
        run.highestConnectedComponents,
        current.connectedComponents,
      ),
    ],
    explanation:
      "Initial is the baseline captured at scenario load. The observed extreme is the lowest or highest value recorded during the scenario, at a different simulated time and condition. Final is the current state. These phases are not equivalent conditions; for like-for-like configuration comparisons use Analysis → Compare with a shared epoch and sample times.",
    comparingEquivalentConditions: false,
  };
}

/** Compare a scenario's baseline configuration with an alternative using the existing Phase 5 comparison under identical epoch/times. */
export function compareScenarioWithConfiguration(
  scenario: ScenarioDefinition,
  alternative: InfrastructureConfiguration,
  options: ScenarioComparisonOptions = {},
): ScenarioComparisonResult {
  const baseline = configurationFromScenario(scenario);
  return compareConfigurations(baseline, alternative, {
    ...options,
    commonEpochUnixSeconds: options.commonEpochUnixSeconds ?? baseline.epochUnixSeconds,
  });
}
