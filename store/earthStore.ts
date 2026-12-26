/**
 * Presentation-only Earth rendering state: quality preference, cloud opacity,
 * atmosphere intensity, unified visualization mode, selected geographic
 * location, and camera focus requests.
 *
 * Settings persist under `conflux:earth-settings:v1` with safe fallback. This
 * store never changes simulation state; layer visibility is forwarded to
 * `interfaceStore` only.
 */

import { create } from "zustand";
import {
  EARTH_VIEW_MODES,
  EARTH_VIEW_MODE_LAYERS,
  DEFAULT_EARTH_VISUALIZATION_MODE,
  type EarthVisualizationMode,
} from "@/lib/rendering/earthViewModes";
import {
  EARTH_QUALITY_PREFERENCES,
  readBrowserRenderEnvironment,
  resolveEarthQuality,
  type EarthQuality,
  type EarthQualityPreference,
} from "@/lib/rendering/renderingQuality";
import { clampLatitudeDeg, normalizeLongitudeDeg } from "@/lib/geography/coordinateTransforms";
import { useInterfaceStore } from "./interfaceStore";

export const EARTH_SETTINGS_STORAGE_KEY = "conflux:earth-settings:v1";

export const DEFAULT_CLOUD_OPACITY = 0.56;
export const DEFAULT_ATMOSPHERE_INTENSITY = 0.62;

export interface GeographicSelection {
  latitudeDeg: number;
  longitudeDeg: number;
}

export type CameraFocusTarget =
  | { kind: "reset" }
  | { kind: "geographic"; latitudeDeg: number; longitudeDeg: number }
  | { kind: "satellite"; id: string }
  | { kind: "ground-station"; id: string };

export interface CameraFocusRequest {
  nonce: number;
  target: CameraFocusTarget;
}

export interface PersistedEarthSettings {
  version: 1;
  qualityPreference: EarthQualityPreference;
  cloudOpacity: number;
  atmosphereIntensity: number;
}

function isQualityPreference(value: unknown): value is EarthQualityPreference {
  return value === "auto" || value === "low" || value === "medium" || value === "high";
}

function clampUnit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function clampIntensity(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1.5, value));
}

/** Validate persisted JSON; invalid fields fall back to defaults. */
export function parseEarthSettings(raw: unknown): PersistedEarthSettings | null {
  if (typeof raw !== "object" || raw === null) return null;
  const candidate = raw as Record<string, unknown>;
  if (candidate.version !== 1) return null;
  if (!isQualityPreference(candidate.qualityPreference)) return null;
  const cloudOpacity =
    typeof candidate.cloudOpacity === "number"
      ? clampUnit(candidate.cloudOpacity, DEFAULT_CLOUD_OPACITY)
      : DEFAULT_CLOUD_OPACITY;
  const atmosphereIntensity =
    typeof candidate.atmosphereIntensity === "number"
      ? clampIntensity(candidate.atmosphereIntensity, DEFAULT_ATMOSPHERE_INTENSITY)
      : DEFAULT_ATMOSPHERE_INTENSITY;
  return {
    version: 1,
    qualityPreference: candidate.qualityPreference,
    cloudOpacity,
    atmosphereIntensity,
  };
}

function readSavedEarthSettings(): PersistedEarthSettings | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(EARTH_SETTINGS_STORAGE_KEY);
    if (raw === null) return null;
    return parseEarthSettings(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

function persistEarthSettings(settings: PersistedEarthSettings): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(EARTH_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

function normalizePreference(preference: EarthQualityPreference): EarthQualityPreference {
  return EARTH_QUALITY_PREFERENCES.includes(preference) ? preference : "auto";
}

function detectQuality(preference: EarthQualityPreference): EarthQuality {
  if (typeof window === "undefined") return "medium";
  return resolveEarthQuality(preference, readBrowserRenderEnvironment());
}

export interface EarthStore {
  /** User preference: auto or an explicit quality tier. */
  qualityPreference: EarthQualityPreference;
  /** Effective quality tier used for texture, geometry, and DPR selection. */
  effectiveQuality: EarthQuality;
  /** Cloud layer opacity, 0..1. */
  cloudOpacity: number;
  /** Atmosphere glow intensity, 0..1.5. */
  atmosphereIntensity: number;
  /** Unified visualization mode. */
  visualizationMode: EarthVisualizationMode;
  /** Selected click point on the globe (independent of entity selection). */
  selectedGeographicLocation: GeographicSelection | null;
  /** Latest smooth camera focus request. */
  cameraFocusRequest: CameraFocusRequest | null;

  /** Load persisted settings and detect the initial quality on the client. */
  applySavedSettings(): boolean;
  /** Re-run automatic quality detection (no-op for explicit tiers). */
  refreshEffectiveQuality(): void;
  setQualityPreference(preference: EarthQualityPreference): void;
  setCloudOpacity(opacity: number): void;
  setAtmosphereIntensity(intensity: number): void;
  setVisualizationMode(mode: EarthVisualizationMode): void;
  selectGeographicLocation(location: GeographicSelection | null): void;
  requestCameraFocus(target: CameraFocusTarget): void;
}

export const useEarthStore = create<EarthStore>()((set, get) => ({
  qualityPreference: "auto",
  effectiveQuality: "medium",
  cloudOpacity: DEFAULT_CLOUD_OPACITY,
  atmosphereIntensity: DEFAULT_ATMOSPHERE_INTENSITY,
  visualizationMode: DEFAULT_EARTH_VISUALIZATION_MODE,
  selectedGeographicLocation: null,
  cameraFocusRequest: null,

  applySavedSettings() {
    const saved = readSavedEarthSettings();
    const preference = normalizePreference(saved?.qualityPreference ?? get().qualityPreference);
    set({
      qualityPreference: preference,
      effectiveQuality: detectQuality(preference),
      cloudOpacity: saved?.cloudOpacity ?? get().cloudOpacity,
      atmosphereIntensity: saved?.atmosphereIntensity ?? get().atmosphereIntensity,
    });
    return saved !== null;
  },

  refreshEffectiveQuality() {
    const { qualityPreference } = get();
    set({ effectiveQuality: detectQuality(qualityPreference) });
  },

  setQualityPreference(preference) {
    const nextPreference = normalizePreference(preference);
    set({
      qualityPreference: nextPreference,
      effectiveQuality: detectQuality(nextPreference),
    });
    persistEarthSettings({
      version: 1,
      qualityPreference: nextPreference,
      cloudOpacity: get().cloudOpacity,
      atmosphereIntensity: get().atmosphereIntensity,
    });
  },

  setCloudOpacity(opacity) {
    const next = clampUnit(opacity, DEFAULT_CLOUD_OPACITY);
    set({ cloudOpacity: next });
    persistEarthSettings({
      version: 1,
      qualityPreference: get().qualityPreference,
      cloudOpacity: next,
      atmosphereIntensity: get().atmosphereIntensity,
    });
  },

  setAtmosphereIntensity(intensity) {
    const next = clampIntensity(intensity, DEFAULT_ATMOSPHERE_INTENSITY);
    set({ atmosphereIntensity: next });
    persistEarthSettings({
      version: 1,
      qualityPreference: get().qualityPreference,
      cloudOpacity: get().cloudOpacity,
      atmosphereIntensity: next,
    });
  },

  setVisualizationMode(mode) {
    if (!EARTH_VIEW_MODES.some((entry) => entry.id === mode)) return;
    set({ visualizationMode: mode });
    useInterfaceStore.getState().applyLayerVisibility(EARTH_VIEW_MODE_LAYERS[mode]);
  },

  selectGeographicLocation(location) {
    if (location === null) {
      set({ selectedGeographicLocation: null });
      return;
    }
    if (!Number.isFinite(location.latitudeDeg) || !Number.isFinite(location.longitudeDeg)) {
      return;
    }
    set({
      selectedGeographicLocation: {
        latitudeDeg: clampLatitudeDeg(location.latitudeDeg),
        longitudeDeg: normalizeLongitudeDeg(location.longitudeDeg),
      },
    });
  },

  requestCameraFocus(target) {
    set((state) => ({
      cameraFocusRequest: {
        nonce: (state.cameraFocusRequest?.nonce ?? 0) + 1,
        target,
      },
    }));
  },
}));
