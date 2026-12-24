/**
 * Maintenance planning helpers: previews, feasibility checks, dependency
 * inspection, and alternative actions. Pure TypeScript, no UI imports.
 *
 * Starting maintenance immediately is tested in an isolated engine copy via
 * the same decision-support evaluator. Future maintenance windows are checked
 * structurally now and validated against live state again when they execute.
 */

import {
  computeMaintenanceCostUnits,
  validateOperationsEventExecution,
} from "@/lib/operations/core/OperationsEventScheduler";
import {
  OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS,
  OPERATIONS_MAX_CONCURRENT_MAINTENANCE,
} from "@/lib/operations/core/OperationsConfig";
import { createScheduledOperationsEvent } from "@/lib/operations/core/OperationsEvent";
import {
  describeIntervention,
  evaluateIntervention,
  getCurrentPriorityDemand,
} from "@/lib/operations/decision-support/InterventionEvaluator";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import type {
  OperationsIntervention,
  OperationsScheduledEvent,
  TestedInterventionOutcome,
} from "@/types/operations";
import type { NetworkNodeRef } from "@/types/network";
import type { SimulationState } from "@/types/simulation";

const EPSILON = 1e-9;

export interface MaintenanceAlternative {
  kind:
    | "reschedule"
    | "use-another-station"
    | "reduce-demand"
    | "reallocate-resources"
    | "accept-degradation";
  label: string;
  description: string;
  intervention?: OperationsIntervention;
  testedOutcome?: TestedInterventionOutcome;
}

export interface StationDependencySummary {
  stationId: string;
  stationName: string;
  status: string;
  capacityMbps: number;
  activeLinkIds: string[];
  activeSatelliteIds: string[];
  connectedSatelliteNames: string[];
}

export interface MaintenancePreview {
  targetKind: "satellite" | "ground-station";
  targetId: string;
  targetName: string;
  durationSeconds: number;
  startAtSimSeconds: number;
  endsAtSimSeconds: number;
  costUnits: number;
  budgetRemainingUnits: number;
  feasible: boolean;
  reason: string | null;
  startsImmediately: boolean;
  /** Tested immediate consequence in an isolated copy; null for future windows. */
  testedOutcome: TestedInterventionOutcome | null;
  /** Scheduled windows that overlap the proposed window. */
  overlappingMaintenanceEventIds: string[];
  dependencies: StationDependencySummary | null;
  alternatives: MaintenanceAlternative[];
  notes: string[];
}

export function getStationDependencies(
  state: SimulationState,
  stationId: string,
): StationDependencySummary | null {
  const station = state.groundStations.find((entry) => entry.id === stationId);
  if (station === undefined) return null;
  const activeLinks = state.links.filter(
    (link) =>
      link.status === "active" &&
      (nodeKey(link.source) === `ground-station:${stationId}` ||
        nodeKey(link.destination) === `ground-station:${stationId}`),
  );
  const satelliteIds = new Set<string>();
  for (const link of activeLinks) {
    for (const endpoint of [link.source, link.destination]) {
      if (endpoint.kind === "satellite") satelliteIds.add(endpoint.id);
    }
  }
  const connectedSatelliteNames = [...satelliteIds]
    .sort()
    .map((id) => state.satellites.find((satellite) => satellite.id === id)?.name ?? id);
  return {
    stationId,
    stationName: station.name,
    status: station.status,
    capacityMbps: station.communicationCapacityMbps,
    activeLinkIds: activeLinks.map((link) => link.id).sort(),
    activeSatelliteIds: [...satelliteIds].sort(),
    connectedSatelliteNames,
  };
}

/**
 * Earliest candidate start time at or after `earliestStart` that fits before
 * the operational period ends and does not start while the maintenance
 * concurrency limit is already reached by active windows.
 */
export function findNextMaintenanceCandidateStart(
  state: SimulationState,
  durationSeconds: number,
  earliestStart?: number,
): number | null {
  const operations = state.operations ?? null;
  if (operations === null || operations.completed) return null;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;
  const now = state.simulationTimeSeconds;
  let candidate = Math.max(now, earliestStart ?? now + OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS);
  if (operations.activeMaintenance.length >= OPERATIONS_MAX_CONCURRENT_MAINTENANCE) {
    const latestEnd = Math.max(
      ...operations.activeMaintenance.map((window) => window.endsAtSimSeconds),
    );
    candidate = Math.max(candidate, latestEnd);
  }
  const latestStart = operations.durationSimSeconds - durationSeconds;
  if (candidate > latestStart + EPSILON) {
    // Try starting immediately if that fits and there is a free slot.
    if (
      operations.activeMaintenance.length < OPERATIONS_MAX_CONCURRENT_MAINTENANCE &&
      now <= latestStart + EPSILON
    ) {
      return now;
    }
    return null;
  }
  return Math.min(candidate, latestStart);
}

function listOverlappingMaintenance(
  state: SimulationState,
  startAt: number,
  endAt: number,
): string[] {
  const operations = state.operations ?? null;
  if (operations === null) return [];
  const ids: string[] = [];
  for (const window of operations.activeMaintenance) {
    if (window.startedAtSimSeconds < endAt - EPSILON && window.endsAtSimSeconds > startAt + EPSILON) {
      ids.push(window.eventId);
    }
  }
  for (const event of operations.schedule) {
    if (event.status !== "scheduled") continue;
    if (
      event.type !== "satellite-maintenance" &&
      event.type !== "ground-station-maintenance"
    ) {
      continue;
    }
    const eventEnd = event.scheduledAtSimSeconds + event.parameters.durationSeconds;
    if (event.scheduledAtSimSeconds < endAt - EPSILON && eventEnd > startAt + EPSILON) {
      ids.push(event.id);
      if (event.type === "satellite-maintenance" || event.type === "ground-station-maintenance") {
        const generatedId = `${event.id}-completion`;
        if (state.operations?.schedule.some((entry) => entry.id === generatedId)) {
          ids.push(generatedId);
        }
      }
    }
  }
  return [...new Set(ids)].sort();
}

function buildAlternatives(
  state: SimulationState,
  input: {
    targetKind: "satellite" | "ground-station";
    targetId: string;
    durationSeconds: number;
    startAtSimSeconds: number;
    testedOutcome: TestedInterventionOutcome | null;
    feasible: boolean;
  },
): MaintenanceAlternative[] {
  const alternatives: MaintenanceAlternative[] = [];
  const operations = state.operations ?? null;
  if (operations === null) return alternatives;
  const now = state.simulationTimeSeconds;
  const endOfRun = operations.durationSimSeconds;

  // 1. Reschedule.
  const rescheduleStart = findNextMaintenanceCandidateStart(
    state,
    input.durationSeconds,
    Math.max(
      now + OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS,
      input.startAtSimSeconds + input.durationSeconds,
    ),
  );
  if (
    rescheduleStart !== null &&
    rescheduleStart > input.startAtSimSeconds + EPSILON &&
    rescheduleStart + input.durationSeconds <= endOfRun + EPSILON
  ) {
    alternatives.push({
      kind: "reschedule",
      label: `Reschedule to T+${rescheduleStart.toFixed(0)} s`,
      description: `Move the ${input.durationSeconds} s maintenance window later so it starts at simulated T+${rescheduleStart.toFixed(0)} s and ends at T+${(rescheduleStart + input.durationSeconds).toFixed(0)} s, inside the operational period. ${operations.activeMaintenance.length >= OPERATIONS_MAX_CONCURRENT_MAINTENANCE ? "This also waits for an active maintenance slot to free up." : "Future network conditions must still be checked at execution."}`,
    });
  }

  // 2. Alternative ground station.
  if (input.targetKind === "ground-station") {
    const others = state.groundStations
      .filter((station) => station.id !== input.targetId && station.status === "operational")
      .slice()
      .sort((left, right) => {
        const leftLinks = left.activeLinkIds.length;
        const rightLinks = right.activeLinkIds.length;
        return rightLinks - leftLinks || right.communicationCapacityMbps - left.communicationCapacityMbps || left.id.localeCompare(right.id);
      })
      .slice(0, 2);
    for (const station of others) {
      alternatives.push({
        kind: "use-another-station",
        label: `Use ${station.name} as the alternative station`,
        description: `${station.name} is operational with ${station.communicationCapacityMbps} Mbps capacity and ${station.activeLinkIds.length} active link(s) at the current simulated time. Routing traffic through this station does not change the network model automatically; it remains available to absorb traffic while ${input.targetId} is offline.`,
      });
    }
  }

  // 3. Reduce demand on the target node (or the busiest reducible station).
  if (operations.completed === false) {
    const nodeRef: NetworkNodeRef =
      input.targetKind === "ground-station"
        ? { kind: "ground-station", id: input.targetId }
        : { kind: "satellite", id: input.targetId };
    const priorities: ("general" | "scientific" | "navigation-timing")[] = [
      "general",
      "scientific",
      "navigation-timing",
    ];
    for (const priority of priorities) {
      const demand = getCurrentPriorityDemand(state, nodeRef, priority);
      if (demand > EPSILON) {
        const intervention: OperationsIntervention = {
          kind: "reduce-priority-demand",
          node: nodeRef,
          priority,
          reductionFraction: 0.5,
        };
        alternatives.push({
          kind: "reduce-demand",
          label: `Reduce ${priority} demand on ${input.targetId} by 50%`,
          description: `Lower ${priority} demand by 50% (${(demand * 0.5).toFixed(0)} Mbps of ${demand.toFixed(0)} Mbps) to reduce offered load around the maintenance window.`,
          intervention,
        });
        break;
      }
    }
  }

  // 4. Reallocate resources (priority policy).
  if (operations.allocationPolicy !== "priority") {
    const intervention: OperationsIntervention = {
      kind: "set-allocation-policy",
      policy: "priority",
    };
    alternatives.push({
      kind: "reallocate-resources",
      label: "Prioritise critical traffic during maintenance",
      description:
        "Switch from proportional share to strict priority so emergency and critical classes keep link capacity while the target is offline.",
      intervention,
    });
  } else if (input.testedOutcome?.supported) {
    alternatives.push({
      kind: "reallocate-resources",
      label: "Reallocate lower-priority demand",
      description:
        "Use the Decision Support panel to reduce general or scientific demand on the busiest affected node before starting the window.",
    });
  }

  // 5. Accept temporary degradation (always available as an explicit option).
  alternatives.push({
    kind: "accept-degradation",
    label: "Accept temporary degradation",
    description: input.testedOutcome?.supported
      ? `Proceed knowing the isolated test shows: ${input.testedOutcome.summary}`
      : "Proceed with the maintenance window and accept the resulting loss of capacity until the station or satellite is restored.",
  });

  return alternatives;
}

export interface MaintenancePreviewInput {
  targetKind: "satellite" | "ground-station";
  targetId: string;
  durationSeconds: number;
  /** Planned start in simulated time from t = 0. Defaults to current time. */
  startAtSimSeconds?: number;
}

/**
 * Preview the consequences of a proposed maintenance window. Starting now is
 * tested in an isolated copy; a future window is validated structurally and
 * its live preconditions are checked again when the scheduler executes it.
 */
export function buildMaintenancePreview(
  state: SimulationState,
  input: MaintenancePreviewInput,
): MaintenancePreview {
  const operations = state.operations ?? null;
  const now = state.simulationTimeSeconds;
  const startAt = input.startAtSimSeconds ?? now;
  const endsAt = startAt + input.durationSeconds;
  const budgetRemaining = operations === null ? 0 : Math.max(0, operations.budget.totalUnits - operations.budget.spentUnits);
  const costUnits = computeMaintenanceCostUnits(input.durationSeconds);
  const target =
    input.targetKind === "satellite"
      ? state.satellites.find((satellite) => satellite.id === input.targetId)
      : state.groundStations.find((station) => station.id === input.targetId);
  const targetName = target?.name ?? input.targetId;
  const notes: string[] = [
    "Maintenance takes the target offline for the window; a generated completion event returns it to service if live preconditions pass.",
    "Maintenance cost is charged when the window executes: 20 illustrative units per started hour, minimum 1 unit.",
  ];
  let feasible = true;
  let reason: string | null = null;

  if (operations === null) {
    feasible = false;
    reason = "The operations layer is not active.";
  } else if (operations.completed) {
    feasible = false;
    reason = "The operations run is complete.";
  } else if (target === undefined) {
    feasible = false;
    reason = `${input.targetKind === "satellite" ? "Satellite" : "Ground station"} "${input.targetId}" does not exist.`;
  } else if (!Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0) {
    feasible = false;
    reason = "Maintenance duration must be greater than zero.";
  } else if (startAt < now - EPSILON) {
    feasible = false;
    reason = `Start time T+${startAt.toFixed(0)} s is in the past (current time T+${now.toFixed(0)} s).`;
  } else if (endsAt > operations.durationSimSeconds + EPSILON) {
    feasible = false;
    reason = `Window ending at T+${endsAt.toFixed(0)} s exceeds the operational period end T+${operations.durationSimSeconds.toFixed(0)} s.`;
  } else if (costUnits > budgetRemaining + EPSILON) {
    feasible = false;
    reason = `Insufficient operational budget: ${costUnits} units required, ${budgetRemaining.toFixed(0)} remaining.`;
  } else if (target.status === "offline") {
    feasible = false;
    reason = `${targetName} is offline and cannot start maintenance.`;
  } else if (startAt <= now + EPSILON) {
    // Live precondition validation for immediate maintenance.
    const eventType =
      input.targetKind === "satellite" ? "satellite-maintenance" : "ground-station-maintenance";
    const validationEvent = createScheduledOperationsEvent({
      id: "maintenance-preview",
      type: eventType,
      targetKind: input.targetKind,
      targetId: input.targetId,
      scheduledAtSimSeconds: now,
      parameters: { durationSeconds: input.durationSeconds },
    }) as OperationsScheduledEvent;
    const validation = validateOperationsEventExecution(validationEvent, state);
    if (!validation.valid) {
      feasible = false;
      reason = validation.reason;
    }
  } else if (operations.activeMaintenance.length >= OPERATIONS_MAX_CONCURRENT_MAINTENANCE) {
    notes.push(
      "Maintenance capacity is currently full; another window may finish before this scheduled start. Live preconditions are checked again at execution.",
    );
  }

  const overlappingMaintenanceEventIds = listOverlappingMaintenance(state, startAt, endsAt);
  if (overlappingMaintenanceEventIds.length > 0) {
    notes.push(
      `Overlaps existing maintenance activity: ${overlappingMaintenanceEventIds.join(", ")}. Concurrent windows share the ${OPERATIONS_MAX_CONCURRENT_MAINTENANCE}-window limit.`,
    );
  }

  const startsImmediately = Math.abs(startAt - now) <= EPSILON;
  let testedOutcome: TestedInterventionOutcome | null = null;
  if (feasible && startsImmediately) {
    testedOutcome = evaluateIntervention(
      state,
      {
        kind: "start-maintenance",
        targetKind: input.targetKind,
        targetId: input.targetId,
        durationSeconds: input.durationSeconds,
      },
      `preview-${input.targetKind}-${input.targetId}`,
    );
    if (!testedOutcome.supported) {
      feasible = false;
      reason = testedOutcome.summary;
    }
  } else if (feasible) {
    notes.push(
      "This is a future window: the isolated consequence test is not available without advancing simulated time. Live preconditions are validated when the event executes.",
    );
  }

  const dependencies =
    input.targetKind === "ground-station" ? getStationDependencies(state, input.targetId) : null;

  const alternatives = buildAlternatives(state, {
    targetKind: input.targetKind,
    targetId: input.targetId,
    durationSeconds: input.durationSeconds,
    startAtSimSeconds: startAt,
    testedOutcome,
    feasible,
  });

  return {
    targetKind: input.targetKind,
    targetId: input.targetId,
    targetName,
    durationSeconds: input.durationSeconds,
    startAtSimSeconds: startAt,
    endsAtSimSeconds: endsAt,
    costUnits,
    budgetRemainingUnits: budgetRemaining,
    feasible,
    reason,
    startsImmediately,
    testedOutcome,
    overlappingMaintenanceEventIds,
    dependencies,
    alternatives,
    notes,
  };
}

/** Human-readable descriptions for maintenance alternatives in UI lists. */
export function describeMaintenanceAlternative(alternative: MaintenanceAlternative): string {
  if (alternative.intervention !== undefined) {
    return `${describeIntervention(alternative.intervention)} — ${alternative.description}`;
  }
  return alternative.description;
}
