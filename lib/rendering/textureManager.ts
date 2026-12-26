/**
 * Earth texture manifest and loader with quality tiers.
 *
 * All textures are local files under /public/assets/earth. Each quality tier
 * loads only the maps it needs; high-quality 4096 px imagery is never requested
 * on low or medium devices. Textures are cached by the browser HTTP cache and
 * owned by the caller, which disposes them when the active tier changes.
 */

import * as THREE from "three";
import type { EarthQuality } from "./renderingQuality";

export interface EarthTextureTier {
  day: string;
  night: string;
  clouds: string;
  elevation: string;
  water: string;
  /** Human-readable source resolutions for documentation and UI. */
  dayResolution: [number, number];
  nightResolution: [number, number];
  cloudsResolution: [number, number];
  elevationResolution: [number, number];
  waterResolution: [number, number];
}

/**
 * Texture tiers. Resolutions are pixels (width × height); all maps are
 * equirectangular (2:1) with longitude -180° at the left edge.
 */
export const EARTH_TEXTURE_TIERS: Readonly<Record<EarthQuality, EarthTextureTier>> = {
  low: {
    day: "/assets/earth/earth-day-1024.jpg",
    night: "/assets/earth/earth-lights-1024.png",
    clouds: "/assets/earth/earth-clouds-512.png",
    elevation: "/assets/earth/earth-elevation-512.jpg",
    water: "/assets/earth/earth-water-512.png",
    dayResolution: [1024, 512],
    nightResolution: [1024, 512],
    cloudsResolution: [512, 256],
    elevationResolution: [512, 256],
    waterResolution: [512, 256],
  },
  medium: {
    day: "/assets/earth/earth-day-2048.jpg",
    night: "/assets/earth/earth-lights-2048.png",
    clouds: "/assets/earth/earth-clouds-1024.png",
    elevation: "/assets/earth/earth-elevation-1024.jpg",
    water: "/assets/earth/earth-water-1024.png",
    dayResolution: [2048, 1024],
    nightResolution: [2048, 1024],
    cloudsResolution: [1024, 512],
    elevationResolution: [1024, 512],
    waterResolution: [1024, 512],
  },
  high: {
    day: "/assets/earth/earth-day-4096.jpg",
    night: "/assets/earth/earth-lights-2048.png",
    clouds: "/assets/earth/earth-clouds-2048.png",
    elevation: "/assets/earth/earth-elevation-2048.jpg",
    water: "/assets/earth/earth-water-2048.png",
    dayResolution: [4096, 2048],
    nightResolution: [2048, 1024],
    cloudsResolution: [2048, 1024],
    elevationResolution: [2048, 1024],
    waterResolution: [2048, 1024],
  },
} as const;

export interface EarthTextureSet {
  quality: EarthQuality;
  day: THREE.Texture;
  night: THREE.Texture;
  clouds: THREE.Texture;
  elevation: THREE.Texture;
  water: THREE.Texture;
  /** One elevation texel in UV units (for shader relief normal sampling). */
  elevationTexel: THREE.Vector2;
  dispose(): void;
}

export interface EarthTextureLoadOptions {
  maxAnisotropy: number;
  onProgress?: (loaded: number, total: number) => void;
}

interface TextureRequest {
  key: keyof Pick<EarthTextureTier, "day" | "night" | "clouds" | "elevation" | "water">;
  url: string;
  colorSpace: THREE.ColorSpace;
}

function configureTexture(
  texture: THREE.Texture,
  colorSpace: THREE.ColorSpace,
  maxAnisotropy: number,
): void {
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
}

/** Load the complete map set for one quality tier. Caller owns disposal. */
export async function loadEarthTextures(
  quality: EarthQuality,
  options: EarthTextureLoadOptions,
): Promise<EarthTextureSet> {
  const tier = EARTH_TEXTURE_TIERS[quality];
  const requests: TextureRequest[] = [
    { key: "day", url: tier.day, colorSpace: THREE.SRGBColorSpace },
    { key: "night", url: tier.night, colorSpace: THREE.SRGBColorSpace },
    { key: "clouds", url: tier.clouds, colorSpace: THREE.SRGBColorSpace },
    { key: "elevation", url: tier.elevation, colorSpace: THREE.NoColorSpace },
    { key: "water", url: tier.water, colorSpace: THREE.NoColorSpace },
  ];

  const loader = new THREE.TextureLoader();
  const loaded: Partial<Record<TextureRequest["key"], THREE.Texture>> = {};
  const created: THREE.Texture[] = [];
  let completed = 0;

  try {
    await Promise.all(
      requests.map(
        (request) =>
          new Promise<void>((resolve, reject) => {
            loader.load(
              request.url,
              (texture) => {
                configureTexture(texture, request.colorSpace, options.maxAnisotropy);
                // Give textures descriptive names for debugging/disposal logs.
                texture.name = `earth-${quality}-${request.key}`;
                loaded[request.key] = texture;
                created.push(texture);
                completed += 1;
                options.onProgress?.(completed, requests.length);
                resolve();
              },
              undefined,
              () => {
                reject(new Error(`Could not load Earth texture ${request.url}`));
              },
            );
          }),
      ),
    );
  } catch (error) {
    for (const texture of created) {
      texture.dispose();
    }
    throw error;
  }

  const day = loaded.day;
  const night = loaded.night;
  const clouds = loaded.clouds;
  const elevation = loaded.elevation;
  const water = loaded.water;
  if (
    day === undefined ||
    night === undefined ||
    clouds === undefined ||
    elevation === undefined ||
    water === undefined
  ) {
    for (const texture of created) texture.dispose();
    throw new Error("Earth texture set is incomplete.");
  }

  const [elevationWidth, elevationHeight] = tier.elevationResolution;
  let disposed = false;
  return {
    quality,
    day,
    night,
    clouds,
    elevation,
    water,
    elevationTexel: new THREE.Vector2(1 / elevationWidth, 1 / elevationHeight),
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const texture of created) {
        texture.dispose();
      }
    },
  };
}

/** All texture URLs referenced by the manifest (used by tests/docs checks). */
export function listEarthTextureUrls(): string[] {
  const urls = new Set<string>();
  for (const quality of Object.keys(EARTH_TEXTURE_TIERS) as EarthQuality[]) {
    const tier = EARTH_TEXTURE_TIERS[quality];
    urls.add(tier.day);
    urls.add(tier.night);
    urls.add(tier.clouds);
    urls.add(tier.elevation);
    urls.add(tier.water);
  }
  return [...urls].sort();
}

/**
 * Approximate GPU texture memory for one tier in MiB (RGBA8 + ~33% mipmaps).
 * Estimates only; actual memory depends on GPU/driver and texture format.
 */
export function estimateTextureMemoryMiB(quality: EarthQuality): number {
  const tier = EARTH_TEXTURE_TIERS[quality];
  const rgbaBytes = 4;
  const mipFactor = 4 / 3;
  const pixels =
    tier.dayResolution[0] * tier.dayResolution[1] +
    tier.nightResolution[0] * tier.nightResolution[1] +
    tier.cloudsResolution[0] * tier.cloudsResolution[1] +
    tier.elevationResolution[0] * tier.elevationResolution[1] +
    tier.waterResolution[0] * tier.waterResolution[1];
  return (pixels * rgbaBytes * mipFactor) / (1024 * 1024);
}
