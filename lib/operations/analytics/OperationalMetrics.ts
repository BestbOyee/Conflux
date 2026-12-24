/**
 * Phase 11 operational telemetry, overview, and analytics projections.
 *
 * Every value is derived from the actual simulation state (metrics, links,
 * satellites, stations, operations schedule, telemetry samples). No fabricated
 * chart values or decorative series are produced.
 */

import { summarizePriorityAllocations } from "@/lib/simulation/network/capacity";
import { DEMAND_PRIORITY_ORDER } from "@/types/network";
import type { SimulationEventRecord, SimulationState } from "@/types/simulation";
import type {
  OperationsAnalyticsBundle,
  OperationsAnalyticsContributor,
  OperationsAnalyticsEventMarker,
  OperationsAnalyticsPoint,
  OperationsAnalyticsSeries,
  OperationsRecoveryRecord,
  OperationsRunState,
  OperationsTelemetrySample,
} from "@/types/operations";

const EPSILON = 1e-9;

export interface OperationsOverviewMetric {
  id: string;
  label: string;
  value: string;
  detail: string;
}

export interface OperationsOverview {
  operationalSatellites: number;
  totalSatellites: number;
  operationalGroundStations: number;
  totalGroundStations: number;
  activeLinks: number;
  networkAvailabilityFraction: number;
  allocatedDemandMbps: number;
  offeredDemandMbps: number;
  demandServedFraction: number;
  unservedDemandMbps: number;
  totalPowerReserveWh: number;
  totalPowerCapacityWh: number;
  minSatellitePowerFraction: number;
  budgetRemainingUnits: number;
  budgetTotalUnits: number;
  activeMaintenanceCount: number;
  metrics: OperationsOverviewMetric[];
}


export function networkAvailabilityFractionFromMetrics(
  state: Pick<SimulationState, "metrics">,
): number {
  const metrics = state.metrics;
  if (metrics === null) return 0;
  return metrics.operationalSatellites > 0
    ? metrics.groundReachableSatellites / metrics.operationalSatellites
    : 0;
}

export function infrastructureAvailabilityFractionFromMetrics(
  state: Pick<SimulationState, "metrics">,
): number {
  const metrics = state.metrics;
  if (metrics === null) return 0;
  const total = metrics.totalSatellites + metrics.totalGroundStations;
  if (total <= 0) return 0;
  return (metrics.operationalSatellites + metrics.operationalGroundStations) / total;
}

export function demandServedFractionFromAmounts(allocated: number, offered: number): number {
  if (offered <= EPSILON) return 1;
  return Math.max(0, Math.min(1, allocated / offered));
}

/** Build one telemetry sample from the current state at a simulated time. */
export function buildOperationsTelemetrySample(
  state: SimulationState,
  atSimSeconds: number,
): OperationsTelemetrySample {
  const metrics = state.metrics;
  const operations = state.operations ?? null;
  const allocatedDemandMbps = metrics?.totalAllocatedDemandMbps ?? 0;
  const unservedDemandMbps = metrics?.unservedDemandMbps ?? 0;
  const offeredDemandMbps = allocatedDemandMbps + unservedDemandMbps;
  const priority = summarizePriorityAllocations(state.links);
  const servedByPriority = priority.servedByPriorityMbps;
  const unservedByPriority = priority.unservedByPriorityMbps;
  for (const p of DEMAND_PRIORITY_ORDER) {
    if (servedByPriority[p] === undefined) servedByPriority[p] = 0;
    if (unservedByPriority[p] === undefined) unservedByPriority[p] = 0;
  }
  const totalPowerCapacityWh = state.satellites.reduce(
    (sum, satellite) => sum + satellite.powerCapacityWh,
    0,
  );
  const totalPowerWh = state.satellites.reduce(
    (sum, satellite) => sum + satellite.currentPowerWh,
    0,
  );
  const minSatellitePowerWh =
    state.satellites.length === 0
      ? 0
      : Math.min(...state.satellites.map((satellite) => satellite.currentPowerWh));
  const minSatellitePowerFraction =
    state.satellites.length === 0
      ? 0
      : Math.min(
          ...state.satellites.map((satellite) =>
            satellite.powerCapacityWh > 0
              ? satellite.currentPowerWh / satellite.powerCapacityWh
              : 0,
          ),
        );
  const budgetTotal = operations?.budget.totalUnits ?? 0;
  const budgetSpent = operations?.budget.spentUnits ?? 0;
  return {
    atSimSeconds,
    totalSatellites: metrics?.totalSatellites ?? state.satellites.length,
    operationalSatellites: metrics?.operationalSatellites ?? 0,
    totalGroundStations: metrics?.totalGroundStations ?? state.groundStations.length,
    operationalGroundStations: metrics?.operationalGroundStations ?? 0,
    activeLinks: metrics?.activeLinks ?? 0,
    groundReachableSatellites: metrics?.groundReachableSatellites ?? 0,
    networkAvailabilityFraction: networkAvailabilityFractionFromMetrics(state),
    infrastructureAvailabilityFraction: infrastructureAvailabilityFractionFromMetrics(state),
    allocatedDemandMbps,
    unservedDemandMbps,
    offeredDemandMbps,
    availableLinkCapacityMbps: metrics?.availableLinkCapacityMbps ?? 0,
    averageLinkUtilization: metrics?.averageLinkUtilization ?? 0,
    overloadedLinkCount: metrics?.overloadedLinkCount ?? 0,
    minSatellitePowerWh,
    minSatellitePowerFraction,
    totalSatellitePowerWh: totalPowerWh,
    totalSatellitePowerCapacityWh: totalPowerCapacityWh,
    activeMaintenanceCount: operations?.activeMaintenance.length ?? 0,
    budgetSpentUnits: budgetSpent,
    budgetRemainingUnits: Math.max(0, budgetTotal - budgetSpent),
    servedByPriorityMbps: servedByPriority,
    unservedByPriorityMbps: unservedByPriority,
  };
}

/**
 * Telemetry samples within a time window, plus a live snapshot when the window
 * contains the current simulation time and no sample was recorded at that time.
 */
export function samplesInWindow(
  state: SimulationState,
  startSimSeconds: number,
  endSimSeconds: number,
): { samples: OperationsTelemetrySample[]; usedLiveState: boolean } {
  const telemetry = state.operations?.telemetry ?? [];
  const inWindow = telemetry.filter(
    (sample) =>
      sample.atSimSeconds >= startSimSeconds - EPSILON &&
      sample.atSimSeconds <= endSimSeconds + EPSILON,
  );
  const now = state.simulationTimeSeconds;
  const liveApplies =
    now >= startSimSeconds - EPSILON &&
    now <= endSimSeconds + EPSILON &&
    !inWindow.some((sample) => Math.abs(sample.atSimSeconds - now) <= EPSILON);
  const liveSample = liveApplies ? buildOperationsTelemetrySample(state, now) : null;
  const samples = liveSample === null ? inWindow : [...inWindow, liveSample];
  return { samples, usedLiveState: liveSample !== null && inWindow.length === 0 };
}

/** Build the compact operational overview shown above the Operations viewport. */
export function buildOperationsOverview(state: SimulationState): OperationsOverview {
  const metrics = state.metrics;
  const operations = state.operations ?? null;
  const operationalSatellites = metrics?.operationalSatellites ?? 0;
  const totalSatellites = metrics?.totalSatellites ?? state.satellites.length;
  const operationalGroundStations = metrics?.operationalGroundStations ?? 0;
  const totalGroundStations = metrics?.totalGroundStations ?? state.groundStations.length;
  const activeLinks = metrics?.activeLinks ?? 0;
  const networkAvailabilityFraction = networkAvailabilityFractionFromMetrics(state);
  const allocatedDemandMbps = metrics?.totalAllocatedDemandMbps ?? 0;
  const unservedDemandMbps = metrics?.unservedDemandMbps ?? 0;
  const offeredDemandMbps = allocatedDemandMbps + unservedDemandMbps;
  const demandServedFraction = demandServedFractionFromAmounts(
    allocatedDemandMbps,
    offeredDemandMbps,
  );
  const totalPowerReserveWh = state.satellites.reduce(
    (sum, satellite) => sum + satellite.currentPowerWh,
    0,
  );
  const totalPowerCapacityWh = state.satellites.reduce(
    (sum, satellite) => sum + satellite.powerCapacityWh,
    0,
  );
  const minSatellitePowerFraction =
    state.satellites.length === 0
      ? 0
      : Math.min(
          ...state.satellites.map((satellite) =>
            satellite.powerCapacityWh > 0
              ? satellite.currentPowerWh / satellite.powerCapacityWh
              : 0,
          ),
        );
  const budgetTotalUnits = operations?.budget.totalUnits ?? 0;
  const budgetRemainingUnits = Math.max(
    0,
    budgetTotalUnits - (operations?.budget.spentUnits ?? 0),
  );
  const activeMaintenanceCount = operations?.activeMaintenance.length ?? 0;

  const overviewMetrics: OperationsOverviewMetric[] = [
    {
      id: "operational-satellites",
      label: "Operational satellites",
      value: `${operationalSatellites}/${totalSatellites}`,
      detail: "Satellites with operational or degraded status.",
    },
    {
      id: "active-ground-stations",
      label: "Active ground stations",
      value: `${operationalGroundStations}/${totalGroundStations}`,
      detail: "Stations available to the network graph.",
    },
    {
      id: "active-links",
      label: "Active links",
      value: `${activeLinks}`,
      detail: "Links currently active between operational endpoints.",
    },
    {
      id: "network-availability",
      label: "Network availability",
      value: `${(networkAvailabilityFraction * 100).toFixed(0)}%`,
      detail: "Share of operational satellites with a path to an operational station.",
    },
    {
      id: "demand-served",
      label: "Communication demand served",
      value:
        offeredDemandMbps > EPSILON
          ? `${(demandServedFraction * 100).toFixed(0)}% · ${allocatedDemandMbps.toFixed(0)} Mbps`
          : "No offered demand",
      detail: "Allocated demand divided by offered demand across active links and demand nodes.",
    },
    {
      id: "power-reserve",
      label: "Power reserve",
      value:
        totalPowerCapacityWh > 0
          ? `${(totalPowerReserveWh / 1_000).toFixed(1)} kWh · low ${(minSatellitePowerFraction * 100).toFixed(0)}%`
          : "—",
      detail: "Total satellite battery energy and the lowest satellite battery fraction.",
    },
  ];

  return {
    operationalSatellites,
    totalSatellites,
    operationalGroundStations,
    totalGroundStations,
    activeLinks,
    networkAvailabilityFraction,
    allocatedDemandMbps,
    offeredDemandMbps,
    demandServedFraction,
    unservedDemandMbps,
    totalPowerReserveWh,
    totalPowerCapacityWh,
    minSatellitePowerFraction,
    budgetRemainingUnits,
    budgetTotalUnits,
    activeMaintenanceCount,
    metrics: overviewMetrics,
  };
}

function seriesPoints(
  samples: readonly OperationsTelemetrySample[],
  selector: (sample: OperationsTelemetrySample) => number | null,
): OperationsAnalyticsPoint[] {
  return samples
    .slice()
    .sort((left, right) => left.atSimSeconds - right.atSimSeconds)
    .map((sample) => ({ atSimSeconds: sample.atSimSeconds, value: selector(sample) }));
}

function statusForMarker(status: string): OperationsAnalyticsEventMarker["status"] {
  switch (status) {
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "cancelled":
      return "cancelled";
    default:
      return "scheduled";
  }
}

function operationsForAnalytics(state: SimulationState): OperationsRunState | null {
  return state.operations ?? null;
}

/**
 * Recovery after disruption: compare each disruptive operations event with the
 * latest telemetry sample before it and find the first later sample where
 * operational satellites, stations, and unserved demand return to the
 * pre-disruption level. Purely derived; returns null recovery when the
 * condition was not reached in recorded samples.
 */
export function computeOperationsRecoveries(
  state: SimulationState,
): OperationsRecoveryRecord[] {
  const operations = operationsForAnalytics(state);
  if (operations === null) return [];
  const samples = operations.telemetry
    .slice()
    .sort((left, right) => left.atSimSeconds - right.atSimSeconds);
  const disruptiveTypes = new Set([
    "satellite-deactivation",
    "satellite-maintenance",
    "power-depletion",
    "ground-station-outage",
    "ground-station-maintenance",
    "space-weather",
    "satellite-repositioning",
  ]);
  const records: OperationsRecoveryRecord[] = [];
  for (const event of operations.schedule) {
    if (!disruptiveTypes.has(event.type)) continue;
    if (event.executedAtSimSeconds === null) continue;
    const at = event.executedAtSimSeconds;
    const before = [...samples].reverse().find((sample) => sample.atSimSeconds < at - EPSILON);
    const after = samples.filter((sample) => sample.atSimSeconds > at + EPSILON);
    let recoveredAt: number | null = null;
    if (before !== undefined) {
      const matching = after.find(
        (sample) =>
          sample.operationalSatellites >= before.operationalSatellites &&
          sample.operationalGroundStations >= before.operationalGroundStations &&
          sample.unservedDemandMbps <= before.unservedDemandMbps + 1e-6,
      );
      if (matching !== undefined) recoveredAt = matching.atSimSeconds;
    }
    records.push({
      eventId: event.id,
      eventType: event.type,
      targetKind: event.targetKind,
      targetId: event.targetId,
      description: event.label,
      disruptionAtSimSeconds: at,
      recoveredAtSimSeconds: recoveredAt,
      recoverySeconds: recoveredAt === null ? null : Math.max(0, recoveredAt - at),
      recovered: recoveredAt !== null,
    });
  }
  return records;
}

/**
 * Build all operations analytics series, causal event markers, recovery
 * records, and current infrastructure contributors from recorded telemetry.
 */
export function buildOperationsAnalytics(state: SimulationState): OperationsAnalyticsBundle {
  const operations = operationsForAnalytics(state);
  if (operations === null) {
    return {
      series: [],
      events: [],
      recoveries: [],
      contributors: [],
      sampleCount: 0,
      limitations: ["Start the operations layer to record operational telemetry."],
    };
  }
  const recorded = operations.telemetry
    .slice()
    .sort((left, right) => left.atSimSeconds - right.atSimSeconds);
  const current = buildOperationsTelemetrySample(state, state.simulationTimeSeconds);
  const last = recorded[recorded.length - 1];
  const samples =
    last !== undefined && Math.abs(last.atSimSeconds - current.atSimSeconds) <= EPSILON
      ? recorded
      : [...recorded, current];
  const emergencyKey = "emergency" as const;
  const criticalKey = "critical-infrastructure" as const;
  const generalKey = "general" as const;

  const series: OperationsAnalyticsSeries[] = [
    {
      id: "network-availability",
      label: "Network availability",
      unit: "fraction",
      description:
        "Fraction of operational satellites that can reach an operational ground station through the active graph.",
      whyItMatters:
        "An operational satellite is not useful if it cannot deliver traffic to the ground. This shows whether operations are keeping end-to-end paths open.",
      points: seriesPoints(samples, (sample) => sample.networkAvailabilityFraction),
    },
    {
      id: "demand-served",
      label: "Communication demand served",
      unit: "Mbps",
      description: "Allocated demand across active links over simulated time.",
      whyItMatters:
        "Shows how much offered traffic the network actually served as demand, capacity, and infrastructure changed.",
      points: seriesPoints(samples, (sample) => sample.allocatedDemandMbps),
    },
    {
      id: "demand-unserved",
      label: "Unserved demand",
      unit: "Mbps",
      description:
        "Offered demand that exceeded link or node capacity, plus profile demand on unconnected nodes.",
      whyItMatters:
        "Unserved demand is the direct operational shortfall. It rises when capacity is lost or demand exceeds limits.",
      points: seriesPoints(samples, (sample) => sample.unservedDemandMbps),
    },
    {
      id: "link-capacity",
      label: "Available link capacity",
      unit: "Mbps",
      description: "Sum of capacity over active links.",
      whyItMatters: "Shows whether the network has enough capacity as links appear and disappear.",
      points: seriesPoints(samples, (sample) => sample.availableLinkCapacityMbps),
    },
    {
      id: "total-power-wh",
      label: "Total satellite power reserve",
      unit: "Wh",
      description: "Sum of satellite battery energy across the constellation.",
      whyItMatters:
        "Shows how fast operational power is being consumed under the simplified battery model.",
      points: seriesPoints(samples, (sample) => sample.totalSatellitePowerWh),
    },
    {
      id: "min-power-fraction",
      label: "Lowest satellite power fraction",
      unit: "fraction",
      description: "Minimum of current battery energy divided by capacity across satellites.",
      whyItMatters: "The weakest satellite sets the near-term depletion risk.",
      points: seriesPoints(samples, (sample) => sample.minSatellitePowerFraction),
    },
    {
      id: "link-utilization",
      label: "Average link utilization",
      unit: "fraction",
      description: "Mean allocated demand divided by capacity over active links.",
      whyItMatters: "High utilization shows capacity is tight; low utilization shows spare capacity.",
      points: seriesPoints(samples, (sample) => sample.averageLinkUtilization),
    },
    {
      id: "active-maintenance",
      label: "Active maintenance windows",
      unit: "count",
      description: "Number of maintenance windows currently active.",
      whyItMatters:
        "Maintenance removes infrastructure from service. Overlapping windows can create avoidable outages.",
      points: seriesPoints(samples, (sample) => sample.activeMaintenanceCount),
    },
    {
      id: "emergency-served",
      label: "Emergency demand served",
      unit: "Mbps",
      description: "Allocated emergency-class demand across active links.",
      whyItMatters: "Emergency traffic is the first priority under the priority policy.",
      points: seriesPoints(samples, (sample) => sample.servedByPriorityMbps[emergencyKey] ?? 0),
    },
    {
      id: "critical-served",
      label: "Critical infrastructure demand served",
      unit: "Mbps",
      description: "Allocated critical-infrastructure-class demand across active links.",
      whyItMatters: "Critical operations traffic is the second priority.",
      points: seriesPoints(samples, (sample) => sample.servedByPriorityMbps[criticalKey] ?? 0),
    },
    {
      id: "general-served",
      label: "General demand served",
      unit: "Mbps",
      description: "Allocated general-communications demand across active links.",
      whyItMatters: "General traffic is served only with capacity left after higher priorities.",
      points: seriesPoints(samples, (sample) => sample.servedByPriorityMbps[generalKey] ?? 0),
    },
    {
      id: "emergency-unserved",
      label: "Emergency demand unserved",
      unit: "Mbps",
      description: "Emergency-class offered demand that could not be allocated.",
      whyItMatters: "Any emergency shortfall is a critical operational condition.",
      points: seriesPoints(samples, (sample) => sample.unservedByPriorityMbps[emergencyKey] ?? 0),
    },
  ];

  const events: OperationsAnalyticsEventMarker[] = operations.schedule
    .slice()
    .sort((left, right) => left.scheduledAtSimSeconds - right.scheduledAtSimSeconds || left.id.localeCompare(right.id))
    .map((event) => ({
      id: event.id,
      atSimSeconds: event.executedAtSimSeconds ?? event.scheduledAtSimSeconds,
      label: event.label,
      eventType: event.type,
      status: statusForMarker(event.status),
    }));

  const recoveries = computeOperationsRecoveries(state);

  const contributors: OperationsAnalyticsContributor[] = [];
  const activeLinks = state.links.filter((link) => link.status === "active");
  const sortedLinks = [...activeLinks].sort(
    (left, right) =>
      right.unservedDemandMbps - left.unservedDemandMbps ||
      right.allocatedDemandMbps - left.allocatedDemandMbps ||
      left.id.localeCompare(right.id),
  );
  for (const link of sortedLinks.slice(0, 4)) {
    contributors.push({
      label: `${link.id}`,
      detail: `allocated ${link.allocatedDemandMbps.toFixed(0)} / offered ${link.offeredDemandMbps.toFixed(0)} Mbps, utilization ${(link.utilization * 100).toFixed(0)}%, unserved ${link.unservedDemandMbps.toFixed(0)} Mbps`,
    });
  }
  const degradedSatellites = state.satellites
    .filter((satellite) => satellite.status !== "operational")
    .slice(0, 6);
  for (const satellite of degradedSatellites) {
    contributors.push({
      label: `${satellite.name}`,
      detail: `status ${satellite.status}, battery ${satellite.currentPowerWh.toFixed(0)} / ${satellite.powerCapacityWh} Wh`,
    });
  }
  const offlineStations = state.groundStations
    .filter((station) => station.status === "offline")
    .slice(0, 4);
  for (const station of offlineStations) {
    contributors.push({
      label: `${station.name}`,
      detail: `station offline, capacity ${station.communicationCapacityMbps} Mbps unavailable`,
    });
  }
  if (contributors.length === 0) {
    contributors.push({
      label: "No degraded infrastructure",
      detail: "All satellites and ground stations are operational at the current simulation time.",
    });
  }

  return {
    series,
    events,
    recoveries,
    contributors,
    sampleCount: recorded.length,
    limitations: [
      "Charts use deterministic telemetry samples recorded every " +
        `${operations.telemetryIntervalSeconds} simulated seconds plus the live state; changes between samples are not shown.`,
      "Demand allocation is local to links and does not model multi-hop flow routing.",
      "Power is a simplified battery model with no eclipse, solar-panel geometry, or thermal effects.",
    ],
  };
}

/** Event history records relevant to operations causality (completed/failed events). */
export function operationsEventHistorySummary(
  history: readonly SimulationEventRecord[],
  limit = 8,
): SimulationEventRecord[] {
  return history.slice(-limit);
}
