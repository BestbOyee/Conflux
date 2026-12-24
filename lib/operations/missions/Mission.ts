/**
 * Mission definition validation and builders. Pure TypeScript.
 */

import { COVERAGE_REGION_IDS } from "@/lib/simulation/analysis/resilience";
import { DEMAND_PRIORITY_ORDER } from "@/lib/operations/core/OperationsConfig";
import type { CoverageRegionId } from "@/types/analysis";
import type {
  MissionCategory,
  MissionCondition,
  MissionConditionOperator,
  MissionMetricId,
  OperationsMission,
} from "@/types/operations";
import type { DemandPriority } from "@/types/network";

export const MISSION_CATEGORIES: readonly MissionCategory[] = [
  "global-communications",
  "emergency-response",
  "scientific-observation",
  "infrastructure-continuity",
  "resource-constrained",
];

export const MISSION_CATEGORY_LABELS: Record<MissionCategory, string> = {
  "global-communications": "Global communications support",
  "emergency-response": "Emergency response network",
  "scientific-observation": "Scientific observation campaign",
  "infrastructure-continuity": "Critical infrastructure continuity",
  "resource-constrained": "Resource-constrained operations",
};

export const MISSION_METRIC_IDS: readonly MissionMetricId[] = [
  "coverageFraction",
  "demandServedFraction",
  "missionUptimeFraction",
  "networkAvailabilityFraction",
  "infrastructureAvailabilityFraction",
  "minimumSatellitePowerFraction",
  "averageUnservedDemandMbps",
  "resourceUsageUnits",
  "failedScheduledEventCount",
  "operationalSatelliteCount",
  "operationalGroundStationCount",
];

export const MISSION_METRIC_METADATA: Record<
  MissionMetricId,
  { label: string; unit: string; description: string }
> = {
  coverageFraction: {
    label: "Geographic coverage",
    unit: "fraction",
    description:
      "Fraction of sampled points in the mission's target region covered by the operational network at evaluation time.",
  },
  demandServedFraction: {
    label: "Demand served",
    unit: "fraction",
    description:
      "Allocated communication demand divided by offered demand across the mission window (allocated / (allocated + unserved)).",
  },
  missionUptimeFraction: {
    label: "Mission uptime",
    unit: "fraction",
    description:
      "Fraction of mission-window telemetry samples in which allocated demand met the mission's required communication capacity.",
  },
  networkAvailabilityFraction: {
    label: "Network availability",
    unit: "fraction",
    description:
      "Average fraction of operational satellites that could reach an operational ground station during the mission window.",
  },
  infrastructureAvailabilityFraction: {
    label: "Infrastructure availability",
    unit: "fraction",
    description:
      "Average fraction of operational nodes (satellites plus ground stations) across telemetry samples in the mission window.",
  },
  minimumSatellitePowerFraction: {
    label: "Minimum satellite power reserve",
    unit: "fraction",
    description:
      "Lowest satellite battery fraction (current / capacity) observed in the mission window.",
  },
  averageUnservedDemandMbps: {
    label: "Average unserved demand",
    unit: "Mbps",
    description: "Average unserved demand across mission-window telemetry samples.",
  },
  resourceUsageUnits: {
    label: "Resource usage",
    unit: "units",
    description:
      "Operational budget spent during the mission window. Illustrative relative units.",
  },
  failedScheduledEventCount: {
    label: "Failed scheduled events",
    unit: "count",
    description:
      "Scheduled operations events that failed during the mission window (including scenario and user events).",
  },
  operationalSatelliteCount: {
    label: "Operational satellites",
    unit: "count",
    description:
      "Operational assigned satellites at evaluation time (all operational satellites when none are assigned).",
  },
  operationalGroundStationCount: {
    label: "Operational ground stations",
    unit: "count",
    description: "Operational ground stations at evaluation time.",
  },
};

export const MISSION_CONDITION_OPERATORS: readonly MissionConditionOperator[] = [">=", "<=", ">", "<"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isValidRegion(value: unknown): value is CoverageRegionId {
  return typeof value === "string" && (COVERAGE_REGION_IDS as readonly string[]).includes(value);
}

export function validateMissionCondition(
  value: unknown,
): { valid: true; condition: MissionCondition } | { valid: false; reason: string } {
  if (!isRecord(value)) return { valid: false, reason: "Mission condition must be an object." };
  if (!isNonEmptyString(value.id)) return { valid: false, reason: "Mission condition requires an id." };
  if (!isNonEmptyString(value.label)) return { valid: false, reason: "Mission condition requires a label." };
  if (typeof value.metric !== "string" || !(MISSION_METRIC_IDS as readonly string[]).includes(value.metric)) {
    return { valid: false, reason: `Unknown mission metric "${String(value.metric)}".` };
  }
  if (typeof value.operator !== "string" || !(MISSION_CONDITION_OPERATORS as readonly string[]).includes(value.operator)) {
    return { valid: false, reason: `Unknown mission condition operator "${String(value.operator)}".` };
  }
  if (typeof value.threshold !== "number" || !Number.isFinite(value.threshold)) {
    return { valid: false, reason: "Mission condition threshold must be a finite number." };
  }
  if (value.description !== undefined && typeof value.description !== "string") {
    return { valid: false, reason: "Mission condition description must be a string." };
  }
  const condition: MissionCondition = {
    id: value.id,
    label: value.label,
    metric: value.metric as MissionMetricId,
    operator: value.operator as MissionConditionOperator,
    threshold: value.threshold,
  };
  if (value.description !== undefined) condition.description = value.description;
  return { valid: true, condition };
}

export function validateMissionDefinition(
  value: unknown,
): { valid: true; mission: OperationsMission } | { valid: false; reason: string } {
  if (!isRecord(value)) return { valid: false, reason: "Mission must be an object." };
  if (!isNonEmptyString(value.id)) return { valid: false, reason: "Mission requires a non-empty id." };
  if (!isNonEmptyString(value.name)) return { valid: false, reason: "Mission requires a non-empty name." };
  if (typeof value.category !== "string" || !(MISSION_CATEGORIES as readonly string[]).includes(value.category)) {
    return { valid: false, reason: `Unknown mission category "${String(value.category)}".` };
  }
  if (typeof value.description !== "string") return { valid: false, reason: "Mission description must be a string." };
  if (!isStringList(value.objectives)) return { valid: false, reason: "Mission objectives must be a list of strings." };
  if (value.targetRegion !== null && value.targetRegion !== undefined && !isValidRegion(value.targetRegion)) {
    return { valid: false, reason: `Unknown target region "${String(value.targetRegion)}".` };
  }
  if (!isFiniteNonNegative(value.requiredCommunicationCapacityMbps)) {
    return { valid: false, reason: "requiredCommunicationCapacityMbps must be zero or greater." };
  }
  if (!isNonNegativeInteger(value.requiredOperationalSatellites)) {
    return { valid: false, reason: "requiredOperationalSatellites must be a non-negative integer." };
  }
  if (!isNonNegativeInteger(value.requiredOperationalGroundStations)) {
    return { valid: false, reason: "requiredOperationalGroundStations must be a non-negative integer." };
  }
  if (typeof value.priority !== "string" || !(DEMAND_PRIORITY_ORDER as readonly string[]).includes(value.priority)) {
    return { valid: false, reason: "Mission priority must be a valid demand priority." };
  }
  if (!isFiniteNonNegative(value.startAtSimSeconds)) {
    return { valid: false, reason: "startAtSimSeconds must be zero or greater." };
  }
  if (!isFinitePositive(value.durationSimSeconds)) {
    return { valid: false, reason: "durationSimSeconds must be greater than zero." };
  }
  if (!isFiniteNonNegative(value.resourceBudgetUnits)) {
    return { valid: false, reason: "resourceBudgetUnits must be zero or greater." };
  }
  if (!isStringList(value.assignedSatelliteIds)) {
    return { valid: false, reason: "assignedSatelliteIds must be a list of satellite ids." };
  }
  if (!Array.isArray(value.successConditions) || !Array.isArray(value.failureConditions)) {
    return { valid: false, reason: "Mission requires successConditions and failureConditions arrays." };
  }
  if (value.createdBy !== "template" && value.createdBy !== "user" && value.createdBy !== "scenario") {
    return { valid: false, reason: "createdBy must be template, user, or scenario." };
  }
  const successConditions: MissionCondition[] = [];
  for (const entry of value.successConditions) {
    const parsed = validateMissionCondition(entry);
    if (!parsed.valid) return { valid: false, reason: `Success condition: ${parsed.reason}` };
    successConditions.push(parsed.condition);
  }
  const failureConditions: MissionCondition[] = [];
  for (const entry of value.failureConditions) {
    const parsed = validateMissionCondition(entry);
    if (!parsed.valid) return { valid: false, reason: `Failure condition: ${parsed.reason}` };
    failureConditions.push(parsed.condition);
  }
  const conditionIds = new Set<string>();
  for (const condition of [...successConditions, ...failureConditions]) {
    if (conditionIds.has(condition.id)) {
      return { valid: false, reason: `Duplicate mission condition id "${condition.id}".` };
    }
    conditionIds.add(condition.id);
  }
  const assignedSatelliteIds = [...new Set(value.assignedSatelliteIds)];
  const mission: OperationsMission = {
    id: value.id,
    templateId: typeof value.templateId === "string" ? value.templateId : null,
    name: value.name.trim(),
    category: value.category as MissionCategory,
    description: value.description,
    objectives: [...value.objectives],
    targetRegion: (value.targetRegion ?? null) as CoverageRegionId | null,
    requiredCommunicationCapacityMbps: value.requiredCommunicationCapacityMbps,
    requiredOperationalSatellites: value.requiredOperationalSatellites,
    requiredOperationalGroundStations: value.requiredOperationalGroundStations,
    priority: value.priority as DemandPriority,
    startAtSimSeconds: value.startAtSimSeconds,
    durationSimSeconds: value.durationSimSeconds,
    resourceBudgetUnits: value.resourceBudgetUnits,
    assignedSatelliteIds,
    successConditions,
    failureConditions,
    createdBy: value.createdBy,
  };
  return { valid: true, mission };
}

export function compareConditionValue(
  observed: number,
  operator: MissionConditionOperator,
  threshold: number,
): boolean {
  const epsilon = 1e-9;
  switch (operator) {
    case ">=":
      return observed >= threshold - epsilon;
    case "<=":
      return observed <= threshold + epsilon;
    case ">":
      return observed > threshold + epsilon;
    case "<":
      return observed < threshold - epsilon;
  }
}

export function describeCondition(
  condition: Pick<MissionCondition, "label" | "metric" | "operator" | "threshold">,
): string {
  const metadata = MISSION_METRIC_METADATA[condition.metric];
  return `${condition.label}: ${metadata.label} ${condition.operator} ${condition.threshold}${metadata.unit === "fraction" ? ` (${(condition.threshold * 100).toFixed(0)}%)` : ` ${metadata.unit}`}`;
}
