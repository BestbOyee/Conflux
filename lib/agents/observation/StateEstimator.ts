/**
 * Maintains each agent's internal estimate of its relevant environment from
 * the shared observation. Estimates are deterministic and contain only
 * observed engine values.
 */

import type {
  Agent,
  AgentEnvironmentEstimate,
  AgentObservation,
  AgentTask,
} from "@/types/agents";

export function estimateEnvironmentForAgent(
  agent: Agent,
  observation: AgentObservation,
  tasks: readonly AgentTask[],
): AgentEnvironmentEstimate {
  const estimate: AgentEnvironmentEstimate = {
    satellite: null,
    station: null,
    network: null,
    mission: null,
    sustainability: null,
  };
  if (agent.type === "satellite-operations" || agent.assignment.kind === "satellite") {
    const satellite = observation.satellites.find((entry) => entry.id === agent.assignment.id) ?? null;
    if (satellite !== null) {
      estimate.satellite = {
        id: satellite.id,
        name: satellite.name,
        status: satellite.status,
        powerFraction: satellite.powerFraction,
        currentPowerWh: satellite.currentPowerWh,
        capacityMbps: satellite.capacityMbps,
      };
    }
  }
  if (agent.type === "ground-station-operations" || agent.assignment.kind === "ground-station") {
    const station = observation.groundStations.find((entry) => entry.id === agent.assignment.id) ?? null;
    if (station !== null) {
      estimate.station = {
        id: station.id,
        name: station.name,
        status: station.status,
        activeLinkIds: [...station.activeLinkIds],
        connectedSatelliteCount: station.connectedSatelliteCount,
        capacityMbps: station.capacityMbps,
        allocatedDemandMbps: station.allocatedDemandMbps,
        offeredDemandMbps: station.offeredDemandMbps,
        unservedDemandMbps: station.unservedDemandMbps,
        overloadedLinkCount: station.overloadedLinkCount,
      };
    }
  }
  if (
    agent.type === "network-coordination" ||
    agent.type === "mission-management" ||
    agent.type === "infrastructure-recovery" ||
    agent.type === "satellite-operations" ||
    agent.type === "ground-station-operations"
  ) {
    estimate.network = {
      operationalSatellites: observation.connectivity.operationalSatellites,
      totalSatellites: observation.connectivity.totalSatellites,
      operationalGroundStations: observation.connectivity.operationalGroundStations,
      totalGroundStations: observation.connectivity.totalGroundStations,
      activeLinks: observation.connectivity.activeLinks,
      disconnectedSatelliteIds: [...observation.connectivity.disconnectedSatelliteIds],
      overloadedLinkIds: [...observation.connectivity.overloadedLinkIds],
      unservedDemandMbps: observation.connectivity.unservedDemandMbps,
      offeredDemandMbps: observation.connectivity.offeredDemandMbps,
      allocatedDemandMbps: observation.connectivity.allocatedDemandMbps,
      networkAvailabilityFraction: observation.connectivity.networkAvailabilityFraction,
      minimumPowerFraction: observation.connectivity.minimumPowerFraction,
    };
  }
  if (agent.type === "mission-management") {
    const completed = tasks.filter((task) => task.status === "completed").length;
    const failed = tasks.filter((task) => task.status === "failed").length;
    const now = observation.simTimeSeconds;
    estimate.mission = {
      totalTasks: tasks.length,
      completedTasks: completed,
      failedTasks: failed,
      availableTasks: tasks.filter((task) => task.status === "available" || task.status === "pending").length,
      blockedTasks: tasks.filter((task) => task.status === "blocked").length,
      overdueTasks: tasks.filter(
        (task) =>
          task.deadlineSimSeconds !== null &&
          now > task.deadlineSimSeconds &&
          task.status !== "completed" &&
          task.status !== "failed" &&
          task.status !== "cancelled",
      ).length,
    };
  }
  if (agent.type === "sustainability-monitoring") {
    if (observation.sustainability !== null) {
      estimate.sustainability = { ...observation.sustainability };
    } else {
      estimate.sustainability = {
        objectCount: 0,
        densestRegion: null,
        maxDensityPerMillionKm3: 0,
        conjunctionCount: null,
        screeningAvailable: false,
        note: "No sustainability observation supplied. The agent does not invent orbital population or conjunction data.",
      };
    }
  }
  return estimate;
}

export function observationSummaryForAgent(agent: Agent, estimate: AgentEnvironmentEstimate, observation: AgentObservation): string {
  if (estimate.satellite !== null) {
    return `${estimate.satellite.name}: status ${estimate.satellite.status}, power ${(estimate.satellite.powerFraction * 100).toFixed(1)}%, capacity ${estimate.satellite.capacityMbps.toFixed(0)} Mbps.`;
  }
  if (estimate.station !== null) {
    return `${estimate.station.name}: status ${estimate.station.status}, ${estimate.station.connectedSatelliteCount} connected satellite(s), unserved demand ${estimate.station.unservedDemandMbps.toFixed(1)} Mbps.`;
  }
  if (estimate.sustainability !== null) {
    return `${estimate.sustainability.objectCount} modeled orbital objects, densest region ${estimate.sustainability.densestRegion ?? "unavailable"}, conjunction screening ${estimate.sustainability.screeningAvailable ? "available" : "not available"}.`;
  }
  if (estimate.mission !== null) {
    return `${estimate.mission.completedTasks}/${estimate.mission.totalTasks} tasks completed, ${estimate.mission.availableTasks} available, ${estimate.mission.blockedTasks} blocked, ${estimate.mission.overdueTasks} overdue.`;
  }
  const network = estimate.network;
  if (network !== null) {
    return `Network: ${network.operationalSatellites}/${network.totalSatellites} satellites operational, ${network.operationalGroundStations}/${network.totalGroundStations} stations operational, ${network.disconnectedSatelliteIds.length} disconnected satellite(s), ${network.overloadedLinkIds.length} overloaded link(s), ${network.unservedDemandMbps.toFixed(1)} Mbps unserved.`;
  }
  return `Observed simulation at T+${observation.simTimeSeconds.toFixed(1)} s.`;
}

export function relevantObservationsForAgent(agent: Agent, estimate: AgentEnvironmentEstimate, observation: AgentObservation): string[] {
  const lines: string[] = [];
  if (estimate.satellite !== null) {
    lines.push(`Satellite ${estimate.satellite.id} status ${estimate.satellite.status}`);
    lines.push(`Power fraction ${estimate.satellite.powerFraction.toFixed(3)}`);
    lines.push(`Power reserve ${estimate.satellite.currentPowerWh.toFixed(1)} Wh`);
  }
  if (estimate.station !== null) {
    lines.push(`Station ${estimate.station.id} status ${estimate.station.status}`);
    lines.push(`Offered demand ${estimate.station.offeredDemandMbps.toFixed(1)} Mbps`);
    lines.push(`Unserved demand ${estimate.station.unservedDemandMbps.toFixed(1)} Mbps`);
    lines.push(`Connected satellites ${estimate.station.connectedSatelliteCount}`);
  }
  if (estimate.network !== null && (agent.type === "network-coordination" || agent.type === "infrastructure-recovery" || agent.type === "mission-management")) {
    lines.push(`Operational satellites ${estimate.network.operationalSatellites} of ${estimate.network.totalSatellites}`);
    lines.push(`Operational ground stations ${estimate.network.operationalGroundStations} of ${estimate.network.totalGroundStations}`);
    lines.push(`Disconnected satellites ${estimate.network.disconnectedSatelliteIds.length}`);
    lines.push(`Overloaded links ${estimate.network.overloadedLinkIds.length}`);
    lines.push(`Network availability fraction ${estimate.network.networkAvailabilityFraction.toFixed(3)}`);
  }
  if (estimate.mission !== null) {
    lines.push(`Tasks completed ${estimate.mission.completedTasks} of ${estimate.mission.totalTasks}`);
    lines.push(`Overdue tasks ${estimate.mission.overdueTasks}`);
  }
  if (estimate.sustainability !== null) {
    lines.push(`Modeled orbital objects ${estimate.sustainability.objectCount}`);
    lines.push(`Densest region ${estimate.sustainability.densestRegion ?? "unavailable"}`);
    lines.push(`Conjunction screening available ${estimate.sustainability.screeningAvailable}`);
  }
  lines.push(`Simulation time ${observation.simTimeSeconds.toFixed(1)} s`);
  return lines;
}
