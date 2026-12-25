"use client";

import { X } from "lucide-react";
import { Collapsible } from "@/components/ui/Collapsible";
import { DisruptionAnalysis } from "@/components/infrastructure/DisruptionAnalysis";
import { DisruptionPanel } from "@/components/infrastructure/DisruptionPanel";
import { EventHistory } from "@/components/infrastructure/EventHistory";
import { ScenarioPanel } from "@/components/scenarios/ScenarioPanel";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { formatUtcTimestamp } from "@/lib/format/time";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { LayerControls } from "./LayerControls";

/**
 * Collapsible Simulation tool panel. It opens over the viewport only when the
 * user requests it, keeping the 3D scene dominant by default. Layer visibility,
 * scenario controls, disruption controls, settings, and quick inspector links
 * live here; the right-hand inspector stays focused on the selected object.
 */
export function SimulationToolPanel({ onClose }: { onClose: () => void }) {
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const fixedStepSeconds = useSimulationStore((state) => state.clockState.fixedStepSeconds);
  const epochUnixSeconds = useSimulationStore((state) => state.clockState.epochUnixSeconds);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);

  return (
    <aside
      id="simulation-tool-panel"
      aria-label="Simulation tool panel"
      data-explain-id="context-panel"
      className="cf-scroll-region absolute inset-y-3 left-3 z-30 flex w-[min(20rem,calc(100vw-1.5rem))] flex-col overflow-y-auto rounded-lg border border-line-strong bg-abyss/97 shadow-2xl shadow-black/60 backdrop-blur"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div>
          <div className="text-[11px] font-semibold text-ink">Tool panel</div>
          <div className="mt-0.5 truncate text-[9px] text-ink-faint">{activeScenario.name}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close tool panel"
          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/[0.05] hover:text-ink"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-3 p-3">
        <section aria-label="Layer visibility">
          <LayerControls embedded idPrefix="tool-layer" />
        </section>

        <section
          aria-label="Infrastructure visibility and lists"
          className="rounded-md border border-line/70 bg-void/25 p-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
              Infrastructure lists
            </div>
            <ExplanationButton explanationId="context-panel" />
          </div>
          <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
            Manage satellites and ground stations, or inspect network connections.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setInspectorTab("manage");
                onClose();
              }}
              className="cf-btn h-7 text-[10px]"
            >
              Manage infrastructure
            </button>
            <button
              type="button"
              onClick={() => {
                setInspectorTab("network");
                onClose();
              }}
              className="cf-btn h-7 text-[10px]"
            >
              Network inspector
            </button>
          </div>
        </section>

        <Collapsible
          title="Simulation settings"
          description="Step, epoch, and model reference"
          className="rounded-md border border-line/70 bg-void/25 px-2.5 py-2"
        >
          <dl className="space-y-1.5 text-[10px]">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-faint">Fixed step</dt>
              <dd className="font-mono text-ink-muted">{fixedStepSeconds} s</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-faint">Epoch</dt>
              <dd className="font-mono text-ink-muted">{formatUtcTimestamp(epochUnixSeconds)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-faint">Propagator</dt>
              <dd className="text-ink-muted">Two-body circular</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-faint">Network update</dt>
              <dd className="text-ink-muted">1 s, events, power</dd>
            </div>
          </dl>
        </Collapsible>

        <section
          aria-label="Scenario controls"
          className="overflow-hidden rounded-md border border-line/70 bg-void/25"
        >
          <ScenarioPanel />
        </section>

        <section
          aria-label="Disruption controls"
          className="overflow-hidden rounded-md border border-line/70 bg-void/25"
        >
          <DisruptionPanel />
          <EventHistory />
          <DisruptionAnalysis />
        </section>
      </div>
    </aside>
  );
}
