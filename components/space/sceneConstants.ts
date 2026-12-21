/**
 * Visual constants for the 3D Earth scene.
 *
 * These values affect rendering only. Simulation quantities (positions,
 * velocities, links) come from lib/simulation via ECI -> scene transforms.
 */

import { Vector3 } from "three";

/** Texture URLs served from /public. All are local; nothing is fetched from a CDN. */
export const EARTH_TEXTURES = {
  day: "/assets/earth/earth-day-2048.jpg",
  night: "/assets/earth/earth-lights-2048.png",
  clouds: "/assets/earth/earth-clouds-1024.png",
  normal: "/assets/earth/earth-normal-2048.jpg",
  specular: "/assets/earth/earth-specular-2048.jpg",
} as const;

/**
 * Illustrative direction TO the sun in scene space, used for the directional
 * light and the night-side city-lights mask. This is a fixed scene light, not
 * an ephemeris model; the Earth's orientation is still computed from GMST.
 */
export const SCENE_SUN_DIRECTION = new Vector3(0.42, 0.32, -0.85).normalize();

/**
 * Initial camera position in scene units. Pulled back from the Phase 1 framing
 * so the largest demonstration orbital ring (1,800 km altitude, 1.283 scene
 * units) fits in view. The camera is inertial; the Earth rotates beneath it as
 * the clock advances.
 */
export const SCENE_CAMERA_POSITION: [number, number, number] = [-2.25, 1.2, -3.8];

/** Earth cloud layer radius, slightly above the surface to avoid z-fighting. */
export const CLOUD_LAYER_RADIUS = 1.004;

/** Night-lights layer radius, slightly above the surface. */
export const NIGHT_LIGHTS_RADIUS = 1.0015;

/** Outer atmosphere shell radius (back-side additive glow). */
export const ATMOSPHERE_RADIUS = 1.06;
