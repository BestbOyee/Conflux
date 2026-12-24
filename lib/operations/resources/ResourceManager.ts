/**
 * Transparent operational resource-budget summary and cost previews.
 *
 * Values are illustrative relative units or physical model quantities with
 * documented units. This is a simplified allocation model, not a procurement
 * or aerospace cost model.
 */

import {
  OPERATIONS_DEFAULT_BUDGET_UNITS,
  OPERATIONS_MAINTENANCE_COST_PER_HOUR_UNITS,
  OPERATIONS_MAX_CONCURRENT_MAINTENANCE,
  OPERATIONS_REPOSITIONING_BUDGET_COST_UNITS,
  OPERATIONS_UPGRADE_COST_PER_MBPS,
} from "@/lib/operations/core/OperationsConfig";
import {
  computeMaintenanceCostUnits,
  computeUpgradeCostUnits,
} from "@/lib/operations/core/OperationsEventScheduler";
import type { SimulationState } from "@/types/simulation";

export interface OperationalResourceCategory {
  id:
    | "power"
    | "capacity"
    | "satellites"
    | "station-availability"
    | "budget"
    | "maintenance-capacity";
  label: string;
  value: string;
  detail: string;
  assumption: string;
}

export interface OperationalResourceSummary {
  categories: OperationalResourceCategory[];
  costs: {
    maintenancePerStartedHourUnits: number;
    repositioningUnits: number;
    upgradePerMbpsUnits: number;
    maxConcurrentMaintenance: number;
    defaultBudgetUnits: number;
  };
  unitNotes: string[];
}

export function buildOperationalResourceSummary(state: SimulationState): OperationalResourceSummary {
  const operations = state.operations ?? null;
  const metrics = state.metrics;
  const totalPowerWh = state.satellites.reduce((sum, satellite) => sum + satellite.currentPowerWh, 0);
  const capacityWh = state.satellites.reduce((sum, satellite) => sum + satellite.powerCapacityWh, 0);
  const minPowerFraction =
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
  const budgetRemaining = Math.max(0, budgetTotal - budgetSpent);
  const activeMaintenance = operations?.activeMaintenance.length ?? 0;

  const categories: OperationalResourceCategory[] = [
    {
      id: "power",
      label: "Power reserves",
      value: capacityWh > 0 ? `${(totalPowerWh / 1_000).toFixed(2)} kWh · min ${(minPowerFraction * 100).toFixed(1)}%` : "—",
      detail: `${state.satellites.filter((satellite) => satellite.status !== "offline").length} active satellite(s) drain 240 W and generate 150 W (net 90 W at baseline rates); offline satellites neither drain nor generate.`,
      assumption:
        "Simplified battery model: no eclipse, solar-panel geometry, recharge while offline, or thermal effects.",
    },
    {
      id: "capacity",
      label: "Communication capacity and demand",
      value: metrics === null
        ? "—"
        : `${metrics.totalAllocatedDemandMbps.toFixed(0)} Mbps served · ${metrics.unservedDemandMbps.toFixed(0)} Mbps unserved`,
      detail:
        metrics === null
          ? "No network metrics yet."
          : `${metrics.availableLinkCapacityMbps.toFixed(0)} Mbps active link capacity, ${metrics.overloadedLinkCount} overloaded link(s), average utilization ${(metrics.averageLinkUtilization * 100).toFixed(1)}%.`,
      assumption:
        "Demand is offered per active link (largest endpoint profile per class) and allocated locally by link and node capacity; not an end-to-end flow solver.",
    },
    {
      id: "satellites",
      label: "Available satellites",
      value: metrics === null
        ? "—"
        : `${metrics.operationalSatellites} / ${metrics.totalSatellites} operational`,
      detail: `${state.satellites.filter((satellite) => satellite.status === "offline").length} offline; ${state.satellites.filter((satellite) => satellite.status === "degraded").length} degraded.`,
      assumption: "Activation restores an offline satellite when power and disruption checks pass; deactivation stops power drain.",
    },
    {
      id: "station-availability",
      label: "Ground-station availability",
      value: metrics === null
        ? "—"
        : `${metrics.operationalGroundStations} / ${metrics.totalGroundStations} operational`,
      detail: `${state.groundStations.filter((station) => station.status === "offline").length} offline. Stations under maintenance or outage provide no links.`,
      assumption: "A station is available only when status is operational; maintenance removes capacity for its window.",
    },
    {
      id: "budget",
      label: "Operational budget",
      value: operations === null
        ? "Operations layer not active"
        : `${budgetRemaining.toFixed(0)} / ${budgetTotal.toFixed(0)} units remaining`,
      detail: `${budgetSpent.toFixed(0)} units spent. Charged when maintenance, upgrades, and repositioning events execute.`,
      assumption: "Illustrative relative units, not currency or procurement cost.",
    },
    {
      id: "maintenance-capacity",
      label: "Maintenance capacity",
      value: `${activeMaintenance} / ${OPERATIONS_MAX_CONCURRENT_MAINTENANCE} active windows`,
      detail: operations === null
        ? "Start an operations run to plan maintenance."
        : operations.activeMaintenance.length === 0
          ? "No maintenance windows active."
          : operations.activeMaintenance
              .map((window) => `${window.targetKind}:${window.targetId} until T+${window.endsAtSimSeconds.toFixed(0)} s`)
              .join("; "),
      assumption: `Maximum ${OPERATIONS_MAX_CONCURRENT_MAINTENANCE} concurrent maintenance windows; extra windows fail live validation.`,
    },
  ];

  return {
    categories,
    costs: {
      maintenancePerStartedHourUnits: OPERATIONS_MAINTENANCE_COST_PER_HOUR_UNITS,
      repositioningUnits: OPERATIONS_REPOSITIONING_BUDGET_COST_UNITS,
      upgradePerMbpsUnits: OPERATIONS_UPGRADE_COST_PER_MBPS,
      maxConcurrentMaintenance: OPERATIONS_MAX_CONCURRENT_MAINTENANCE,
      defaultBudgetUnits: OPERATIONS_DEFAULT_BUDGET_UNITS,
    },
    unitNotes: [
      "Simulated time: seconds since t = 0; durations shown as h/m.",
      "Communication demand and capacity: megabits per second (Mbps); battery energy: watt-hours (Wh); power: watts (W).",
      "Operational budget and cost: illustrative relative units. Maintenance costs 20 units per started hour (minimum 1). Repositioning costs a fixed 60 units. Capacity upgrades cost 0.5 units per Mbps above current capacity.",
      "Repositioning also deducts 250 Wh of battery energy by default; the simplified maneuver is not a delta-v or transfer-orbit calculation.",
      "Power reserves recover only through operator power restoration; offline satellites do not recharge in this model.",
    ],
  };
}

export function previewUpgradeCostUnits(currentCapacityMbps: number, newCapacityMbps: number): number {
  return computeUpgradeCostUnits(currentCapacityMbps, newCapacityMbps);
}

export function previewMaintenanceCostUnits(durationSeconds: number): number {
  return computeMaintenanceCostUnits(durationSeconds);
}
