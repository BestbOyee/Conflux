/**
 * Phase 11 guided operations challenges.
 *
 * Each challenge is backed by a registered scenario that uses the real
 * simulation engine, operations schedule, priority allocation, and telemetry.
 * Evaluation is derived only from real simulation results and recorded
 * telemetry; no outcome is scripted by the UI.
 */

import { calculateGeographicCoverage } from "@/lib/simulation/analysis/resilience";
import { buildOperationsTelemetrySample } from "@/lib/operations/analytics/OperationalMetrics";
import type {
  OperationsChallengeCriterion,
  OperationsChallengeCriterionResult,
  OperationsChallengeDefinition,
  OperationsChallengeEvaluation,
  OperationsChallengeMetricId,
  OperationsTelemetrySample,
} from "@/types/operations";
import type { DemandPriority } from "@/types/network";
import type { SimulationState } from "@/types/simulation";
import { compareConditionValue } from "@/lib/operations/missions/Mission";

const EPSILON = 1e-9;

export const OPERATIONS_SCENARIO_IDS = {
  "ops-72h-communications": "ops-scenario-72h-communications",
  "ops-emergency-activation": "ops-scenario-emergency-activation",
  "ops-maintenance-without-blackout": "ops-scenario-maintenance-without-blackout",
  "ops-resource-allocation-crisis": "ops-scenario-resource-allocation-crisis",
} as const;

export const OPERATIONS_CHALLENGE_DEFINITIONS: readonly OperationsChallengeDefinition[] = [
  {
    id: "ops-72h-communications",
    scenarioId: OPERATIONS_SCENARIO_IDS["ops-72h-communications"],
    title: "The 72-Hour Communications Mission",
    tagline: "Keep a global network serving demand across three simulated days while power, outages, and space weather bite.",
    difficulty: "Advanced",
    estimatedMinutes: 15,
    objective:
      "Operate the global network for 72 simulated hours while maintaining network availability, serving demand, and preventing satellite battery reserves from being exhausted.",
    initialConditions: [
      "12-satellite constellation in three orbital planes plus six ground stations with inter-satellite links enabled.",
      "Every satellite starts operational with a full 5000 Wh battery. Each satellite generates 180 W and consumes 240 W, so under normal rates it drains 60 W and automatically depletes at 500 Wh after about 75 active hours; offline satellites neither drain nor generate power.",
      "Scheduled scenario events: increased general demand on Tokyo at T+12 h, Boulder outage T+24 h to T+30 h, and a six-hour space-weather event starting T+36 h affecting the first six satellites (higher consumption, lower generation).",
      "Operational budget: 600 illustrative units; telemetry sampled every simulated hour; simulation step 60 s.",
    ],
    constraints: [
      "No satellite may fall below its 500 Wh operational threshold; battery depletion takes it offline automatically.",
      "Offline satellites do not recharge in this simplified power model, so preserve energy on satellites you intend to use later.",
      "Scheduled scenario events cannot be cancelled; plan around them.",
      "Maintenance windows cost budget and use one of two concurrent maintenance slots.",
    ],
    criteria: [
      {
        id: "ch72-demand-served",
        label: "Serve most offered demand",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.55,
        unit: "fraction",
        description: "Allocated demand divided by offered demand over the recorded 72-hour telemetry.",
      },
      {
        id: "ch72-uptime",
        label: "Deliver mission capacity",
        metric: "missionUptimeFraction",
        operator: ">=",
        threshold: 0.75,
        unit: "fraction",
        description: "Share of telemetry samples with at least 100 Mbps allocated demand.",
      },
      {
        id: "ch72-availability",
        label: "Maintain network availability",
        metric: "meanNetworkAvailabilityFraction",
        operator: ">=",
        threshold: 0.15,
        unit: "fraction",
        description: "Mean fraction of operational satellites with a path to an operational ground station.",
      },
      {
        id: "ch72-power",
        label: "Preserve satellite power reserves",
        metric: "minSatellitePowerFraction",
        operator: ">=",
        threshold: 0.08,
        unit: "fraction",
        description: "Lowest battery fraction observed; prevents any satellite from being exhausted.",
      },
      {
        id: "ch72-failed-events",
        label: "Limit failed scheduled events",
        metric: "failedScheduledEventCount",
        operator: "<=",
        threshold: 2,
        unit: "count",
        description: "Scheduled scenario and user events that failed live validation.",
      },
    ],
    hints: [
      "Each satellite can stay active for about 75 hours under normal rates, but the six-hour storm starting at T+36 h sharply increases drain on demo-sat-01 through demo-sat-06.",
      "Offline satellites neither drain nor generate power. Scheduling deactivation of storm-affected satellites during the storm and reactivation afterwards preserves their batteries without losing much coverage.",
      "Use the Schedule tab to deactivate the six affected satellites at T+36 h and activate them again at T+42 h. The event scheduler executes those changes at the exact scheduled simulation times.",
      "Check the power warnings: without action, storm-affected satellites reach their 500 Wh threshold and drop offline later in the mission.",
    ],
    completionDescription:
      "Complete the 72-hour run with all five criteria met at run completion.",
    debrief:
      "A 72-hour mission is an energy-budgeting problem as much as a communications problem. With no eclipse or recharge model, each satellite has a fixed active-hour budget; the operator must decide which satellites to keep online and when to rotate in preserved satellites. Demand changes, station outages, and space weather change where capacity is needed, and any satellite reaching its threshold drops out automatically.",
    focusRegion: "global",
    requiredCapacityMbps: 100,
    requiredMaintenanceStationIds: [],
  },
  {
    id: "ops-emergency-activation",
    scenarioId: OPERATIONS_SCENARIO_IDS["ops-emergency-activation"],
    title: "Emergency Network Activation",
    tagline: "A regional emergency needs coverage now: activate available satellites and protect emergency traffic.",
    difficulty: "Intermediate",
    estimatedMinutes: 10,
    objective:
      "Activate available satellites, prioritise emergency communication over the Nairobi ground station for the African region, and keep the emergency network serving demand under a limited budget.",
    initialConditions: [
      "Six of the twelve satellites start offline with full batteries and no active faults; they can be activated immediately.",
      "Nairobi (Kenya) ground station has an emergency priority profile: 400 Mbps emergency, 200 Mbps critical infrastructure, and 200 Mbps general demand. Other stations use the default link demand.",
      "Allocation policy starts as proportional share, which divides link capacity across classes in proportion to offered demand rather than protecting emergency traffic.",
      "A scheduled Tokyo ground-station outage runs from T+1 h to T+2.5 h, and emergency demand at Nairobi rises to 520 Mbps at T+1 h.",
      "Operational budget: 250 units; four-hour operational period; simulation step 30 s.",
    ],
    constraints: [
      "The emergency profile alone can consume Nairobi's 800 Mbps station capacity when several links are active; lower-priority traffic must be degraded if capacity is tight.",
      "Only operational satellites can provide links. Activation requires a satellite to be offline, above its power threshold, and not power-depleted.",
      "The operational budget covers maintenance, upgrades, and maneuvers only; activations are free but tied to available power.",
    ],
    criteria: [
      {
        id: "chem-operational-satellites",
        label: "Activate enough satellites",
        metric: "operationalSatellitesAtEnd",
        operator: ">=",
        threshold: 10,
        unit: "count",
        description: "At least 10 satellites must be operational at the end of the four-hour window.",
      },
      {
        id: "chem-emergency-served",
        label: "Protect emergency traffic",
        metric: "emergencyServedFraction",
        operator: ">=",
        threshold: 0.9,
        unit: "fraction",
        description: "Emergency-class allocated demand divided by emergency-class offered demand across telemetry samples.",
      },
      {
        id: "chem-demand-served",
        label: "Serve offered regional demand",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.35,
        unit: "fraction",
        description: "Allocated demand divided by offered demand across telemetry samples.",
      },
      {
        id: "chem-region-coverage",
        label: "Provide regional coverage",
        metric: "regionalCoverageFraction",
        operator: ">=",
        threshold: 0.4,
        unit: "fraction",
        description: "Operational coverage fraction of the African region at evaluation time.",
      },
      {
        id: "chem-failed-events",
        label: "No failed scheduled events",
        metric: "failedScheduledEventCount",
        operator: "<=",
        threshold: 0,
        unit: "count",
        description: "All scheduled events must pass live validation.",
      },
      {
        id: "chem-budget",
        label: "Respect the operational budget",
        metric: "resourceUsageUnits",
        operator: "<=",
        threshold: 250,
        unit: "units",
        description: "Operational budget spent during the response must stay within the 250-unit budget.",
      },
    ],
    hints: [
      "Inspect the Assets tab: six satellites are offline with full batteries and can be activated right away.",
      "Change the allocation policy to strict priority so emergency demand is allocated before critical and general traffic.",
      "Use the Resources tab to inspect class demand on Nairobi and reduce general demand if emergency traffic is still unserved.",
      "Watch the Tokyo outage window at T+1 h: losing that station reduces the ground network while Nairobi emergency demand rises.",
    ],
    completionDescription:
      "Complete the four-hour run with all criteria met at run completion.",
    debrief:
      "Activation restores capacity immediately, but the allocation policy decides who gets constrained capacity. Under proportional share, emergency traffic only receives a share proportional to offered demand; strict priority reserves capacity for emergency first. The regional ground station remains the bottleneck even with satellites active, so prioritising and reducing lower-priority demand are real operational decisions.",
    focusRegion: "africa",
    requiredCapacityMbps: 120,
    requiredMaintenanceStationIds: [],
  },
  {
    id: "ops-maintenance-without-blackout",
    scenarioId: OPERATIONS_SCENARIO_IDS["ops-maintenance-without-blackout"],
    title: "Maintenance Without Blackout",
    tagline: "Schedule required station maintenance around outages and visibility without collapsing network availability.",
    difficulty: "Intermediate",
    estimatedMinutes: 12,
    objective:
      "Complete maintenance windows on Boulder, Svalbard, and Tokyo ground stations within 12 simulated hours while keeping network availability and served demand above the challenge thresholds.",
    initialConditions: [
      "Global network with 12 satellites and six operational ground stations, inter-satellite links enabled, strict priority allocation.",
      "Every ground station carries a 250 Mbps general demand profile, so station removals and unlinked visibility windows show up as unserved demand.",
      "A scheduled scenario outage takes Svalbard offline from T+2 h to T+4 h. You cannot start maintenance on an offline station.",
      "Boulder, Svalbard, and Tokyo each need one completed maintenance window before the 12-hour period ends.",
      "Maintenance capacity is limited to two concurrent windows; each window removes its station from service and costs 20 budget units per started hour.",
      "Operational budget: 2000 units; telemetry every 10 minutes; simulation step 60 s.",
    ],
    constraints: [
      "Maintenance windows must fit inside the 12-hour operational period and the generated completion must execute for the maintenance to count as completed.",
      "At most two maintenance windows may be active at once; a third maintenance start scheduled at the same time fails live validation.",
      "Svalbard cannot start maintenance during its T+2 h to T+4 h outage.",
      "Maintenance windows that remain active when the run ends are cancelled and do not count as completed.",
    ],
    criteria: [
      {
        id: "chm-required-maintenance",
        label: "Complete required station maintenance",
        metric: "completedRequiredMaintenanceCount",
        operator: ">=",
        threshold: 3,
        unit: "count",
        description: "Maintenance windows whose generated completion executed successfully on Boulder, Svalbard, and Tokyo.",
      },
      {
        id: "chm-total-maintenance",
        label: "Complete at least three maintenance windows",
        metric: "completedMaintenanceCount",
        operator: ">=",
        threshold: 3,
        unit: "count",
        description: "Total maintenance windows completed within the operational period.",
      },
      {
        id: "chm-availability-mean",
        label: "Maintain mean network availability",
        metric: "meanNetworkAvailabilityFraction",
        operator: ">=",
        threshold: 0.15,
        unit: "fraction",
        description: "Mean fraction of operational satellites with a path to an operational ground station.",
      },
      {
        id: "chm-demand-served",
        label: "Keep serving demand",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.28,
        unit: "fraction",
        description: "Allocated demand divided by offered demand across telemetry samples; each station carries a 250 Mbps general demand profile so an offline or unlinked station shows up as unserved demand.",
      },
      {
        id: "chm-failed-events",
        label: "No failed scheduled events",
        metric: "failedScheduledEventCount",
        operator: "<=",
        threshold: 0,
        unit: "count",
        description: "Every scheduled maintenance event must pass live validation; this catches windows scheduled during the Svalbard outage or over the concurrency limit.",
      },
      {
        id: "chm-budget",
        label: "Stay within the maintenance budget",
        metric: "resourceUsageUnits",
        operator: "<=",
        threshold: 500,
        unit: "units",
        description: "Operational budget spent on maintenance and any other actions.",
      },
    ],
    hints: [
      "Use the Maintenance tab to preview each station outage before scheduling it. The preview uses an isolated copy of the current state.",
      "Look at the timeline: Svalbard is offline from T+2 h to T+4 h, so schedule its maintenance either before T+2 h or after T+4 h.",
      "Only two maintenance windows can run at once. Stagger three windows across the 12 hours so each completion executes before the run ends.",
      "Short windows (30–60 minutes) cost less budget and complete within the period; maintenance must actually complete, not just start.",
    ],
    completionDescription:
      "Complete the 12-hour run with all required maintenance completed and criteria met.",
    debrief:
      "Maintenance is a scheduling problem under partial observability: station capacity, satellite visibility, outages, concurrency limits, and completion durations all interact. Previewing an intervention in an isolated copy reveals its immediate effect, but the operator remains responsible for checking the timeline and avoiding outages, overlaps, and windows that cannot finish before the operational period ends.",
    focusRegion: "global",
    requiredCapacityMbps: 150,
    requiredMaintenanceStationIds: ["gs-boulder", "gs-svalbard", "gs-tokyo"],
  },
  {
    id: "ops-resource-allocation-crisis",
    scenarioId: OPERATIONS_SCENARIO_IDS["ops-resource-allocation-crisis"],
    title: "The Resource Allocation Crisis",
    tagline: "Demand exceeds capacity everywhere: protect critical services and decide what can be degraded.",
    difficulty: "Advanced",
    estimatedMinutes: 15,
    objective:
      "Manage a sustained capacity deficit across all six ground stations, protect emergency and critical infrastructure traffic, and keep resource use efficient over an eight-hour crisis.",
    initialConditions: [
      "Every ground station carries competing demand classes: 300 Mbps emergency, 250 Mbps critical infrastructure, 150 Mbps navigation/timing, 150 Mbps scientific, and 400 Mbps general (1250 Mbps total against 800 Mbps station capacity).",
      "Allocation policy starts as proportional share; strict priority and demand reduction are available in the Resources and decision-support panels.",
      "At T+1 h, general demand at Boulder rises from 400 to 800 Mbps, increasing the deficit.",
      "Operational budget: 2000 units (capacity upgrades cost 0.5 units per Mbps above current capacity); eight-hour operational period; telemetry every 5 minutes.",
    ],
    constraints: [
      "Each station's 800 Mbps capacity and each satellite's 1000 Mbps capacity are shared across all incident links, so demand cannot be served beyond node capacity.",
      "Demand is replicated across active incident links in the simplified local link model; served/offered fractions measure the local allocation result.",
      "Every priority class above general competes for the same physical capacity; protecting emergency traffic necessarily reduces service to lower-priority classes.",
    ],
    criteria: [
      {
        id: "chc-emergency-served",
        label: "Protect emergency traffic",
        metric: "emergencyServedFraction",
        operator: ">=",
        threshold: 0.9,
        unit: "fraction",
        description: "Emergency-class allocated demand divided by offered demand across telemetry samples.",
      },
      {
        id: "chc-critical-served",
        label: "Protect critical infrastructure traffic",
        metric: "criticalServedFraction",
        operator: ">=",
        threshold: 0.85,
        unit: "fraction",
        description: "Critical-infrastructure-class allocated demand divided by offered demand across telemetry samples.",
      },
      {
        id: "chc-demand-served",
        label: "Use available capacity effectively",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.17,
        unit: "fraction",
        description: "Allocated demand divided by offered demand across telemetry samples.",
      },
      {
        id: "chc-utilization",
        label: "Keep capacity utilized",
        metric: "capacityUtilizationFraction",
        operator: ">=",
        threshold: 0.15,
        unit: "fraction",
        description: "Total allocated demand divided by total available active link capacity across telemetry samples.",
      },
      {
        id: "chc-failed-events",
        label: "No failed scheduled events",
        metric: "failedScheduledEventCount",
        operator: "<=",
        threshold: 0,
        unit: "count",
        description: "Scheduled events must pass live validation.",
      },
      {
        id: "chc-resource-use",
        label: "Keep resource use in bounds",
        metric: "resourceUsageUnits",
        operator: "<=",
        threshold: 800,
        unit: "units",
        description: "Operational budget spent during the crisis; upgrades and maintenance consume budget.",
      },
    ],
    hints: [
      "Open Resources and switch the allocation policy from proportional share to strict priority. Compare the current and tested outcomes before applying.",
      "Under strict priority, emergency and critical traffic are served before navigation, scientific, and general classes on every link.",
      "Strict priority alone protects emergency and critical classes but does not raise total served demand above 15%. Reduce general demand on stations (Resources tab or recommendation) or upgrade capacity to push total served demand above the 17% criterion.",
      "Watch the Boulder demand increase at T+1 h; the deficit gets worse before it gets better.",
      "Use the decision-support panel to test interventions in an isolated copy; only apply changes that actually improve the criteria you care about.",
    ],
    completionDescription:
      "Complete the eight-hour run with all criteria met at run completion.",
    debrief:
      "When demand exceeds capacity, someone must be unserved. Priority allocation turns that into an explicit policy decision: emergency and critical traffic are protected while general traffic absorbs the shortfall. Reducing lower-priority demand or upgrading capacity changes the physical deficit, but both have operational consequences and budget costs.",
    focusRegion: "global",
    requiredCapacityMbps: 200,
    requiredMaintenanceStationIds: [],
  },
];

export function getOperationsChallengeDefinition(
  challengeId: string | null | undefined,
): OperationsChallengeDefinition | null {
  if (challengeId === null || challengeId === undefined) return null;
  return OPERATIONS_CHALLENGE_DEFINITIONS.find((entry) => entry.id === challengeId) ?? null;
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function currentCoverage(state: SimulationState, region: OperationsChallengeDefinition["focusRegion"]): number | null {
  try {
    const result = calculateGeographicCoverage({
      satellites: state.satellites,
      groundStations: state.groundStations,
      links: state.links,
      unixSeconds: state.epochUnixSeconds + state.simulationTimeSeconds,
      options: { region: region ?? "global" },
    });
    return result.selectedCoverageFraction;
  } catch {
    return null;
  }
}

function telemetryForChallenge(state: SimulationState): OperationsTelemetrySample[] {
  const operations = state.operations ?? null;
  if (operations === null) {
    return [buildOperationsTelemetrySample(state, state.simulationTimeSeconds)];
  }
  const sorted = operations.telemetry
    .slice()
    .sort((left, right) => left.atSimSeconds - right.atSimSeconds);
  const now = state.simulationTimeSeconds;
  if (
    !operations.completed &&
    !sorted.some((sample) => Math.abs(sample.atSimSeconds - now) <= EPSILON)
  ) {
    return [...sorted, buildOperationsTelemetrySample(state, now)];
  }
  return sorted;
}

function priorityFraction(
  samples: readonly OperationsTelemetrySample[],
  priority: DemandPriority,
): number | null {
  if (samples.length === 0) return null;
  let served = 0;
  let offered = 0;
  for (const sample of samples) {
    const servedValue = sample.servedByPriorityMbps[priority] ?? 0;
    const unservedValue = sample.unservedByPriorityMbps[priority] ?? 0;
    served += servedValue;
    offered += servedValue + unservedValue;
  }
  if (offered <= EPSILON) return 1;
  return Math.max(0, Math.min(1, served / offered));
}

function completedMaintenanceSummary(state: SimulationState): {
  totalCompleted: number;
  completedTargets: Set<string>;
} {
  const operations = state.operations ?? null;
  if (operations === null) return { totalCompleted: 0, completedTargets: new Set() };
  const completedCompletions = operations.schedule.filter(
    (entry) =>
      entry.status === "completed" &&
      (entry.type === "ground-station-maintenance-completion" ||
        entry.type === "satellite-maintenance-completion") &&
      entry.generatedByEventId !== null,
  );
  const completedTargets = new Set<string>();
  const parentIds = new Set<string>();
  for (const completion of completedCompletions) {
    const parentId = completion.generatedByEventId;
    if (parentId === null) continue;
    parentIds.add(parentId);
    if (completion.type === "ground-station-maintenance-completion") {
      completedTargets.add(completion.targetId);
    }
  }
  return { totalCompleted: parentIds.size, completedTargets };
}

function computeChallengeMetrics(
  state: SimulationState,
  definition: OperationsChallengeDefinition,
  samples: readonly OperationsTelemetrySample[],
  coverageCache: { regional: number | null; global: number | null },
): Record<OperationsChallengeMetricId, number | null> {
  const operations = state.operations ?? null;
  const allocatedSum = sum(samples.map((sample) => sample.allocatedDemandMbps));
  const unservedSum = sum(samples.map((sample) => sample.unservedDemandMbps));
  const offeredSum = allocatedSum + unservedSum;
  const capacitySum = sum(samples.map((sample) => sample.availableLinkCapacityMbps));
  const uptimeSamples =
    samples.length === 0
      ? null
      : samples.filter(
          (sample) => sample.allocatedDemandMbps >= definition.requiredCapacityMbps - EPSILON,
        ).length / samples.length;
  const maintenance = completedMaintenanceSummary(state);
  const requiredMaintenanceCount = definition.requiredMaintenanceStationIds.filter((stationId) =>
    maintenance.completedTargets.has(stationId),
  ).length;

  return {
    meanNetworkAvailabilityFraction: mean(samples.map((sample) => sample.networkAvailabilityFraction)),
    minNetworkAvailabilityFraction:
      samples.length === 0
        ? null
        : Math.min(...samples.map((sample) => sample.networkAvailabilityFraction)),
    demandServedFraction:
      samples.length === 0
        ? null
        : offeredSum <= EPSILON
          ? 1
          : Math.max(0, Math.min(1, allocatedSum / offeredSum)),
    missionUptimeFraction: uptimeSamples,
    regionalCoverageFraction: coverageCache.regional,
    globalCoverageFraction: coverageCache.global,
    emergencyServedFraction: priorityFraction(samples, "emergency"),
    criticalServedFraction: priorityFraction(samples, "critical-infrastructure"),
    generalServedFraction: priorityFraction(samples, "general"),
    maxUnservedDemandMbps:
      samples.length === 0 ? null : Math.max(...samples.map((sample) => sample.unservedDemandMbps)),
    minSatellitePowerFraction:
      samples.length === 0
        ? null
        : Math.min(...samples.map((sample) => sample.minSatellitePowerFraction)),
    completedRequiredMaintenanceCount: requiredMaintenanceCount,
    completedMaintenanceCount: maintenance.totalCompleted,
    failedScheduledEventCount: (operations?.schedule ?? []).filter(
      (entry) => entry.status === "failed",
    ).length,
    operationalSatellitesAtEnd: state.metrics?.operationalSatellites ?? 0,
    capacityUtilizationFraction:
      samples.length === 0 || capacitySum <= EPSILON
        ? null
        : Math.max(0, Math.min(1, allocatedSum / capacitySum)),
    resourceUsageUnits: operations?.budget.spentUnits ?? 0,
  };
}

function formatObserved(metric: OperationsChallengeMetricId, value: number | null): string {
  if (value === null) return "unavailable";
  const fractionMetrics = new Set<OperationsChallengeMetricId>([
    "meanNetworkAvailabilityFraction",
    "minNetworkAvailabilityFraction",
    "demandServedFraction",
    "missionUptimeFraction",
    "regionalCoverageFraction",
    "globalCoverageFraction",
    "emergencyServedFraction",
    "criticalServedFraction",
    "generalServedFraction",
    "minSatellitePowerFraction",
    "capacityUtilizationFraction",
  ]);
  if (fractionMetrics.has(metric)) return `${(value * 100).toFixed(1)}%`;
  if (metric === "maxUnservedDemandMbps") return `${value.toFixed(1)} Mbps`;
  return Number.isInteger(value) ? `${value}` : value.toFixed(2);
}

function evaluateCriterion(
  criterion: OperationsChallengeCriterion,
  observed: number | null,
): OperationsChallengeCriterionResult {
  const met = observed !== null && compareConditionValue(observed, criterion.operator, criterion.threshold);
  const thresholdLabel =
    criterion.unit === "fraction"
      ? `${criterion.operator} ${(criterion.threshold * 100).toFixed(0)}%`
      : `${criterion.operator} ${criterion.threshold} ${criterion.unit}`;
  return {
    criterionId: criterion.id,
    label: criterion.label,
    metric: criterion.metric,
    operator: criterion.operator,
    threshold: criterion.threshold,
    unit: criterion.unit,
    observedValue: observed,
    met,
    explanation: `${criterion.label}: observed ${formatObserved(criterion.metric, observed)}; required ${thresholdLabel}. ${met ? "Met." : "Not met."}`,
  };
}

/** Evaluate a challenge from recorded telemetry and the current simulation state. */
export function evaluateOperationsChallenge(
  state: SimulationState,
  challengeId: string | null | undefined,
): OperationsChallengeEvaluation | null {
  const definition = getOperationsChallengeDefinition(challengeId);
  if (definition === null) return null;
  const samples = telemetryForChallenge(state);
  const coverageCache = {
    regional: currentCoverage(state, definition.focusRegion),
    global: currentCoverage(state, "global"),
  };
  const metrics = computeChallengeMetrics(state, definition, samples, coverageCache);
  const criteria = definition.criteria.map((criterion) =>
    evaluateCriterion(criterion, metrics[criterion.metric]),
  );
  const metCount = criteria.filter((criterion) => criterion.met).length;
  const totalCount = criteria.length;
  const finished = state.operations?.completed === true;
  const completed = finished && metCount === totalCount;
  let summary: string;
  if (completed) {
    summary = `Challenge complete: all ${totalCount} criteria met at T+${state.simulationTimeSeconds.toFixed(0)} s.`;
  } else if (finished) {
    summary = `Challenge not complete: ${metCount}/${totalCount} criteria met at the end of the operational period. ${criteria
      .filter((criterion) => !criterion.met)
      .map((criterion) => criterion.label)
      .join("; ")}`;
  } else {
    summary = `In progress: ${metCount}/${totalCount} criteria currently met across ${samples.length} telemetry sample(s). Criteria are final at run completion.`;
  }
  return {
    challengeId: definition.id,
    title: definition.title,
    evaluatedAtSimSeconds: state.simulationTimeSeconds,
    finished,
    completed,
    criteria,
    metCount,
    totalCount,
    summary,
    debrief: definition.debrief,
  };
}
