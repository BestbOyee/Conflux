/**
 * Presentation-only colours and labels for ground stations and links.
 * These values never feed network calculations.
 */

export const GROUND_STATION_COLOR = "#f472b6";
export const GROUND_STATION_SELECTED_COLOR = "#ffffff";
export const OFFLINE_GROUND_STATION_COLOR = "#f87171";
export const DEGRADED_GROUND_STATION_COLOR = "#fbbf24";

export const SATELLITE_GROUND_LINK_COLOR = "#38bdf8";
export const INTER_SATELLITE_LINK_COLOR = "#fbbf24";
export const FAILED_LINK_COLOR = "#f87171";
/** Presentation highlight for nodes/links touched by the latest event. */
export const AFFECTED_HIGHLIGHT_COLOR = "#fb923c";
/** Default colour for analytic highlight selection when no category colour is supplied. */
export const ANALYSIS_HIGHLIGHT_COLOR = "#c084fc";
/** Proposed/optimizer satellite preview colour. */
export const PROPOSED_SATELLITE_COLOR = "#22d3ee";
/** Proposed/optimizer ground-station preview colour. */
export const PROPOSED_STATION_COLOR = "#5eead4";
/** Ground-reachable network connectivity layer ring colour. */
export const NETWORK_CONNECTIVITY_COLOR = "#22d3ee";
/** Active environmental-effect ring colour for affected satellites. */
export const ENVIRONMENT_SATELLITE_COLOR = "#fbbf24";
/** Active environmental-effect ring colour for affected ground stations. */
export const ENVIRONMENT_STATION_COLOR = "#fb923c";
/** Active link whose capacity is reduced by an environmental effect. */
export const DEGRADED_LINK_COLOR = "#f59e0b";
/** Link temporarily unavailable due to interference (not a permanent failure). */
export const TEMPORARY_UNAVAILABLE_LINK_COLOR = "#fb7185";
/** Active link carrying more offered demand than its effective capacity. */
export const OVERLOADED_LINK_COLOR = "#f97316";
/** Recovery state: node/link just recovered to normal operation. */
export const RECOVERY_COLOR = "#34d399";
/** Operational solid orange marker for disconnected satellites. */
export const DISCONNECTED_NODE_COLOR = "#f87171";
/** Simplified orbital congestion status colours. Not collision risk. */
export const CONGESTION_LOW_COLOR = "#38bdf8";
export const CONGESTION_MODERATE_COLOR = "#fbbf24";
export const CONGESTION_HIGH_COLOR = "#fb7185";

export const LINK_TYPE_LABELS = {
  "satellite-ground": "Satellite-ground",
  "inter-satellite": "Inter-satellite",
} as const;
