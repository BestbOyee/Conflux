"use client";

import { useMemo, useState } from "react";
import {
  Crosshair,
  Layers,
  Network,
  RadioTower,
  Satellite as SatelliteIcon,
  Settings2,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useSelectedEntity } from "@/hooks/useSelectedEntity";
import { formatUtcTimestamp } from "@/lib/format/time";
import { SCENARIO_SUMMARIES } from "@/lib/scenarios/scenarioRegistry";
import { getCircularOrbitPlaneKey } from "@/lib/simulation/space/orbitalMechanics";
import { cn } from "@/lib/utils/cn";
import type { InspectorTabId } from "@/types/interface";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { DisruptionAnalysis } from "./DisruptionAnalysis";
import { DisruptionPanel } from "./DisruptionPanel";
import { EventHistory } from "./EventHistory";
import { GroundStationInspector } from "./GroundStationInspector";
import { GroundStationManager } from "./GroundStationManager";
import { LinkInspector } from "./LinkInspector";
import { NetworkInspector } from "./NetworkInspector";
import { SatelliteInspector } from "./SatelliteInspector";
import { SatelliteManager } from "./SatelliteManager";

interface StatDefinition {
  label: string;
  value: number;
  icon: LucideIcon;
}

const TABS: { id: InspectorTabId; label: string; icon: LucideIcon }[] = [
  { id: "inspect", label: "Inspect", icon: Crosshair },
  { id: "manage", label: "Manage", icon: Settings2 },
  { id: "network", label: "Network", icon: Network },
];

const SECTION_LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-faint";

function ReferenceRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{term}</dt>
      <dd className="text-right font-mono text-[10px] leading-relaxed text-ink-muted">{value}</dd>
    </div>
  );
}

/**
 * Contextual right-hand panel with three tabs:
 * - Inspect: selected object, disruption workflow, event causal chain.
 * - Manage: satellite and ground-station management lists.
 * - Network: live network summary, assumptions, and reference model.
 *
 * The active scenario select is shared across tabs; baseline scenarios stay in
 * the registry and a working scenario is held only in the simulation store.
 */
export function InfrastructurePanel() {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);
  const activeDisruptions = useSimulationStore((state) => state.simulationState.activeDisruptions);
  const fixedStepSeconds = useSimulationStore((state) => state.clockState.fixedStepSeconds);
  const epochUnixSeconds = useSimulationStore((state) => state.clockState.epochUnixSeconds);
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const loadScenario = useSimulationStore((state) => state.loadScenario);
  const isWorkingScenarioActive = useSimulationStore((state) => state.isWorkingScenarioActive);
  const inspectorTab = useInterfaceStore((state) => state.inspectorTab);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const { selectedEntity, selectEntity } = useSelectedEntity();
  const notify = useFeedbackStore((state) => state.notify);

  const [pendingScenarioId, setPendingScenarioId] = useState<string | null>(null);
  // On small screens and tablets the context panel is collapsible so the
  // viewport stays readable. It opens automatically when an object is selected
  // and is always visible on desktop (lg+).
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [lastSelectedEntityKey, setLastSelectedEntityKey] = useState<string | null>(null);
  const selectedEntityKey =
    selectedEntity === null ? null : `${selectedEntity.kind}:${selectedEntity.id}`;
  if (selectedEntityKey !== lastSelectedEntityKey) {
    setLastSelectedEntityKey(selectedEntityKey);
    if (selectedEntityKey !== null) setMobilePanelOpen(true);
  }
  const workingActive = isWorkingScenarioActive();
  const isKnownScenario = SCENARIO_SUMMARIES.some((summary) => summary.id === activeScenario.id);

  const activeLinks = links.filter((link) => link.status === "active").length;
  const stats: StatDefinition[] = [
    { label: "Satellites", value: satellites.length, icon: SatelliteIcon },
    { label: "Ground stations", value: groundStations.length, icon: RadioTower },
    { label: "Active links", value: activeLinks, icon: Network },
    { label: "Active disruptions", value: activeDisruptions.length, icon: TriangleAlert },
  ];

  const selectedSatellite =
    selectedEntity?.kind === "satellite"
      ? satellites.find((satellite) => satellite.id === selectedEntity.id)
      : undefined;
  const selectedGroundStation =
    selectedEntity?.kind === "ground-station"
      ? groundStations.find((station) => station.id === selectedEntity.id)
      : undefined;
  const selectedLinkId =
    selectedEntity?.kind === "communication-link" ? selectedEntity.id : null;

  const planeCount = useMemo(() => {
    const keys = new Set<string>();
    for (const satellite of satellites) {
      if (satellite.orbit.eccentricity !== 0) continue;
      try {
        keys.add(getCircularOrbitPlaneKey(satellite.orbit));
      } catch {
        // Unsupported orbits are rejected by the engine; ignore them for display.
      }
    }
    return keys.size;
  }, [satellites]);

  const switchScenario = (scenarioId: string): void => {
    if (scenarioId === activeScenario.id) return;
    if (workingActive) {
      setPendingScenarioId(scenarioId);
      return;
    }
    loadScenario(scenarioId);
    selectEntity(null);
    notify({ kind: "info", message: "Scenario loaded.", detail: "Clock reset to T+00:00:00 and selection cleared." });
  };

  const confirmLeaveWorking = (): void => {
    if (pendingScenarioId === null) return;
    const targetId = pendingScenarioId;
    setPendingScenarioId(null);
    loadScenario(targetId);
    selectEntity(null);
    notify({
      kind: "info",
      message: "Scenario loaded.",
      detail: "The in-memory working scenario was discarded; baseline scenarios are unchanged.",
    });
  };

  return (
    <div
      className="flex w-full flex-col"
      data-tutorial-id="context-panel"
      data-explain-id="context-panel"
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <Layers aria-hidden="true" className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
            Context panel
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={cn("cf-badge", workingActive ? "cf-badge-selected" : "cf-badge-inactive")}>
            {workingActive ? "Working" : "Phase 6"}
          </span>
          <button
            type="button"
            onClick={() => setMobilePanelOpen((open) => !open)}
            aria-expanded={mobilePanelOpen}
            aria-controls="context-panel-body"
            className="cf-btn h-6 px-2 text-[9px] lg:hidden"
          >
            {mobilePanelOpen ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      <div
        id="context-panel-body"
        className={cn("flex-col", mobilePanelOpen ? "flex" : "hidden lg:flex")}
      >
      <div className="border-b border-line px-4 py-2.5">
        <label className="block">
          <span className="text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">
            Active scenario
          </span>
          <select
            value={activeScenario.id}
            onChange={(event) => switchScenario(event.target.value)}
            className="cf-input mt-1 w-full cursor-pointer font-sans text-[11px]"
          >
            {!isKnownScenario ? (
              <option value={activeScenario.id}>{activeScenario.name} (working)</option>
            ) : null}
            {SCENARIO_SUMMARIES.map((summary) => (
              <option key={summary.id} value={summary.id}>
                {summary.name}
              </option>
            ))}
          </select>
        </label>
        {workingActive ? (
          <p className="mt-1.5 text-[9px] leading-snug text-accent/80">
            In-memory working scenario. Reset restores its starting configuration; switching
            scenarios discards it.
          </p>
        ) : null}
      </div>

      <div className="flex border-b border-line px-2" role="tablist" aria-label="Context panel tabs">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = inspectorTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`context-tab-${tab.id}`}
              data-tutorial-id={`context-tab-${tab.id}`}
              data-explain-id={`context-tab-${tab.id}`}
              aria-selected={active}
              aria-controls={`context-panel-${tab.id}`}
              onClick={() => setInspectorTab(tab.id)}
              className={cn(
                "inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 border-b-2 px-2 py-2 text-[11px] font-medium transition-colors",
                active
                  ? "border-accent text-accent-strong"
                  : "border-transparent text-ink-faint hover:text-ink",
              )}
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {inspectorTab === "inspect" ? (
        <div
          id="context-panel-inspect"
          role="tabpanel"
          aria-labelledby="context-tab-inspect"
          className="flex flex-col"
        >
          <section className="border-b border-line px-4 py-4" aria-label="Selected object">
            <h3 className={SECTION_LABEL_CLASS}>Selected object</h3>
            {selectedEntity === null ? (
              <div className="mt-3 flex flex-col items-center rounded-md border border-dashed border-line px-4 py-5 text-center">
                <Crosshair aria-hidden="true" className="h-5 w-5 text-ink-faint" strokeWidth={1.5} />
                <p className="mt-2.5 text-[12px] font-medium text-ink-muted">No object selected</p>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                  Click or tap a satellite, station, or link in the scene. You can also pick one
                  from the Manage tab lists.
                </p>
              </div>
            ) : selectedSatellite !== undefined ? (
              <SatelliteInspector satellite={selectedSatellite} onClear={() => selectEntity(null)} />
            ) : selectedGroundStation !== undefined ? (
              <GroundStationInspector
                station={selectedGroundStation}
                onClear={() => selectEntity(null)}
              />
            ) : selectedLinkId !== null ? (
              <LinkInspector linkId={selectedLinkId} onClear={() => selectEntity(null)} />
            ) : (
              <div className="mt-3 rounded-md border border-line bg-void/40 px-3 py-3">
                <div className="font-mono text-[11px] text-ink">
                  {selectedEntity.kind} · {selectedEntity.id}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
                  The selected object is not present in the current simulation state.
                </p>
                <button
                  type="button"
                  onClick={() => selectEntity(null)}
                  className="mt-2 cursor-pointer text-[11px] text-accent transition-colors hover:text-accent-strong"
                >
                  Clear selection
                </button>
              </div>
            )}
          </section>

          <section className="border-b border-line px-4 py-3" aria-label="Scenario notes">
            {activeScenario.resilienceExperiment !== undefined ? (
              <div className="rounded border border-accent/25 bg-accent/[0.05] px-2.5 py-2 text-[10px] leading-relaxed text-ink-muted">
                <div className="font-medium text-accent-strong">Design experiment</div>
                <p className="mt-1">{activeScenario.resilienceExperiment.explanation}</p>
                <p className="mt-1 text-ink-faint">
                  Open Analysis → Optimization to build or optimize a constellation.
                </p>
              </div>
            ) : activeScenario.objective !== undefined ? (
              <details className="rounded border border-accent/25 bg-accent/[0.06] px-2.5 py-2">
                <summary className="cursor-pointer select-none text-[10px] font-medium text-accent transition-colors hover:text-accent-strong">
                  Experiment guide
                </summary>
                <div className="mt-2 space-y-2 text-[10px] leading-relaxed text-ink-faint">
                  <p>
                    <span className="font-medium text-ink-muted">Objective: </span>
                    {activeScenario.objective}
                  </p>
                  {activeScenario.completionCriteria !== undefined ? (
                    <div>
                      <div className="font-medium text-ink-muted">Completion criteria</div>
                      <ul className="mt-1 list-disc space-y-1 pl-4">
                        {activeScenario.completionCriteria.map((criterion) => (
                          <li key={criterion}>{criterion}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {activeScenario.concepts !== undefined ? (
                    <p>
                      <span className="font-medium text-ink-muted">Concept: </span>
                      {activeScenario.concepts}
                    </p>
                  ) : null}
                </div>
              </details>
            ) : activeScenario.investigationQuestions !== undefined &&
              activeScenario.investigationQuestions.length > 0 ? (
              <details className="rounded border border-line/70 bg-void/30 px-2.5 py-2">
                <summary className="cursor-pointer select-none text-[10px] font-medium text-accent transition-colors hover:text-accent-strong">
                  What to investigate
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] leading-relaxed text-ink-faint">
                  {activeScenario.investigationQuestions.map((question) => (
                    <li key={question}>{question}</li>
                  ))}
                </ul>
              </details>
            ) : (
              <p className="text-[10px] leading-relaxed text-ink-faint">
                {activeScenario.description}
              </p>
            )}
          </section>

          <DisruptionPanel />
          <EventHistory />
          <DisruptionAnalysis />
        </div>
      ) : null}

      {inspectorTab === "manage" ? (
        <div
          id="context-panel-manage"
          role="tabpanel"
          aria-labelledby="context-tab-manage"
          className="flex flex-col"
        >
          <p className="border-b border-line px-4 py-2.5 text-[10px] leading-relaxed text-ink-faint">
            Search, filter, add, edit, disable, restore, or remove infrastructure. Select a row
            and open the Inspect tab to see its full live state.
          </p>
          <SatelliteManager />
          <GroundStationManager />
        </div>
      ) : null}

      {inspectorTab === "network" ? (
        <div
          id="context-panel-network"
          role="tabpanel"
          aria-labelledby="context-tab-network"
          className="flex flex-col"
        >
          <section className="border-b border-line px-4 py-4">
            <h3 className={SECTION_LABEL_CLASS}>Network summary</h3>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {stats.map(({ label, value, icon: Icon }) => (
                <div key={label} className="rounded-md border border-line bg-void/40 px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">
                    <Icon aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
                    {label}
                  </div>
                  <div className="mt-1.5 font-mono text-lg leading-none tabular-nums text-ink">
                    {value}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2.5 text-[10px] leading-relaxed text-ink-faint">
              {satellites.length} satellites · {planeCount} orbital{" "}
              {planeCount === 1 ? "plane" : "planes"} · {activeScenario.name}
            </p>
          </section>

          {selectedLinkId !== null ? (
            <section className="border-b border-line px-4 py-4" aria-label="Selected communication link">
              <h3 className={SECTION_LABEL_CLASS}>Selected link</h3>
              <LinkInspector linkId={selectedLinkId} onClear={() => selectEntity(null)} />
            </section>
          ) : null}

          <NetworkInspector />

          <section className="px-4 py-4">
            <h3 className={SECTION_LABEL_CLASS}>Reference frame and network model</h3>
            <dl className="mt-3 space-y-2 text-[11px]">
              <ReferenceRow term="Scene frame" value="ECI · Y-up" />
              <ReferenceRow term="Earth figure" value="Sphere · R 6,371 km" />
              <ReferenceRow term="Epoch (t = 0)" value={formatUtcTimestamp(epochUnixSeconds)} />
              <ReferenceRow term="Rotation" value="GMST from simulated UTC" />
              <ReferenceRow term="Integration" value={`Fixed step · ${fixedStepSeconds} s`} />
              <ReferenceRow term="Propagator" value="Two-body circular" />
              <ReferenceRow term="Visibility" value="Elevation · range · Earth LOS" />
              <ReferenceRow term="Network update" value="1 s, events, power failures" />
              <ReferenceRow term="Power model" value="Battery Wh · net W rate" />
              <ReferenceRow term="Demand" value="Mbps · local link allocation" />
              <ReferenceRow term="Failures" value="Event-driven + power cascade" />
              <ReferenceRow term="Lighting" value="Illustrative sun direction" />
            </dl>
            <p className="mt-3 text-[10px] leading-relaxed text-ink-faint">
              Ground stations use geodetic latitude, longitude, and elevation converted through the
              shared GMST model. Active links are straight-line paths that clear the spherical Earth
              and satisfy both endpoints&apos; elevation and range limits. Battery energy changes with
              simulated time using fixed Watt assumptions; below the threshold a satellite fails.
              Demand values in Mbps are a simplified local link-allocation model, not measured
              bandwidth or RF routing. The sun light direction is illustrative, not an ephemeris.
            </p>
          </section>
        </div>
      ) : null}

      </div>

      <ConfirmDialog
        open={pendingScenarioId !== null}
        title="Leave working scenario?"
        description="The in-memory working scenario and any edits made to it will be discarded. The baseline scenario you came from stays unchanged."
        confirmLabel="Switch scenario"
        onConfirm={confirmLeaveWorking}
        onCancel={() => setPendingScenarioId(null)}
      />
    </div>
  );
}
