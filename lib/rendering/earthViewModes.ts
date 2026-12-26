/**
 * Unified Earth visualization modes.
 *
 * Each mode selects a deliberate combination of presentation layers. Modes
 * only change layer visibility and surface shading uniforms; they never
 * modify simulation state, coverage calculations, or infrastructure data.
 */

import {
  DEFAULT_LAYER_VISIBILITY,
  type LayerVisibility,
} from "@/types/interface";

export type EarthVisualizationMode =
  | "natural"
  | "infrastructure"
  | "coverage"
  | "terrain"
  | "sustainability";

export interface EarthViewModeDefinition {
  id: EarthVisualizationMode;
  label: string;
  description: string;
}

export const EARTH_VIEW_MODES: readonly EarthViewModeDefinition[] = [
  {
    id: "natural",
    label: "Natural Earth",
    description:
      "Default realistic Earth: high-resolution surface, terrain, atmosphere, clouds, day/night illumination, and subtle boundaries.",
  },
  {
    id: "infrastructure",
    label: "Infrastructure",
    description:
      "Space infrastructure focus: satellites, orbital paths, ground stations, active links, and network status over a quieter Earth surface.",
  },
  {
    id: "coverage",
    label: "Coverage",
    description:
      "Modeled geographic coverage: covered, underserved, and degraded points from the existing coverage calculation.",
  },
  {
    id: "terrain",
    label: "Terrain",
    description:
      "Elevation focus: restrained elevation colour ramp and relief shading with labels where readable.",
  },
  {
    id: "sustainability",
    label: "Sustainability",
    description:
      "Orbital environment focus: orbital paths and simplified orbital-region density shells. Real catalog and hypothetical simulation objects stay distinct.",
  },
] as const;

export const DEFAULT_EARTH_VISUALIZATION_MODE: EarthVisualizationMode = "natural";

function withLayers(overrides: Partial<LayerVisibility>): LayerVisibility {
  return { ...DEFAULT_LAYER_VISIBILITY, ...overrides };
}

/**
 * Full layer preset per mode. Infrastructure markers remain visible unless a
 * mode explicitly quiets them; analysis overlays are only enabled in the modes
 * that need them so mode switches always start from a known presentation.
 */
export const EARTH_VIEW_MODE_LAYERS: Readonly<Record<EarthVisualizationMode, LayerVisibility>> = {
  natural: withLayers({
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
  }),
  infrastructure: withLayers({
    earthSurface: true,
    atmosphere: true,
    clouds: false,
    terrain: true,
    nightLights: true,
    geographicBoundaries: false,
    latitudeLongitudeGrid: false,
    geographicLabels: false,
    orbitalTrajectories: true,
    satelliteMarkers: true,
    groundStationMarkers: true,
    activeLinks: true,
    networkConnectivity: true,
    geographicCoverage: false,
    failedInfrastructure: true,
    analyticalHighlights: true,
    environmentalEffects: true,
    disconnectedComponents: true,
    degradedCoverageAreas: false,
    congestedOrbitalRegions: false,
    criticalInfrastructure: false,
    vulnerableInfrastructure: false,
    dependencyConnections: false,
    capacityBottlenecks: false,
    coverageWeaknesses: false,
  }),
  coverage: withLayers({
    earthSurface: true,
    atmosphere: true,
    clouds: false,
    terrain: true,
    nightLights: false,
    geographicBoundaries: true,
    latitudeLongitudeGrid: false,
    geographicLabels: false,
    orbitalTrajectories: true,
    satelliteMarkers: true,
    groundStationMarkers: true,
    activeLinks: true,
    networkConnectivity: false,
    geographicCoverage: true,
    failedInfrastructure: true,
    analyticalHighlights: true,
    environmentalEffects: false,
    disconnectedComponents: false,
    degradedCoverageAreas: true,
    congestedOrbitalRegions: false,
    criticalInfrastructure: false,
    vulnerableInfrastructure: false,
    dependencyConnections: false,
    capacityBottlenecks: false,
    coverageWeaknesses: true,
  }),
  terrain: withLayers({
    earthSurface: true,
    atmosphere: true,
    clouds: false,
    terrain: true,
    nightLights: false,
    geographicBoundaries: false,
    latitudeLongitudeGrid: true,
    geographicLabels: true,
    orbitalTrajectories: false,
    satelliteMarkers: true,
    groundStationMarkers: true,
    activeLinks: true,
    networkConnectivity: false,
    geographicCoverage: false,
    failedInfrastructure: true,
    analyticalHighlights: false,
    environmentalEffects: false,
    disconnectedComponents: false,
    degradedCoverageAreas: false,
    congestedOrbitalRegions: false,
    criticalInfrastructure: false,
    vulnerableInfrastructure: false,
    dependencyConnections: false,
    capacityBottlenecks: false,
    coverageWeaknesses: false,
  }),
  sustainability: withLayers({
    earthSurface: true,
    atmosphere: true,
    clouds: false,
    terrain: false,
    nightLights: false,
    geographicBoundaries: false,
    latitudeLongitudeGrid: false,
    geographicLabels: false,
    orbitalTrajectories: true,
    satelliteMarkers: true,
    groundStationMarkers: true,
    activeLinks: false,
    networkConnectivity: false,
    geographicCoverage: false,
    failedInfrastructure: false,
    analyticalHighlights: false,
    environmentalEffects: false,
    disconnectedComponents: false,
    degradedCoverageAreas: false,
    congestedOrbitalRegions: true,
    criticalInfrastructure: false,
    vulnerableInfrastructure: false,
    dependencyConnections: false,
    capacityBottlenecks: false,
    coverageWeaknesses: false,
  }),
};

export interface EarthModeSurfaceEffects {
  /** Blend amount for the restrained elevation colour ramp (0..1). */
  elevationBlend: number;
  /** Surface brightness multiplier; reduces competition with overlays. */
  surfaceExposure: number;
}

export function earthSurfaceEffectsForMode(mode: EarthVisualizationMode): EarthModeSurfaceEffects {
  switch (mode) {
    case "infrastructure":
      return { elevationBlend: 0, surfaceExposure: 0.84 };
    case "coverage":
      return { elevationBlend: 0, surfaceExposure: 0.82 };
    case "terrain":
      return { elevationBlend: 1, surfaceExposure: 0.98 };
    case "sustainability":
      return { elevationBlend: 0, surfaceExposure: 0.86 };
    case "natural":
    default:
      return { elevationBlend: 0, surfaceExposure: 1 };
  }
}
