/**
 * Predefined Phase 4 disruption experiments.
 *
 * These use the same scenario definition and event system as the other
 * scenarios. Outcomes are never scripted: every effect comes from the event,
 * visibility, network, power, and demand models. Each experiment supplies an
 * introduction, initial conditions, objective, completion criteria, and a short
 * concept summary for the interface.
 */

import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import { applyGroundStationChanges } from "@/lib/simulation/space/groundStations";
import type { ScenarioDefinition } from "@/types/scenarios";
import type { GroundStation } from "@/types/space";
import { createGlobalGroundNetworkScenario } from "./globalGroundNetwork";

export const MISSING_SATELLITE_EXPERIMENT_ID = "experiment-missing-satellite";
export const GROUND_BLACKOUT_EXPERIMENT_ID = "experiment-ground-blackout";
export const CAPACITY_CRISIS_EXPERIMENT_ID = "experiment-capacity-crisis";

export const CAPACITY_CRISIS_STATION_CAPACITY_MBPS = 400;
export const CAPACITY_CRISIS_INITIAL_DEMAND_MBPS = 200;

function withStationCapacity(
  stations: readonly GroundStation[],
  capacityMbps: number,
): GroundStation[] {
  return stations.map((station) =>
    applyGroundStationChanges(station, { communicationCapacityMbps: capacityMbps }),
  );
}

/** Experiment A: lose one satellite and observe redundancy and alternative paths. */
export function createMissingSatelliteExperiment(): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  return {
    ...base,
    id: MISSING_SATELLITE_EXPERIMENT_ID,
    name: "Experiment A — The Missing Satellite",
    description:
      "A functioning 12-satellite constellation with six regional ground stations and active " +
      "satellite-to-ground and inter-satellite links. Disable one satellite and observe how " +
      "the network reroutes or loses connectivity.",
    objective:
      "Disable a satellite, identify the links and paths it loses, and determine whether the remaining infrastructure stays connected.",
    completionCriteria: [
      "Disable at least one satellite with a disruption event.",
      "Identify the active links removed by that failure.",
      "Find whether another active path exists for affected satellites, or confirm that none exists.",
      "Restore the satellite and compare the network before and after.",
    ],
    concepts:
      "Redundancy and node loss: a failed satellite is removed from the graph, but disconnected surviving nodes remain operational. Alternate paths come from the actual active graph, not from a script.",
    investigationQuestions: [
      "Which satellite failure removes the most active links?",
      "Does the network split into more connected components?",
      "Do surviving satellites keep a ground path after the failure?",
      "How does restoration at a later orbital position change the links that return?",
    ],
  };
}

/** Experiment B: disable ground stations and observe geographic dependencies. */
export function createGroundBlackoutExperiment(): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  return {
    ...base,
    id: GROUND_BLACKOUT_EXPERIMENT_ID,
    name: "Experiment B — The Ground Network Blackout",
    description:
      "A geographically distributed set of six ground stations supports a 12-satellite " +
      "constellation. Disable one or more stations and observe which satellites lose ground access.",
    objective:
      "Shut down one or more ground stations and determine which satellites lose ground access, which paths remain, and whether other stations can support the network.",
    completionCriteria: [
      "Disable at least one ground station with a disruption event.",
      "Identify every satellite that loses its path to an operational ground station.",
      "Check whether an alternative station still provides a path for any affected satellite.",
      "Restore the station and verify that links return only where visibility permits.",
    ],
    concepts:
      "Geographic distribution and dependency: station outage removes direct satellite-ground links and can isolate network regions. Satellites that lose their only ground path stay operational but become ground-unreachable consequences.",
    investigationQuestions: [
      "Which station outage disconnects the most satellites from the ground?",
      "Does an inter-satellite relay path preserve any ground access?",
      "Which ground station is structurally most important in the current graph?",
      "Does restoring the station recreate the same links immediately?",
    ],
  };
}

/** Experiment C: raise node demand and observe local capacity overload. */
export function createCapacityCrisisExperiment(): ScenarioDefinition {
  const base = createGlobalGroundNetworkScenario();
  const stations = withStationCapacity(base.groundStations, CAPACITY_CRISIS_STATION_CAPACITY_MBPS);
  // Assign initial demand to the satellites that have active links at t = 0 so
  // the initial state starts with demand and no unserved demand. Users can
  // increase demand on any node from the disruption controls.
  const initiallyConnectedSatelliteIds = [
    "demo-sat-05",
    "demo-sat-07",
    "demo-sat-10",
    "demo-sat-12",
  ];
  const initialDemandByNodeKey: Record<string, number> = {};
  for (const satelliteId of initiallyConnectedSatelliteIds) {
    initialDemandByNodeKey[nodeKey({ kind: "satellite", id: satelliteId })] =
      CAPACITY_CRISIS_INITIAL_DEMAND_MBPS;
  }

  return {
    ...base,
    groundStations: stations,
    id: CAPACITY_CRISIS_EXPERIMENT_ID,
    name: "Experiment C — The Capacity Crisis",
    description:
      "Operational satellites and ground stations with reduced 400 Mbps station capacity and an existing " +
      "200 Mbps demand assignment on each node. Increase demand and observe overloaded resources and unserved demand.",
    objective:
      "Increase communication demand above available capacity on a node or link, identify overloaded resources, and observe how unserved demand changes.",
    completionCriteria: [
      "Increase demand on a satellite or ground station so unserved demand becomes greater than zero.",
      "Identify at least one overloaded link or node.",
      "Reduce demand or move it to a less constrained node and observe unserved demand fall.",
      "Compare available link capacity and unserved demand with the baseline.",
    ],
    concepts:
      "Resource constraints and bottlenecks: offered demand is allocated locally on each active link up to link and endpoint capacity. High demand causes unserved demand; it does not automatically fail unrelated links or nodes in this phase.",
    investigationQuestions: [
      "Which node reaches overload first when demand rises?",
      "How much unserved demand appears on each active link?",
      "Does a link with spare capacity still carry unserved demand because an endpoint is full?",
      "Can lowering demand on another node restore service?",
    ],
    initialDemandByNodeKey,
  };
}
