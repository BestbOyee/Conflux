import type { OrbitalElements, Satellite, GroundStation, GroundStationChanges } from "./space";
import type { CommunicationLink, NetworkNodeRef } from "./network";

/** Identifies a selectable object in the simulation. */
export interface EntitySelection {
  kind: "satellite" | "ground-station" | "communication-link";
  id: string;
}

/**
 * Phase 3 network metrics. All values are computed by
 * `lib/simulation/network/networkModel.ts` from the active graph and visibility
 * results. Coverage, routing/flow, and resilience metrics belong to Phase 5.
 * Empty state created before any engine exists keeps `metrics: null`.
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
}

export type DisruptionKind =
  | "satellite-disabled"
  | "ground-station-disabled"
  | "communication-failure"
  | "power-depleted";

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
  /** Upper bound on fixed steps processed in one real-time update. */
  maxStepsPerAdvance: number;
}

/** Payload of each event type. Events are explicit, typed state changes. */
export interface SimulationEventPayloads {
  SATELLITE_DISABLED: { satelliteId: string; reason?: string };
  SATELLITE_ENABLED: { satelliteId: string };
  GROUND_STATION_DISABLED: { groundStationId: string; reason?: string };
  GROUND_STATION_ENABLED: { groundStationId: string };
  GROUND_STATION_ADDED: { groundStation: GroundStation };
  GROUND_STATION_MODIFIED: { groundStationId: string; changes: GroundStationChanges };
  GROUND_STATION_REMOVED: { groundStationId: string };
  COMMUNICATION_FAILURE: { linkId: string; reason?: string };
  POWER_DEPLETED: { satelliteId: string };
  ORBIT_MODIFIED: { satelliteId: string; orbit: OrbitalElements };
  DEMAND_CHANGED: { node: NetworkNodeRef; demandMbps: number };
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
    payload: SimulationEventPayloads[K];
  };
}[SimulationEventType];
