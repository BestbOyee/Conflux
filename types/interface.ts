/** Presentation-only interface types. None of these values change simulation state. */

export type WorkspaceMode =
  | "simulation"
  | "infrastructure"
  | "experiments"
  | "analysis"
  | "optimization"
  | "intelligence"
  | "design"
  | "operations"
  | "real-world"
  | "sustainability"
  | "autonomy";

export type AnalyticsTabId =
  | "overview"
  | "bottlenecks"
  | "optimize"
  | "design"
  | "compare"
  | "time"
  | "sustainability"
  | "autonomy";

export type InspectorTabId = "inspect" | "manage" | "network";

export type VisualizationLayerId =
  | "earthSurface"
  | "atmosphere"
  | "clouds"
  | "terrain"
  | "nightLights"
  | "geographicBoundaries"
  | "latitudeLongitudeGrid"
  | "geographicLabels"
  | "orbitalTrajectories"
  | "satelliteMarkers"
  | "groundStationMarkers"
  | "activeLinks"
  | "networkConnectivity"
  | "geographicCoverage"
  | "failedInfrastructure"
  | "analyticalHighlights"
  | "environmentalEffects"
  | "disconnectedComponents"
  | "degradedCoverageAreas"
  | "congestedOrbitalRegions"
  | "criticalInfrastructure"
  | "vulnerableInfrastructure"
  | "dependencyConnections"
  | "capacityBottlenecks"
  | "coverageWeaknesses";

export type LayerVisibility = Record<VisualizationLayerId, boolean>;

export const DEFAULT_LAYER_VISIBILITY: Readonly<LayerVisibility> = Object.freeze({
  earthSurface: true,
  atmosphere: true,
  clouds: true,
  terrain: true,
  nightLights: true,
  geographicBoundaries: true,
  latitudeLongitudeGrid: false,
  geographicLabels: true,
  orbitalTrajectories: true,
  satelliteMarkers: true,
  groundStationMarkers: true,
  activeLinks: true,
  networkConnectivity: false,
  geographicCoverage: false,
  failedInfrastructure: true,
  analyticalHighlights: true,
  environmentalEffects: true,
  disconnectedComponents: false,
  degradedCoverageAreas: false,
  congestedOrbitalRegions: false,
  criticalInfrastructure: false,
  vulnerableInfrastructure: false,
  dependencyConnections: false,
  capacityBottlenecks: false,
  coverageWeaknesses: false,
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
    description: "High-resolution surface imagery with day/night illumination.",
    group: "environment",
  },
  {
    id: "atmosphere",
    label: "Atmosphere",
    description: "Blue atmospheric limb glow and sunlit scattering.",
    group: "environment",
  },
  {
    id: "clouds",
    label: "Clouds",
    description: "Separate global cloud layer that drifts with simulated time.",
    group: "environment",
  },
  {
    id: "terrain",
    label: "Terrain",
    description: "Elevation displacement and relief shading at the surface.",
    group: "environment",
  },
  {
    id: "nightLights",
    label: "Night lights",
    description: "City illumination on the dark side of the terminator.",
    group: "environment",
  },
  {
    id: "geographicBoundaries",
    label: "Geographic boundaries",
    description: "Country borders and coastlines from Natural Earth.",
    group: "environment",
  },
  {
    id: "latitudeLongitudeGrid",
    label: "Latitude/longitude grid",
    description: "Subtle reference graticule every 30 degrees.",
    group: "environment",
  },
  {
    id: "geographicLabels",
    label: "Geographic labels",
    description: "Selected country and major-city labels at close camera distance.",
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
  {
    id: "environmentalEffects",
    label: "Environmental effects",
    description: "Rings on satellites and stations affected by active space weather or interference.",
    group: "analysis",
  },
  {
    id: "disconnectedComponents",
    label: "Disconnected components",
    description: "Marks operational satellites with no active path to an operational ground station.",
    group: "analysis",
  },
  {
    id: "degradedCoverageAreas",
    label: "Degraded coverage areas",
    description: "Sampled points where a satellite is visible but none is operational (amber).",
    group: "analysis",
  },
  {
    id: "congestedOrbitalRegions",
    label: "Congested orbital regions",
    description: "Shells for simplified orbital regions coloured by density-congestion indicator. Not a collision-risk model.",
    group: "analysis",
  },
  {
    id: "criticalInfrastructure",
    label: "Critical infrastructure",
    description: "Gold outline on critical nodes identified by the intelligence analysis (single points of failure, articulations, high removal consequence).",
    group: "analysis",
  },
  {
    id: "vulnerableInfrastructure",
    label: "Vulnerable infrastructure",
    description: "Rose warning ring on infrastructure named by a medium-or-higher vulnerability finding.",
    group: "analysis",
  },
  {
    id: "dependencyConnections",
    label: "Dependency connections",
    description: "Modeled operational ground-access routes; violet for sole routes and blue for routes with alternatives.",
    group: "analysis",
  },
  {
    id: "capacityBottlenecks",
    label: "Capacity bottlenecks",
    description: "Amber-violet halo on active links at or near modeled capacity, or with unserved demand.",
    group: "analysis",
  },
  {
    id: "coverageWeaknesses",
    label: "Coverage weaknesses",
    description: "Sampled points without ground-network access (30° grid). Amber means a satellite is visible but cannot reach the ground network; grey means no operational satellite is visible.",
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
