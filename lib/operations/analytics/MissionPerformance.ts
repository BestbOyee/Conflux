/**
 * Mission performance series and summary projections from recorded telemetry.
 * All points come from actual operations telemetry samples; no interpolation or
 * invented values.
 */

import {
  buildOperationsTelemetrySample,
  samplesInWindow,
} from "./OperationalMetrics";
import { evaluateMission } from "@/lib/operations/missions/MissionEvaluator";
import type {
  MissionEvaluation,
  OperationsAnalyticsSeries,
  OperationsMission,
  OperationsTelemetrySample,
} from "@/types/operations";
import type { SimulationState } from "@/types/simulation";

export interface MissionPerformancePoint {
  atSimSeconds: number;
  allocatedDemandMbps: number;
  unservedDemandMbps: number;
  requiredDemandMbps: number;
  met: boolean;
}

export interface MissionPerformanceSummary {
  mission: OperationsMission;
  evaluation: MissionEvaluation;
  points: MissionPerformancePoint[];
  latestSample: OperationsTelemetrySample | null;
}

function missionWindowSamples(
  state: SimulationState,
  mission: OperationsMission,
): OperationsTelemetrySample[] {
  const operations = state.operations ?? null;
  if (operations === null) return [];
  const now = state.simulationTimeSeconds;
  const windowStart = mission.startAtSimSeconds;
  const configuredEnd = mission.startAtSimSeconds + mission.durationSimSeconds;
  const end = Math.min(configuredEnd, now);
  if (end < windowStart - 1e-9) return [];
  const { samples } = samplesInWindow(state, windowStart, end);
  if (samples.length > 0) {
    return samples.slice().sort((left, right) => left.atSimSeconds - right.atSimSeconds);
  }
  return [buildOperationsTelemetrySample(state, now)];
}

/** Build allocated/required demand points for one mission from real telemetry. */
export function buildMissionPerformancePoints(
  state: SimulationState,
  mission: OperationsMission,
): MissionPerformancePoint[] {
  const samples = missionWindowSamples(state, mission);
  const required = mission.requiredCommunicationCapacityMbps;
  return samples.map((sample) => ({
    atSimSeconds: sample.atSimSeconds,
    allocatedDemandMbps: sample.allocatedDemandMbps,
    unservedDemandMbps: sample.unservedDemandMbps,
    requiredDemandMbps: required,
    met: sample.allocatedDemandMbps >= required - 1e-9,
  }));
}

/** Build analytics series for a selected mission (allocated vs required demand). */
export function buildMissionPerformanceSeries(
  state: SimulationState,
  mission: OperationsMission,
): OperationsAnalyticsSeries[] {
  const points = buildMissionPerformancePoints(state, mission);
  const evaluation = evaluateMission(state, mission);
  return [
    {
      id: "mission-demand-served",
      label: `${mission.name}: demand served`,
      unit: "Mbps",
      description:
        "Allocated communication demand across active links compared with the mission's required capacity.",
      whyItMatters:
        "Shows when the network delivered enough served capacity to meet the mission requirement and when it fell short.",
      points: points.map((point) => ({
        atSimSeconds: point.atSimSeconds,
        value: point.allocatedDemandMbps,
      })),
    },
    {
      id: "mission-demand-required",
      label: `${mission.name}: required capacity`,
      unit: "Mbps",
      description: "Mission required communication capacity threshold.",
      whyItMatters: "The mission uptime metric counts samples at or above this line.",
      points: points.map((point) => ({
        atSimSeconds: point.atSimSeconds,
        value: point.requiredDemandMbps,
      })),
    },
    {
      id: "mission-demand-unserved",
      label: `${mission.name}: unserved demand`,
      unit: "Mbps",
      description: "Offered demand that could not be allocated during the mission window.",
      whyItMatters: "Unserved demand shows the scale of shortfall when capacity is insufficient.",
      points: points.map((point) => ({
        atSimSeconds: point.atSimSeconds,
        value: point.unservedDemandMbps,
      })),
    },
    {
      id: "mission-uptime-indicator",
      label: `${mission.name}: uptime indicator`,
      unit: "fraction",
      description: "1 when served demand met required capacity in a telemetry sample, 0 otherwise.",
      whyItMatters: `Average of this indicator is mission uptime (currently ${evaluation.metrics.missionUptimeFraction === null ? "unavailable" : `${(evaluation.metrics.missionUptimeFraction * 100).toFixed(0)}%`}).`,
      points: points.map((point) => ({
        atSimSeconds: point.atSimSeconds,
        value: point.met ? 1 : 0,
      })),
    },
  ];
}

export function buildMissionPerformanceSummaries(state: SimulationState): MissionPerformanceSummary[] {
  const missions = state.operations?.missions ?? [];
  return missions.map((mission) => {
    const points = buildMissionPerformancePoints(state, mission);
    return {
      mission,
      evaluation: evaluateMission(state, mission),
      points,
      latestSample: points.length > 0 ? missionWindowSamples(state, mission).slice(-1)[0] ?? null : null,
    };
  });
}
