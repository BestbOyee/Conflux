/**
 * Progress tracking for the simulate-and-observe guided experiments.
 *
 * Progress is derived only from the live simulation state and deterministic
 * event history. It is a learning aid, not an automatic grade: completion
 * criteria remain visible in the guide. Analytics design experiments (D and
 * coverage challenge) report progress in the Analysis workspace instead.
 */

import { createScenarioById } from "@/lib/scenarios/scenarioRegistry";
import { evaluateScenarioObjectives } from "@/lib/scenarios/scenarioEvaluation";
import type { SimulationState } from "@/types/simulation";

export interface ExperimentProgressStep {
  id: string;
  label: string;
  complete: boolean;
  detail: string;
}

export interface ExperimentProgress {
  scenarioId: string;
  steps: ExperimentProgressStep[];
  completedCount: number;
  totalCount: number;
  complete: boolean;
}

function safeAdvancedScenario(scenarioId: string) {
  try {
    const scenario = createScenarioById(scenarioId);
    return scenario.advancedScenario;
  } catch {
    return undefined;
  }
}

function emptyProgress(scenarioId: string): ExperimentProgress {
  return { scenarioId, steps: [], completedCount: 0, totalCount: 0, complete: false };
}

function buildProgress(
  scenarioId: string,
  stepInputs: ExperimentProgressStep[],
): ExperimentProgress {
  const steps: ExperimentProgressStep[] = stepInputs.map((step) => ({ ...step }));
  const completedCount = steps.filter((step) => step.complete).length;
  return {
    scenarioId,
    steps,
    completedCount,
    totalCount: steps.length,
    complete: steps.length > 0 && completedCount === steps.length,
  };
}

/**
 * Evaluate learning progress for an experiment scenario. Returns no steps for
 * non-simulation experiments or baseline sandbox scenarios.
 */
export function evaluateExperimentProgress(
  scenarioId: string,
  state: Pick<SimulationState, "eventHistory" | "metrics" | "baselineMetrics"> &
    Partial<Pick<SimulationState, "satellites" | "groundStations" | "scenarioRun">>,
): ExperimentProgress {
  const advancedScenario = safeAdvancedScenario(scenarioId);
  if (advancedScenario !== undefined) {
    const evaluation = evaluateScenarioObjectives(
      {
        satellites: state.satellites ?? [],
        groundStations: state.groundStations ?? [],
        metrics: state.metrics,
        baselineMetrics: state.baselineMetrics,
        scenarioRun: state.scenarioRun ?? null,
      },
      advancedScenario,
    );
    const steps: ExperimentProgressStep[] = evaluation.objectives.map((entry) => ({
      id: entry.objective.id,
      label: entry.objective.label,
      complete: entry.met === true,
      detail:
        entry.currentValue === null
          ? "No metric value yet."
          : `Current: ${entry.currentValue.toFixed(2)} · target ${entry.objective.operator} ${entry.objective.threshold}.`,
    }));
    if (scenarioId === "advanced-hidden-bottleneck") {
      const disruptionAt = state.scenarioRun?.lastScenarioDisruptionSimSeconds ?? null;
      const preDisruptionInterventions = state.eventHistory.filter(
        (record) =>
          record.source === "user" &&
          disruptionAt !== null &&
          record.occurredAtSimSeconds < disruptionAt,
      );
      steps.push({
        id: "pre-disruption-intervention",
        label: "Intervene before the predefined outage",
        complete: preDisruptionInterventions.length > 0,
        detail:
          disruptionAt === null
            ? "No predefined outage has occurred yet. Add or modify infrastructure before T+00:01:30."
            : preDisruptionInterventions.length > 0
              ? `${preDisruptionInterventions.length} user intervention(s) were recorded before the outage at T+${disruptionAt.toFixed(0)}s.`
              : "No user intervention was recorded before the outage. Design changes can still be tested, but pre-disruption redundancy was not added.",
      });
    }
    if (state.scenarioRun?.completed === true) {
      steps.push({
        id: "scenario-complete",
        label: "Scenario completed",
        complete: true,
        detail: evaluation.objectivesAchieved === true
          ? "All objectives were achieved at completion."
          : "Scenario completed; review unmet objectives in the scenario panel.",
      });
    }
    return buildProgress(scenarioId, steps);
  }
  const userEvents = state.eventHistory.filter((record) => record.source === "user");

  switch (scenarioId) {
    case "experiment-missing-satellite": {
      const disables = userEvents.filter((record) => record.eventType === "SATELLITE_DISABLED");
      const observed = disables.some(
        (record) =>
          record.affectedLinkIds.length > 0 ||
          record.consequences.length > 0 ||
          record.directEffects.some((effect) => effect.startsWith("Removed ")),
      );
      const restored = userEvents.some(
        (record) => record.eventType === "SATELLITE_ENABLED" || record.eventType === "POWER_RESTORED",
      );
      return buildProgress(scenarioId, [
        {
          id: "disable-satellite",
          label: "Disable a satellite",
          detail: disables.length > 0 ? `${disables.length} satellite disable event(s) recorded.` : "No satellite disable event yet.",
          complete: disables.length > 0,
        },
        {
          id: "inspect-impact",
          label: "Observe removed links or consequences",
          detail: observed ? "The event history records removed links or indirect consequences." : "Disable a connected satellite to see links or consequences appear.",
          complete: observed,
        },
        {
          id: "restore-satellite",
          label: "Restore the satellite and compare",
          detail: restored ? "A satellite restoration event is recorded." : "Restore the satellite after observing the effect.",
          complete: disables.length > 0 && restored,
        },
      ]);
    }
    case "experiment-ground-blackout": {
      const disables = userEvents.filter((record) => record.eventType === "GROUND_STATION_DISABLED");
      const observed = disables.some(
        (record) =>
          record.affectedLinkIds.length > 0 ||
          record.consequences.length > 0 ||
          record.directEffects.some((effect) => effect.startsWith("Removed ")),
      );
      const restored = userEvents.some((record) => record.eventType === "GROUND_STATION_ENABLED");
      return buildProgress(scenarioId, [
        {
          id: "disable-station",
          label: "Disable a ground station",
          detail: disables.length > 0 ? `${disables.length} station disable event(s) recorded.` : "No station disable event yet.",
          complete: disables.length > 0,
        },
        {
          id: "inspect-impact",
          label: "Observe lost ground access or consequences",
          detail: observed ? "The event history records removed links or indirect consequences." : "Disable a connected station to see the effect.",
          complete: observed,
        },
        {
          id: "restore-station",
          label: "Restore the station and compare",
          detail: restored ? "A station restoration event is recorded." : "Restore the station after observing the effect.",
          complete: disables.length > 0 && restored,
        },
      ]);
    }
    case "experiment-capacity-crisis": {
      const demandEvents = userEvents.filter((record) => record.eventType === "DEMAND_CHANGED");
      const metrics = state.metrics;
      const baselineUnserved = state.baselineMetrics?.unservedDemandMbps ?? 0;
      const overloadedNow =
        metrics !== null &&
        (metrics.unservedDemandMbps > 1e-9 ||
          metrics.overloadedLinkCount > 0 ||
          metrics.overloadedNodeCount > 0);
      const reduced =
        demandEvents.length >= 2 &&
        !overloadedNow &&
        (metrics?.unservedDemandMbps ?? 0) <= baselineUnserved + 1e-6;
      // Once demand is relieved, current metrics no longer show the overload.
      // A second demand change that returns unserved demand to baseline is the
      // deterministic evidence that overload was observed and then relieved.
      const observedOverload = overloadedNow || reduced;
      return buildProgress(scenarioId, [
        {
          id: "change-demand",
          label: "Change communication demand",
          detail: demandEvents.length > 0 ? `${demandEvents.length} demand change event(s) recorded.` : "Set a higher demand on a satellite or station.",
          complete: demandEvents.length > 0,
        },
        {
          id: "observe-overload",
          label: "Observe overload or unserved demand",
          detail: overloadedNow
            ? `Unserved demand ${metrics?.unservedDemandMbps.toFixed(1) ?? "0"} Mbps; overloaded links ${metrics?.overloadedLinkCount ?? 0}.`
            : reduced
              ? "Overload was observed and demand is now back at or below the baseline level."
              : "No overload or unserved demand in the current state.",
          complete: observedOverload,
        },
        {
          id: "relieve-overload",
          label: "Reduce demand and compare with baseline",
          detail: reduced
            ? "Demand was changed again and unserved demand is back at or below the baseline level."
            : "Change demand again to relieve overload; unserved demand must fall to the baseline level.",
          complete: reduced,
        },
      ]);
    }
    default:
      return emptyProgress(scenarioId);
  }
}
