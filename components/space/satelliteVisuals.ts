/**
 * Presentation-only colours and labels for satellites and orbital tracks.
 *
 * None of these values feed simulation calculations. Satellite markers are
 * coloured by category so different kinds of satellite are distinguishable;
 * orbital tracks are coloured per plane.
 */

import type { SatelliteCategory } from "@/types/space";

/** Display colours for orbital planes, assigned in plane discovery order. */
export const ORBIT_PLANE_COLORS = ["#7aa7ff", "#5fe0c0", "#ffb069", "#e58bff", "#ff7a90", "#9be36b"] as const;

/** Display colours for satellite categories. */
export const SATELLITE_CATEGORY_COLORS: Record<SatelliteCategory, string> = {
  communication: "#7aa7ff",
  navigation: "#ffd166",
  "earth-observation": "#5fe0c0",
  weather: "#ffb069",
  "scientific-research": "#e58bff",
};

/** Readable display labels for satellite categories. */
export const SATELLITE_CATEGORY_LABELS: Record<SatelliteCategory, string> = {
  communication: "Communication",
  navigation: "Navigation",
  "earth-observation": "Earth observation",
  weather: "Weather",
  "scientific-research": "Scientific research",
};

/** Colour used for a disabled (offline) satellite. Matches failure red. */
export const OFFLINE_SATELLITE_COLOR = "#f87171";

/** Colour used for a degraded satellite. */
export const DEGRADED_SATELLITE_COLOR = "#fbbf24";
