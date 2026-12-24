/**
 * Deterministic mission evaluation from real simulation telemetry and state.
 *
 * No click can mark a mission complete: status is derived from telemetry
 * samples in the mission window and the live simulation state at evaluation
 * time. Limitations are reported explicitly in each evaluation.
 */

import { calculateGeographicCoverage } from "@/lib/simulation/analysis/resilience";
import { buildOperationsTelemetrySample, samplesInWindow } from "@/lib/operations/analytics/OperationalMetrics";
import type {
  MissionCondition,
  MissionConditionResult,
  MissionEvaluation,
  MissionEvaluationMetrics,
  MissionStatus,
  OperationsMission,
  OperationsTelemetrySample,
} from "@/types/operations";
import type { SimulationState } from "@/types/simulation";
import {
  MISSION_METRIC_METADATA,
  compareConditionValue,
  describeCondition,
} from "./Mission";

const EPSILON = 1e-9;

function availableStatus(status: string): boolean {
  return status === "operational" || status === "degraded";
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function currentCoverageFraction(state: SimulationState, targetRegion: OperationsMission["targetRegion"]): number | null {
  try {
    const coverage = calculateGeographicCoverage({
      satellites: state.satellites,
      groundStations: state.groundStations,
      links: state.links,
      unixSeconds: state.epochUnixSeconds + state.simulationTimeSeconds,
      options: { region: targetRegion ?? "global" },
    });
    return coverage.selectedCoverageFraction;
  } catch {
    return null;
  }
}

function evaluateCondition(
  condition: MissionCondition,
  observed: number | null,
): MissionConditionResult {
  const metadata = MISSION_METRIC_METADATA[condition.metric];
  const met = observed === null ? null : compareConditionValue(observed, condition.operator, condition.threshold);
  let explanation: string;
  if (observed === null || met === null) {
    explanation = `${condition.label}: ${metadata.label} is not available for this window.`;
  } else {
    const observedLabel =
      metadata.unit === "fraction"
        ? `${(observed * 100).toFixed(1)}% (${observed.toFixed(3)})`
        : `${observed.toFixed(2)} ${metadata.unit}`;
    const thresholdLabel =
      metadata.unit === "fraction"
        ? `${condition.operator} ${(condition.threshold * 100).toFixed(0)}% (${condition.threshold})`
        : `${condition.operator} ${condition.threshold} ${metadata.unit}`;
    explanation = `${condition.label}: observed ${observedLabel}; requirement ${thresholdLabel}. ${met ? "Met." : "Not met."}`;
  }
  return {
    conditionId: condition.id,
    label: condition.label,
    metric: condition.metric,
    operator: condition.operator,
    threshold: condition.threshold,
    observedValue: observed,
    met,
    unit: metadata.unit,
    explanation,
  };
}

function metricValue(
  metric: MissionCondition["metric"],
  metrics: MissionEvaluationMetrics,
): number | null {
  return metrics[metric];
}

function computeEvaluationMetrics(
  state: SimulationState,
  mission: OperationsMission,
  samples: readonly OperationsTelemetrySample[],
  windowStartSimSeconds: number,
  effectiveWindowEndSimSeconds: number,
): MissionEvaluationMetrics {
  const operations = state.operations ?? null;
  const allocatedSum = sum(samples.map((sample) => sample.allocatedDemandMbps));
  const unservedSum = sum(samples.map((sample) => sample.unservedDemandMbps));
  const offeredSum = allocatedSum + unservedSum;
  const demandServedFraction =
    samples.length === 0 ? null : offeredSum <= EPSILON ? 1 : Math.max(0, Math.min(1, allocatedSum / offeredSum));
  const missionUptimeFraction =
    samples.length === 0
      ? null
      : samples.filter(
          (sample) =>
            sample.allocatedDemandMbps >= mission.requiredCommunicationCapacityMbps - EPSILON,
        ).length / samples.length;
  const networkAvailabilityFraction = mean(samples.map((sample) => sample.networkAvailabilityFraction));
  const infrastructureAvailabilityFraction = mean(
    samples.map((sample) => sample.infrastructureAvailabilityFraction),
  );
  const minimumSatellitePowerFraction =
    samples.length === 0
      ? null
      : Math.min(...samples.map((sample) => sample.minSatellitePowerFraction));
  const averageUnservedDemandMbps = mean(samples.map((sample) => sample.unservedDemandMbps));
  const coverageFraction = currentCoverageFraction(state, mission.targetRegion);

  const telemetry = (operations?.telemetry ?? [])
    .slice()
    .sort((left, right) => left.atSimSeconds - right.atSimSeconds);
  const sampleBeforeWindow = [...telemetry]
    .reverse()
    .find((sample) => sample.atSimSeconds < windowStartSimSeconds - EPSILON);
  const sampleAtEnd = [...telemetry]
    .reverse()
    .find((sample) => sample.atSimSeconds <= effectiveWindowEndSimSeconds + EPSILON);
  const spentAtStart = sampleBeforeWindow?.budgetSpentUnits ?? 0;
  const spentAtEnd = sampleAtEnd?.budgetSpentUnits ?? 0;
  const resourceUsageUnits = Math.max(0, spentAtEnd - spentAtStart);

  const failedScheduledEventCount = (operations?.schedule ?? []).filter(
    (entry) =>
      entry.status === "failed" &&
      entry.executedAtSimSeconds !== null &&
      entry.executedAtSimSeconds >= windowStartSimSeconds - EPSILON &&
      entry.executedAtSimSeconds <= effectiveWindowEndSimSeconds + EPSILON,
  ).length;

  const liveOperationalSatellites = state.metrics?.operationalSatellites ?? 0;
  let operationalSatelliteCount = liveOperationalSatellites;
  if (mission.assignedSatelliteIds.length > 0) {
    operationalSatelliteCount = state.satellites.filter(
      (satellite) =>
        mission.assignedSatelliteIds.includes(satellite.id) && availableStatus(satellite.status),
    ).length;
  }
  const operationalGroundStationCount = state.metrics?.operationalGroundStations ?? 0;

  return {
    coverageFraction,
    demandServedFraction,
    missionUptimeFraction,
    networkAvailabilityFraction,
    infrastructureAvailabilityFraction,
    minimumSatellitePowerFraction,
    averageUnservedDemandMbps,
    resourceUsageUnits,
    failedScheduledEventCount,
    operationalSatelliteCount,
    operationalGroundStationCount,
  };
}

function baseLimitations(usedLiveState: boolean): string[] {
  const limitations: string[] = [
    "Telemetry is sampled deterministically at the operations telemetry interval; transient changes between samples are not captured.",
    "Geographic coverage, operational satellite/ground-station counts, and current-state values are evaluated from the live simulation state at evaluation time, not reconstructed from history.",
    "Communication demand is allocated locally per active link under the selected policy; multi-hop flow routing is not modelled.",
    "Resource usage is measured from operational budget spent between telemetry samples in the mission window.",
  ];
  if (usedLiveState) {
    limitations.unshift(
      "No recorded telemetry sample fell in the mission window, so a live snapshot at evaluation time was used instead.",
    );
  }
  return limitations;
}

/** Evaluate one mission against actual simulation telemetry and current state. */
export function evaluateMission(
  state: SimulationState,
  mission: OperationsMission,
): MissionEvaluation {
  const now = state.simulationTimeSeconds;
  const operations = state.operations ?? null;
  const windowStart = mission.startAtSimSeconds;
  const configuredWindowEnd = mission.startAtSimSeconds + mission.durationSimSeconds;
  const opsCompletedAt = operations?.completed === true ? operations.completedAtSimSeconds : null;
  const effectiveWindowEnd =
    opsCompletedAt !== null ? Math.min(configuredWindowEnd, opsCompletedAt) : configuredWindowEnd;

  const base = {
    missionId: mission.id,
    name: mission.name,
    windowStartSimSeconds: windowStart,
    windowEndSimSeconds: effectiveWindowEnd,
    evaluatedAtSimSeconds: now,
    finished: false,
    windowSampleCount: 0,
    usedLiveState: false,
    objectiveCompletionFraction: null,
    unmetSuccessConditionIds: [] as string[],
    triggeredFailureConditionIds: [] as string[],
    objectiveViolationCount: 0,
  };

  const emptyMetrics: MissionEvaluationMetrics = {
    coverageFraction: null,
    demandServedFraction: null,
    missionUptimeFraction: null,
    networkAvailabilityFraction: null,
    infrastructureAvailabilityFraction: null,
    minimumSatellitePowerFraction: null,
    averageUnservedDemandMbps: null,
    resourceUsageUnits: 0,
    failedScheduledEventCount: 0,
    operationalSatelliteCount: state.metrics?.operationalSatellites ?? 0,
    operationalGroundStationCount: state.metrics?.operationalGroundStations ?? 0,
  };

  if (opsCompletedAt !== null && opsCompletedAt < windowStart - EPSILON) {
    const successResults = mission.successConditions.map((condition) =>
      evaluateCondition(condition, null),
    );
    const failureResults = mission.failureConditions.map((condition) =>
      evaluateCondition(condition, null),
    );
    const limitations = baseLimitations(false);
    limitations.unshift("The operational period ended before this mission's window started.");
    return {
      ...base,
      status: "failed",
      finished: true,
      metrics: emptyMetrics,
      successConditions: successResults,
      failureConditions: failureResults,
      successConditionsMet: false,
      failureConditionsTriggered: false,
      objectiveCompletionFraction: 0,
      unmetSuccessConditionIds: mission.successConditions.map((condition) => condition.id),
      summary: "Mission failed: the operational period ended before the mission window started.",
      limitations,
    };
  }

  if (now < windowStart - EPSILON && opsCompletedAt === null) {
    const successResults = mission.successConditions.map((condition) =>
      evaluateCondition(condition, null),
    );
    const failureResults = mission.failureConditions.map((condition) =>
      evaluateCondition(condition, null),
    );
    return {
      ...base,
      status: "scheduled",
      finished: false,
      metrics: emptyMetrics,
      successConditions: successResults,
      failureConditions: failureResults,
      successConditionsMet: false,
      failureConditionsTriggered: false,
      objectiveCompletionFraction: null,
      summary: `Mission scheduled to start at T+${windowStart.toFixed(0)} s.`,
      limitations: baseLimitations(false),
    };
  }

  const finished = now >= effectiveWindowEnd - EPSILON || opsCompletedAt !== null;
  const evaluationEnd = Math.min(now, effectiveWindowEnd);
  const windowResult = samplesInWindow(state, windowStart, evaluationEnd);
  let samples = windowResult.samples;
  let usedLiveState = windowResult.usedLiveState;
  if (samples.length === 0) {
    samples = [buildOperationsTelemetrySample(state, now)];
    usedLiveState = true;
  }

  const metrics = computeEvaluationMetrics(
    state,
    mission,
    samples,
    windowStart,
    effectiveWindowEnd,
  );
  const successResults = mission.successConditions.map((condition) =>
    evaluateCondition(condition, metricValue(condition.metric, metrics)),
  );
  const failureResults = mission.failureConditions.map((condition) =>
    evaluateCondition(condition, metricValue(condition.metric, metrics)),
  );
  const successConditionsMet =
    successResults.length > 0 && successResults.every((result) => result.met === true);
  const failureConditionsTriggered = failureResults.some((result) => result.met === true);
  const unmetSuccessConditionIds = successResults
    .filter((result) => result.met !== true)
    .map((result) => result.conditionId);
  const triggeredFailureConditionIds = failureResults
    .filter((result) => result.met === true)
    .map((result) => result.conditionId);
  const objectiveCompletionFraction =
    successResults.length === 0
      ? 0
      : successResults.filter((result) => result.met === true).length / successResults.length;
  const objectiveViolationCount = unmetSuccessConditionIds.length + triggeredFailureConditionIds.length;

  let status: MissionStatus;
  let summary: string;
  if (!finished) {
    status = "active";
    const metCount = successResults.filter((result) => result.met === true).length;
    summary = `Mission active: ${metCount}/${successResults.length} success conditions currently met, ${triggeredFailureConditionIds.length} failure condition(s) triggered.`;
  } else {
    status = successConditionsMet && !failureConditionsTriggered ? "completed" : "failed";
    const metCount = successResults.filter((result) => result.met === true).length;
    const summary =
      status === "completed"
        ? `Mission succeeded: ${metCount}/${successResults.length} success conditions met, no failure conditions triggered.`
        : `Mission failed: ${metCount}/${successResults.length} success conditions met, ${triggeredFailureConditionIds.length} failure condition(s) triggered${unmetSuccessConditionIds.length > 0 ? `; unmet: ${unmetSuccessConditionIds.join(", ")}` : ""}.`;
    return {
      ...base,
      status,
      finished,
      windowSampleCount: samples.length,
      usedLiveState,
      metrics,
      successConditions: successResults,
      failureConditions: failureResults,
      successConditionsMet,
      failureConditionsTriggered,
      objectiveCompletionFraction,
      unmetSuccessConditionIds,
      triggeredFailureConditionIds,
      objectiveViolationCount,
      summary,
      limitations: baseLimitations(usedLiveState),
    };
  }

  return {
    ...base,
    status,
    finished,
    windowSampleCount: samples.length,
    usedLiveState,
    metrics,
    successConditions: successResults,
    failureConditions: failureResults,
    successConditionsMet,
    failureConditionsTriggered,
    objectiveCompletionFraction,
    unmetSuccessConditionIds,
    triggeredFailureConditionIds,
    objectiveViolationCount,
    summary,
    limitations: baseLimitations(usedLiveState),
  };
}

/** Evaluate every mission in the active operations run. */
export function evaluateAllMissions(state: SimulationState): MissionEvaluation[] {
  const missions = state.operations?.missions ?? [];
  return missions.map((mission) => evaluateMission(state, mission));
}

/** Human-readable criterion summary helper for UI and tests. */
export function summarizeMissionConditions(mission: OperationsMission): string[] {
  return [
    ...mission.successConditions.map((condition) => `Success — ${describeCondition(condition)}`),
    ...mission.failureConditions.map((condition) => `Failure — ${describeCondition(condition)}`),
  ];
}
