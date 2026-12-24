/**
 * Deterministic operational warnings derived from actual simulation state and
 * recorded telemetry. Pure rules, no React or browser dependencies.
 *
 * Thresholds are documented in lib/operations/core/OperationsConfig.ts and
 * docs/OPERATIONS.md. A warning never changes the simulation.
 */

import { getSatelliteEnvironmentModifiers } from "@/lib/simulation/environment/effects";
import { evaluateMission } from "@/lib/operations/missions/MissionEvaluator";
import { networkAvailabilityFractionFromMetrics, demandServedFractionFromAmounts } from "@/lib/operations/analytics/OperationalMetrics";
import { summarizePriorityAllocations } from "@/lib/simulation/network/capacity";
import { nodeKey } from "@/lib/simulation/network/communicationGraph";
import {
  DEMAND_PRIORITY_ORDER,
  OPERATIONS_BUDGET_WARNING_FRACTION,
  OPERATIONS_LINK_CRITICAL_UTILIZATION,
  OPERATIONS_LINK_WARNING_UTILIZATION,
  OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS,
  OPERATIONS_MAX_CONCURRENT_MAINTENANCE,
  OPERATIONS_POWER_CRITICAL_HOURS,
  OPERATIONS_POWER_WARNING_HOURS,
} from "@/lib/operations/core/OperationsConfig";
import type {
  OperationsSupportingDatum,
  OperationsWarning,
  WarningSeverity,
} from "@/types/operations";
import type { DemandPriority } from "@/types/network";
import type { SimulationState } from "@/types/simulation";

const EPSILON = 1e-9;

function availableStatus(status: string): boolean {
  return status === "operational" || status === "degraded";
}

function profileTotal(state: SimulationState, key: string): number | undefined {
  const operations = state.operations ?? null;
  if (operations === null) return undefined;
  if (!Object.prototype.hasOwnProperty.call(operations.demandByNodeKeyByPriority, key)) {
    return undefined;
  }
  const profile = operations.demandByNodeKeyByPriority[key];
  return DEMAND_PRIORITY_ORDER.reduce((sum, priority) => sum + (profile?.[priority] ?? 0), 0);
}

function hasPriorityProfile(
  state: SimulationState,
  key: string,
  priorities: readonly DemandPriority[],
): boolean {
  const profile = state.operations?.demandByNodeKeyByPriority[key];
  if (profile === undefined) return false;
  return priorities.some((priority) => (profile[priority] ?? 0) > 0);
}

function datum(label: string, value: string): OperationsSupportingDatum {
  return { label, value };
}

function makeWarning(
  input: Omit<OperationsWarning, "recommendationIds" | "suggestedInterventions"> & {
    suggestedInterventions?: string[];
  },
): OperationsWarning {
  return {
    ...input,
    suggestedInterventions: input.suggestedInterventions ?? [],
    recommendationIds: [],
  };
}

function prioritySummary(served: Record<DemandPriority, number>): string {
  return DEMAND_PRIORITY_ORDER.map(
    (priority) => `${priority}: ${(served[priority] ?? 0).toFixed(0)}`,
  ).join(" ");
}

/**
 * Build all operational warnings for the current state. Ordering is
 * deterministic: network, power, redundancy, disconnection, maintenance,
 * capacity, demand, mission, budget.
 */
export function buildOperationalWarnings(state: SimulationState): OperationsWarning[] {
  const warnings: OperationsWarning[] = [];
  const metrics = state.metrics;
  const operations = state.operations ?? null;
  const now = state.simulationTimeSeconds;
  const effects = state.environmentalEffects ?? [];
  const priorityTotals = summarizePriorityAllocations(state.links);
  const offeredDemandMbps = (metrics?.totalAllocatedDemandMbps ?? 0) + (metrics?.unservedDemandMbps ?? 0);
  const operationalStations = metrics?.operationalGroundStations ?? 0;
  const operationalSatellites = metrics?.operationalSatellites ?? 0;
  const networkAvailability = networkAvailabilityFractionFromMetrics(state);

  // 1. Network availability: no operational satellites or no path to ground.
  if (metrics !== null && operationalSatellites === 0 && state.satellites.length > 0) {
    warnings.push(
      makeWarning({
        id: "warn-no-operational-satellites",
        severity: "critical",
        category: "disconnected",
        title: "No operational satellites",
        summary: "Every satellite in the scenario is offline, so no communication service can be delivered.",
        targetKind: "network",
        targetId: "network",
        affectedNodeKeys: [],
        affectedLinkIds: [],
        cause: "All satellites have status offline (deactivation, maintenance, power depletion, or repositioning).",
        supportingData: [
          datum("Operational satellites", `0 / ${metrics.totalSatellites}`),
          datum("Active links", `${metrics.activeLinks}`),
        ],
        consequences: ["Network availability drops to zero.", "All missions requiring communication capacity will fail their conditions."],
        suggestedInterventions: ["Activate an offline satellite with sufficient power."],
      }),
    );
  }
  if (metrics !== null && operationalSatellites > 0 && metrics.groundReachableSatellites === 0) {
    warnings.push(
      makeWarning({
        id: "warn-no-ground-reachability",
        severity: "critical",
        category: "disconnected",
        title: "No satellite can reach a ground station",
        summary: "Operational satellites exist but none has an active path to an operational ground station.",
        targetKind: "network",
        targetId: "network",
        affectedNodeKeys: [],
        affectedLinkIds: [],
        cause:
          operationalStations === 0
            ? "No ground station is operational."
            : "Current visibility, range, or link availability gives no satellite-to-ground path.",
        supportingData: [
          datum("Ground-reachable satellites", `0 / ${operationalSatellites}`),
          datum("Operational ground stations", `${operationalStations} / ${state.groundStations.length}`),
          datum("Active links", `${metrics.activeLinks}`),
        ],
        consequences: ["Communication demand cannot be delivered to the ground.", "Mission uptime will fall."],
        suggestedInterventions: [
          operationalStations === 0 ? "Restore or activate a ground station." : "Wait for a visibility window or reposition a satellite.",
        ],
      }),
    );
  }

  // 2. Satellite power warnings.
  for (const satellite of state.satellites.slice().sort((a, b) => a.id.localeCompare(b.id))) {
    const key = nodeKey({ kind: "satellite", id: satellite.id });
    const powerDepleted = state.activeDisruptions.some(
      (entry) => entry.kind === "power-depleted" && entry.targetId === satellite.id,
    );
    if (powerDepleted || (satellite.status === "offline" && satellite.currentPowerWh <= 0)) {
      warnings.push(
        makeWarning({
          id: `warn-power-depleted-${satellite.id}`,
          severity: "critical",
          category: "power",
          title: `${satellite.name} has no operational power`,
          summary: `${satellite.name} is offline with an empty battery and cannot be activated until power is restored.`,
          targetKind: "satellite",
          targetId: satellite.id,
          affectedNodeKeys: [key],
          affectedLinkIds: [],
          cause: "Battery energy reached zero or a power-depletion event was applied.",
          supportingData: [
            datum("Battery", `${satellite.currentPowerWh.toFixed(1)} / ${satellite.powerCapacityWh} Wh`),
            datum("Status", satellite.status),
            datum("Operational threshold", `${satellite.operationalPowerThresholdWh} Wh`),
          ],
          consequences: ["The satellite contributes no capacity or coverage.", "Satellite activation will fail until power is restored."],
          suggestedInterventions: [
            "Restore satellite power from the Simulation workspace or reset the run.",
            "Use other operational satellites to cover the mission.",
          ],
        }),
      );
      continue;
    }
    if (!availableStatus(satellite.status)) continue;
    const modifiers = getSatelliteEnvironmentModifiers(satellite.id, effects);
    const generationWatts = satellite.powerGenerationRateWatts * modifiers.powerGenerationMultiplier;
    const consumptionWatts = satellite.powerConsumptionRateWatts * modifiers.powerConsumptionMultiplier;
    const netDrainWatts = consumptionWatts - generationWatts;
    if (netDrainWatts <= EPSILON) continue;
    const usableWh = Math.max(0, satellite.currentPowerWh - satellite.operationalPowerThresholdWh);
    const hoursToThreshold = usableWh / netDrainWatts;
    if (hoursToThreshold > OPERATIONS_POWER_WARNING_HOURS) continue;
    const severity: WarningSeverity =
      hoursToThreshold <= OPERATIONS_POWER_CRITICAL_HOURS ? "critical" : "warning";
    warnings.push(
      makeWarning({
        id: `warn-power-low-${satellite.id}`,
        severity,
        category: "power",
        title: `${satellite.name} power reserve is running low`,
        summary: `${satellite.name} is projected to reach its operational threshold in about ${hoursToThreshold.toFixed(1)} h under the current simplified power rates.`,
        targetKind: "satellite",
        targetId: satellite.id,
        affectedNodeKeys: [key],
        affectedLinkIds: state.links
          .filter(
            (link) =>
              link.status === "active" &&
              (nodeKey(link.source) === key || nodeKey(link.destination) === key),
          )
          .map((link) => link.id),
        cause: `Net battery drain ${netDrainWatts.toFixed(0)} W (consumption ${consumptionWatts.toFixed(0)} W minus generation ${generationWatts.toFixed(0)} W).`,
        supportingData: [
          datum("Battery", `${satellite.currentPowerWh.toFixed(1)} / ${satellite.powerCapacityWh} Wh`),
          datum("Operational threshold", `${satellite.operationalPowerThresholdWh} Wh`),
          datum("Projected time to threshold", `${hoursToThreshold.toFixed(2)} h`),
          datum("Net drain", `${netDrainWatts.toFixed(0)} W`),
        ],
        consequences: [
          "Automatic power depletion will take the satellite offline when the threshold is crossed.",
          "Links and coverage provided by this satellite will be removed.",
        ],
        suggestedInterventions: [
          "Deactivate the satellite before depletion to stop its drain under the simplified power model.",
          "Reduce demand or rely on other satellites for the affected region.",
        ],
      }),
    );
  }

  // 3. Redundancy.
  if (metrics !== null && operationalStations < 2) {
    const severity: WarningSeverity = operationalStations === 0 ? "critical" : "warning";
    warnings.push(
      makeWarning({
        id: "warn-insufficient-ground-redundancy",
        severity,
        category: "redundancy",
        title: "Insufficient ground-station redundancy",
        summary:
          operationalStations === 0
            ? "No ground station is operational; there is no alternate path to the ground."
            : "Only one ground station is operational, so any outage or maintenance window removes all ground access.",
        targetKind: "network",
        targetId: "network",
        affectedNodeKeys: state.groundStations
          .filter((station) => station.status !== "operational")
          .map((station) => nodeKey({ kind: "ground-station", id: station.id })),
        affectedLinkIds: [],
        cause: `${operationalStations} of ${state.groundStations.length} ground stations are operational.`,
        supportingData: [
          datum("Operational ground stations", `${operationalStations} / ${state.groundStations.length}`),
          datum("Station availability", `${(state.groundStations.length > 0 ? operationalStations / state.groundStations.length * 100 : 0).toFixed(0)}%`),
          datum("Ground-reachable satellites", `${metrics.groundReachableSatellites} / ${operationalSatellites}`),
        ],
        consequences: ["A single station outage removes ground connectivity.", "Maintenance windows on the remaining station will black out the network."],
        suggestedInterventions: [
          "Restore an offline ground station if one is available.",
          "Reschedule maintenance that overlaps with the loss of redundancy.",
        ],
      }),
    );
  }

  // 4. Demand nodes without active links.
  const demandNodes: { kind: "satellite" | "ground-station"; id: string; name: string; demandMbps: number }[] = [];
  for (const satellite of state.satellites.slice().sort((a, b) => a.id.localeCompare(b.id))) {
    const key = nodeKey({ kind: "satellite", id: satellite.id });
    const profile = profileTotal(state, key);
    const explicit = Object.prototype.hasOwnProperty.call(state.demandByNodeKey, key)
      ? state.demandByNodeKey[key] ?? 0
      : undefined;
    const demandMbps = profile !== undefined ? profile : explicit ?? 0;
    if (demandMbps > EPSILON) {
      demandNodes.push({ kind: "satellite", id: satellite.id, name: satellite.name, demandMbps });
    }
  }
  for (const station of state.groundStations.slice().sort((a, b) => a.id.localeCompare(b.id))) {
    const key = nodeKey({ kind: "ground-station", id: station.id });
    const profile = profileTotal(state, key);
    const explicit = Object.prototype.hasOwnProperty.call(state.demandByNodeKey, key)
      ? state.demandByNodeKey[key] ?? 0
      : undefined;
    const demandMbps = profile !== undefined ? profile : explicit ?? 0;
    if (demandMbps > EPSILON) {
      demandNodes.push({ kind: "ground-station", id: station.id, name: station.name, demandMbps });
    }
  }
  for (const node of demandNodes) {
    const key = nodeKey({ kind: node.kind, id: node.id });
    const activeIncident = state.links.filter(
      (link) =>
        link.status === "active" &&
        (nodeKey(link.source) === key || nodeKey(link.destination) === key),
    );
    if (activeIncident.length > 0) continue;
    const nodeEntity =
      node.kind === "satellite"
        ? state.satellites.find((satellite) => satellite.id === node.id)
        : state.groundStations.find((station) => station.id === node.id);
    const isOffline = nodeEntity?.status === "offline";
    const criticalPriority = hasPriorityProfile(state, key, ["emergency", "critical-infrastructure"]);
    const severity: WarningSeverity =
      criticalPriority || node.kind === "ground-station" || isOffline ? "critical" : "warning";
    warnings.push(
      makeWarning({
        id: `warn-disconnected-${key}`,
        severity,
        category: "disconnected",
        title: `${node.name} demand is disconnected`,
        summary: `${node.name} offers ${node.demandMbps.toFixed(0)} Mbps of demand but has no active link, so all of it counts as unserved.`,
        targetKind: node.kind,
        targetId: node.id,
        affectedNodeKeys: [key],
        affectedLinkIds: [],
        cause: isOffline
          ? `${node.name} is offline.`
          : "No visible satellite/station pair has an active link for this node at the current simulated time.",
        supportingData: [
          datum("Offered demand", `${node.demandMbps.toFixed(0)} Mbps`),
          datum("Active incident links", "0"),
          datum("Node status", nodeEntity?.status ?? "unknown"),
        ],
        consequences: ["Demand on this node is completely unserved.", "Missions relying on this node will lose served capacity."],
        suggestedInterventions: [
          isOffline ? "Restore or activate the node if possible." : "Wait for a visibility window or reposition a satellite.",
          "Activate an available offline satellite to add coverage.",
        ],
      }),
    );
  }

  // 5. Maintenance warnings.
  if (operations !== null) {
    const activeStationMaintenance = operations.activeMaintenance
      .filter((entry) => entry.targetKind === "ground-station")
      .slice()
      .sort((left, right) => left.eventId.localeCompare(right.eventId));
    for (const window of activeStationMaintenance) {
      const station = state.groundStations.find((entry) => entry.id === window.targetId);
      if (station === undefined) continue;
      if (operationalStations > 1) continue;
      const severity: WarningSeverity = operationalStations === 0 ? "critical" : "warning";
      warnings.push(
        makeWarning({
          id: `warn-maintenance-active-${window.eventId}`,
          severity,
          category: "maintenance",
          title: `Maintenance on ${station.name} is reducing network availability`,
          summary: `A maintenance window on ${station.name} is active until T+${window.endsAtSimSeconds.toFixed(0)} s and leaves ${operationalStations} operational ground station(s).`,
          targetKind: "ground-station",
          targetId: station.id,
          affectedNodeKeys: [nodeKey({ kind: "ground-station", id: station.id })],
          affectedLinkIds: [],
          cause: `Ground-station maintenance window started at T+${window.startedAtSimSeconds.toFixed(0)} s and removed ${station.name} from service.`,
          supportingData: [
            datum("Maintenance ends", `T+${window.endsAtSimSeconds.toFixed(0)} s`),
            datum("Operational ground stations", `${operationalStations} / ${state.groundStations.length}`),
            datum("Network availability", `${(networkAvailability * 100).toFixed(0)}%`),
          ],
          consequences: ["Ground access is lost or limited while maintenance runs.", "Scheduled restoration or completion of this window is needed to recover availability."],
          suggestedInterventions: [
            "Monitor the generated maintenance completion event.",
            "Restore alternate ground stations if any are offline.",
          ],
        }),
      );
    }
    const lookaheadEvents = operations.schedule
      .filter(
        (entry) =>
          entry.status === "scheduled" &&
          entry.type === "ground-station-maintenance" &&
          entry.scheduledAtSimSeconds > now - EPSILON &&
          entry.scheduledAtSimSeconds <= now + OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS + EPSILON,
      )
      .slice()
      .sort((left, right) => left.scheduledAtSimSeconds - right.scheduledAtSimSeconds || left.id.localeCompare(right.id));
    for (const event of lookaheadEvents) {
      if (event.type !== "ground-station-maintenance") continue;
      const station = state.groundStations.find((entry) => entry.id === event.targetId);
      if (station === undefined || station.status === "offline") continue;
      if (operationalStations > 2) continue;
      const severity: WarningSeverity = operationalStations <= 1 ? "critical" : "warning";
      warnings.push(
        makeWarning({
          id: `warn-maintenance-upcoming-${event.id}`,
          severity,
          category: "maintenance",
          title: `Scheduled maintenance on ${station.name} will reduce ground redundancy`,
          summary: `Maintenance on ${station.name} is scheduled for T+${event.scheduledAtSimSeconds.toFixed(0)} s and will leave only ${Math.max(0, operationalStations - 1)} operational ground station(s).`,
          targetKind: "ground-station",
          targetId: station.id,
          affectedNodeKeys: [nodeKey({ kind: "ground-station", id: station.id })],
          affectedLinkIds: [],
          cause: `Scheduled ground-station-maintenance window (${event.parameters.durationSeconds} s) on a station when ${operationalStations} station(s) are operational.`,
          supportingData: [
            datum("Scheduled start", `T+${event.scheduledAtSimSeconds.toFixed(0)} s`),
            datum("Window duration", `${event.parameters.durationSeconds} s`),
            datum("Operational ground stations", `${operationalStations} / ${state.groundStations.length}`),
          ],
          consequences: ["Alternative station capacity must absorb the traffic.", "Only limited ground redundancy remains during the window."],
          suggestedInterventions: [
            "Reschedule the maintenance window when more stations are available.",
            "Cancel the scheduled maintenance if the timing is unsafe.",
          ],
        }),
      );
    }
    if (operations.activeMaintenance.length >= OPERATIONS_MAX_CONCURRENT_MAINTENANCE) {
      warnings.push(
        makeWarning({
          id: "warn-maintenance-capacity-full",
          severity: "warning",
          category: "maintenance",
          title: "Maintenance capacity is full",
          summary: `${operations.activeMaintenance.length} maintenance windows are active; the simplified limit is ${OPERATIONS_MAX_CONCURRENT_MAINTENANCE}.`,
          targetKind: "network",
          targetId: "network",
          affectedNodeKeys: operations.activeMaintenance.map((entry) =>
            nodeKey({ kind: entry.targetKind, id: entry.targetId }),
          ),
          affectedLinkIds: [],
          cause: "Concurrent maintenance limit reached.",
          supportingData: [
            datum("Active windows", `${operations.activeMaintenance.length}`),
            datum("Maximum concurrent", `${OPERATIONS_MAX_CONCURRENT_MAINTENANCE}`),
          ],
          consequences: ["Additional maintenance events scheduled now will fail when they execute."],
          suggestedInterventions: ["Wait for a window to complete or reschedule maintenance outside the overlap."],
        }),
      );
    }
  }

  // 6. Link capacity / overload.
  const activeLinks = state.links.filter((link) => link.status === "active");
  const constrainedLinks = activeLinks
    .filter(
      (link) =>
        link.unservedDemandMbps > EPSILON ||
        link.utilization >= OPERATIONS_LINK_WARNING_UTILIZATION - EPSILON,
    )
    .sort(
      (left, right) =>
        right.unservedDemandMbps - left.unservedDemandMbps ||
        right.utilization - left.utilization ||
        left.id.localeCompare(right.id),
    )
    .slice(0, 6);
  for (const link of constrainedLinks) {
    const overloaded = link.unservedDemandMbps > EPSILON;
    const severity: WarningSeverity =
      overloaded || link.utilization >= OPERATIONS_LINK_CRITICAL_UTILIZATION - EPSILON
        ? "critical"
        : "warning";
    const endpoints = [nodeKey(link.source), nodeKey(link.destination)];
    warnings.push(
      makeWarning({
        id: `warn-link-${link.id}`,
        severity,
        category: "capacity",
        title: overloaded
          ? `Link ${link.id} is overloaded`
          : `Link ${link.id} is approaching capacity`,
        summary: overloaded
          ? `Offered ${link.offeredDemandMbps.toFixed(0)} Mbps exceeds the ${link.capacityMbps.toFixed(0)} Mbps link capacity; ${link.unservedDemandMbps.toFixed(0)} Mbps is unserved.`
          : `Allocated ${link.allocatedDemandMbps.toFixed(0)} of ${link.capacityMbps.toFixed(0)} Mbps (${(link.utilization * 100).toFixed(0)}% utilization).`,
        targetKind: "link",
        targetId: link.id,
        affectedNodeKeys: endpoints,
        affectedLinkIds: [link.id],
        cause: overloaded
          ? "Offered demand on the endpoints and priority profile exceeds link and node capacity."
          : "Offered demand is close to link capacity.",
        supportingData: [
          datum("Type", link.type),
          datum("Capacity", `${link.capacityMbps.toFixed(0)} Mbps`),
          datum("Offered", `${link.offeredDemandMbps.toFixed(0)} Mbps`),
          datum("Allocated", `${link.allocatedDemandMbps.toFixed(0)} Mbps`),
          datum("Unserved", `${link.unservedDemandMbps.toFixed(0)} Mbps`),
          datum("Utilization", `${(link.utilization * 100).toFixed(0)}%`),
        ],
        consequences: [
          overloaded ? "Traffic above available capacity is unserved." : "Any additional demand or capacity loss will cause unserved traffic.",
          "Lower-priority traffic is most exposed under the priority policy.",
        ],
        suggestedInterventions: [
          "Reduce lower-priority demand or change the allocation policy.",
          "Add capacity or another path where the current model supports it.",
        ],
      }),
    );
  }

  // 7. Unserved demand aggregate.
  if (metrics !== null && metrics.unservedDemandMbps > EPSILON) {
    const servedFraction = demandServedFractionFromAmounts(
      metrics.totalAllocatedDemandMbps,
      offeredDemandMbps,
    );
    const emergencyUnserved = priorityTotals.unservedByPriorityMbps.emergency ?? 0;
    const severity: WarningSeverity =
      (offeredDemandMbps > EPSILON && servedFraction <= 0.5) || emergencyUnserved > EPSILON
        ? "critical"
        : "warning";
    warnings.push(
      makeWarning({
        id: "warn-unserved-demand",
        severity,
        category: "unserved-demand",
        title: "Communication demand is going unserved",
        summary: `${metrics.unservedDemandMbps.toFixed(0)} Mbps of ${offeredDemandMbps.toFixed(0)} Mbps offered demand is unserved (${((1 - servedFraction) * 100).toFixed(0)}% shortfall).`,
        targetKind: "network",
        targetId: "network",
        affectedNodeKeys: [],
        affectedLinkIds: activeLinks
          .filter((link) => link.unservedDemandMbps > EPSILON)
          .slice()
          .sort((left, right) => left.id.localeCompare(right.id))
          .map((link) => link.id),
        cause: "Offered demand exceeds available link or node capacity, or demand nodes have no active links.",
        supportingData: [
          datum("Offered demand", `${offeredDemandMbps.toFixed(0)} Mbps`),
          datum("Allocated demand", `${metrics.totalAllocatedDemandMbps.toFixed(0)} Mbps`),
          datum("Unserved demand", `${metrics.unservedDemandMbps.toFixed(0)} Mbps`),
          datum("Served fraction", `${(servedFraction * 100).toFixed(0)}%`),
          datum("Unserved by priority", prioritySummary(priorityTotals.unservedByPriorityMbps)),
        ],
        consequences: ["Services dependent on the unserved traffic are degraded.", "Missions with required capacity above allocated demand lose uptime."],
        suggestedInterventions: [
          "Prioritise critical traffic with the strict priority policy.",
          "Reduce lower-priority demand or restore capacity.",
        ],
      }),
    );
  }

  // 8. Mission warnings.
  if (operations !== null) {
    for (const mission of operations.missions
      .slice()
      .sort((left, right) => left.startAtSimSeconds - right.startAtSimSeconds || left.id.localeCompare(right.id))) {
      const evaluation = evaluateMission(state, mission);
      if (evaluation.status === "active") {
        const unmet = evaluation.successConditions.filter((condition) => condition.met !== true);
        if (unmet.length > 0 || evaluation.failureConditionsTriggered) {
          const severity: WarningSeverity = evaluation.failureConditionsTriggered ? "critical" : "warning";
          const assignedKeys = mission.assignedSatelliteIds.map((id) =>
            nodeKey({ kind: "satellite", id }),
          );
          warnings.push(
            makeWarning({
              id: `warn-mission-risk-${mission.id}`,
              severity,
              category: "mission",
              title: `Mission at risk: ${mission.name}`,
              summary:
                evaluation.failureConditionsTriggered
                  ? `Failure condition triggered for "${mission.name}" (${evaluation.triggeredFailureConditionIds.join(", ")}).`
                  : `${unmet.length} of ${evaluation.successConditions.length} success conditions are currently not met for "${mission.name}".`,
              targetKind: "mission",
              targetId: mission.id,
              affectedNodeKeys: assignedKeys,
              affectedLinkIds: [],
              cause: "Current mission-window telemetry does not meet the mission's success criteria.",
              supportingData: [
                datum("Mission status", evaluation.status),
                datum(
                  "Demand served",
                  evaluation.metrics.demandServedFraction === null
                    ? "unavailable"
                    : `${(evaluation.metrics.demandServedFraction * 100).toFixed(0)}%`,
                ),
                datum(
                  "Mission uptime",
                  evaluation.metrics.missionUptimeFraction === null
                    ? "unavailable"
                    : `${(evaluation.metrics.missionUptimeFraction * 100).toFixed(0)}%`,
                ),
                datum("Unmet conditions", unmet.map((condition) => condition.conditionId).join(", ") || "none"),
                datum(
                  "Required capacity",
                  `${mission.requiredCommunicationCapacityMbps} Mbps`,
                ),
              ],
              consequences: ["The mission will fail its evaluation unless the shortfall is reversed before the window ends.", "Mission objectives may become unreachable."],
              suggestedInterventions: [
                "Restore capacity or prioritize higher-value traffic.",
                "Reduce lower-priority demand so required capacity is available.",
              ],
            }),
          );
        }
        if (evaluation.metrics.resourceUsageUnits > mission.resourceBudgetUnits + EPSILON) {
          warnings.push(
            makeWarning({
              id: `warn-mission-budget-${mission.id}`,
              severity: "warning",
              category: "budget",
              title: `Mission resource budget exceeded: ${mission.name}`,
              summary: `Operational budget spent during this mission window (${evaluation.metrics.resourceUsageUnits.toFixed(0)} units) exceeds its configured budget of ${mission.resourceBudgetUnits} units.`,
              targetKind: "mission",
              targetId: mission.id,
              affectedNodeKeys: mission.assignedSatelliteIds.map((id) =>
                nodeKey({ kind: "satellite", id }),
              ),
              affectedLinkIds: [],
              cause: "Maintenance, upgrades, or maneuvers spent more operational budget than the mission allows.",
              supportingData: [
                datum("Mission window spend", `${evaluation.metrics.resourceUsageUnits.toFixed(0)} units`),
                datum("Mission budget", `${mission.resourceBudgetUnits} units`),
              ],
              consequences: ["Operating within the mission budget constraint is no longer possible for this window."],
              suggestedInterventions: ["Avoid additional optional maintenance, upgrades, or maneuvers for this mission."],
            }),
          );
        }
      } else if (evaluation.status === "scheduled" && mission.startAtSimSeconds <= now + OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS + EPSILON) {
        const requiredSats = mission.requiredOperationalSatellites;
        const requiredStations = mission.requiredOperationalGroundStations;
        if (operationalSatellites < requiredSats || operationalStations < requiredStations) {
          warnings.push(
            makeWarning({
              id: `warn-mission-readiness-${mission.id}`,
              severity: "warning",
              category: "mission",
              title: `Mission starts soon with insufficient infrastructure: ${mission.name}`,
              summary: `Mission "${mission.name}" starts at T+${mission.startAtSimSeconds.toFixed(0)} s and requires ${requiredSats} operational satellite(s) and ${requiredStations} ground station(s); ${operationalSatellites} and ${operationalStations} are operational.`,
              targetKind: "mission",
              targetId: mission.id,
              affectedNodeKeys: [],
              affectedLinkIds: [],
              cause: "Scheduled mission infrastructure requirements exceed current operational counts.",
              supportingData: [
                datum("Required satellites", `${requiredSats}`),
                datum("Operational satellites", `${operationalSatellites}`),
                datum("Required ground stations", `${requiredStations}`),
                datum("Operational ground stations", `${operationalStations}`),
              ],
              consequences: ["The mission may start without enough infrastructure to meet its conditions."],
              suggestedInterventions: ["Activate available satellites or restore ground stations before the mission starts."],
            }),
          );
        }
      }
    }
  }

  // 9. Budget warnings.
  if (operations !== null) {
    const total = operations.budget.totalUnits;
    const spent = operations.budget.spentUnits;
    const remaining = Math.max(0, total - spent);
    const spentFraction = total > 0 ? spent / total : spent > 0 ? 1 : 0;
    if (spentFraction >= OPERATIONS_BUDGET_WARNING_FRACTION - EPSILON) {
      const severity: WarningSeverity = remaining <= EPSILON ? "critical" : "warning";
      warnings.push(
        makeWarning({
          id: "warn-budget-low",
          severity,
          category: "budget",
          title: remaining <= EPSILON ? "Operational budget is exhausted" : "Operational budget is running low",
          summary: `${spent.toFixed(0)} of ${total.toFixed(0)} operational budget units spent; ${remaining.toFixed(0)} remaining.`,
          targetKind: "network",
          targetId: "network",
          affectedNodeKeys: [],
          affectedLinkIds: [],
          cause: "Maintenance, upgrades, and repositioning consume operational budget when they execute.",
          supportingData: [
            datum("Budget spent", `${spent.toFixed(0)} units`),
            datum("Budget remaining", `${remaining.toFixed(0)} units`),
            datum("Budget total", `${total.toFixed(0)} units`),
          ],
          consequences: [
            remaining <= EPSILON
              ? "New maintenance, upgrade, and repositioning events will fail their budget validation."
              : "Remaining budget may not cover planned maintenance, upgrades, or maneuvers.",
          ],
          suggestedInterventions: ["Prioritise essential maintenance and avoid optional upgrades or maneuvers."],
        }),
      );
    }
  }

  return warnings;
}
