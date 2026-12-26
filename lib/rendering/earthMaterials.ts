/**
 * Material factories for the Earth layers. Materials are created once per
 * texture set and disposed by the owning React component. All visual uniforms
 * are driven by callers from presentation state and simulation time; nothing
 * here writes simulation state.
 */

import * as THREE from "three";
import { EARTH_TERRAIN_RELIEF_STRENGTH } from "@/lib/geography/terrainConfig";
import {
  earthAtmosphereFragmentShader,
  earthAtmosphereVertexShader,
  earthCloudFragmentShader,
  earthCloudVertexShader,
  earthSurfaceFragmentShader,
  earthSurfaceVertexShader,
} from "./earthShaders";
import type { EarthTextureSet } from "./textureManager";

/**
 * Day/night surface material. Uniforms updated each frame by EarthSurface:
 * `uDisplacementScale`, `uTerrainEnabled`, `uNightLightsEnabled`,
 * `uElevationMode`, `uSurfaceExposure`; `uSunDirection` is a shared Vector3
 * updated by EarthLighting.
 */
export function createEarthSurfaceMaterial(
  textures: EarthTextureSet,
  sunDirection: THREE.Vector3,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: "earth-surface-material",
    uniforms: {
      uDayMap: { value: textures.day },
      uNightMap: { value: textures.night },
      uElevationMap: { value: textures.elevation },
      uWaterMap: { value: textures.water },
      uSunDirection: { value: sunDirection },
      uTerrainEnabled: { value: 1 },
      uNightLightsEnabled: { value: 1 },
      uElevationMode: { value: 0 },
      uSurfaceExposure: { value: 1 },
      uDisplacementScale: { value: 0 },
      uReliefStrength: { value: EARTH_TERRAIN_RELIEF_STRENGTH },
      uElevationTexel: { value: textures.elevationTexel },
      uSpecularStrength: { value: 0.55 },
      uSunIntensity: { value: 1.28 },
    },
    vertexShader: earthSurfaceVertexShader,
    fragmentShader: earthSurfaceFragmentShader,
    transparent: false,
    depthTest: true,
    depthWrite: true,
    side: THREE.FrontSide,
    toneMapped: true,
  });
}

export function createEarthCloudMaterial(
  cloudTexture: THREE.Texture,
  sunDirection: THREE.Vector3,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: "earth-cloud-material",
    uniforms: {
      uCloudMap: { value: cloudTexture },
      uSunDirection: { value: sunDirection },
      uOpacity: { value: 0.56 },
    },
    vertexShader: earthCloudVertexShader,
    fragmentShader: earthCloudFragmentShader,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
    toneMapped: true,
  });
}

export function createEarthAtmosphereMaterial(
  sunDirection: THREE.Vector3,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: "earth-atmosphere-material",
    uniforms: {
      uGlowColor: { value: new THREE.Color("#6fb1ff") },
      uSunDirection: { value: sunDirection },
      uIntensity: { value: 0.62 },
    },
    vertexShader: earthAtmosphereVertexShader,
    fragmentShader: earthAtmosphereFragmentShader,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}
