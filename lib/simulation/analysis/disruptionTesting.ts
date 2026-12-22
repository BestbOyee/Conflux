/**
 * Repeatable disruption-based resilience tests (Phase 5).
 *
 * Each test starts from an immutable configuration, builds an isolated
 * `SpaceSimulationEngine`, and uses the existing typed event system for every
 * failure and restoration. There is no separate optimizer failure model.
 */

import { MAX_NODE_DEMAND_MBPS } from "@/lib/simulation/shared/constants";
import { createSimulationEvent } from "@/lib/simulation/core/SimulationEvent";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { SATELLITE_GROUND_LINK_DEMAND_MBPS } from "@/lib/simulation/network/capacity";
import type { SpaceSimulationEngineOptions } from "@/lib/simulation/space/SpaceSimulationEngine";
import {
  calculateBaselinePerformanceRatioFromAssessments,
  calculateResilienceAssessmentAt,
  isAvailableStatus,
  type ResilienceAssessmentOptions,
} from "@/lib/simulation/analysis/resilience";
import { createEvaluationEngine } from "@/lib/simulation/analysis/evaluation";
import type {
  DisruptionTestResult,
  DisruptionTestSpec,
  DisruptionTestSuiteResult,
  InfrastructureConfiguration,
  ResilienceAssessment,
} from "@/types/analysis";
import type { NetworkNodeRef } from "@/types/network";
import type { SimulationEvent, SimulationState } from "@/types/simulation";

export interface DisruptionTestOptions extends ResilienceAssessmentOptions {
  /** Simulated time when the disruption starts, measured from t = 0. Seconds. */
  startTimeSeconds?: number;
}

/** Standard suite kinds users can select in the workspace. */
export function createDefaultDisruptionTests(): DisruptionTestSpec[] {
  return [
    { id: "test-single-satellite", label: "Disable one satellite", kind: "disable-satellite", restore: true },
    { id: "test-multiple-satellites", label: "Disable two satellites", kind: "disable-multiple-satellites", restore: true },
    { id: "test-ground-station", label: "Disable one ground station", kind: "disable-ground-station", restore: true },
    { id: "test-link", label: "Disable one active link", kind: "disable-link", restore: true },
    { id: "test-capacity-overload", label: "Introduce capacity overload", kind: "capacity-overload", restore: true },
    { id: "test-combined", label: "Satellite + station + overload", kind: "combined", restore: true },
  ];
}

type RestoreOperation =
  | { type: "SATELLITE_ENABLED"; satelliteId: string }
  | { type: "GROUND_STATION_ENABLED"; groundStationId: string }
  | { type: "COMMUNICATION_RESTORED"; linkId: string }
  | { type: "DEMAND_CHANGED"; node: NetworkNodeRef; demandMbps: number };

interface PlannedDisruption {
  events: SimulationEvent[];
  restores: RestoreOperation[];
  targetSummary: string;
  unsupportedReason: string | null;
}

function makeEvent(
  type: SimulationEvent["type"],
  payload: unknown,
  id: string,
  timeSeconds: number,
  description: string,
): SimulationEvent {
  const build = createSimulationEvent as (
    eventType: SimulationEvent["type"],
    eventPayload: unknown,
    context: { id: string; occurredAtSimSeconds: number; source: "scenario"; description: string },
  ) => SimulationEvent;
  return build(type, payload, {
    id,
    occurredAtSimSeconds: timeSeconds,
    source: "scenario",
    description,
  });
}

function restoreEvent(
  operation: RestoreOperation,
  id: string,
  timeSeconds: number,
): SimulationEvent {
  switch (operation.type) {
    case "SATELLITE_ENABLED":
      return makeEvent(
        "SATELLITE_ENABLED",
        { satelliteId: operation.satelliteId },
        id,
        timeSeconds,
        "Test restoration: satellite enabled.",
      );
    case "GROUND_STATION_ENABLED":
      return makeEvent(
        "GROUND_STATION_ENABLED",
        { groundStationId: operation.groundStationId },
        id,
        timeSeconds,
        "Test restoration: ground station enabled.",
      );
    case "COMMUNICATION_RESTORED":
      return makeEvent(
        "COMMUNICATION_RESTORED",
        { linkId: operation.linkId },
        id,
        timeSeconds,
        "Test restoration: link restored.",
      );
    case "DEMAND_CHANGED":
      return makeEvent(
        "DEMAND_CHANGED",
        { node: operation.node, demandMbps: operation.demandMbps },
        id,
        timeSeconds,
        "Test restoration: demand reset.",
      );
  }
}

function uniqueSupportedTargets(ids: readonly string[] | undefined, available: readonly string[]): string[] {
  const availableSet = new Set(available);
  const requested = (ids ?? []).filter((id) => availableSet.has(id));
  return [...new Set(requested)].sort();
}

function planDisruption(
  spec: DisruptionTestSpec,
  state: SimulationState,
  startTimeSeconds: number,
): PlannedDisruption {
  const events: SimulationEvent[] = [];
  const restores: RestoreOperation[] = [];
  const operationalSatelliteIds = state.satellites
    .filter((satellite) => isAvailableStatus(satellite.status))
    .map((satellite) => satellite.id)
    .sort();
  const operationalStationIds = state.groundStations
    .filter((station) => isAvailableStatus(station.status))
    .map((station) => station.id)
    .sort();
  const activeLinks = state.links
    .filter((link) => link.status === "active")
    .sort((left, right) => left.id.localeCompare(right.id));
  const activeLinkIds = activeLinks.map((link) => link.id);
  const addSatelliteDisable = (satelliteId: string): void => {
    events.push(
      makeEvent(
        "SATELLITE_DISABLED",
        { satelliteId, reason: "Resilience test disruption." },
        `test-${spec.id}-event-${events.length + 1}`,
        startTimeSeconds,
        `Resilience test disabled satellite ${satelliteId}.`,
      ),
    );
    restores.unshift({ type: "SATELLITE_ENABLED", satelliteId });
  };
  const addStationDisable = (stationId: string): void => {
    events.push(
      makeEvent(
        "GROUND_STATION_DISABLED",
        { groundStationId: stationId, reason: "Resilience test disruption." },
        `test-${spec.id}-event-${events.length + 1}`,
        startTimeSeconds,
        `Resilience test disabled ground station ${stationId}.`,
      ),
    );
    restores.unshift({ type: "GROUND_STATION_ENABLED", groundStationId: stationId });
  };
  const addLinkFailure = (linkId: string): void => {
    events.push(
      makeEvent(
        "COMMUNICATION_FAILURE",
        { linkId, reason: "Resilience test disruption." },
        `test-${spec.id}-event-${events.length + 1}`,
        startTimeSeconds,
        `Resilience test failed link ${linkId}.`,
      ),
    );
    restores.unshift({ type: "COMMUNICATION_RESTORED", linkId });
  };
  const addOverload = (node: NetworkNodeRef, demandMbps: number): void => {
    const key = nodeKey(node);
    const priorExplicit = Object.prototype.hasOwnProperty.call(state.demandByNodeKey, key)
      ? state.demandByNodeKey[key]
      : undefined;
    const defaultDemand =
      node.kind === "ground-station" ? SATELLITE_GROUND_LINK_DEMAND_MBPS : 0;
    events.push(
      makeEvent(
        "DEMAND_CHANGED",
        { node, demandMbps },
        `test-${spec.id}-event-${events.length + 1}`,
        startTimeSeconds,
        `Resilience test raised demand on ${key} to ${demandMbps} Mbps.`,
      ),
    );
    restores.unshift({
      type: "DEMAND_CHANGED",
      node,
      demandMbps: priorExplicit ?? defaultDemand,
    });
  };

  const autoOverloadTarget = (): { node: NetworkNodeRef; demandMbps: number; label: string } | null => {
    const satGroundLink = activeLinks.find((link) => link.type === "satellite-ground");
    const link = satGroundLink ?? activeLinks[0];
    if (link === undefined) {
      return null;
    }
    const node =
      link.source.kind === "ground-station"
        ? link.source
        : link.destination.kind === "ground-station"
          ? link.destination
          : link.source;
    const targetNode = state.groundStations.find((station) => station.id === node.id);
    const capacity = targetNode?.communicationCapacityMbps ?? link.capacityMbps;
    const demandMbps = Math.min(MAX_NODE_DEMAND_MBPS, Math.max(2_000, capacity * 2));
    return {
      node: { ...node },
      demandMbps,
      label: `${node.kind}:${node.id} → ${demandMbps} Mbps`,
    };
  };

  switch (spec.kind) {
    case "disable-satellite": {
      const requested = uniqueSupportedTargets(spec.satelliteIds, operationalSatelliteIds);
      const targets = requested.length > 0 ? requested : operationalSatelliteIds.slice(0, 1);
      if (targets.length === 0) {
        return { events, restores, targetSummary: "No operational satellite", unsupportedReason: "No operational satellite is available to disable." };
      }
      targets.forEach(addSatelliteDisable);
      return { events, restores, targetSummary: `Satellite ${targets.join(", ")}`, unsupportedReason: null };
    }
    case "disable-multiple-satellites": {
      const requested = uniqueSupportedTargets(spec.satelliteIds, operationalSatelliteIds);
      const targets = requested.length > 0 ? requested : operationalSatelliteIds.slice(0, 2);
      if (targets.length === 0) {
        return { events, restores, targetSummary: "No operational satellite", unsupportedReason: "No operational satellite is available to disable." };
      }
      targets.forEach(addSatelliteDisable);
      return { events, restores, targetSummary: `Satellites ${targets.join(", ")}`, unsupportedReason: null };
    }
    case "disable-ground-station": {
      const requested = uniqueSupportedTargets(spec.groundStationIds, operationalStationIds);
      const targets = requested.length > 0 ? requested : operationalStationIds.slice(0, 1);
      if (targets.length === 0) {
        return { events, restores, targetSummary: "No operational ground station", unsupportedReason: "No operational ground station is available to disable." };
      }
      targets.forEach(addStationDisable);
      return { events, restores, targetSummary: `Ground station ${targets.join(", ")}`, unsupportedReason: null };
    }
    case "disable-link": {
      const requested = uniqueSupportedTargets(spec.linkIds, activeLinkIds);
      const targets = requested.length > 0 ? requested : activeLinkIds.slice(0, 1);
      if (targets.length === 0) {
        return { events, restores, targetSummary: "No active link", unsupportedReason: "No active communication link is available to fail." };
      }
      targets.forEach(addLinkFailure);
      return { events, restores, targetSummary: `Link ${targets.join(", ")}`, unsupportedReason: null };
    }
    case "capacity-overload": {
      if (spec.overloads !== undefined && spec.overloads.length > 0) {
        for (const overload of spec.overloads) {
          addOverload(overload.node, overload.demandMbps);
        }
        return {
          events,
          restores,
          targetSummary: spec.overloads
            .map((overload) => `${nodeKey(overload.node)} → ${overload.demandMbps} Mbps`)
            .join(", "),
          unsupportedReason: null,
        };
      }
      const target = autoOverloadTarget();
      if (target === null) {
        return { events, restores, targetSummary: "No active link", unsupportedReason: "No active link is available for a capacity overload test." };
      }
      addOverload(target.node, target.demandMbps);
      return { events, restores, targetSummary: target.label, unsupportedReason: null };
    }
    case "combined": {
      const satelliteTargets = uniqueSupportedTargets(spec.satelliteIds, operationalSatelliteIds);
      const satellites = satelliteTargets.length > 0 ? satelliteTargets : operationalSatelliteIds.slice(0, 1);
      const stationTargets = uniqueSupportedTargets(spec.groundStationIds, operationalStationIds);
      const stations = stationTargets.length > 0 ? stationTargets : operationalStationIds.slice(0, 1);
      const linkTargets = uniqueSupportedTargets(spec.linkIds, activeLinkIds);
      const links = linkTargets.length > 0 ? linkTargets : [];
      const overload = spec.overloads !== undefined && spec.overloads.length > 0
        ? spec.overloads
        : (() => {
            const auto = autoOverloadTarget();
            return auto === null ? [] : [{ node: auto.node, demandMbps: auto.demandMbps }];
          })();
      const parts: string[] = [];
      links.forEach((linkId) => {
        addLinkFailure(linkId);
        parts.push(`link ${linkId}`);
      });
      overload.forEach((entry) => {
        addOverload(entry.node, entry.demandMbps);
        parts.push(`${nodeKey(entry.node)} → ${entry.demandMbps} Mbps`);
      });
      satellites.forEach((satelliteId) => {
        addSatelliteDisable(satelliteId);
        parts.push(`satellite ${satelliteId}`);
      });
      stations.forEach((stationId) => {
        addStationDisable(stationId);
        parts.push(`station ${stationId}`);
      });
      if (parts.length < 2) {
        return { events, restores, targetSummary: "Insufficient targets", unsupportedReason: "At least two disruption targets are needed for a combined test." };
      }
      return { events, restores, targetSummary: parts.join(", "), unsupportedReason: null };
    }
  }
}

function assessmentFromState(
  state: SimulationState,
  unixSeconds: number,
  options: ResilienceAssessmentOptions,
): ResilienceAssessment {
  return calculateResilienceAssessmentAt(state, unixSeconds, options);
}

/** Run one repeatable disruption test in an isolated engine. */
export function runDisruptionTest(
  config: InfrastructureConfiguration,
  spec: DisruptionTestSpec,
  options: DisruptionTestOptions = {},
): DisruptionTestResult {
  const startTimeSeconds = Math.max(0, options.startTimeSeconds ?? 0);
  const { engine, epochUnixSeconds } = createEvaluationEngine(config);
  if (startTimeSeconds > 0) {
    engine.step(startTimeSeconds);
  }
  const beforeState = engine.getState() as SimulationState;
  const beforeUnix = epochUnixSeconds + beforeState.simulationTimeSeconds;
  const before = assessmentFromState(beforeState, beforeUnix, options);

  const planned = planDisruption(spec, beforeState, beforeState.simulationTimeSeconds);
  if (planned.unsupportedReason !== null || planned.events.length === 0) {
    return {
      spec,
      supported: false,
      reason: planned.unsupportedReason ?? "No supported disruption events were generated.",
      targetSummary: planned.targetSummary,
      before,
      after: null,
      restored: null,
      baselineRelative: null,
      resilienceChangePoints: null,
      eventIds: [],
    };
  }

  const acceptedEventIds: string[] = [];
  const rejectionReasons: string[] = [];
  for (const event of planned.events) {
    const outcome = engine.dispatchEvent(event);
    if (outcome.accepted) {
      acceptedEventIds.push(event.id);
    } else {
      rejectionReasons.push(outcome.reason);
    }
  }
  if (acceptedEventIds.length === 0) {
    return {
      spec,
      supported: false,
      reason: rejectionReasons[0] ?? "The engine rejected all disruption events.",
      targetSummary: planned.targetSummary,
      before,
      after: null,
      restored: null,
      baselineRelative: null,
      resilienceChangePoints: null,
      eventIds: [],
    };
  }

  const afterState = engine.getState() as SimulationState;
  const afterUnix = epochUnixSeconds + afterState.simulationTimeSeconds;
  const after = assessmentFromState(afterState, afterUnix, options);

  let restored: ResilienceAssessment | null = null;
  if (spec.restore !== false) {
    let restoreIndex = 0;
    for (const operation of planned.restores) {
      restoreIndex += 1;
      const event = restoreEvent(
        operation,
        `test-${spec.id}-restore-${restoreIndex}`,
        afterState.simulationTimeSeconds,
      );
      engine.dispatchEvent(event);
    }
    const restoredState = engine.getState() as SimulationState;
    const restoredUnix = epochUnixSeconds + restoredState.simulationTimeSeconds;
    restored = assessmentFromState(restoredState, restoredUnix, options);
  }

  const resilienceChangePoints =
    before.score !== null && after.score !== null ? after.score - before.score : null;

  return {
    spec,
    supported: true,
    reason:
      rejectionReasons.length > 0
        ? `${acceptedEventIds.length} disruption event(s) applied; ${rejectionReasons.length} rejected: ${rejectionReasons.join(" ")}`
        : null,
    targetSummary: planned.targetSummary,
    before,
    after,
    restored,
    baselineRelative: calculateBaselinePerformanceRatioFromAssessments(before, after),
    resilienceChangePoints,
    eventIds: acceptedEventIds,
  };
}

/** Run several disruption tests against the same immutable configuration. */
export function runDisruptionTestSuite(
  config: InfrastructureConfiguration,
  specs: readonly DisruptionTestSpec[],
  options: DisruptionTestOptions = {},
): DisruptionTestSuiteResult {
  const results = specs.map((spec) => runDisruptionTest(config, spec, options));
  const supported = results.filter((result) => result.supported && result.after !== null);
  const afterScores = supported
    .map((result) => result.after?.score ?? null)
    .filter((score): score is number => score !== null && Number.isFinite(score));
  const averageAfterResilienceScore =
    afterScores.length === 0
      ? null
      : afterScores.reduce((sum, score) => sum + score, 0) / afterScores.length;
  const worstAfterResilienceScore =
    afterScores.length === 0 ? null : Math.min(...afterScores);
  return {
    results,
    averageAfterResilienceScore,
    worstAfterResilienceScore,
    supportedTestCount: supported.length,
  };
}

/** Exported for engine options typing in evaluation callers. */
export type { SpaceSimulationEngineOptions };
