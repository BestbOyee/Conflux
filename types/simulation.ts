import type { OrbitalElements, SatelliteDefinition, Satellite, GroundStation, GroundStationChanges } from "./space";
import type { SatelliteChanges } from "@/lib/simulation/space/satellites";
import type { CommunicationLink, DemandAllocationPolicy, DemandPriority, NetworkNodeRef } from "./network";
import type { EnvironmentalEffect } from "./environment";
import type { OperationsMission, OperationsRunState, OperationsScheduledEvent } from "./operations";

/** Identifies a selectable object in the simulation. */
export interface EntitySelection {
  kind: "satellite" | "ground-station" | "communication-link";
  id: string;
}

/**
 * Network and disruption metrics. All values are computed by
 * `lib/simulation/network/networkModel.ts` from the active graph, visibility,
 * capacity allocation, and demand. Coverage and resilience metrics belong to
 * Phase 5. Empty state created before any engine exists keeps `metrics: null`.
 */
export interface SimulationMetrics {
  /** Total satellites in the scenario, including offline ones. */
  totalSatellites: number;
  /** Total ground stations in the scenario, including offline ones. */
  totalGroundStations: number;
  /** Satellites with status `operational` or `degraded`. */
  operationalSatellites: number;
  /** Ground stations with status `operational` or `degraded`. */
  operationalGroundStations: number;
  /** Links with status `active`. */
  activeLinks: number;
  /** Links with status `failed` (manually interrupted while geometrically valid). */
  failedLinks: number;
  /** Active satellite-to-ground links. */
  satelliteGroundLinks: number;
  /** Active satellite-to-satellite links. */
  interSatelliteLinks: number;
  /** Connected components of the graph containing every satellite and station node. */
  connectedComponents: number;
  /** Nodes with no active edge. */
  isolatedNodes: number;
  /** Satellites with no active path to any operational ground station. */
  satellitesWithoutGroundConnection: number;
  /** Operational satellites with an active path to an operational ground station. */
  groundReachableSatellites: number;
  /** Operational ground stations reachable from at least one operational satellite. */
  reachableOperationalGroundStations: number;
  /**
   * Fraction of operational satellite-station pairs that are geometrically
   * visible (above minimum elevation, clear line of sight), in [0, 1].
   */
  averageSatelliteGroundVisibilityFraction: number;
  /** Graph density 2E / (N(N-1)) over all satellite and station nodes, in [0, 1]. */
  networkDensity: number;
  /** Mean degree 2E / N over all satellite and station nodes. */
  averageNodeDegree: number;
  /** Node count of the largest connected component. */
  largestComponentSize: number;
  /** Mean utilization over active links, in [0, 1]. Zero when there are no links. */
  averageLinkUtilization: number;
  /** Sum of capacity over active links. Megabits per second. */
  availableLinkCapacityMbps: number;
  /** Sum of allocated demand over active links. Megabits per second. */
  totalAllocatedDemandMbps: number;
  /** Sum of unserved demand over active links and unconnected demand nodes. Megabits per second. */
  unservedDemandMbps: number;
  /** Active links with unserved demand or offered demand above capacity. */
  overloadedLinkCount: number;
  /** Nodes whose incident offered demand (or explicit demand) exceeds their capacity. */
  overloadedNodeCount: number;
  /** Active links whose effective capacity is reduced by an environmental effect. */
  degradedLinks: number;
  /** Links made temporarily unavailable by interference (not permanent failures). */
  temporarilyUnavailableLinks: number;
}

export type DisruptionKind =
  | "satellite-disabled"
  | "ground-station-disabled"
  | "communication-failure"
  | "power-depleted"
  | "space-weather"
  | "communication-interference"
  | "demand-surge";

/** A disruption that is currently active in the simulation. */
export interface ActiveDisruption {
  id: string;
  kind: DisruptionKind;
  /** Satellite id, ground-station id, or link id, depending on `kind`. */
  targetId: string;
  /** Simulation time (seconds since epoch) at which the disruption started. */
  startedAtSimSeconds: number;
  description?: string;
}

export type SimulationEventSource = "user" | "scenario" | "automatic";

/** One explained indirect consequence of a disruption. */
export interface DisruptionConsequence {
  /** Deterministic id scoped to the causing event. */
  id: string;
  /** Event that caused this consequence. */
  causeEventId: string;
  kind:
    | "satellite-lost-ground-access"
    | "satellite-disconnected"
    | "ground-station-unreachable"
    | "node-isolated"
    | "component-split"
    | "unserved-demand";
  targetKind: "satellite" | "ground-station" | "network";
  targetId: string;
  description: string;
}

/**
 * One chronological event-history entry. `source` distinguishes user or
 * scenario actions from automatically generated events and consequences.
 * Direct effects are immediate state changes; consequences are derived from
 * dependency and graph analysis, not from scripted outcomes.
 */
export interface SimulationEventRecord {
  id: string;
  eventType: SimulationEventType;
  occurredAtSimSeconds: number;
  source: SimulationEventSource;
  targetKind: "satellite" | "ground-station" | "link" | "network";
  targetId: string;
  description: string;
  directEffects: string[];
  consequences: DisruptionConsequence[];
  /** Qualified node keys affected directly or indirectly by this event. */
  affectedNodeKeys: string[];
  /** Link ids removed or affected by this event. */
  affectedLinkIds: string[];
  /** Event that caused an automatically generated event, if any. */
  causedByEventId: string | null;
}

/** One scenario event template with a typed payload. */
export type ScenarioEventDescriptor = {
  [K in SimulationEventType]: {
    type: K;
    payload: SimulationEventPayloads[K];
    description?: string;
  };
}[SimulationEventType];

/** A scenario event scheduled by simulated time or by dependency. */
export interface ScenarioScheduledEvent {
  /** Unique id within the scenario schedule. Deterministic event id uses it. */
  id: string;
  /** Short player-facing label for the scenario timeline. */
  label: string;
  /** Absolute simulated time from t = 0. Required unless `afterEventId` is set. */
  atSimSeconds?: number;
  /** Fire after another scheduled event fires, plus `delaySeconds`. */
  afterEventId?: string;
  /** Delay after `afterEventId` fires. Defaults to 0. Seconds. */
  delaySeconds?: number;
  /** Every listed scheduled event must fire before this one becomes due. */
  dependsOnEventIds?: string[];
  kind: "environment" | "disruption" | "recovery" | "intervention" | "checkpoint";
  explanation?: string;
  event: ScenarioEventDescriptor;
}

/** Mutable-by-replacement runtime tracking for an advanced scenario. */
export interface ScenarioRunState {
  scenarioId: string;
  schedule: ScenarioScheduledEvent[];
  /** Simulated time at which the scenario completes. Seconds from t = 0. */
  durationSimSeconds: number;
  firedScheduleIds: string[];
  skippedScheduleIds: string[];
  completed: boolean;
  completedAtSimSeconds: number | null;
  lowestGroundReachableSatellites: number | null;
  lowestOperationalSatellites: number | null;
  lowestActiveLinks: number | null;
  highestUnservedDemandMbps: number;
  highestOverloadedLinkCount: number;
  highestConnectedComponents: number;
  /** Simulated time of the latest scenario-sourced disruption. */
  lastScenarioDisruptionSimSeconds: number | null;
  /** First simulated time after the latest disruption when metrics returned to baseline. */
  recoveredToBaselineAtSimSeconds: number | null;
  scenarioDisruptionEventIds: string[];
  userInterventionEventIds: string[];
}

/**
 * Complete simulation state at one simulation time.
 *
 * `simulationTimeSeconds` is measured from `epochUnixSeconds`. The absolute
 * simulated time is therefore `epochUnixSeconds + simulationTimeSeconds`.
 */
export interface SimulationState {
  simulationTimeSeconds: number;
  epochUnixSeconds: number;
  /** Simulated seconds per real second. */
  timeAcceleration: number;
  running: boolean;
  scenarioId: string | null;
  satellites: Satellite[];
  groundStations: GroundStation[];
  links: CommunicationLink[];
  activeDisruptions: ActiveDisruption[];
  metrics: SimulationMetrics | null;
  /** Metrics captured when the scenario was initialized/reset. */
  baselineMetrics: SimulationMetrics | null;
  /** Manually failed link ids. They persist until explicitly restored. */
  failedLinkIds: string[];
  /** Explicit node demand overrides keyed by qualified node key (`kind:id`). Mbps. */
  demandByNodeKey: Record<string, number>;
  /** Chronological deterministic event and consequence history. */
  eventHistory: SimulationEventRecord[];
  /** Active simplified environmental effects (space weather, interference, demand surge). */
  environmentalEffects: EnvironmentalEffect[];
  /** Runtime schedule/observation state for advanced scenarios, or null. */
  scenarioRun: ScenarioRunState | null;
  /**
   * Phase 11 operations layer state (scheduled events, missions, demand
   * profiles, telemetry, budget), or null/undefined when inactive. Optional
   * for backward compatibility with existing states and saved data.
   */
  operations?: OperationsRunState | null;
}

/**
 * Timing and identity configuration for a simulation run.
 *
 * This type is environment-agnostic: the space environment adds its own
 * scenario content through the simulation state and scenario definitions.
 */
export interface SimulationConfig {
  /** Identifier of the environment, e.g. `space-infrastructure`. */
  environmentId: string;
  /** Scenario loaded into the run, or null for an empty environment. */
  scenarioId: string | null;
  /** Unix time (seconds) that corresponds to simulation time t = 0. */
  epochUnixSeconds: number;
  /** Duration of one fixed simulation step. Seconds. */
  fixedStepSeconds: number;
  /** Time acceleration applied when the run starts. Simulated seconds per real second. */
  initialSpeedMultiplier: number;
  /** Largest accepted real-time delta between two updates. Seconds. */
  maxRealDeltaSeconds: number;
  /** Upper bound on fixed steps processed in one real-time advance. */
  maxStepsPerAdvance: number;
}

/** Payload of each event type. Events are explicit, typed state changes. */
export interface SimulationEventPayloads {
  SATELLITE_DISABLED: { satelliteId: string; reason?: string };
  SATELLITE_ENABLED: { satelliteId: string };
  SATELLITE_ADDED: { satellite: SatelliteDefinition };
  SATELLITE_MODIFIED: { satelliteId: string; changes: SatelliteChanges };
  SATELLITE_REMOVED: { satelliteId: string };
  GROUND_STATION_DISABLED: { groundStationId: string; reason?: string };
  GROUND_STATION_ENABLED: { groundStationId: string };
  GROUND_STATION_ADDED: { groundStation: GroundStation };
  GROUND_STATION_MODIFIED: { groundStationId: string; changes: GroundStationChanges };
  GROUND_STATION_REMOVED: { groundStationId: string };
  COMMUNICATION_FAILURE: { linkId: string; reason?: string };
  COMMUNICATION_RESTORED: { linkId: string; reason?: string };
  POWER_DEPLETED: { satelliteId: string; reason?: string };
  POWER_RESTORED: { satelliteId: string; powerWh?: number; reason?: string };
  SATELLITE_POWER_CHANGED: { satelliteId: string; powerWh: number };
  ORBIT_MODIFIED: { satelliteId: string; orbit: OrbitalElements };
  DEMAND_CHANGED: { node: NetworkNodeRef; demandMbps: number };
  SPACE_WEATHER_STARTED: {
    effectId: string;
    label: string;
    durationSeconds: number;
    affectedSatelliteIds: string[] | null;
    powerGenerationMultiplier: number;
    powerConsumptionMultiplier: number;
    communicationCapacityMultiplier: number;
    degradeAvailability: boolean;
  };
  SPACE_WEATHER_ENDED: { effectId: string; reason?: string };
  COMMUNICATION_INTERFERENCE_STARTED: {
    effectId: string;
    label: string;
    durationSeconds: number;
    affectedLinkIds: string[];
    affectedGroundStationIds: string[];
    affectedRegions: string[];
    allLinks: boolean;
    capacityMultiplier: number;
    unavailable: boolean;
  };
  COMMUNICATION_INTERFERENCE_ENDED: { effectId: string; reason?: string };
  DEMAND_SURGE_STARTED: {
    effectId: string;
    label: string;
    durationSeconds: number;
    affectedRegions: string[];
    affectedNodeKeys: string[];
    allNodes: boolean;
    demandMultiplier: number;
    addedDemandMbps: number;
  };
  DEMAND_SURGE_ENDED: { effectId: string; reason?: string };
  SCENARIO_COMPLETED: { scenarioId: string };
  OPERATIONS_STARTED: {
    runId: string;
    label: string;
    durationSimSeconds: number;
    budgetTotalUnits: number;
    telemetryIntervalSeconds: number;
    interSatelliteLinksEnabled: boolean;
    allocationPolicy?: DemandAllocationPolicy;
    challengeId?: string | null;
  };
  OPERATIONS_EVENT_SCHEDULED: { event: OperationsScheduledEvent };
  OPERATIONS_EVENT_CANCELLED: { eventId: string };
  OPERATIONS_POLICY_CHANGED: { policy: DemandAllocationPolicy };
  OPERATIONS_DEMAND_CHANGED: {
    node: NetworkNodeRef;
    priority: DemandPriority;
    demandMbps: number;
  };
  OPERATIONS_MISSION_SET: { mission: OperationsMission };
  OPERATIONS_MISSION_REMOVED: { missionId: string };
  OPERATIONS_DURATION_SET: { durationSimSeconds: number };
}

export type SimulationEventType = keyof SimulationEventPayloads;

/**
 * A change request or notification processed by the simulation engine.
 * `id` is caller-assigned so event sequences can be deterministic: identical
 * event sequences with identical ids and times produce identical runs.
 */
export type SimulationEvent = {
  [K in SimulationEventType]: {
    id: string;
    type: K;
    /** Simulation time (seconds since epoch) at which the event occurs. */
    occurredAtSimSeconds: number;
    /** Where the event came from: a user action, a scenario, or the engine itself. */
    source: SimulationEventSource;
    /** Optional operator-readable explanation. */
    description?: string;
    payload: SimulationEventPayloads[K];
  };
}[SimulationEventType];
