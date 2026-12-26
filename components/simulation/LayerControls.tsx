"use client";

import { useState } from "react";
import { Layers, RotateCcw, Save } from "lucide-react";
import { LAYER_METADATA, type VisualizationLayerId } from "@/types/interface";
import { EarthQualitySettings, EarthViewModeSelector } from "@/components/space/earth/EarthQualitySettings";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { cn } from "@/lib/utils/cn";

const GROUP_LABELS: Record<(typeof LAYER_METADATA)[number]["group"], string> = {
  environment: "Environment",
  infrastructure: "Infrastructure",
  network: "Network",
  analysis: "Analysis & overlays",
};

interface LayerControlsProps {
  /** Inline checklist without trigger/popover (used in the tool panel). */
  embedded?: boolean;
  /** Prefix for checkbox ids when an embedded copy is rendered. */
  idPrefix?: string;
}

/**
 * Visualization-layer controls. Toggles only presentation visibility; the
 * simulation engine, network graph, and metrics are never changed here.
 */
export function LayerControls({ embedded = false, idPrefix = "layer" }: LayerControlsProps) {
  const [open, setOpen] = useState(false);
  const layers = useInterfaceStore((state) => state.layerVisibility);
  const toggleLayer = useInterfaceStore((state) => state.toggleLayer);
  const saveLayerPreferences = useInterfaceStore((state) => state.saveLayerPreferences);
  const resetLayerPreferences = useInterfaceStore((state) => state.resetLayerPreferences);
  const notify = useFeedbackStore((state) => state.notify);

  const handleSave = (): void => {
    const saved = saveLayerPreferences();
    if (saved) {
      notify({ kind: "success", message: "Layer preferences saved to this browser." });
    } else {
      notify({
        kind: "error",
        message: "Layer preferences could not be saved.",
        detail: "Browser storage is unavailable. Current layers stay active for this session.",
      });
    }
  };

  const handleReset = (): void => {
    resetLayerPreferences();
    notify({ kind: "info", message: "Layer preferences reset to defaults." });
  };

  const groups: Array<(typeof LAYER_METADATA)[number]["group"]> = [
    "environment",
    "infrastructure",
    "network",
    "analysis",
  ];

  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold text-ink">Visualization layers</div>
          <div className="mt-0.5 text-[9px] leading-snug text-ink-faint">
            Presentation only. Never changes simulation state.
          </div>
        </div>
      </div>

      <div className="mt-2.5 space-y-2.5">
        <EarthViewModeSelector />
        <EarthQualitySettings />

        {groups.map((group) => (
          <fieldset key={group}>
            <legend className="cf-section-label mb-1">{GROUP_LABELS[group]}</legend>
            <div className="space-y-0.5">
              {LAYER_METADATA.filter((layer) => layer.group === group).map((layer) => {
                const id: VisualizationLayerId = layer.id;
                return (
                  <label
                    key={layer.id}
                    htmlFor={`${idPrefix}-${layer.id}`}
                    className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-white/[0.035]"
                  >
                    <input
                      id={`${idPrefix}-${layer.id}`}
                      type="checkbox"
                      data-tutorial-param="layer-visibility"
                      checked={layers[id]}
                      onChange={() => toggleLayer(id)}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-sky-400"
                    />
                    <span className="min-w-0">
                      <span className="block text-[10px] font-medium leading-tight text-ink">
                        {layer.label}
                      </span>
                      <span className="mt-0.5 block text-[9px] leading-snug text-ink-faint">
                        {layer.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      <div className="cf-divider mt-3 flex items-center gap-2 pt-2.5">
        <button type="button" onClick={handleSave} className="cf-btn cf-btn-primary flex-1">
          <Save aria-hidden="true" className="h-3 w-3" />
          Save
        </button>
        <button type="button" onClick={handleReset} className="cf-btn flex-1">
          <RotateCcw aria-hidden="true" className="h-3 w-3" />
          Reset
        </button>
      </div>
    </>
  );

  if (embedded) {
    return (
      <div
        data-explain-id="layer-controls"
        className="rounded-md border border-line/70 bg-void/25 p-2.5"
      >
        {content}
      </div>
    );
  }

  return (
    <div className="pointer-events-auto relative" data-explain-id="layer-controls">
      <button
        type="button"
        data-tutorial-id="layer-controls-toggle"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="layer-controls-panel"
        className={cn(
          "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[10px] font-medium backdrop-blur-sm transition-colors",
          open
            ? "border-accent/50 bg-accent/15 text-accent-strong"
            : "border-line/80 bg-void/65 text-ink-muted hover:border-line-strong hover:text-ink",
        )}
      >
        <Layers aria-hidden="true" className="h-3.5 w-3.5" />
        Layers
      </button>

      {open ? (
        <div
          id="layer-controls-panel"
          role="group"
          aria-label="Visualization layers"
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
          className="cf-scroll-region absolute right-0 z-30 mt-2 w-[min(19rem,calc(100vw-1.5rem))] overflow-y-auto rounded-lg border border-line-strong bg-abyss/95 p-3 shadow-2xl shadow-black/50 backdrop-blur-md"
        >
          {content}
        </div>
      ) : null}
    </div>
  );
}
