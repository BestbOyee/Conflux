/** Presentation-only interface types. None of these values change simulation state. */

export type WorkspaceMode =
  | "simulation"
  | "infrastructure"
  | "experiments"
  | "analysis"
  | "optimization";

export type AnalyticsTabId =
  | "overview"
  | "bottlenecks"
  | "optimize"
  | "design"
  | "compare"
  | "time";

export type InspectorTabId = "inspect" | "manage" | "network";

export type VisualizationLayerId =
  | "earthSurface"
  | "atmosphere"
  | "orbitalTrajectories"
  | "satelliteMarkers"
  | "groundStationMarkers"
  | "activeLinks"
  | "networkConnectivity"
  | "geographicCoverage"
  | "failedInfrastructure"
  | "analyticalHighlights";

export type LayerVisibility = Record<VisualizationLayerId, boolean>;

export const DEFAULT_LAYER_VISIBILITY: Readonly<LayerVisibility> = Object.freeze({
  earthSurface: true,
  atmosphere: true,
  orbitalTrajectories: true,
  satelliteMarkers: true,
  groundStationMarkers: true,
  activeLinks: true,
  networkConnectivity: false,
  geographicCoverage: false,
  failedInfrastructure: true,
  analyticalHighlights: true,
});

export const LAYER_METADATA: readonly {
  id: VisualizationLayerId;
  label: string;
  description: string;
  group: "environment" | "infrastructure" | "network" | "analysis";
}[] = [
  {
    id: "earthSurface",
    label: "Earth surface",
    description: "Day texture, relief, clouds, and night lights.",
    group: "environment",
  },
  {
    id: "atmosphere",
    label: "Atmosphere",
    description: "Outer atmospheric limb glow.",
    group: "environment",
  },
  {
    id: "orbitalTrajectories",
    label: "Orbital trajectories",
    description: "One sampled track per distinct circular orbital plane.",
    group: "infrastructure",
  },
  {
    id: "satelliteMarkers",
    label: "Satellite markers",
    description: "All satellites with category and operational state.",
    group: "infrastructure",
  },
  {
    id: "groundStationMarkers",
    label: "Ground station markers",
    description: "Ground stations and disabled station styling.",
    group: "infrastructure",
  },
  {
    id: "activeLinks",
    label: "Active communication links",
    description: "Links that are active in the current network graph.",
    group: "network",
  },
  {
    id: "networkConnectivity",
    label: "Network connectivity",
    description: "Halo on operational nodes that can reach an operational ground station.",
    group: "network",
  },
  {
    id: "geographicCoverage",
    label: "Geographic coverage",
    description: "Sampled ground points covered by an operational satellite (30° grid).",
    group: "analysis",
  },
  {
    id: "failedInfrastructure",
    label: "Failed infrastructure",
    description: "Failed communication links and offline satellites/stations.",
    group: "analysis",
  },
  {
    id: "analyticalHighlights",
    label: "Analytical highlights",
    description: "Bottleneck highlights, previews, and affected-component overlays.",
    group: "analysis",
  },
];

export type ToastKind = "success" | "error" | "warning" | "info";

export interface FeedbackToast {
  id: string;
  kind: ToastKind;
  message: string;
  detail?: string;
}
