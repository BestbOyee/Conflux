/**
 * Phase 11 operations model constants and assumptions.
 *
 * All costs are illustrative relative units, not currency or procurement
 * estimates. All durations are simulated seconds. The priority order is fixed:
 * emergency > critical infrastructure > navigation and timing > scientific >
 * general communications.
 */

import { DEMAND_PRIORITY_ORDER as NETWORK_DEMAND_PRIORITY_ORDER, type DemandPriority } from "@/types/network";

/** Default operational period when the operations layer starts on a sandbox run. */
export const OPERATIONS_DEFAULT_DURATION_SECONDS = 24 * 3_600;

/** Shortest and longest configurable operational period. Seconds. */
export const OPERATIONS_MIN_DURATION_SECONDS = 60;
export const OPERATIONS_MAX_DURATION_SECONDS = 30 * 24 * 3_600;

/** Default total operational budget for one run. Relative units. */
export const OPERATIONS_DEFAULT_BUDGET_UNITS = 2_000;

/** Default interval between deterministic telemetry samples. Seconds. */
export const OPERATIONS_DEFAULT_TELEMETRY_INTERVAL_SECONDS = 300;
export const OPERATIONS_MIN_TELEMETRY_INTERVAL_SECONDS = 10;
export const OPERATIONS_MAX_TELEMETRY_INTERVAL_SECONDS = 3_600;

/** Maximum number of maintenance windows that may be active at the same time. */
export const OPERATIONS_MAX_CONCURRENT_MAINTENANCE = 2;

/** Maintenance budget cost per started hour of maintenance. Relative units. */
export const OPERATIONS_MAINTENANCE_COST_PER_HOUR_UNITS = 20;

/** Budget cost for a simplified orbital repositioning maneuver. Relative units. */
export const OPERATIONS_REPOSITIONING_BUDGET_COST_UNITS = 60;

/** Budget cost per Mbps of capacity increase in an infrastructure upgrade. */
export const OPERATIONS_UPGRADE_COST_PER_MBPS = 0.5;

/**
 * Simplified orbital repositioning model assumptions.
 *
 * This is NOT a delta-v or transfer-orbit solver. A maneuver has a fixed
 * duration, takes the satellite offline, deducts a fixed battery energy cost at
 * the start, and applies the target circular orbit at completion. The target
 * orbit must be a valid circular orbit inside the editor bounds.
 */
export const OPERATIONS_REPOSITIONING_DEFAULT_DURATION_SECONDS = 1_800;
export const OPERATIONS_REPOSITIONING_DEFAULT_POWER_COST_WH = 250;
export const OPERATIONS_REPOSITIONING_MIN_DURATION_SECONDS = 60;
export const OPERATIONS_REPOSITIONING_MAX_DURATION_SECONDS = 6 * 3_600;

/** Default mission duration and limits. Seconds. */
export const OPERATIONS_DEFAULT_MISSION_DURATION_SECONDS = 6 * 3_600;
export const OPERATIONS_MAX_MISSION_DURATION_SECONDS = 30 * 24 * 3_600;

/** Time acceleration presets offered by Operations Control. */
export const OPERATIONS_SPEED_PRESETS = [1, 60, 600, 3_600, 21_600, 86_400] as const;

/** Operational duration presets offered by Operations Control. Hours. */
export const OPERATIONS_DURATION_PRESETS_HOURS = [6, 12, 24, 72, 168] as const;

/** Fixed priority order, highest first. Re-exported from the network contract. */
export const DEMAND_PRIORITY_ORDER: readonly DemandPriority[] = NETWORK_DEMAND_PRIORITY_ORDER;

export interface DemandPriorityMetadata {
  id: DemandPriority;
  rank: number;
  label: string;
  shortLabel: string;
  description: string;
}

export const DEMAND_PRIORITY_METADATA: Record<DemandPriority, DemandPriorityMetadata> = {
  emergency: {
    id: "emergency",
    rank: 1,
    label: "Emergency communications",
    shortLabel: "Emergency",
    description: "Life-safety traffic. Allocated first under the priority policy.",
  },
  "critical-infrastructure": {
    id: "critical-infrastructure",
    rank: 2,
    label: "Critical infrastructure operations",
    shortLabel: "Critical",
    description: "Operations traffic for critical infrastructure. Allocated second.",
  },
  "navigation-timing": {
    id: "navigation-timing",
    rank: 3,
    label: "Navigation and timing services",
    shortLabel: "Nav / timing",
    description: "Position, navigation, and timing traffic. Allocated third.",
  },
  scientific: {
    id: "scientific",
    rank: 4,
    label: "Scientific missions",
    shortLabel: "Scientific",
    description: "Science mission traffic. Allocated fourth.",
  },
  general: {
    id: "general",
    rank: 5,
    label: "General communications",
    shortLabel: "General",
    description: "Lowest-priority general traffic. Served with remaining capacity.",
  },
};

export const DEMAND_ALLOCATION_POLICIES = ["priority", "proportional", "throughput"] as const;

export const DEMAND_POLICY_METADATA: Record<
  "priority" | "proportional" | "throughput",
  { label: string; description: string }
> = {
  priority: {
    label: "Strict priority",
    description:
      "Allocates capacity class by class in priority order on every link. Lower classes receive only remaining capacity.",
  },
  proportional: {
    label: "Proportional share",
    description:
      "Gives each link's classes a proportional share of that link's available capacity based on offered demand.",
  },
  throughput: {
    label: "Throughput first",
    description:
      "Fills links in deterministic link-id order. Within each link, higher-priority classes are served first; unlike strict priority, earlier links can consume shared endpoint capacity before later links' high-priority traffic.",
  },
};

/** Warning and recommendation thresholds (documented in SIMULATION_MODELS §4.8). */
export const OPERATIONS_POWER_WARNING_HOURS = 6;
export const OPERATIONS_POWER_CRITICAL_HOURS = 1;
export const OPERATIONS_LINK_WARNING_UTILIZATION = 0.8;
export const OPERATIONS_LINK_CRITICAL_UTILIZATION = 0.95;
export const OPERATIONS_BUDGET_WARNING_FRACTION = 0.8;
export const OPERATIONS_MAINTENANCE_LOOKAHEAD_SECONDS = 6 * 3_600;

/** Simulated horizon used when comparing a left-alone maintenance plan is not feasible. */
export const OPERATIONS_ISOLATION_HORIZON_NOTE =
  "Isolated tests apply the intervention to a cloned engine state at the current simulated time. They do not advance the clock and do not mutate the active simulation.";
