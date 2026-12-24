/**
 * Initial mission templates (Phase 11 required templates A–E).
 *
 * Templates define measurable criteria evaluated against real simulation data
 * and telemetry. Users can accept a template and edit its parameters; nothing
 * here marks a mission successful without simulation evidence.
 */

import type { MissionCategory, OperationsMission } from "@/types/operations";
import type { DemandPriority } from "@/types/network";
import type { CoverageRegionId } from "@/types/analysis";
import { OPERATIONS_DEFAULT_MISSION_DURATION_SECONDS } from "@/lib/operations/core/OperationsConfig";

export interface MissionTemplateDefinition {
  id: string;
  name: string;
  letter: "A" | "B" | "C" | "D" | "E";
  category: MissionCategory;
  description: string;
  objectives: string[];
  targetRegion: CoverageRegionId | null;
  requiredCommunicationCapacityMbps: number;
  requiredOperationalSatellites: number;
  requiredOperationalGroundStations: number;
  priority: DemandPriority;
  durationSimSeconds: number;
  resourceBudgetUnits: number;
  successConditions: OperationsMission["successConditions"];
  failureConditions: OperationsMission["failureConditions"];
  notes: string[];
}

export const MISSION_TEMPLATES: readonly MissionTemplateDefinition[] = [
  {
    id: "template-global-communications",
    name: "Global Communications Support",
    letter: "A",
    category: "global-communications",
    description:
      "Maintain communication coverage across designated geographic regions using the operational constellation and ground network.",
    objectives: [
      "Keep a meaningful share of offered communication demand served over the mission window.",
      "Keep operational satellites connected to ground infrastructure.",
      "Maintain geographic coverage across the target region.",
    ],
    targetRegion: "global",
    requiredCommunicationCapacityMbps: 200,
    requiredOperationalSatellites: 8,
    requiredOperationalGroundStations: 4,
    priority: "general",
    durationSimSeconds: 6 * 3_600,
    resourceBudgetUnits: 600,
    successConditions: [
      {
        id: "global-demand-served",
        label: "Most offered demand is served",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.75,
        description: "Allocated demand divided by offered demand over the mission window.",
      },
      {
        id: "global-availability",
        label: "Network availability stays usable",
        metric: "networkAvailabilityFraction",
        operator: ">=",
        threshold: 0.1,
        description: "Average fraction of operational satellites with a ground path.",
      },
      {
        id: "global-coverage",
        label: "Target region coverage",
        metric: "coverageFraction",
        operator: ">=",
        threshold: 0.35,
        description: "Coverage of the target region at evaluation time.",
      },
    ],
    failureConditions: [
      {
        id: "global-failed-events",
        label: "Too many scheduled events fail",
        metric: "failedScheduledEventCount",
        operator: ">",
        threshold: 3,
        description: "Scheduled operations events that failed during the mission window.",
      },
    ],
    notes: [
      "Coverage uses the existing sampled geographic coverage model (15° grid, 10° minimum elevation).",
      "Demand served uses the operations priority allocation results on active links.",
    ],
  },
  {
    id: "template-emergency-response",
    name: "Emergency Response Network",
    letter: "B",
    category: "emergency-response",
    description:
      "Provide reliable emergency communication to a region during an infrastructure disruption. Prioritise emergency traffic and coordinate satellites and ground stations.",
    objectives: [
      "Activate available satellites and keep ground infrastructure supporting the emergency region.",
      "Keep emergency traffic served ahead of lower-priority demand.",
      "Maintain regional coverage.",
    ],
    targetRegion: "africa",
    requiredCommunicationCapacityMbps: 150,
    requiredOperationalSatellites: 4,
    requiredOperationalGroundStations: 2,
    priority: "emergency",
    durationSimSeconds: 4 * 3_600,
    resourceBudgetUnits: 500,
    successConditions: [
      {
        id: "emergency-demand-served",
        label: "Demand served",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.35,
        description: "Allocated demand divided by offered demand over the mission window.",
      },
      {
        id: "emergency-region-coverage",
        label: "Emergency region coverage",
        metric: "coverageFraction",
        operator: ">=",
        threshold: 0.25,
        description: "Operational coverage of the target region.",
      },
      {
        id: "emergency-availability",
        label: "Network availability",
        metric: "networkAvailabilityFraction",
        operator: ">=",
        threshold: 0.1,
        description: "Average fraction of operational satellites with a ground path.",
      },
    ],
    failureConditions: [
      {
        id: "emergency-no-stations",
        label: "Ground stations drop too low",
        metric: "operationalGroundStationCount",
        operator: "<",
        threshold: 1,
        description: "At least one operational ground station is needed for a usable emergency network.",
      },
    ],
    notes: [
      "Route emergency demand by setting the emergency class on the regional ground station or a satellite.",
      "Use the strict priority policy so emergency traffic is served before general traffic.",
    ],
  },
  {
    id: "template-scientific-observation",
    name: "Scientific Observation Campaign",
    letter: "C",
    category: "scientific-observation",
    description:
      "Coordinate satellites and ground infrastructure to support a time-dependent scientific observation campaign.",
    objectives: [
      "Keep science mission demand served during observation windows.",
      "Preserve satellite power reserves while satellites support the campaign.",
      "Cover the observation region.",
    ],
    targetRegion: "polar",
    requiredCommunicationCapacityMbps: 120,
    requiredOperationalSatellites: 4,
    requiredOperationalGroundStations: 2,
    priority: "scientific",
    durationSimSeconds: 8 * 3_600,
    resourceBudgetUnits: 600,
    successConditions: [
      {
        id: "science-coverage",
        label: "Observation region coverage",
        metric: "coverageFraction",
        operator: ">=",
        threshold: 0.15,
        description: "Operational coverage of the observation region at evaluation time.",
      },
      {
        id: "science-uptime",
        label: "Campaign capacity delivered",
        metric: "missionUptimeFraction",
        operator: ">=",
        threshold: 0.5,
        description: "Share of mission samples meeting required served capacity.",
      },
      {
        id: "science-power-reserve",
        label: "Power reserve preserved",
        metric: "minimumSatellitePowerFraction",
        operator: ">=",
        threshold: 0.1,
        description: "Lowest satellite battery fraction during the mission window.",
      },
    ],
    failureConditions: [
      {
        id: "science-power-collapse",
        label: "Satellite power reserve exhausted",
        metric: "minimumSatellitePowerFraction",
        operator: "<",
        threshold: 0.02,
        description: "Operating with a satellite battery almost empty is a campaign failure.",
      },
    ],
    notes: [
      "Observation success depends on visibility windows, satellite availability, and power reserves.",
      "Rotate satellites offline if power reserves fall faster than they can be replenished by the simplified power model.",
    ],
  },
  {
    id: "template-infrastructure-continuity",
    name: "Critical Infrastructure Continuity",
    letter: "D",
    category: "infrastructure-continuity",
    description:
      "Keep essential communication services operational during scheduled maintenance or unexpected infrastructure outages.",
    objectives: [
      "Maintain redundancy and alternate ground paths during maintenance.",
      "Keep critical infrastructure demand served.",
      "Keep network availability high.",
    ],
    targetRegion: "global",
    requiredCommunicationCapacityMbps: 200,
    requiredOperationalSatellites: 6,
    requiredOperationalGroundStations: 4,
    priority: "critical-infrastructure",
    durationSimSeconds: 12 * 3_600,
    resourceBudgetUnits: 800,
    successConditions: [
      {
        id: "continuity-demand-served",
        label: "Critical demand served",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.7,
        description: "Allocated demand divided by offered demand during the continuity window.",
      },
      {
        id: "continuity-network-availability",
        label: "Network availability",
        metric: "networkAvailabilityFraction",
        operator: ">=",
        threshold: 0.1,
        description: "Average fraction of operational satellites with a ground path.",
      },
      {
        id: "continuity-infrastructure",
        label: "Infrastructure availability",
        metric: "infrastructureAvailabilityFraction",
        operator: ">=",
        threshold: 0.75,
        description: "Operational nodes divided by total nodes.",
      },
    ],
    failureConditions: [
      {
        id: "continuity-demand-collapse",
        label: "Demand served collapses",
        metric: "demandServedFraction",
        operator: "<",
        threshold: 0.25,
        description: "Losing most served demand breaks continuity.",
      },
    ],
    notes: [
      "Use maintenance previews before confirming a window on a busy ground station.",
      "Keep an alternate station and an operational satellite path available during each window.",
    ],
  },
  {
    id: "template-resource-constrained",
    name: "Resource-Constrained Operations",
    letter: "E",
    category: "resource-constrained",
    description:
      "Operate the network while respecting strict power, capacity, and infrastructure budget constraints. Decide which services receive limited resources.",
    objectives: [
      "Keep high-priority demand served within a limited budget.",
      "Preserve satellite power reserves across the operational period.",
      "Keep enough infrastructure available to deliver the mission.",
    ],
    targetRegion: "global",
    requiredCommunicationCapacityMbps: 150,
    requiredOperationalSatellites: 5,
    requiredOperationalGroundStations: 3,
    priority: "critical-infrastructure",
    durationSimSeconds: 12 * 3_600,
    resourceBudgetUnits: 350,
    successConditions: [
      {
        id: "constrained-demand-served",
        label: "Demand served",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.55,
        description: "Allocated demand divided by offered demand over the mission window.",
      },
      {
        id: "constrained-power",
        label: "Power reserve preserved",
        metric: "minimumSatellitePowerFraction",
        operator: ">=",
        threshold: 0.12,
        description: "Lowest satellite battery fraction during the mission window.",
      },
      {
        id: "constrained-budget",
        label: "Resource budget respected",
        metric: "resourceUsageUnits",
        operator: "<=",
        threshold: 300,
        description: "Operational budget spent during the mission window.",
      },
    ],
    failureConditions: [
      {
        id: "constrained-no-satellites",
        label: "Not enough operational satellites",
        metric: "operationalSatelliteCount",
        operator: "<",
        threshold: 2,
        description: "The network cannot deliver the mission with fewer than two operational satellites.",
      },
    ],
    notes: [
      "Operational budget and satellite power are separate resources: budget pays for maintenance, upgrades, and maneuvers; power limits how long satellites can operate.",
      "Power reserves recover only when a satellite is offline (no drain); there is no eclipse or recharge model.",
    ],
  },
];

export function getMissionTemplate(templateId: string | null | undefined): MissionTemplateDefinition | null {
  if (templateId === null || templateId === undefined) return null;
  return MISSION_TEMPLATES.find((template) => template.id === templateId) ?? null;
}

/**
 * Build a mission configuration from a template with optional overrides.
 * Deterministic ids derive from the mission id and template id.
 */
export function createMissionFromTemplate(
  templateId: string,
  input: {
    missionId: string;
    startAtSimSeconds: number;
    durationSimSeconds?: number;
    name?: string;
    targetRegion?: CoverageRegionId | null;
    requiredCommunicationCapacityMbps?: number;
    priority?: DemandPriority;
    resourceBudgetUnits?: number;
    assignedSatelliteIds?: string[];
    createdBy?: "template" | "user" | "scenario";
  },
): OperationsMission | null {
  const template = getMissionTemplate(templateId);
  if (template === null) return null;
  return {
    id: input.missionId,
    templateId: template.id,
    name: input.name ?? template.name,
    category: template.category,
    description: template.description,
    objectives: [...template.objectives],
    targetRegion: input.targetRegion === undefined ? template.targetRegion : input.targetRegion,
    requiredCommunicationCapacityMbps:
      input.requiredCommunicationCapacityMbps ?? template.requiredCommunicationCapacityMbps,
    requiredOperationalSatellites: template.requiredOperationalSatellites,
    requiredOperationalGroundStations: template.requiredOperationalGroundStations,
    priority: input.priority ?? template.priority,
    startAtSimSeconds: input.startAtSimSeconds,
    durationSimSeconds: input.durationSimSeconds ?? template.durationSimSeconds ?? OPERATIONS_DEFAULT_MISSION_DURATION_SECONDS,
    resourceBudgetUnits: input.resourceBudgetUnits ?? template.resourceBudgetUnits,
    assignedSatelliteIds: [...(input.assignedSatelliteIds ?? [])],
    successConditions: template.successConditions.map((condition) => ({ ...condition })),
    failureConditions: template.failureConditions.map((condition) => ({ ...condition })),
    createdBy: input.createdBy ?? "template",
  };
}
