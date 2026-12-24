/**
 * Phase 11 operations challenge scenarios.
 *
 * These scenarios reuse the existing AURORA constellation and six simulated
 * ground stations from The Global Ground Network. They add only initial
 * operations setup/data: operations duration, schedules, priority demand
 * profiles, budgets, initial satellite statuses, and mission definitions.
 */

import { createGlobalGroundNetworkScenario } from "./globalGroundNetwork";
import {
  OPERATIONS_SCENARIO_IDS,
} from "@/lib/operations/challenges/operationsChallenges";
import { createScheduledOperationsEvent } from "@/lib/operations/core/OperationsEvent";
import type {
  OperationsEventParameters,
  OperationsEventType,
  OperationsMission,
  OperationsScheduledEvent,
} from "@/types/operations";
import type { ScenarioDefinition } from "@/types/scenarios";

export const OPS_72H_SCENARIO_ID = OPERATIONS_SCENARIO_IDS["ops-72h-communications"];
export const OPS_EMERGENCY_SCENARIO_ID = OPERATIONS_SCENARIO_IDS["ops-emergency-activation"];
export const OPS_MAINTENANCE_SCENARIO_ID = OPERATIONS_SCENARIO_IDS["ops-maintenance-without-blackout"];
export const OPS_CRISIS_SCENARIO_ID = OPERATIONS_SCENARIO_IDS["ops-resource-allocation-crisis"];

export const OPERATIONS_SCENARIO_IDS_LIST: readonly string[] = [
  OPS_72H_SCENARIO_ID,
  OPS_EMERGENCY_SCENARIO_ID,
  OPS_MAINTENANCE_SCENARIO_ID,
  OPS_CRISIS_SCENARIO_ID,
];

const HOUR = 3_600;
const DEMO_SATELLITE_IDS = Array.from({ length: 12 }, (_, index) => `demo-sat-${(index + 1).toString().padStart(2, "0")}`);
const STATION_IDS = ["gs-boulder", "gs-atacama", "gs-svalbard", "gs-nairobi", "gs-tokyo", "gs-alice-springs"];

function scenarioEvent(input: {
  id: string;
  type: OperationsEventType;
  label: string;
  targetKind: "satellite" | "ground-station" | "network";
  targetId: string;
  atSimSeconds: number;
  parameters: OperationsEventParameters;
}): OperationsScheduledEvent {
  const event = createScheduledOperationsEvent({
    id: input.id,
    type: input.type,
    label: input.label,
    targetKind: input.targetKind,
    targetId: input.targetId,
    scheduledAtSimSeconds: input.atSimSeconds,
    source: "scenario",
    generatedByEventId: null,
    parameters: input.parameters as never,
  } as never);
  return {
    ...event,
    validation: {
      valid: true,
      reason: null,
      checkedAtSimSeconds: input.atSimSeconds,
    },
  } as OperationsScheduledEvent;
}

function mission72h(): OperationsMission {
  return {
    id: "mission-72h-communications",
    templateId: "template-global-communications",
    name: "72-Hour Communications Mission",
    category: "global-communications",
    description:
      "Maintain communication service across the global network for three simulated days while managing limited satellite battery energy, station outages, and space weather.",
    objectives: [
      "Serve most offered communication demand across 72 simulated hours.",
      "Deliver at least 100 Mbps allocated demand in most telemetry samples.",
      "Keep satellite batteries above their operational threshold.",
      "Maintain a usable share of operational satellites connected to ground stations.",
    ],
    targetRegion: "global",
    requiredCommunicationCapacityMbps: 100,
    requiredOperationalSatellites: 6,
    requiredOperationalGroundStations: 4,
    priority: "general",
    startAtSimSeconds: 0,
    durationSimSeconds: 72 * HOUR,
    resourceBudgetUnits: 600,
    assignedSatelliteIds: [],
    successConditions: [
      {
        id: "m72-demand",
        label: "Serve most offered demand",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.55,
        description: "Allocated demand divided by offered demand over the mission window.",
      },
      {
        id: "m72-uptime",
        label: "Deliver mission capacity",
        metric: "missionUptimeFraction",
        operator: ">=",
        threshold: 0.75,
        description: "Share of mission-window samples with at least 100 Mbps allocated demand.",
      },
      {
        id: "m72-availability",
        label: "Maintain network availability",
        metric: "networkAvailabilityFraction",
        operator: ">=",
        threshold: 0.15,
        description: "Mean fraction of operational satellites with a ground path.",
      },
      {
        id: "m72-power",
        label: "Preserve satellite power reserves",
        metric: "minimumSatellitePowerFraction",
        operator: ">=",
        threshold: 0.08,
        description: "Lowest satellite battery fraction in the mission window.",
      },
    ],
    failureConditions: [
      {
        id: "m72-failed-events",
        label: "Too many failed scheduled events",
        metric: "failedScheduledEventCount",
        operator: ">",
        threshold: 2,
        description: "Scheduled events that failed live validation during the mission.",
      },
    ],
    createdBy: "scenario",
  };
}

function missionEmergency(): OperationsMission {
  return {
    id: "mission-emergency-network",
    templateId: "template-emergency-response",
    name: "Emergency Response Network",
    category: "emergency-response",
    description:
      "Activate available satellites and protect emergency communication to the African region through Nairobi under limited resources.",
    objectives: [
      "Activate enough offline satellites to restore regional coverage.",
      "Set the allocation policy to protect emergency traffic.",
      "Serve offered communication demand.",
    ],
    targetRegion: "africa",
    requiredCommunicationCapacityMbps: 120,
    requiredOperationalSatellites: 10,
    requiredOperationalGroundStations: 4,
    priority: "emergency",
    startAtSimSeconds: 0,
    durationSimSeconds: 4 * HOUR,
    resourceBudgetUnits: 250,
    assignedSatelliteIds: [],
    successConditions: [
      {
        id: "mem-demand",
        label: "Serve offered regional demand",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.35,
        description: "Allocated demand divided by offered demand over the mission window.",
      },
      {
        id: "mem-coverage",
        label: "Provide regional coverage",
        metric: "coverageFraction",
        operator: ">=",
        threshold: 0.4,
        description: "Operational coverage of the African region at evaluation time.",
      },
      {
        id: "mem-satellites",
        label: "Activate enough satellites",
        metric: "operationalSatelliteCount",
        operator: ">=",
        threshold: 10,
        description: "Operational satellites at evaluation time.",
      },
    ],
    failureConditions: [
      {
        id: "mem-failed-events",
        label: "No failed scheduled events",
        metric: "failedScheduledEventCount",
        operator: ">",
        threshold: 0,
        description: "All scheduled events must pass live validation.",
      },
    ],
    createdBy: "scenario",
  };
}

function missionMaintenance(): OperationsMission {
  return {
    id: "mission-maintenance-continuity",
    templateId: "template-infrastructure-continuity",
    name: "Maintenance Without Blackout",
    category: "infrastructure-continuity",
    description:
      "Complete required ground-station maintenance while keeping network availability and served demand usable across 12 simulated hours.",
    objectives: [
      "Maintain network availability around scheduled station outages and maintenance windows.",
      "Serve most offered communication demand.",
      "Schedule maintenance events that pass live validation.",
    ],
    targetRegion: "global",
    requiredCommunicationCapacityMbps: 150,
    requiredOperationalSatellites: 6,
    requiredOperationalGroundStations: 3,
    priority: "critical-infrastructure",
    startAtSimSeconds: 0,
    durationSimSeconds: 12 * HOUR,
    resourceBudgetUnits: 2000,
    assignedSatelliteIds: [],
    successConditions: [
      {
        id: "mm-demand",
        label: "Keep serving demand",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.28,
        description: "Allocated demand divided by offered demand over the mission window.",
      },
      {
        id: "mm-availability",
        label: "Maintain network availability",
        metric: "networkAvailabilityFraction",
        operator: ">=",
        threshold: 0.15,
        description: "Mean fraction of operational satellites with a ground path.",
      },
    ],
    failureConditions: [
      {
        id: "mm-failed-events",
        label: "No failed scheduled events",
        metric: "failedScheduledEventCount",
        operator: ">",
        threshold: 0,
        description: "All scheduled maintenance events must pass live validation.",
      },
    ],
    createdBy: "scenario",
  };
}

function missionCrisis(): OperationsMission {
  return {
    id: "mission-allocation-crisis",
    templateId: "template-resource-constrained",
    name: "Resource Allocation Crisis",
    category: "resource-constrained",
    description:
      "Operate a capacity-deficient network for eight simulated hours, protecting critical services and keeping resource use in bounds.",
    objectives: [
      "Protect emergency and critical infrastructure traffic under strict priority.",
      "Use available capacity effectively.",
      "Keep operational resource use within budget bounds.",
    ],
    targetRegion: "global",
    requiredCommunicationCapacityMbps: 200,
    requiredOperationalSatellites: 8,
    requiredOperationalGroundStations: 4,
    priority: "critical-infrastructure",
    startAtSimSeconds: 0,
    durationSimSeconds: 8 * HOUR,
    resourceBudgetUnits: 800,
    assignedSatelliteIds: [],
    successConditions: [
      {
        id: "mc-demand",
        label: "Use available capacity effectively",
        metric: "demandServedFraction",
        operator: ">=",
        threshold: 0.17,
        description: "Allocated demand divided by offered demand over the mission window.",
      },
      {
        id: "mc-uptime",
        label: "Deliver required capacity",
        metric: "missionUptimeFraction",
        operator: ">=",
        threshold: 0.5,
        description: "Share of telemetry samples meeting 200 Mbps allocated demand.",
      },
    ],
    failureConditions: [
      {
        id: "mc-failed-events",
        label: "No failed scheduled events",
        metric: "failedScheduledEventCount",
        operator: ">",
        threshold: 0,
        description: "Scheduled events must pass live validation.",
      },
    ],
    createdBy: "scenario",
  };
}

function baseScenario(
  id: string,
  name: string,
  description: string,
  simulationConfigOverrides: ScenarioDefinition["simulationConfigOverrides"],
): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  return {
    ...base,
    id,
    name,
    description,
    simulationConfigOverrides,
  };
}

export function createOperationsScenarioById(scenarioId: string): ScenarioDefinition | null {
  switch (scenarioId) {
    case OPS_72H_SCENARIO_ID: {
      const scenarioBase = baseScenario(
        OPS_72H_SCENARIO_ID,
        "Challenge 1 — The 72-Hour Communications Mission",
        "Operate the global network for 72 simulated hours with limited satellite battery energy, a Tokyo demand increase, a Boulder outage, and space weather.",
        { fixedStepSeconds: 60 },
      );
      return {
        ...scenarioBase,
        // Challenge 1 uses a slightly stronger 180 W generation rate so the
        // mission is feasible when the operator manages storm-affected satellites.
        satellites: scenarioBase.satellites.map((satellite) => ({
          ...satellite,
          powerGenerationRateWatts: 180,
        })),
        operationsChallengeId: "ops-72h-communications",
        operationsSetup: {
          durationSimSeconds: 72 * HOUR,
          allocationPolicy: "priority",
          budgetTotalUnits: 600,
          telemetryIntervalSeconds: HOUR,
          challengeId: "ops-72h-communications",
          missions: [mission72h()],
          schedule: [
            scenarioEvent({
              id: "ops72-demand-tokyo",
              type: "increased-communication-demand",
              label: "Tokyo general demand rises to 360 Mbps",
              targetKind: "ground-station",
              targetId: "gs-tokyo",
              atSimSeconds: 12 * HOUR,
              parameters: {
                node: { kind: "ground-station", id: "gs-tokyo" },
                priority: "general",
                demandMbps: 360,
              },
            }),
            scenarioEvent({
              id: "ops72-outage-boulder",
              type: "ground-station-outage",
              label: "Boulder ground-station outage",
              targetKind: "ground-station",
              targetId: "gs-boulder",
              atSimSeconds: 24 * HOUR,
              parameters: { reason: "Regional power interruption (scenario)." },
            }),
            scenarioEvent({
              id: "ops72-restore-boulder",
              type: "ground-station-restoration",
              label: "Boulder ground-station restoration",
              targetKind: "ground-station",
              targetId: "gs-boulder",
              atSimSeconds: 30 * HOUR,
              parameters: {},
            }),
            scenarioEvent({
              id: "ops72-weather",
              type: "space-weather",
              label: "Six-hour solar storm",
              targetKind: "network",
              targetId: "network",
              atSimSeconds: 36 * HOUR,
              parameters: {
                durationSeconds: 6 * HOUR,
                affectedSatelliteIds: DEMO_SATELLITE_IDS.slice(0, 6),
                powerGenerationMultiplier: 0.4,
                powerConsumptionMultiplier: 1.4,
                communicationCapacityMultiplier: 0.7,
                degradeAvailability: true,
                label: "72-hour mission solar storm",
              },
            }),
          ],
        },
      };
    }
    case OPS_EMERGENCY_SCENARIO_ID:
      return {
        ...baseScenario(
          OPS_EMERGENCY_SCENARIO_ID,
          "Challenge 2 — Emergency Network Activation",
          "A regional emergency requires immediate communication coverage: activate offline satellites, protect emergency traffic on Nairobi, and manage a limited budget.",
          { fixedStepSeconds: 30 },
        ),
        operationsChallengeId: "ops-emergency-activation",
        initialSatelliteStatusBySatelliteId: {
          "demo-sat-07": "offline",
          "demo-sat-08": "offline",
          "demo-sat-09": "offline",
          "demo-sat-10": "offline",
          "demo-sat-11": "offline",
          "demo-sat-12": "offline",
        },
        operationsSetup: {
          durationSimSeconds: 4 * HOUR,
          allocationPolicy: "proportional",
          budgetTotalUnits: 250,
          telemetryIntervalSeconds: 300,
          challengeId: "ops-emergency-activation",
          demandByNodeKeyByPriority: {
            "ground-station:gs-nairobi": {
              emergency: 400,
              "critical-infrastructure": 200,
              general: 200,
            },
          },
          missions: [missionEmergency()],
          schedule: [
            scenarioEvent({
              id: "opsem-outage-tokyo",
              type: "ground-station-outage",
              label: "Tokyo ground-station outage",
              targetKind: "ground-station",
              targetId: "gs-tokyo",
              atSimSeconds: 1 * HOUR,
              parameters: { reason: "Earthquake damage (scenario)." },
            }),
            scenarioEvent({
              id: "opsem-restore-tokyo",
              type: "ground-station-restoration",
              label: "Tokyo ground-station restoration",
              targetKind: "ground-station",
              targetId: "gs-tokyo",
              atSimSeconds: 2.5 * HOUR,
              parameters: {},
            }),
            scenarioEvent({
              id: "opsem-demand-nairobi",
              type: "increased-communication-demand",
              label: "Nairobi emergency demand rises to 520 Mbps",
              targetKind: "ground-station",
              targetId: "gs-nairobi",
              atSimSeconds: 1 * HOUR,
              parameters: {
                node: { kind: "ground-station", id: "gs-nairobi" },
                priority: "emergency",
                demandMbps: 520,
              },
            }),
          ],
        },
      };
    case OPS_MAINTENANCE_SCENARIO_ID:
      return {
        ...baseScenario(
          OPS_MAINTENANCE_SCENARIO_ID,
          "Challenge 3 — Maintenance Without Blackout",
          "Schedule required maintenance on Boulder, Svalbard, and Tokyo ground stations around an outage and visibility windows while preserving network availability.",
          { fixedStepSeconds: 60 },
        ),
        operationsChallengeId: "ops-maintenance-without-blackout",
        operationsSetup: {
          durationSimSeconds: 12 * HOUR,
          allocationPolicy: "priority",
          budgetTotalUnits: 2000,
          telemetryIntervalSeconds: 600,
          challengeId: "ops-maintenance-without-blackout",
          demandByNodeKeyByPriority: Object.fromEntries(
            STATION_IDS.map((stationId) => [
              `ground-station:${stationId}`,
              { general: 250 },
            ]),
          ),
          missions: [missionMaintenance()],
          schedule: [
            scenarioEvent({
              id: "opsm-outage-svalbard",
              type: "ground-station-outage",
              label: "Svalbard ground-station outage",
              targetKind: "ground-station",
              targetId: "gs-svalbard",
              atSimSeconds: 2 * HOUR,
              parameters: { reason: "Power feed fault (scenario)." },
            }),
            scenarioEvent({
              id: "opsm-restore-svalbard",
              type: "ground-station-restoration",
              label: "Svalbard ground-station restoration",
              targetKind: "ground-station",
              targetId: "gs-svalbard",
              atSimSeconds: 4 * HOUR,
              parameters: {},
            }),
          ],
        },
      };
    case OPS_CRISIS_SCENARIO_ID: {
      const heavyProfile = {
        emergency: 300,
        "critical-infrastructure": 250,
        "navigation-timing": 150,
        scientific: 150,
        general: 400,
      };
      const demandByNodeKeyByPriority = Object.fromEntries(
        STATION_IDS.map((stationId) => [
          `ground-station:${stationId}`,
          { ...heavyProfile },
        ]),
      );
      return {
        ...baseScenario(
          OPS_CRISIS_SCENARIO_ID,
          "Challenge 4 — The Resource Allocation Crisis",
          "Demand exceeds capacity across all ground stations. Prioritise critical services, reroute traffic, and decide which lower-priority services can tolerate degradation.",
          { fixedStepSeconds: 30 },
        ),
        operationsChallengeId: "ops-resource-allocation-crisis",
        operationsSetup: {
          durationSimSeconds: 8 * HOUR,
          allocationPolicy: "proportional",
          budgetTotalUnits: 2000,
          telemetryIntervalSeconds: 300,
          challengeId: "ops-resource-allocation-crisis",
          demandByNodeKeyByPriority,
          missions: [missionCrisis()],
          schedule: [
            scenarioEvent({
              id: "opsc-demand-boulder",
              type: "increased-communication-demand",
              label: "Boulder general demand rises to 800 Mbps",
              targetKind: "ground-station",
              targetId: "gs-boulder",
              atSimSeconds: 1 * HOUR,
              parameters: {
                node: { kind: "ground-station", id: "gs-boulder" },
                priority: "general",
                demandMbps: 800,
              },
            }),
          ],
        },
      };
    }
    default:
      return null;
  }
}
