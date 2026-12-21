/**
 * Presentation-only colours and labels for ground stations and links.
 * These values never feed network calculations.
 */

export const GROUND_STATION_COLOR = "#f472b6";
export const GROUND_STATION_SELECTED_COLOR = "#ffffff";
export const OFFLINE_GROUND_STATION_COLOR = "#7c8798";
export const DEGRADED_GROUND_STATION_COLOR = "#fbbf24";

export const SATELLITE_GROUND_LINK_COLOR = "#38bdf8";
export const INTER_SATELLITE_LINK_COLOR = "#fbbf24";
export const FAILED_LINK_COLOR = "#f87171";
/** Presentation highlight for nodes/links touched by the latest event. */
export const AFFECTED_HIGHLIGHT_COLOR = "#fb923c";

export const LINK_TYPE_LABELS = {
  "satellite-ground": "Satellite-ground",
  "inter-satellite": "Inter-satellite",
} as const;
