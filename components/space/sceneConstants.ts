/**
 * Visual constants for the 3D Earth scene.
 *
 * These values affect rendering only. Simulation quantities (positions,
 * velocities, links) come from lib/simulation via ECI → scene transforms.
 * Texture URLs and quality tiers live in lib/rendering/textureManager.ts.
 */

import { Vector3 } from "three";

/**
 * Shared clock override for presentation surfaces (design preview, real-world
 * playback, sustainability playback) that reuse the Earth at a fixed epoch.
 */
export interface EarthClockOverride {
  epochUnixSeconds: number;
  timeSeconds: number;
}

/**
 * Fallback direction TO the sun in scene space used before the first animated
 * frame. The actual sun direction is time-dependent and computed from the
 * simulation clock in lib/geography/solarPosition.ts, then shared by the
 * directional light, atmosphere, clouds, and surface shader.
 */
export const SCENE_SUN_DIRECTION = new Vector3(0.42, 0.32, -0.85).normalize();

/**
 * Initial camera position in scene units. Pulled back from the Phase 1 framing
 * so the largest demonstration orbital ring (1,800 km altitude, 1.283 scene
 * units) fits in view. The camera is inertial; the Earth rotates beneath it as
 * the clock advances.
 */
export const SCENE_CAMERA_POSITION: [number, number, number] = [-2.25, 1.2, -3.8];

/** Earth surface radius in scene units. */
export const EARTH_SURFACE_RADIUS = 1;

/**
 * Cloud layer radius, slightly above the maximum terrain displacement
 * (1 + 0.0045) to avoid z-fighting while keeping clouds close to the surface.
 */
export const CLOUD_LAYER_RADIUS = 1.012;

/** Outer atmosphere shell radius (back-side additive glow). */
export const ATMOSPHERE_RADIUS = 1.055;

/**
 * Slow visual cloud drift relative to the rotating Earth, driven by simulated
 * time (radians per simulated second). One full relative rotation takes about
 * ten simulated days. The cloud texture is a static visual approximation, not
 * live weather; see docs/GEOGRAPHIC_DATA_SOURCES.md.
 */
export const CLOUD_DRIFT_RAD_PER_SIM_SECOND = (2 * Math.PI) / (10 * 86_400);
