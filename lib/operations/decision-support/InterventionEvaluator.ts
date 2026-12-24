/**
 * Isolated evaluation and active application of operational interventions.
 *
 * `evaluateIntervention` clones the current simulation state and runs the
 * intervention on a separate SpaceSimulationEngine at the same simulated time.
 * It never mutates the active state and never advances the clock. Tested
 * outcomes are therefore distinct from rule-based predictions and from the
 * currently measured state.
 */

import { SpaceSimulationEngine } from "@/lib/simulation/space/SpaceSimulationEngine";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import type { SimulationEngine } from "@/lib/simulation/core/SimulationEngine";
import {
  OPERATIONS_ISOLATION_HORIZON_NOTE,
  OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS,
} from "@/lib/operations/core/OperationsConfig";
import {
  createScheduledOperationsEvent,
} from "@/lib/operations/core/OperationsEvent";
import {
  parseScheduledOperationsEvent,
} from "@/lib/operations/core/OperationsEventScheduler";
import { offeredDemandForLink } from "@/lib/simulation/network/capacity";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { buildOperationsTelemetrySample } from "@/lib/operations/analytics/OperationalMetrics";
import type {
  OperationsComparisonSnapshot,
  OperationsIntervention,
  OperationsScheduledEvent,
  TestedInterventionOutcome,
} from "@/types/operations";
import type { DemandPriority, NetworkNodeRef } from "@/types/network";
import type { SimulationState } from "@/types/simulation";
import { MAX_NODE_DEMAND_MBPS } from "@/lib/simulation/shared/constants";

const EPSILON = 1e-9;

function nodeExists(state: SimulationState, node: NetworkNodeRef): boolean {
  return node.kind === "satellite"
    ? state.satellites.some((satellite) => satellite.id === node.id)
    : state.groundStations.some((station) => station.id === node.id);
}

/**
 * Current offered demand for one node and priority class. When the node has no
 * explicit operations profile, the general class uses the existing link-default
 * demand from active incident links (Phase 4 fallback), other classes are zero.
 */
export function getCurrentPriorityDemand(
  state: SimulationState,
  node: NetworkNodeRef,
  priority: DemandPriority,
): number {
  const key = nodeKey(node);
  const profile = state.operations?.demandByNodeKeyByPriority[key];
  if (profile !== undefined) {
    return profile[priority] ?? 0;
  }
  if (priority !== "general") return 0;
  const incident = state.links.filter(
    (link) =>
      link.status === "active" &&
      (nodeKey(link.source) === key || nodeKey(link.destination) === key),
  );
  let maximum = 0;
  for (const link of incident) {
    maximum = Math.max(maximum, offeredDemandForLink(link, state.demandByNodeKey));
  }
  return maximum;
}

export function buildOperationsComparisonSnapshot(
  state: SimulationState,
  label: string,
): OperationsComparisonSnapshot {
  const sample = buildOperationsTelemetrySample(state, state.simulationTimeSeconds);
  return {
    label,
    atSimSeconds: state.simulationTimeSeconds,
    operationalSatellites: sample.operationalSatellites,
    operationalGroundStations: sample.operationalGroundStations,
    activeLinks: sample.activeLinks,
    networkAvailabilityFraction: sample.networkAvailabilityFraction,
    demandServedFraction:
      sample.offeredDemandMbps <= EPSILON
        ? 0
        : Math.max(0, Math.min(1, sample.allocatedDemandMbps / sample.offeredDemandMbps)),
    allocatedDemandMbps: sample.allocatedDemandMbps,
    unservedDemandMbps: sample.unservedDemandMbps,
    overloadedLinkCount: sample.overloadedLinkCount,
    groundReachableSatellites: sample.groundReachableSatellites,
    budgetRemainingUnits: sample.budgetRemainingUnits,
  };
}

export interface InterventionExecutionResult {
  supported: boolean;
  reason: string | null;
}

function uniqueScheduleId(base: string, existing: readonly OperationsScheduledEvent[]): string {
  const used = new Set(existing.map((entry) => entry.id));
  if (!used.has(base)) return base;
  let index = 2;
  while (used.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

function dispatchSimulationEvent(
  engine: SimulationEngine,
  event: Parameters<SimulationEngine["dispatchEvent"]>[0],
): InterventionExecutionResult {
  const outcome = engine.dispatchEvent(event);
  return outcome.accepted
    ? { supported: true, reason: null }
    : { supported: false, reason: outcome.reason };
}

/** Schedule an operations event at the current time and verify its immediate outcome. */
function scheduleOpsEvent(
  engine: SimulationEngine,
  scheduled: OperationsScheduledEvent,
  eventId: string,
): InterventionExecutionResult {
  const outcome = engine.dispatchEvent(
    createSimulationEvent(
      "OPERATIONS_EVENT_SCHEDULED",
      { event: scheduled },
      {
        id: eventId,
        occurredAtSimSeconds: engine.getState().simulationTimeSeconds,
        source: "user",
        description: `Decision-support action scheduled ${scheduled.label}.`,
      },
    ),
  );
  if (!outcome.accepted) return { supported: false, reason: outcome.reason };
  const after = engine.getState().operations?.schedule.find((entry) => entry.id === scheduled.id);
  if (after === undefined) {
    return { supported: false, reason: "Scheduled event was not recorded." };
  }
  if (after.status === "failed") {
    return { supported: false, reason: after.failureReason ?? "Scheduled event failed its live validation." };
  }
  if (after.status === "cancelled") {
    return { supported: false, reason: "Scheduled event was cancelled." };
  }
  return { supported: true, reason: null };
}

/**
 * Apply an intervention to an engine at the current simulated time using
 * deterministic event ids derived from `idBase`. Used both for isolated tests
 * and for applying a user-approved recommendation to the active engine.
 */
export function applyInterventionToEngine(
  engine: SimulationEngine,
  state: SimulationState,
  intervention: OperationsIntervention,
  idBase: string,
): InterventionExecutionResult {
  const operations = state.operations ?? null;
  if (operations === null) {
    return { supported: false, reason: "The operations layer is not active." };
  }
  if (operations.completed) {
    return { supported: false, reason: "The operations run is complete." };
  }
  const now = state.simulationTimeSeconds;
  const base = `intervention-${idBase}`;
  const context = (suffix: string, description: string) => ({
    id: `${base}-${suffix}`,
    occurredAtSimSeconds: now,
    source: "user" as const,
    description,
  });

  switch (intervention.kind) {
    case "activate-satellite":
      return dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "SATELLITE_ENABLED",
          { satelliteId: intervention.satelliteId },
          context(`activate-${intervention.satelliteId}`, `Activate satellite ${intervention.satelliteId}.`),
        ),
      );
    case "deactivate-satellite":
      return dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "SATELLITE_DISABLED",
          {
            satelliteId: intervention.satelliteId,
            reason: "Satellite deactivated by an operational decision.",
          },
          context(`deactivate-${intervention.satelliteId}`, `Deactivate satellite ${intervention.satelliteId}.`),
        ),
      );
    case "restore-ground-station":
      return dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "GROUND_STATION_ENABLED",
          { groundStationId: intervention.groundStationId },
          context(`restore-${intervention.groundStationId}`, `Restore ground station ${intervention.groundStationId}.`),
        ),
      );
    case "set-allocation-policy":
      if (operations.allocationPolicy === intervention.policy) {
        return { supported: false, reason: `Allocation policy is already ${intervention.policy}.` };
      }
      return dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "OPERATIONS_POLICY_CHANGED",
          { policy: intervention.policy },
          context("policy", `Set allocation policy to ${intervention.policy}.`),
        ),
      );
    case "set-priority-demand": {
      if (!nodeExists(state, intervention.node)) {
        return { supported: false, reason: "Demand target does not exist." };
      }
      if (
        !Number.isFinite(intervention.demandMbps) ||
        intervention.demandMbps < 0 ||
        intervention.demandMbps > MAX_NODE_DEMAND_MBPS
      ) {
        return { supported: false, reason: `Demand must be between 0 and ${MAX_NODE_DEMAND_MBPS} Mbps.` };
      }
      return dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "OPERATIONS_DEMAND_CHANGED",
          {
            node: intervention.node,
            priority: intervention.priority,
            demandMbps: intervention.demandMbps,
          },
          context("set-demand", `Set ${intervention.priority} demand on ${nodeKey(intervention.node)}.`),
        ),
      );
    }
    case "reduce-priority-demand": {
      if (!nodeExists(state, intervention.node)) {
        return { supported: false, reason: "Demand target does not exist." };
      }
      if (
        !Number.isFinite(intervention.reductionFraction) ||
        intervention.reductionFraction <= 0 ||
        intervention.reductionFraction > 1
      ) {
        return { supported: false, reason: "reductionFraction must be greater than 0 and at most 1." };
      }
      const current = getCurrentPriorityDemand(state, intervention.node, intervention.priority);
      if (current <= EPSILON) {
        return {
          supported: false,
          reason: `No ${intervention.priority} demand is configured on ${nodeKey(intervention.node)}.`,
        };
      }
      const nextDemand = Math.max(0, current * (1 - intervention.reductionFraction));
      return dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "OPERATIONS_DEMAND_CHANGED",
          {
            node: intervention.node,
            priority: intervention.priority,
            demandMbps: nextDemand,
          },
          context("reduce-demand", `Reduce ${intervention.priority} demand on ${nodeKey(intervention.node)}.`),
        ),
      );
    }
    case "reallocate-demand": {
      if (!nodeExists(state, intervention.fromNode) || !nodeExists(state, intervention.toNode)) {
        return { supported: false, reason: "Reallocation source or destination node does not exist." };
      }
      if (!Number.isFinite(intervention.demandMbps) || intervention.demandMbps <= 0) {
        return { supported: false, reason: "Reallocation demandMbps must be greater than zero." };
      }
      const fromCurrent = getCurrentPriorityDemand(state, intervention.fromNode, intervention.fromPriority);
      if (fromCurrent + EPSILON < intervention.demandMbps) {
        return {
          supported: false,
          reason: `Source node offers only ${fromCurrent.toFixed(1)} Mbps of ${intervention.fromPriority} demand.`,
        };
      }
      const toCurrent = getCurrentPriorityDemand(state, intervention.toNode, intervention.toPriority);
      if (toCurrent + intervention.demandMbps > MAX_NODE_DEMAND_MBPS) {
        return {
          supported: false,
          reason: `Destination demand would exceed ${MAX_NODE_DEMAND_MBPS} Mbps.`,
        };
      }
      const first = dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "OPERATIONS_DEMAND_CHANGED",
          {
            node: intervention.fromNode,
            priority: intervention.fromPriority,
            demandMbps: Math.max(0, fromCurrent - intervention.demandMbps),
          },
          context("reallocate-from", `Reduce ${intervention.fromPriority} demand on ${nodeKey(intervention.fromNode)}.`),
        ),
      );
      if (!first.supported) return first;
      const second = dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "OPERATIONS_DEMAND_CHANGED",
          {
            node: intervention.toNode,
            priority: intervention.toPriority,
            demandMbps: toCurrent + intervention.demandMbps,
          },
          context("reallocate-to", `Increase ${intervention.toPriority} demand on ${nodeKey(intervention.toNode)}.`),
        ),
      );
      return second;
    }
    case "start-maintenance": {
      const targetExists =
        intervention.targetKind === "satellite"
          ? state.satellites.some((satellite) => satellite.id === intervention.targetId)
          : state.groundStations.some((station) => station.id === intervention.targetId);
      if (!targetExists) {
        return { supported: false, reason: "Maintenance target does not exist." };
      }
      if (
        !Number.isFinite(intervention.durationSeconds) ||
        intervention.durationSeconds <= 0
      ) {
        return { supported: false, reason: "Maintenance duration must be greater than zero." };
      }
      const eventId = uniqueScheduleId(
        `${base}-maint-${intervention.targetKind}-${intervention.targetId}`,
        operations.schedule,
      );
      const type =
        intervention.targetKind === "satellite"
          ? "satellite-maintenance"
          : "ground-station-maintenance";
      const scheduled = createScheduledOperationsEvent({
        id: eventId,
        type,
        label:
          intervention.targetKind === "satellite"
            ? `Satellite maintenance (${intervention.targetId})`
            : `Ground-station maintenance (${intervention.targetId})`,
        targetKind: intervention.targetKind,
        targetId: intervention.targetId,
        scheduledAtSimSeconds: now,
        source: "user",
        generatedByEventId: null,
        parameters: {
          durationSeconds: intervention.durationSeconds,
          note: "Started from operational decision support.",
        },
      });
      return scheduleOpsEvent(
        engine,
        scheduled as OperationsScheduledEvent,
        `${base}-schedule-maint-${intervention.targetId}`,
      );
    }
    case "reschedule-maintenance": {
      const target = operations.schedule.find((entry) => entry.id === intervention.eventId);
      if (target === undefined) {
        return { supported: false, reason: `Scheduled event "${intervention.eventId}" does not exist.` };
      }
      if (
        target.type !== "ground-station-maintenance" &&
        target.type !== "satellite-maintenance"
      ) {
        return { supported: false, reason: "Only maintenance events can be rescheduled." };
      }
      if (target.status !== "scheduled") {
        return { supported: false, reason: `Event "${target.id}" is ${target.status} and cannot be rescheduled.` };
      }
      if (target.generatedByEventId !== null) {
        return { supported: false, reason: "Generated completion events cannot be rescheduled." };
      }
      const newStart = intervention.newStartAtSimSeconds;
      const duration = target.parameters.durationSeconds;
      if (!Number.isFinite(newStart) || newStart < now - EPSILON) {
        return { supported: false, reason: "New maintenance start must not be in the past." };
      }
      if (newStart + duration > operations.durationSimSeconds + EPSILON) {
        return { supported: false, reason: "New maintenance window would extend past the operational period." };
      }
      const newEventId = uniqueScheduleId(`${target.id}-rescheduled`, operations.schedule);
      const newScheduled = createScheduledOperationsEvent({
        id: newEventId,
        type: target.type,
        label: `Rescheduled: ${target.label}`,
        targetKind: target.targetKind,
        targetId: target.targetId,
        scheduledAtSimSeconds: newStart,
        source: "user",
        generatedByEventId: null,
        parameters: {
          durationSeconds: duration,
          ...(target.parameters.note !== undefined ? { note: target.parameters.note } : {}),
        },
      });
      const parsedNew = parseScheduledOperationsEvent(
        { ...newScheduled, validation: { valid: true, reason: null, checkedAtSimSeconds: now } },
        { requireGeneratedAllowed: true, checkedAtSimSeconds: now },
      );
      if (!parsedNew.valid) {
        return { supported: false, reason: parsedNew.reason };
      }
      const cancelResult = dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "OPERATIONS_EVENT_CANCELLED",
          { eventId: target.id },
          context(`cancel-${target.id}`, `Cancel ${target.label} for rescheduling.`),
        ),
      );
      if (!cancelResult.supported) return cancelResult;
      return scheduleOpsEvent(
        engine,
        parsedNew.event,
        `${base}-schedule-rescheduled-${target.id}`,
      );
    }
    case "cancel-scheduled-event":
      return dispatchSimulationEvent(
        engine,
        createSimulationEvent(
          "OPERATIONS_EVENT_CANCELLED",
          { eventId: intervention.eventId },
          context(`cancel-${intervention.eventId}`, `Cancel scheduled event ${intervention.eventId}.`),
        ),
      );
    case "upgrade-capacity": {
      const targetExists =
        intervention.targetKind === "satellite"
          ? state.satellites.some((satellite) => satellite.id === intervention.targetId)
          : state.groundStations.some((station) => station.id === intervention.targetId);
      if (!targetExists) {
        return { supported: false, reason: "Upgrade target does not exist." };
      }
      if (!Number.isFinite(intervention.capacityMbps) || intervention.capacityMbps <= 0) {
        return { supported: false, reason: "Upgrade capacity must be greater than zero." };
      }
      const eventId = uniqueScheduleId(
        `${base}-upgrade-${intervention.targetKind}-${intervention.targetId}`,
        operations.schedule,
      );
      const scheduled = createScheduledOperationsEvent({
        id: eventId,
        type: "infrastructure-upgrade",
        label: `Capacity upgrade (${intervention.targetId})`,
        targetKind: intervention.targetKind,
        targetId: intervention.targetId,
        scheduledAtSimSeconds: now,
        source: "user",
        generatedByEventId: null,
        parameters: { capacityMbps: intervention.capacityMbps },
      });
      return scheduleOpsEvent(
        engine,
        scheduled as OperationsScheduledEvent,
        `${base}-schedule-upgrade-${intervention.targetId}`,
      );
    }
    default: {
      const exhaustive: never = intervention;
      return { supported: false, reason: `Unsupported intervention ${JSON.stringify(exhaustive)}.` };
    }
  }
}

export function describeIntervention(intervention: OperationsIntervention): string {
  switch (intervention.kind) {
    case "activate-satellite":
      return `Activate satellite ${intervention.satelliteId}`;
    case "deactivate-satellite":
      return `Deactivate satellite ${intervention.satelliteId}`;
    case "restore-ground-station":
      return `Restore ground station ${intervention.groundStationId}`;
    case "set-allocation-policy":
      return `Set allocation policy to ${intervention.policy}`;
    case "set-priority-demand":
      return `Set ${intervention.priority} demand on ${nodeKey(intervention.node)} to ${intervention.demandMbps.toFixed(0)} Mbps`;
    case "reduce-priority-demand":
      return `Reduce ${intervention.priority} demand on ${nodeKey(intervention.node)} by ${(intervention.reductionFraction * 100).toFixed(0)}%`;
    case "reallocate-demand":
      return `Move ${intervention.demandMbps.toFixed(0)} Mbps from ${intervention.fromPriority} on ${nodeKey(intervention.fromNode)} to ${intervention.toPriority} on ${nodeKey(intervention.toNode)}`;
    case "start-maintenance":
      return `Start ${intervention.targetKind} maintenance on ${intervention.targetId} for ${intervention.durationSeconds} s`;
    case "reschedule-maintenance":
      return `Reschedule event ${intervention.eventId} to T+${intervention.newStartAtSimSeconds.toFixed(0)} s`;
    case "cancel-scheduled-event":
      return `Cancel scheduled event ${intervention.eventId}`;
    case "upgrade-capacity":
      return `Upgrade ${intervention.targetKind} ${intervention.targetId} to ${intervention.capacityMbps.toFixed(0)} Mbps`;
  }
}

/**
 * Test an intervention in an isolated copy of the current state at the same
 * simulated time. The active state is never passed to the isolated engine.
 */
export function evaluateIntervention(
  state: SimulationState,
  intervention: OperationsIntervention,
  idBase = "tested",
): TestedInterventionOutcome {
  const before = buildOperationsComparisonSnapshot(state, "Current measured state");
  const assumptions = [
    OPERATIONS_ISOLATION_HORIZON_NOTE,
    "The isolated copy uses the same simulated time and the same inter-satellite-link setting.",
    "No simulation time is advanced, so future scheduled events and natural visibility changes are outside the tested outcome.",
    "Demand allocation is the simplified per-link model; multi-hop flow routing is not modelled.",
  ];
  if (state.operations === undefined || state.operations === null || state.operations.completed) {
    const reason =
      state.operations === null || state.operations === undefined
        ? "The operations layer is not active."
        : "The operations run is complete.";
    return {
      intervention,
      isolated: true,
      testedAtSimSeconds: state.simulationTimeSeconds,
      before,
      after: { ...before, label: "After isolated test (not applied)" },
      delta: {
        allocatedDemandMbps: 0,
        unservedDemandMbps: 0,
        demandServedFraction: 0,
        networkAvailabilityFraction: 0,
        activeLinks: 0,
        budgetRemainingUnits: 0,
      },
      supported: false,
      summary: `Not supported: ${reason}`,
      assumptions,
    };
  }
  // Deep clone through JSON because simulation state is plain serialisable data.
  const clonedState = JSON.parse(JSON.stringify(state)) as SimulationState;
  const interSatelliteLinksEnabled = state.operations.interSatelliteLinksEnabled;
  const engine = new SpaceSimulationEngine({ interSatelliteLinksEnabled });
  engine.initialize(clonedState);
  const isolatedStart = engine.getState();
  // Run the intervention from the isolated engine state so ids and operations
  // state match the copy the engine actually holds.
  const execution = applyInterventionToEngine(
    engine,
    isolatedStart,
    intervention,
    idBase,
  );
  const afterState = engine.getState();
  const after = buildOperationsComparisonSnapshot(afterState, "After isolated test (not applied)");
  const delta = {
    allocatedDemandMbps: after.allocatedDemandMbps - before.allocatedDemandMbps,
    unservedDemandMbps: after.unservedDemandMbps - before.unservedDemandMbps,
    demandServedFraction: after.demandServedFraction - before.demandServedFraction,
    networkAvailabilityFraction:
      after.networkAvailabilityFraction - before.networkAvailabilityFraction,
    activeLinks: after.activeLinks - before.activeLinks,
    budgetRemainingUnits: after.budgetRemainingUnits - before.budgetRemainingUnits,
  };
  const formatDelta = (value: number, digits = 1, unit = "") => {
    const sign = value > 1e-9 ? "+" : "";
    return `${sign}${value.toFixed(digits)}${unit}`;
  };
  const summary = execution.supported
    ? `Isolated test succeeded at T+${state.simulationTimeSeconds.toFixed(0)} s: allocated demand ${before.allocatedDemandMbps.toFixed(0)} → ${after.allocatedDemandMbps.toFixed(0)} Mbps (${formatDelta(delta.allocatedDemandMbps, 0)}), unserved ${before.unservedDemandMbps.toFixed(0)} → ${after.unservedDemandMbps.toFixed(0)} Mbps (${formatDelta(delta.unservedDemandMbps, 0)}), served fraction ${(before.demandServedFraction * 100).toFixed(0)}% → ${(after.demandServedFraction * 100).toFixed(0)}%, network availability ${(before.networkAvailabilityFraction * 100).toFixed(0)}% → ${(after.networkAvailabilityFraction * 100).toFixed(0)}%, budget remaining ${after.budgetRemainingUnits.toFixed(0)} units.`
    : `Not supported by the current state: ${execution.reason ?? "the intervention was rejected."}`;
  return {
    intervention,
    isolated: true,
    testedAtSimSeconds: state.simulationTimeSeconds,
    before,
    after,
    delta,
    supported: execution.supported,
    summary,
    assumptions,
  };
}

/** Convenience helper used by recommendation tests and default reschedule targets. */
export function suggestedRescheduleStart(
  state: SimulationState,
  event: OperationsScheduledEvent,
): number | null {
  const operations = state.operations ?? null;
  if (operations === null) return null;
  const duration = event.type === "ground-station-maintenance" || event.type === "satellite-maintenance"
    ? event.parameters.durationSeconds
    : 0;
  const latestStart = operations.durationSimSeconds - duration;
  if (latestStart < state.simulationTimeSeconds - EPSILON) return null;
  const candidate = Math.max(
    event.scheduledAtSimSeconds + duration,
    state.simulationTimeSeconds + OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS,
  );
  return Math.min(candidate, latestStart);
}

// Keep client bundles from tree-shaking this guard away when status helpers are used.
export function isOperationalIntervention(value: unknown): value is OperationsIntervention {
  if (typeof value !== "object" || value === null) return false;
  const kind = (value as { kind?: unknown }).kind;
  return (
    typeof kind === "string" &&
    [
      "activate-satellite",
      "deactivate-satellite",
      "restore-ground-station",
      "set-allocation-policy",
      "set-priority-demand",
      "reduce-priority-demand",
      "reallocate-demand",
      "start-maintenance",
      "reschedule-maintenance",
      "cancel-scheduled-event",
      "upgrade-capacity",
    ].includes(kind)
  );
}
