/**
 * Rendering quality detection and policies for the Earth scene.
 *
 * Rendering-quality decisions affect presentation only. They never change
 * simulation state, orbital positions, link geometry, or coverage results.
 */

export type EarthQuality = "low" | "medium" | "high";
export type EarthQualityPreference = "auto" | EarthQuality;

export const EARTH_QUALITY_PREFERENCES: readonly EarthQualityPreference[] = [
  "auto",
  "low",
  "medium",
  "high",
];

export const EARTH_QUALITY_LABELS: Readonly<Record<EarthQualityPreference, string>> = {
  auto: "Auto",
  low: "Low",
  medium: "Medium",
  high: "High",
};

export interface RenderEnvironmentInfo {
  /** navigator.deviceMemory (GB), when available. */
  deviceMemoryGb?: number;
  /** navigator.hardwareConcurrency (logical cores), when available. */
  hardwareConcurrency?: number;
  /** WebGL MAX_TEXTURE_SIZE, when known. */
  maxTextureSize?: number;
  /** True for touch-first / coarse-pointer devices. */
  coarsePointer?: boolean;
  /** Viewport width in CSS pixels. */
  viewportWidth?: number;
  /** True when the browser reports data-saver mode. */
  saveData?: boolean;
}

/**
 * Choose a conservative default quality for a device. High is reserved for
 * desktops with enough memory, cores, a fine pointer, and large texture
 * support. Phones/tablets with coarse pointers, small viewports, or modest
 * hardware get Medium; strongly constrained devices or data-saver get Low.
 */
export function selectDefaultEarthQuality(info: RenderEnvironmentInfo): EarthQuality {
  if (info.saveData === true) return "low";
  if (info.deviceMemoryGb !== undefined && info.deviceMemoryGb <= 2) return "low";
  if (info.hardwareConcurrency !== undefined && info.hardwareConcurrency <= 2) return "low";
  if (info.maxTextureSize !== undefined && info.maxTextureSize < 4096) return "low";

  const coarse = info.coarsePointer === true;
  const smallViewport = info.viewportWidth !== undefined && info.viewportWidth > 0 && info.viewportWidth < 768;
  const modestMemory = info.deviceMemoryGb !== undefined && info.deviceMemoryGb <= 4;
  const modestCores = info.hardwareConcurrency !== undefined && info.hardwareConcurrency <= 4;

  if (coarse || smallViewport || modestMemory || modestCores) return "medium";
  return "high";
}

export function resolveEarthQuality(
  preference: EarthQualityPreference,
  info: RenderEnvironmentInfo,
): EarthQuality {
  if (preference !== "auto") return preference;
  return selectDefaultEarthQuality(info);
}

/** Read device hints from the browser. Safe to call only on the client. */
export function readBrowserRenderEnvironment(): RenderEnvironmentInfo {
  if (typeof window === "undefined") return {};
  const navigatorLike = typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & {
        deviceMemory?: number;
        connection?: { saveData?: boolean };
      });
  const coarsePointer =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : undefined;
  const info: RenderEnvironmentInfo = {
    coarsePointer,
    viewportWidth: window.innerWidth,
    saveData: navigatorLike?.connection?.saveData === true,
  };
  if (navigatorLike?.deviceMemory !== undefined) info.deviceMemoryGb = navigatorLike.deviceMemory;
  if (navigatorLike?.hardwareConcurrency !== undefined) {
    info.hardwareConcurrency = navigatorLike.hardwareConcurrency;
  }
  return info;
}

/** Anisotropic filtering cap by quality tier, limited by GPU support. */
export function recommendedMaxAnisotropy(quality: EarthQuality, gpuMaxAnisotropy: number): number {
  const cap = quality === "high" ? 8 : quality === "medium" ? 4 : 2;
  const gpu = Number.isFinite(gpuMaxAnisotropy) && gpuMaxAnisotropy > 0 ? gpuMaxAnisotropy : 1;
  return Math.max(1, Math.min(cap, gpu));
}

/** Device pixel ratio range by quality tier for the R3F Canvas. */
export function recommendedDprRange(quality: EarthQuality): [number, number] {
  if (quality === "low") return [1, 1];
  if (quality === "medium") return [1, 1.5];
  return [1, 2];
}
