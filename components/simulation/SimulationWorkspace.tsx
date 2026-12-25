"use client";

import { useState } from "react";
import { ExperimentRibbon } from "@/components/experiments/ExperimentRibbon";
import { InfrastructurePanel } from "@/components/infrastructure/InfrastructurePanel";
import { SimulationTimeline } from "./SimulationTimeline";
import { SimulationToolPanel } from "./SimulationToolPanel";
import { SimulationTopBar } from "./SimulationTopBar";
import { SimulationViewport } from "./SimulationViewport";

/**
 * Primary simulation environment: compact top bar, 3D viewport, collapsible
 * tool panel, timeline, and the contextual inspector. The viewport dominates
 * the layout on desktop; on small screens the panels stack below a fixed-height
 * viewport and the tool panel overlays it only when opened.
 */
export function SimulationWorkspace() {
  const [toolPanelOpen, setToolPanelOpen] = useState(false);

  return (
    <section
      aria-label="Simulation workspace"
      className="flex h-full min-h-0 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden"
    >
      <div className="flex min-w-0 shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:shrink">
        <SimulationTopBar
          toolPanelOpen={toolPanelOpen}
          onToggleTools={() => setToolPanelOpen((value) => !value)}
        />
        <ExperimentRibbon />
        <div className="relative h-[54dvh] min-h-[300px] shrink-0 lg:h-auto lg:min-h-0 lg:flex-1">
          <SimulationViewport showLayerControls={!toolPanelOpen} />
          {toolPanelOpen ? (
            <SimulationToolPanel onClose={() => setToolPanelOpen(false)} />
          ) : null}
        </div>
        <div className="shrink-0 border-t border-line bg-panel/70">
          <SimulationTimeline />
        </div>
      </div>

      <aside
        aria-label="Contextual inspection panel"
        className="flex w-full min-w-0 shrink-0 flex-col lg:min-h-0 lg:w-[var(--panel-width-context)] lg:overflow-y-auto lg:border-l lg:border-line lg:bg-panel/40"
      >
        <InfrastructurePanel />
      </aside>
    </section>
  );
}
