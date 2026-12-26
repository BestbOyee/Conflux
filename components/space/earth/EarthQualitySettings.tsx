"use client";

import { EARTH_VIEW_MODES } from "@/lib/rendering/earthViewModes";
import {
  EARTH_QUALITY_LABELS,
  EARTH_QUALITY_PREFERENCES,
  type EarthQualityPreference,
} from "@/lib/rendering/renderingQuality";
import { useEarthStore } from "@/store/earthStore";
import { cn } from "@/lib/utils/cn";

/** Compact selector for the unified Earth visualization modes. */
export function EarthViewModeSelector() {
  const mode = useEarthStore((state) => state.visualizationMode);
  const setVisualizationMode = useEarthStore((state) => state.setVisualizationMode);

  return (
    <div role="group" aria-label="Earth visualization mode" className="space-y-1">
      <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
        Earth view
      </div>
      <div className="grid grid-cols-2 gap-1">
        {EARTH_VIEW_MODES.map((entry) => {
          const active = entry.id === mode;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={active}
              title={entry.description}
              onClick={() => setVisualizationMode(entry.id)}
              className={cn(
                "min-h-7 rounded-md border px-2 py-1 text-left text-[10px] leading-tight transition-colors",
                active
                  ? "border-accent/50 bg-accent/[0.14] font-medium text-accent-strong"
                  : "border-line/60 bg-void/20 text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              {entry.label}
            </button>
          );
        })}
        <div className="hidden" aria-hidden="true" />
      </div>
      <p className="text-[9px] leading-snug text-ink-faint">
        {EARTH_VIEW_MODES.find((entry) => entry.id === mode)?.description}
      </p>
    </div>
  );
}

/**
 * Earth rendering quality and effect controls. Settings persist through the
 * Earth store and never change simulation state.
 */
export function EarthQualitySettings() {
  const preference = useEarthStore((state) => state.qualityPreference);
  const effectiveQuality = useEarthStore((state) => state.effectiveQuality);
  const cloudOpacity = useEarthStore((state) => state.cloudOpacity);
  const atmosphereIntensity = useEarthStore((state) => state.atmosphereIntensity);
  const setQualityPreference = useEarthStore((state) => state.setQualityPreference);
  const setCloudOpacity = useEarthStore((state) => state.setCloudOpacity);
  const setAtmosphereIntensity = useEarthStore((state) => state.setAtmosphereIntensity);

  return (
    <div className="space-y-2 rounded-md border border-line/70 bg-void/25 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="earth-quality-select" className="text-[10px] font-semibold text-ink">
          Earth quality
        </label>
        <select
          id="earth-quality-select"
          aria-label="Earth quality"
          value={preference}
          onChange={(event) =>
            setQualityPreference(event.target.value as EarthQualityPreference)
          }
          className="h-7 rounded border border-line/80 bg-abyss px-1.5 text-[10px] text-ink"
        >
          {EARTH_QUALITY_PREFERENCES.map((option) => (
            <option key={option} value={option}>
              {EARTH_QUALITY_LABELS[option]}
            </option>
          ))}
        </select>
      </div>
      <p className="text-[9px] leading-snug text-ink-faint">
        {preference === "auto"
          ? `Auto selected ${EARTH_QUALITY_LABELS[effectiveQuality]} for this device.`
          : `Using ${EARTH_QUALITY_LABELS[effectiveQuality]}. Only this tier's textures load.`}
      </p>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-[9px] text-ink-faint">
          <span>Cloud opacity {Math.round(cloudOpacity * 100)}%</span>
          <input
            type="range"
            aria-label="Cloud opacity"
            min={0}
            max={1}
            step={0.05}
            value={cloudOpacity}
            onChange={(event) => setCloudOpacity(Number(event.target.value))}
            className="h-1.5 w-full accent-sky-400"
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-[9px] text-ink-faint">
          <span>Atmosphere {Math.round(atmosphereIntensity * 100)}%</span>
          <input
            type="range"
            aria-label="Atmosphere intensity"
            min={0}
            max={1.5}
            step={0.05}
            value={atmosphereIntensity}
            onChange={(event) => setAtmosphereIntensity(Number(event.target.value))}
            className="h-1.5 w-full accent-sky-400"
          />
        </label>
      </div>
    </div>
  );
}
