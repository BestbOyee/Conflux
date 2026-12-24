/**
 * Deterministic operational recommendations built from warnings and actual
 * state. Recommendations never modify the simulation. Each actionable
 * recommendation carries a typed intervention that can be tested in an isolated
 * copy before the user applies it.
 */

import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { summarizePriorityAllocations } from "@/lib/simulation/network/capacity";
import type { DemandPriority, NetworkNodeRef } from "@/types/network";
import type {
  OperationsIntervention,
  OperationsRecommendation,
  OperationsScheduledEvent,
  OperationsSupportingDatum,
  OperationsWarning,
} from "@/types/operations";
import type { SimulationState } from "@/types/simulation";
import { OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS } from "@/lib/operations/core/OperationsConfig";
import { buildOperationalWarnings } from "./OperationalWarnings";
import {
  describeIntervention,
  getCurrentPriorityDemand,
  suggestedRescheduleStart,
} from "./InterventionEvaluator";

const EPSILON = 1e-9;

function availableStatus(status: string): boolean {
  return status === "operational" || status === "degraded";
}

function activeMaintenanceTargets(state: SimulationState, targetKind: string): Set<string> {
  const set = new Set<string>();
  for (const entry of state.operations?.activeMaintenance ?? []) {
    if (entry.targetKind === targetKind) set.add(entry.targetId);
  }
  return set;
}

function findAvailableOfflineSatellite(state: SimulationState): string | null {
  const maintenance = activeMaintenanceTargets(state, "satellite");
  const candidates = state.satellites
    .filter(
      (satellite) =>
        satellite.status === "offline" &&
        !maintenance.has(satellite.id) &&
        !state.activeDisruptions.some(
          (entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id,
        ) &&
        satellite.currentPowerWh >= satellite.operationalPowerThresholdWh - EPSILON,
    )
    .slice()
    .sort((left, right) => left.id.localeCompare(right.id));
  return candidates[0]?.id ?? null;
}

function findRestorableStation(state: SimulationState): string | null {
  const maintenance = activeMaintenanceTargets(state, "ground-station");
  const candidates = state.groundStations
    .filter((station) => station.status === "offline" && !maintenance.has(station.id))
    .slice()
    .sort((left, right) => left.id.localeCompare(right.id));
  return candidates[0]?.id ?? null;
}

function findReducibleDemand(
  state: SimulationState,
): { node: NetworkNodeRef; priority: DemandPriority; demandMbps: number } | null {
  const prioritiesLowToHigh: DemandPriority[] = [
    "general",
    "scientific",
    "navigation-timing",
    "critical-infrastructure",
  ];
  const nodes: NetworkNodeRef[] = [
    ...state.groundStations
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((station) => ({ kind: "ground-station" as const, id: station.id })),
    ...state.satellites
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((satellite) => ({ kind: "satellite" as const, id: satellite.id })),
  ];
  for (const priority of prioritiesLowToHigh) {
    for (const node of nodes) {
      const demand = getCurrentPriorityDemand(state, node, priority);
      if (demand > EPSILON) {
        return { node, priority, demandMbps: demand };
      }
    }
  }
  return null;
}

function findPendingGroundMaintenance(
  state: SimulationState,
  stationId: string | null,
): OperationsScheduledEvent | null {
  const operations = state.operations ?? null;
  if (operations === null) return null;
  const now = state.simulationTimeSeconds;
  const candidates = operations.schedule
    .filter(
      (entry) =>
        entry.status === "scheduled" &&
        entry.type === "ground-station-maintenance" &&
        entry.generatedByEventId === null &&
        entry.scheduledAtSimSeconds >= now - EPSILON &&
        (stationId === null || entry.targetId === stationId) &&
        entry.scheduledAtSimSeconds <= now + OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS + EPSILON,
    )
    .slice()
    .sort(
      (left, right) =>
        left.scheduledAtSimSeconds - right.scheduledAtSimSeconds || left.id.localeCompare(right.id),
    );
  return candidates[0] ?? null;
}

function candidatesForWarning(
  state: SimulationState,
  warning: OperationsWarning,
): { intervention: OperationsIntervention; rationale: string; desiredEffect: string }[] {
  const candidates: { intervention: OperationsIntervention; rationale: string; desiredEffect: string }[] = [];
  const operations = state.operations ?? null;
  if (operations === null || operations.completed) return candidates;
  const addActivate = () => {
    const satelliteId = findAvailableOfflineSatellite(state);
    if (satelliteId !== null) {
      candidates.push({
        intervention: { kind: "activate-satellite", satelliteId },
        rationale:
          "An offline satellite with enough power can be activated in the isolated test to add links and capacity where visibility allows.",
        desiredEffect: "Increase active links and available capacity if the satellite currently sees a ground station or other satellites.",
      });
    }
  };
  const addPolicyPriority = () => {
    if (operations.allocationPolicy !== "priority") {
      candidates.push({
        intervention: { kind: "set-allocation-policy", policy: "priority" },
        rationale:
          "The strict priority policy protects emergency and critical traffic before lower-priority classes when capacity is contested.",
        desiredEffect: "Reallocate limited link capacity toward higher-priority demand classes.",
      });
    }
  };
  const addReduceDemand = () => {
    const reducible = findReducibleDemand(state);
    if (reducible !== null && reducible.priority !== "emergency") {
      const fraction = 0.5;
      candidates.push({
        intervention: {
          kind: "reduce-priority-demand",
          node: reducible.node,
          priority: reducible.priority,
          reductionFraction: fraction,
        },
        rationale: `Reducing ${reducible.priority} demand on ${nodeKey(reducible.node)} frees contention on shared links and node capacity.`,
        desiredEffect: "Reduce unserved demand on essential services by lowering lower-priority offered traffic.",
      });
    }
  };

  switch (warning.category) {
    case "power": {
      if (warning.id.startsWith("warn-power-low-")) {
        const satelliteId = warning.targetId;
        const satellite = state.satellites.find((entry) => entry.id === satelliteId);
        if (satellite !== undefined && availableStatus(satellite.status)) {
          candidates.push({
            intervention: { kind: "deactivate-satellite", satelliteId },
            rationale:
              "Under the simplified battery model an offline satellite neither drains nor generates power, so deactivation stops the projected drain before automatic depletion.",
            desiredEffect: "Preserve the satellite's remaining battery energy, at the cost of losing its links until it is reactivated.",
          });
        }
      }
      addActivate();
      break;
    }
    case "redundancy":
    case "disconnected":
    case "capacity":
    case "unserved-demand": {
      if (warning.category === "redundancy" || warning.category === "disconnected") {
        const stationId = findRestorableStation(state);
        if (stationId !== null) {
          candidates.push({
            intervention: { kind: "restore-ground-station", groundStationId: stationId },
            rationale: `Restoring ground station ${stationId} adds an operational ground path immediately.`,
            desiredEffect: "Restore ground-station redundancy and satellite-to-ground reachability.",
          });
        }
      }
      addPolicyPriority();
      addReduceDemand();
      addActivate();
      break;
    }
    case "maintenance": {
      if (warning.id.startsWith("warn-maintenance-upcoming-") || warning.id.startsWith("warn-maintenance-active-")) {
        const stationId = warning.targetId;
        const pending = findPendingGroundMaintenance(state, stationId);
        if (pending !== null) {
          const newStart = suggestedRescheduleStart(state, pending);
          if (newStart !== null && newStart > pending.scheduledAtSimSeconds + EPSILON) {
            candidates.push({
              intervention: {
                kind: "reschedule-maintenance",
                eventId: pending.id,
                newStartAtSimSeconds: newStart,
              },
              rationale: `Moving maintenance on ${stationId} to T+${newStart.toFixed(0)} s delays the station outage so it overlaps less with reduced ground redundancy.`,
              desiredEffect: "Preserve ground-station availability during the critical period while keeping maintenance on the schedule.",
            });
          } else {
            candidates.push({
              intervention: { kind: "cancel-scheduled-event", eventId: pending.id },
              rationale:
                "The maintenance window cannot be moved within the remaining operational period, so cancelling it preserves short-term availability at the cost of deferring maintenance.",
              desiredEffect: "Avoid the planned station outage during the current operational period.",
            });
          }
        }
        addActivate();
      }
      break;
    }
    case "mission": {
      addPolicyPriority();
      addReduceDemand();
      addActivate();
      break;
    }
    case "budget": {
      if (warning.id === "warn-budget-low") {
        const pendingExpensive = operations.schedule
          .filter(
            (entry) =>
              entry.status === "scheduled" &&
              entry.generatedByEventId === null &&
              (entry.type === "infrastructure-upgrade" ||
                entry.type === "satellite-repositioning") &&
              entry.scheduledAtSimSeconds > state.simulationTimeSeconds + EPSILON,
          )
          .slice()
          .sort(
            (left, right) =>
              left.scheduledAtSimSeconds - right.scheduledAtSimSeconds ||
              left.id.localeCompare(right.id),
          )[0];
        if (pendingExpensive !== undefined) {
          candidates.push({
            intervention: { kind: "cancel-scheduled-event", eventId: pendingExpensive.id },
            rationale: `Scheduled ${pendingExpensive.type} (${pendingExpensive.id}) will consume budget when it executes; cancelling it avoids that future spend.`,
            desiredEffect: "Preserve remaining operational budget for essential maintenance.",
          });
        }
      }
      break;
    }
  }
  return candidates;
}

function keyForIntervention(intervention: OperationsIntervention): string {
  switch (intervention.kind) {
    case "activate-satellite":
      return `activate-${intervention.satelliteId}`;
    case "deactivate-satellite":
      return `deactivate-${intervention.satelliteId}`;
    case "restore-ground-station":
      return `restore-${intervention.groundStationId}`;
    case "set-allocation-policy":
      return `policy-${intervention.policy}`;
    case "set-priority-demand":
      return `set-demand-${nodeKey(intervention.node)}-${intervention.priority}`;
    case "reduce-priority-demand":
      return `reduce-${nodeKey(intervention.node)}-${intervention.priority}-${Math.round(intervention.reductionFraction * 100)}`;
    case "reallocate-demand":
      return `reallocate-${nodeKey(intervention.fromNode)}-${intervention.fromPriority}-${nodeKey(intervention.toNode)}-${intervention.toPriority}-${Math.round(intervention.demandMbps)}`;
    case "start-maintenance":
      return `maintain-${intervention.targetKind}-${intervention.targetId}-${Math.round(intervention.durationSeconds)}`;
    case "reschedule-maintenance":
      return `reschedule-${intervention.eventId}-${Math.round(intervention.newStartAtSimSeconds)}`;
    case "cancel-scheduled-event":
      return `cancel-${intervention.eventId}`;
    case "upgrade-capacity":
      return `upgrade-${intervention.targetKind}-${intervention.targetId}-${Math.round(intervention.capacityMbps)}`;
  }
}

export interface OperationalDecisionSupport {
  warnings: OperationsWarning[];
  recommendations: OperationsRecommendation[];
  generatedAtSimSeconds: number;
}

/**
 * Build warnings then recommendations, link them in both directions, and
 * return the combined deterministic decision-support result.
 */
export function buildOperationalDecisionSupport(state: SimulationState): OperationalDecisionSupport {
  const warnings = buildOperationalWarnings(state);
  const operationState = state.operations ?? null;
  const recommendationsByKey = new Map<string, OperationsRecommendation>();
  const warningRecommendationIds = new Map<string, string[]>();
  const warningSuggestions = new Map<string, string[]>();
  const priorityTotals = summarizePriorityAllocations(state.links);

  for (const warning of warnings) {
    const ids: string[] = [];
    const summaries: string[] = [];
    const candidates = candidatesForWarning(state, warning);
    for (const candidate of candidates) {
      const key = keyForIntervention(candidate.intervention);
      let recommendation = recommendationsByKey.get(key);
      if (recommendation === undefined) {
        const recommendationId = `rec-${key}`;
        const evidence: OperationsSupportingDatum[] = warning.supportingData.slice();
        if (warning.category === "unserved-demand" || warning.category === "capacity") {
          evidence.push({
            label: "Current allocation policy",
            value: operationState?.allocationPolicy ?? "none",
          });
        }
        if (priorityTotals.unservedByPriorityMbps.emergency > EPSILON) {
          evidence.push({
            label: "Emergency unserved",
            value: `${priorityTotals.unservedByPriorityMbps.emergency.toFixed(0)} Mbps`,
          });
        }
        recommendation = {
          id: recommendationId,
          warningIds: [warning.id],
          severity: warning.severity,
          title: describeIntervention(candidate.intervention),
          rationale: candidate.rationale,
          evidence,
          intervention: candidate.intervention,
          interventionSummary: describeIntervention(candidate.intervention),
          desiredEffect: candidate.desiredEffect,
        };
        recommendationsByKey.set(key, recommendation);
      } else if (!recommendation.warningIds.includes(warning.id)) {
        recommendation.warningIds = [...recommendation.warningIds, warning.id];
        if (warning.severity === "critical") recommendation.severity = "critical";
      }
      ids.push(recommendation.id);
      summaries.push(recommendation.interventionSummary);
    }
    warningRecommendationIds.set(warning.id, ids);
    warningSuggestions.set(warning.id, summaries);
  }

  const enrichedWarnings = warnings.map((warning) => {
    const recommendationIds = warningRecommendationIds.get(warning.id) ?? [];
    const extraSuggestions = warningSuggestions.get(warning.id) ?? [];
    const suggestedInterventions: string[] = [];
    for (const suggestion of [...warning.suggestedInterventions, ...extraSuggestions]) {
      if (!suggestedInterventions.includes(suggestion)) suggestedInterventions.push(suggestion);
    }
    return {
      ...warning,
      recommendationIds,
      suggestedInterventions,
    };
  });

  const recommendations = [...recommendationsByKey.values()].sort(
    (left, right) => left.id.localeCompare(right.id),
  );
  return {
    warnings: enrichedWarnings,
    recommendations,
    generatedAtSimSeconds: state.simulationTimeSeconds,
  };
}
