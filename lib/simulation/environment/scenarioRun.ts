/**
 * Phase 7 scenario run state and schedule helpers (pure TypeScript).
 *
 * Scheduled scenario events run on simulated time inside the engine, never on
 * wall-clock time. Event ids are deterministic:
 *   scenario-<scenarioId>-<scheduleId>
 * so identical initial conditions and schedules produce identical runs.
 */

import { isSimulationEventType } from "@/lib/simulation/core/SimulationEvent";
import type { SimulationMetrics, SimulationEventRecord } from "@/types/simulation";
import type { ScenarioRunState, ScenarioScheduledEvent } from "@/types/simulation";
import { assertFiniteNonNegative, assertFinitePositive } from "@/lib/simulation/shared/validation";

/** Event types treated as disruptions for recovery tracking. */
const SCENARIO_DISRUPTION_EVENT_TYPES: ReadonlySet<string> = new Set([
  "SATELLITE_DISABLED",
  "GROUND_STATION_DISABLED",
  "COMMUNICATION_FAILURE",
  "POWER_DEPLETED",
  "SPACE_WEATHER_STARTED",
  "COMMUNICATION_INTERFERENCE_STARTED",
  "DEMAND_SURGE_STARTED",
]);

export function isScenarioDisruptionEventType(type: string): boolean {
  return SCENARIO_DISRUPTION_EVENT_TYPES.has(type);
}

/** Deterministic event id for a scheduled scenario entry. */
export function scenarioScheduleEventId(scenarioId: string, scheduleId: string): string {
  return `scenario-${scenarioId}-${scheduleId}`;
}

export function deterministicScenarioEventId(scenarioId: string, scheduleId: string): string {
  return scenarioScheduleEventId(scenarioId, scheduleId);
}

/**
 * Validate the scenario schedule and throw RangeError on invalid input.
 * Checks unique ids, time triggers, references, dependencies (no self or
 * cycles), and event type names.
 */
export function validateScenarioSchedule(
  scenarioId: string,
  schedule: readonly ScenarioScheduledEvent[],
  durationSimSeconds: number,
): void {
  if (scenarioId.trim().length === 0) {
    throw new RangeError("Scenario id must be a non-empty string.");
  }
  assertFinitePositive(durationSimSeconds, "durationSimSeconds");
  const ids = new Set<string>();
  for (const entry of schedule) {
    if (entry.id.trim().length === 0) {
      throw new RangeError("Scenario schedule entries require a non-empty id.");
    }
    if (ids.has(entry.id)) {
      throw new RangeError(`Duplicate scenario schedule id "${entry.id}".`);
    }
    ids.add(entry.id);
    if (entry.atSimSeconds === undefined && entry.afterEventId === undefined) {
      throw new RangeError(
        `Scenario schedule entry "${entry.id}" requires atSimSeconds or afterEventId.`,
      );
    }
    if (entry.atSimSeconds !== undefined) {
      assertFiniteNonNegative(entry.atSimSeconds, `schedule["${entry.id}"].atSimSeconds`);
    }
    if (entry.afterEventId !== undefined) {
      if (entry.afterEventId === entry.id) {
        throw new RangeError(`Scenario schedule entry "${entry.id}" cannot depend on itself.`);
      }
    }
    if (entry.delaySeconds !== undefined) {
      assertFiniteNonNegative(entry.delaySeconds, `schedule["${entry.id}"].delaySeconds`);
    }
    if (!isSimulationEventType(entry.event.type)) {
      throw new RangeError(
        `Scenario schedule entry "${entry.id}" has unknown event type "${String(entry.event.type)}".`,
      );
    }
    if (entry.label.trim().length === 0) {
      throw new RangeError(`Scenario schedule entry "${entry.id}" requires a label.`);
    }
  }
  for (const entry of schedule) {
    if (entry.afterEventId !== undefined && !ids.has(entry.afterEventId)) {
      throw new RangeError(
        `Scenario schedule entry "${entry.id}" references unknown afterEventId "${entry.afterEventId}".`,
      );
    }
    for (const dependency of entry.dependsOnEventIds ?? []) {
      if (!ids.has(dependency)) {
        throw new RangeError(
          `Scenario schedule entry "${entry.id}" references unknown dependency "${dependency}".`,
        );
      }
      if (dependency === entry.id) {
        throw new RangeError(`Scenario schedule entry "${entry.id}" cannot depend on itself.`);
      }
    }
  }
  // Detect cycles in afterEvent/dependency links (deterministic DFS).
  const byId = new Map(schedule.map((entry) => [entry.id, entry]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      throw new RangeError(`Scenario schedule contains a dependency cycle at "${id}".`);
    }
    visiting.add(id);
    const entry = byId.get(id);
    if (entry !== undefined) {
      const links = [
        ...(entry.afterEventId !== undefined ? [entry.afterEventId] : []),
        ...(entry.dependsOnEventIds ?? []),
      ];
      for (const link of links) visit(link);
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const entry of schedule) visit(entry.id);
}

export function createScenarioRunState(input: {
  scenarioId: string;
  schedule: readonly ScenarioScheduledEvent[];
  durationSimSeconds: number;
}): ScenarioRunState {
  validateScenarioSchedule(input.scenarioId, input.schedule, input.durationSimSeconds);
  return {
    scenarioId: input.scenarioId,
    schedule: input.schedule.map((entry) => ({
      ...entry,
      ...(entry.dependsOnEventIds !== undefined
        ? { dependsOnEventIds: [...entry.dependsOnEventIds] }
        : {}),
      event: {
        ...entry.event,
        payload: JSON.parse(JSON.stringify(entry.event.payload)),
      } as ScenarioScheduledEvent["event"],
    })),
    durationSimSeconds: input.durationSimSeconds,
    firedScheduleIds: [],
    skippedScheduleIds: [],
    completed: false,
    completedAtSimSeconds: null,
    lowestGroundReachableSatellites: null,
    lowestOperationalSatellites: null,
    lowestActiveLinks: null,
    highestUnservedDemandMbps: 0,
    highestOverloadedLinkCount: 0,
    highestConnectedComponents: 0,
    lastScenarioDisruptionSimSeconds: null,
    recoveredToBaselineAtSimSeconds: null,
    scenarioDisruptionEventIds: [],
    userInterventionEventIds: [],
  };
}

export function cloneScenarioRunState(run: ScenarioRunState): ScenarioRunState {
  return {
    ...run,
    schedule: run.schedule.map((entry) => ({
      ...entry,
      ...(entry.dependsOnEventIds !== undefined
        ? { dependsOnEventIds: [...entry.dependsOnEventIds] }
        : {}),
      event: {
        ...entry.event,
        payload: JSON.parse(JSON.stringify(entry.event.payload)),
      } as ScenarioScheduledEvent["event"],
    })),
    firedScheduleIds: [...run.firedScheduleIds],
    skippedScheduleIds: [...run.skippedScheduleIds],
    scenarioDisruptionEventIds: [...run.scenarioDisruptionEventIds],
    userInterventionEventIds: [...run.userInterventionEventIds],
  };
}

/**
 * Determine the simulated time at which a schedule entry becomes due.
 * Returns null when the entry waits on a parent event that has not fired yet.
 */
export function resolveScheduledEventDueTime(
  scenarioId: string,
  entry: ScenarioScheduledEvent,
  schedule: readonly ScenarioScheduledEvent[],
  eventHistory: readonly SimulationEventRecord[],
): number | null {
  if (entry.atSimSeconds !== undefined) {
    return entry.atSimSeconds;
  }
  if (entry.afterEventId === undefined) {
    return null;
  }
  const parent = schedule.find((candidate) => candidate.id === entry.afterEventId);
  if (parent === undefined) {
    return null;
  }
  const parentEventId = scenarioScheduleEventId(scenarioId, parent.id);
  const record = eventHistory.find((candidate) => candidate.id === parentEventId);
  if (record === undefined) {
    return null;
  }
  return record.occurredAtSimSeconds + (entry.delaySeconds ?? 0);
}

export function addScenarioDisruptionEventId(
  run: ScenarioRunState,
  eventId: string,
  occurredAtSimSeconds: number,
): ScenarioRunState {
  return {
    ...run,
    lastScenarioDisruptionSimSeconds: occurredAtSimSeconds,
    recoveredToBaselineAtSimSeconds: null,
    scenarioDisruptionEventIds: run.scenarioDisruptionEventIds.includes(eventId)
      ? run.scenarioDisruptionEventIds
      : [...run.scenarioDisruptionEventIds, eventId],
  };
}

export function addUserInterventionEventId(
  run: ScenarioRunState | null,
  eventId: string,
): ScenarioRunState | null {
  if (run === null) return null;
  if (run.userInterventionEventIds.includes(eventId)) return run;
  return { ...run, userInterventionEventIds: [...run.userInterventionEventIds, eventId] };
}

/**
 * Update observed lows/highs and recovery for the scenario. Recovery is
 * recorded when ground-reachable satellites return to the baseline count and
 * unserved demand returns to the baseline level after a scenario disruption.
 */
export function observeScenarioRun(
  run: ScenarioRunState | null,
  metrics: SimulationMetrics | null,
  simulationTimeSeconds: number,
  baselineMetrics: SimulationMetrics | null,
  activeEnvironmentalEffectCount = 0,
): ScenarioRunState | null {
  if (run === null || metrics === null) return run;
  const lowestGroundReachableSatellites =
    run.lowestGroundReachableSatellites === null
      ? metrics.groundReachableSatellites
      : Math.min(run.lowestGroundReachableSatellites, metrics.groundReachableSatellites);
  const lowestOperationalSatellites =
    run.lowestOperationalSatellites === null
      ? metrics.operationalSatellites
      : Math.min(run.lowestOperationalSatellites, metrics.operationalSatellites);
  const lowestActiveLinks =
    run.lowestActiveLinks === null
      ? metrics.activeLinks
      : Math.min(run.lowestActiveLinks, metrics.activeLinks);
  const highestUnservedDemandMbps = Math.max(
    run.highestUnservedDemandMbps,
    metrics.unservedDemandMbps,
  );
  const highestOverloadedLinkCount = Math.max(
    run.highestOverloadedLinkCount,
    metrics.overloadedLinkCount,
  );
  const highestConnectedComponents = Math.max(
    run.highestConnectedComponents,
    metrics.connectedComponents,
  );
  let recoveredToBaselineAtSimSeconds = run.recoveredToBaselineAtSimSeconds;
  if (
    recoveredToBaselineAtSimSeconds === null &&
    run.lastScenarioDisruptionSimSeconds !== null &&
    baselineMetrics !== null &&
    simulationTimeSeconds >= run.lastScenarioDisruptionSimSeconds &&
    activeEnvironmentalEffectCount === 0 &&
    metrics.operationalSatellites >= baselineMetrics.operationalSatellites &&
    metrics.operationalGroundStations >= baselineMetrics.operationalGroundStations &&
    metrics.unservedDemandMbps <= baselineMetrics.unservedDemandMbps + 1e-9
  ) {
    recoveredToBaselineAtSimSeconds = simulationTimeSeconds;
  }
  return {
    ...run,
    lowestGroundReachableSatellites,
    lowestOperationalSatellites,
    lowestActiveLinks,
    highestUnservedDemandMbps,
    highestOverloadedLinkCount,
    highestConnectedComponents,
    recoveredToBaselineAtSimSeconds,
  };
}

/** Recovery duration after the latest scenario disruption, or null. */
export function calculateScenarioRecoverySeconds(run: ScenarioRunState): number | null {
  if (
    run.lastScenarioDisruptionSimSeconds === null ||
    run.recoveredToBaselineAtSimSeconds === null
  ) {
    return null;
  }
  return Math.max(
    0,
    run.recoveredToBaselineAtSimSeconds - run.lastScenarioDisruptionSimSeconds,
  );
}
