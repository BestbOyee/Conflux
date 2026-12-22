"use client";

import { ExperimentRibbon } from "@/components/experiments/ExperimentRibbon";
import { InfrastructurePanel } from "@/components/infrastructure/InfrastructurePanel";
import { SimulationControls } from "./SimulationControls";
import { SimulationTimeline } from "./SimulationTimeline";
import { SimulationViewport } from "./SimulationViewport";

/**
 * Primary simulation workspace: 3D viewport, control dock, timeline, and the
 * infrastructure inspector. The viewport dominates the layout on desktop; on
 * small screens the panels stack below a fixed-height viewport.
 */
export function SimulationWorkspace() {
  return (
    <section
      aria-label="Simulation workspace"
      className="flex h-full min-h-0 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden"
    >
      <div className="flex shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:shrink">
        <ExperimentRibbon />
        <div className="relative h-[52vh] min-h-[320px] shrink-0 lg:h-auto lg:min-h-0 lg:flex-1">
          <SimulationViewport />
        </div>
        <div className="shrink-0 border-t border-line bg-panel/80">
          <SimulationControls />
          <SimulationTimeline />
        </div>
      </div>

      <aside
        aria-label="Contextual inspection panel"
        className="flex w-full shrink-0 flex-col border-t border-line bg-panel/50 lg:min-h-0 lg:w-[var(--panel-width-context)] lg:overflow-y-auto lg:border-l lg:border-t-0"
      >
        <InfrastructurePanel />
      </aside>
    </section>
  );
}
