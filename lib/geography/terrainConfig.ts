/**
 * Visual terrain configuration.
 *
 * Terrain is a rendering effect only. Displacement, relief shading, and the
 * elevation colour ramp read the elevation texture (or the coarse inspection
 * grid) but never feed positions, visibility, communications, or coverage.
 * Ground stations and satellites continue to use the spherical Earth model in
 * lib/simulation/space/coordinateTransforms.ts.
 */

import { EARTH_MEAN_RADIUS_METERS, SCENE_EARTH_RADIUS } from "@/lib/simulation/shared/constants";

/** Highest land elevation used to normalize the NASA/USGS-derived relief map. Meters. */
export const EARTH_TERRAIN_MAX_ELEVATION_METERS = 8849;

/**
 * True-scale relief at the scene Earth radius for the highest mountain:
 * 8,849 m / 6,371,000 m ≈ 0.00139 scene units. The shader uses a restrained
 * visual exaggeration (about 3× at close range) so mountains are subtle at
 * normal viewing distance and readable when zoomed in.
 */
export const EARTH_TERRAIN_TRUE_SCALE_DISPLACEMENT =
  (EARTH_TERRAIN_MAX_ELEVATION_METERS / EARTH_MEAN_RADIUS_METERS) * SCENE_EARTH_RADIUS;

/** Maximum visual radial displacement in scene units (terrain layer on). */
export const EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS = 0.0045;

/**
 * Height-map brightness thresholds that match the prepared elevation texture:
 * ocean/low land sits around 0.09, the highest peaks sit around 0.90.
 * The vertex and fragment shaders use the same smoothstep(0.09, 0.95, h).
 */
export const EARTH_TERRAIN_HEIGHT_LOW = 0.09;
export const EARTH_TERRAIN_HEIGHT_HIGH = 0.95;

/** Strength of elevation-derived normal perturbation in the surface shader. */
export const EARTH_TERRAIN_RELIEF_STRENGTH = 5.5;

/**
 * Radial displacement by camera distance from Earth's center (scene units).
 * Far: subtle silhouette; close: more visible relief. Never used for physics.
 */
export function terrainDisplacementForCameraDistance(distance: number): number {
  if (!Number.isFinite(distance) || distance <= 0) {
    return EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS;
  }
  if (distance <= 2.0) {
    return EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS;
  }
  if (distance <= 3.2) {
    return EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS * 0.72;
  }
  return EARTH_TERRAIN_MAX_DISPLACEMENT_SCENE_UNITS * 0.45;
}

export const EARTH_TERRAIN_LOD_CLOSE_DISTANCE = 2.0;
export const EARTH_TERRAIN_LOD_MEDIUM_DISTANCE = 3.2;

/**
 * Overlay radii in scene units. They sit above the maximum terrain
 * displacement so geographic lines do not z-fight with the relief mesh.
 */
export const GEOGRAPHIC_OVERLAY_RADIUS = 1.008;
export const GEOGRAPHIC_GRID_RADIUS = 1.0088;
export const GEOGRAPHIC_LABEL_RADIUS = 1.0105;
export const GEOGRAPHIC_SELECTION_RADIUS = 1.018;
